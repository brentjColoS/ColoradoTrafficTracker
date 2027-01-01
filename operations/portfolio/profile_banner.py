"""Profile artwork using the existing portfolio snapshot, not a second feed."""

import base64
import math
from pathlib import Path

import render

ASSETS = Path(__file__).parent / "assets"
IVORY = "#fff9e6"
SECONDARY = "#d2e8e1"
GOLD = "#ffce78"
COLORS = {"I25": "#70edb8", "I70": "#ff9696"}


def project(point):
    # Register both the map capture and road geometry to the same 400 × 212 viewport.
    x, y = render.mercator(point)
    ox, oy = render.mercator((-105, 40.59))
    return round(273 + 129 * math.degrees(x - ox), 1), round(
        25 + 129 * math.degrees(y - oy), 1
    )


def image(name, mime, x, y, width, height, attrs=""):
    encoded = base64.b64encode((ASSETS / name).read_bytes()).decode()
    return (
        f'<image x="{x}" y="{y}" width="{width}" height="{height}" '
        f'preserveAspectRatio="none" {attrs} href="data:image/{mime};base64,{encoded}"/>'
    )


def map_background(bounds, compact):
    (left, top), (right, bottom) = map(project, bounds)
    background = image(
        "corridor-base.webp", "webp", left, top, right - left, bottom - top,
        'filter="url(#dusk)"',
    )
    fade = '' if compact else ' mask="url(#fade)"'
    return f"""
    <defs>
      <filter id="dusk" color-interpolation-filters="sRGB">
        <feColorMatrix type="matrix" values=".26 -.85 .05 0 .53
          .36 -1.34 .09 0 .89  .25 -1.24 .12 0 .93  0 0 0 1 0"/>
      </filter>
      <linearGradient id="blend">
        <stop stop-color="black"/><stop offset=".24" stop-color="white"/>
      </linearGradient>
      <mask id="fade" maskUnits="userSpaceOnUse" x="-64" y="0" width="464" height="212">
        <rect x="-64" width="464" height="212" fill="url(#blend)"/>
      </mask>
      <clipPath id="geo"><rect x="-64" width="464" height="212"/></clipPath>
    </defs>
    <g clip-path="url(#geo)"{fade}>
      {background}
      <rect x="-64" width="464" height="212" fill="#041821" opacity=".2"/>
    </g>"""


def route(points, color, minutes):
    path = render.route_path(points)
    body = (
        '<g fill="none" stroke-linejoin="round" stroke-linecap="round">'
        f'<path d="{path}" stroke="#081b26" stroke-width="6"/>'
        f'<path d="{path}" stroke="{color}" stroke-width="3"/></g>'
    )
    if not minutes:
        return body
    # The return leg takes just as long as the outbound leg, with no teleport.
    back = render.route_path(points[::-1])[1:]
    return body + (
        '<g class="motion">'
        f'<animateMotion path="{path} L{back}" calcMode="paced" repeatCount="indefinite" '
        f'dur="{2 * minutes}s" begin="-{minutes * 0.25:g}s"/>'
        f'<circle r="10" fill="{color}" opacity=".18"/>'
        f'<circle r="6" fill="{color}" opacity=".3"/>'
        f'<circle r="3.6" fill="#f9fffb" stroke="{color}" stroke-width="1.5"/></g>'
    )


