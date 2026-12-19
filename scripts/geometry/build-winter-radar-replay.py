#!/usr/bin/env python3
"""Build a regional IEM radar fixture. Requires Pillow 12.2."""
import argparse
from bisect import bisect_right
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen

from PIL import Image, ImageChops, ImageFilter, ImageMath

BOUNDS = (-107.35, 38.95, -103.95, 41.05)
# The captured CDOT road report set was collected at 00:13 UTC.
START = datetime(2026, 12, 9, 23, 45, tzinfo=timezone.utc)
DISPLAY_SCALE = 3
RADAR_STOPS = (
    (-8, "#6075ea", 0),
    (-3, "#6075ea", 53),
    (3, "#5879f5", 134),
    (11, "#4e9df4", 184),
    (19, "#48caed", 219),
    (28, "#9b91f8", 234),
    (44, "#f5a0d3", 247),
)


def source_bytes(url):
    with urlopen(url, timeout=20) as response:
        return response.read()


def projected_y(latitude):
    return math.asinh(math.tan(math.radians(latitude)))


def crop_frame(raw, world):
    pixel_x, rotation_y, rotation_x, pixel_y, origin_x, origin_y = world
    if rotation_x or rotation_y or pixel_x <= 0 or pixel_y >= 0:
        raise ValueError("Expected a north-up IEM geographic raster")
    west, south, east, north = BOUNDS
    # World files locate pixel centers. Pillow's crop coordinates locate edges.
    edge_x = origin_x - pixel_x / 2
    edge_y = origin_y - pixel_y / 2
    left = round((west - edge_x) / pixel_x)
    right = round((east - edge_x) / pixel_x)
    top = math.floor((north - edge_y) / pixel_y)
    bottom = math.ceil((south - edge_y) / pixel_y)
    image = Image.open(BytesIO(raw))
    if image.mode != "P" or not (0 <= left < right <= image.width and 0 <= top < bottom <= image.height):
        raise ValueError("Expected a paletted mosaic covering the requested region")
    source = image.crop((left, top, right, bottom))
    width, height = source.size
    projected = Image.new("P", (width, height))
    projected.putpalette(source.getpalette())
    northern, southern = projected_y(north), projected_y(south)
    for row in range(height):
        y = northern + (southern - northern) * ((row + .5) / height)
        latitude = math.degrees(math.atan(math.sinh(y)))
        source_row = math.floor((latitude - edge_y) / pixel_y) - top
        projected.paste(source.crop((0, source_row, width, source_row + 1)), (0, row))
    return projected


def radar_ramp():
    levels = [level for level, _, _ in RADAR_STOPS]
    colors = [(*bytes.fromhex(rgb[1:]), alpha) for _, rgb, alpha in RADAR_STOPS]
    # IEM composite_n0q starts at index 1 for -32 dBZ, then steps by 0.5 dBZ.
    # https://mesonet.agron.iastate.edu/GIS/rasters.php?rid=2
    for index in range(256):
        dbz = (index - 1) / 2 - 32
        upper = bisect_right(levels, dbz)
        if upper == 0 or upper == len(levels):
            yield colors[0 if upper == 0 else -1]
            continue
        lower = upper - 1
        fraction = (dbz - levels[lower]) / (levels[upper] - levels[lower])
        yield tuple(round(start + (end - start) * fraction)
                    for start, end in zip(colors[lower], colors[upper]))


def save_radar(frame, path):
    samples = Image.frombytes("L", frame.size, frame.tobytes())
    size = (frame.width * DISPLAY_SCALE, frame.height * DISPLAY_SCALE)
    valid_cells = samples.point([0] + [255] * 255)
    blur = ImageFilter.GaussianBlur(radius=.75 * DISPLAY_SCALE)
    weights = valid_cells.resize(size, Image.Resampling.BILINEAR).filter(blur)
    signal = samples.resize(size, Image.Resampling.BILINEAR).filter(blur)
    # Divide out missing cells before colorizing so they do not dilute nearby echoes.
    indices = ImageMath.lambda_eval(
        lambda a: a["convert"](a["signal"] * 255 / a["max"](a["weights"], 1), "L"),
        signal=signal, weights=weights
    )
    red, green, blue, opacity = [indices.point(channel) for channel in zip(*radar_ramp())]

    # Feather toward missing cells from the observed side of the boundary.
    coverage = valid_cells.resize(size, Image.Resampling.NEAREST)
    inset = coverage.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(.65 * DISPLAY_SCALE))
    feather = inset.point(lambda weight: min(255, max(0, (weight - 60) * 2)))
    alpha = ImageChops.multiply(opacity, ImageChops.multiply(coverage, feather))
    display = Image.merge("RGBA", (red, green, blue, alpha))
    display.paste((0, 0, 0, 0), mask=alpha.point([255] + [0] * 255))
    display.quantize(colors=128, method=Image.Quantize.FASTOCTREE,
                     dither=Image.Dither.NONE).save(path, optimize=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--start", type=datetime.fromisoformat, default=START, help="First frame, with UTC offset")
    parser.add_argument("--step-minutes", type=int, default=5)
    parser.add_argument("--frames", type=int, default=13)
    parser.add_argument("--manifest", default="manifest.json")
    parser.add_argument("--latest", action="store_true", help="Build the newest available completed mosaic")
    args = parser.parse_args()
    if args.start.utcoffset() is None:
        parser.error("--start must include a UTC offset")
    start = args.start.astimezone(timezone.utc)
    if start.minute % 5 or start.second or start.microsecond or args.step_minutes <= 0 or args.step_minutes % 5:
        parser.error("IEM frames lie on five-minute boundaries")
    if args.frames < 1:
        parser.error("--frames must be positive")
    destination = args.destination
    destination.mkdir(parents=True, exist_ok=True)
    frames = []
    revision = sha256()
    instants = [start + timedelta(minutes=index * args.step_minutes) for index in range(args.frames)]
    if args.latest:
        minute = datetime.now(timezone.utc).replace(second=0, microsecond=0)
        completed = minute - timedelta(minutes=minute.minute % 5 + 5)
        instants = [completed, completed - timedelta(minutes=5)]
    for instant in instants:
        stem = instant.strftime("n0q_%Y%m%d%H%M")
        root = instant.strftime("https://mesonet.agron.iastate.edu/archive/data/%Y/%m/%d/GIS/uscomp/")
        try:
            world = list(map(float, source_bytes(root + stem + ".wld").splitlines()))
            raw = source_bytes(root + stem + ".png")
        except HTTPError as error:
            if args.latest and error.code == 404:
                continue
            raise
        frame = crop_frame(raw, world)
        path = destination / (stem + ".png")
        save_radar(frame, path)
        revision.update(path.read_bytes())
        frames.append({"at": instant.isoformat().replace("+00:00", "Z"), "image": stem + ".png"})
        if args.latest:
            break
    if not frames:
        raise RuntimeError("No completed IEM mosaic is available")
    manifest = {"bounds": BOUNDS, "attribution": "Iowa Environmental Mesonet · Iowa State University",
                "revision": revision.hexdigest()[:12],
                "bands": [{"minimumDbz": minimum, "color": color, "opacity": opacity / 255}
                          for minimum, color, opacity in RADAR_STOPS], "frames": frames}
    (destination / args.manifest).write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