def corridor_map(data, base, compact, motion):
    body = map_background(base["bounds"], compact)
    roads = {}
    for feature in base["corridors"]["features"]:
        name = feature["properties"]["corridor"]
        points = []
        for p in feature["geometry"]["coordinates"]:
            point = project(p)
            if not points or math.dist(point, points[-1]) > 0.55:
                points.append(point)
        roads[name] = points
        minutes = data["paces"][name]["minutes"] if motion else None
        body += route(points, COLORS[name], minutes)

    for x, y in (roads["I25"][0], roads["I70"][-1], roads["I70"][0]):
        body += f'<circle cx="{x}" cy="{y}" r="4.2" fill="#08222b" stroke="{IVORY}" stroke-width="2"/>'

    body += '<g class="labels">'
    body += render.text(286, 31, "Fort Collins", 16, IVORY, weight=600)
    body += render.text(286, 167, "Denver", 16, IVORY, weight=600)
    body += render.text(125, 191, "Silverthorne", 16, IVORY, anchor="end", weight=600)
    body += render.text(16, 29, "Colorado, USA", 20, IVORY, weight=700)
    body += render.text(16, 50, "Estimated travel times", 15, IVORY, weight=500)
    body += render.text(16, 69, render.stamp(data["generatedAt"]), 13, SECONDARY, mono=True)
    if motion and any(pace["minutes"] for pace in data["paces"].values()):
        body += render.text(16, 89, "1s / travel minute", 13, GOLD, mono=True, weight=600)
    for x, y, name in [(296, 93, "I25"), (109, 121, "I70")]:
        pace = data["paces"][name]
        minutes = pace["minutes"]
        label = f"{minutes} min" if minutes else "N/A"
        body += render.text(x, y, "I-" + name[1:], 16, COLORS[name], mono=True, weight=700)
        body += render.text(x, y + 22, label, 21, IVORY, weight=700)
        if minutes and pace.get("retained"):
            body += render.text(x + 43, y, "retained", 12, GOLD, weight=550)
    return body + "</g>"


def credits(compact):
    providers = "Maps © Tracestrack · © OpenStreetMap contributors"
    terrain = "SRTM · GEBCO · SONNY’s LiDAR DTM · NASADEM · ESA WorldCover"
    if compact:
        return render.text(200, 337, providers, 11.5, SECONDARY, anchor="middle") + render.text(
            200, 352, terrain, 11.5, SECONDARY, anchor="middle"
        )
    return render.text(950, 205, f"{providers} · {terrain}", 11.5, SECONDARY, anchor="end")


def profile_svg(data, base, compact=False, *, motion=True):
    width, height = (400, 358) if compact else (960, 212)
    landscape = image("profile-landscape.svg", "svg+xml", 0, 0, 646, 212)
    if compact:
        landscape = f'<g transform="scale(.62)">{landscape}</g>'
    labels = ""
    for title, desktop, mobile, weight, color in [
        ("Brent Jackson", (33, 72, 39), (15, 42, 24), 720, IVORY),
        ("Software Engineer", (35, 101, 20), (16, 62, 15), 450, SECONDARY),
        ("Colorado Traffic Tracker ↗", (35, 157, 18), (15, 93, 15), 600, GOLD),
        ("Live speeds vs. a 3-month baseline", (35, 180, 15), (15, 114, 12), 480, SECONDARY),
    ]:
        x, y, size = mobile if compact else desktop
        labels += render.text(x, y, title, size, color, weight=weight)

    offset = "0 131" if compact else "560 0"
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}"
        viewBox="0 0 {width} {height}" role="img" aria-labelledby="title desc">
    <title id="title">Brent Jackson · Colorado Traffic Tracker</title>
    <desc id="desc">Travel estimates for I-25 and I-70, not vehicle positions.
    Map adapted from Tracestrack (CC BY 4.0, https://tracestrack.com/terms-of-service/).
    Data: © OpenStreetMap contributors (https://www.openstreetmap.org/copyright),
    SRTM, GEBCO, SONNY’s LiDAR DTM, NASADEM, ESA WorldCover.</desc>
    <style>{render.font_css()}
      .labels text {{paint-order:stroke;stroke:#061b22;stroke-linejoin:round;stroke-width:3}}
      .intro text:first-child {{letter-spacing:-.035em}}
      @media (prefers-reduced-motion: reduce) {{.motion {{display:none}}}}
    </style>
    <clipPath id="canvas"><rect width="100%" height="100%" rx="10"/></clipPath>
    <g clip-path="url(#canvas)">
      <rect width="100%" height="100%" fill="#092229"/>
      {landscape}
      <g class="intro">{labels}</g>
      <g transform="translate({offset})">{corridor_map(data, base, compact, motion)}</g>
      <g class="labels">{credits(compact)}</g>
    </g></svg>"""
