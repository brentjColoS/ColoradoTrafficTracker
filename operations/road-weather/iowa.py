"""IEM CO_RWIS archive observations. Comparing feeds does not verify a sensor."""

from datetime import UTC, datetime
from math import cos, hypot, radians
import re
from urllib.parse import urlencode


# CO_RWIS site metadata; the tabular archive only includes site identifiers.
SITES = {
    "CO010": ("I25", "CO 7", 40.0002, -104.9815),
    "CO037": ("I25", "Berthoud", 40.3211, -104.9805),
    "CO065": ("I70", "Genesee", 39.7106, -105.2943),
    "CO071": ("I70", "Floyd Hill", 39.7209, -105.41),
    "CO158": ("I70", "Silverthorne", 39.6468, -106.0261),
    "CO164": ("I70", "Georgetown", 39.704, -105.7041),
}
WINDOW_SECONDS = 86400
MATCH_METERS = 100
MATCH_SECONDS = 120
REQUIRED = {"station", "obtime", "tmpf", "tfs0", "tfs0_text", "sknt", "gust", "vsby"}


def url(now: int) -> str:
    def utc(timestamp):
        return datetime.fromtimestamp(timestamp, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")

    return "https://mesonet.agron.iastate.edu/cgi-bin/request/rwis.py?" + urlencode({
        "network": "CO_RWIS", "stations": ",".join(SITES), "src": "atmos",
        "tz": "UTC", "what": "txt", "delim": "tab",
        "sts": utc(now - WINDOW_SECONDS), "ets": utc(now),
    })


def _number(raw, low, high):
    try:
        value = float(raw)
    except (ValueError, TypeError):
        return None
    return value if low <= value <= high else None


def _mph(raw):
    knots = _number(raw, 0, 120)
    return None if knots is None else round(knots * 1.15078, 1)


def _measurements(row):
    surface = row["tfs0_text"].strip()
    if (not re.fullmatch("[A-Za-z][A-Za-z /-]{0,43}", surface)
            or surface.lower() in {"m", "no report", "error", "unknown"}):
        surface = None
    return {
        "airF": _number(row["tmpf"], -80, 140),
        "pavementF": _number(row["tfs0"], -85, 185),
        "surface": surface,
        "windMph": _mph(row["sknt"]),
        "gustMph": _mph(row["gust"]),
        "visibilityMiles": _number(row["vsby"], 0, 80),
        "precipitationInches": _number(row.get("pcpn"), 0, 25),
    }


def observations(body: bytes, now: int) -> list[dict]:
    """Retain intermediate observations even when IEM publishes a batch at once."""
    lines = body.decode("utf-8-sig").splitlines()
    if len(lines) == 1 and lines[0].lower().rstrip("!") == "sorry, no results found for query":
        return []
    if not lines or len(lines) > 10001:
        raise ValueError("Unexpected IEM row count")
    header = lines[0].split("\t")
    if not REQUIRED.issubset(header) or len(set(header)) != len(header):
        raise ValueError("Unexpected IEM header")
    result = {}
    for line in lines[1:]:
        row = dict(zip(header, line.split("\t"), strict=True))
        station = row["station"]
        if station not in SITES:
            continue
        try:
            observed = datetime.strptime(row["obtime"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC)
        except ValueError:
            continue
        updated = int(observed.timestamp())
        if not now - WINDOW_SECONDS <= updated <= now:
            continue
        measurements = _measurements(row)
        if all(value is None for value in measurements.values()):
            continue
        route, name, lat, lon = SITES[station]
        result.setdefault((updated, station), {
            "route": route, "id": station, "updated": updated, "name": name,
            "latitude": lat, "longitude": lon, **measurements,
        })
    return [result[key] for key in sorted(result)]


def _meters(a, b):
    lat = a["latitude"] - b["latitude"]
    lon = (a["longitude"] - b["longitude"]) * cos(radians(b["latitude"]))
    return 111_200 * hypot(lat, lon)


def _delta(cdot, iem, key):
    if cdot.get(key) is None or iem.get(key) is None:
        return None
    return round(cdot[key] - iem[key], 2)


def compare(stations: list[dict], history: list[dict]) -> list[dict]:
    """Compare nearby reports, not necessarily the same measurement. Never fill CDOT."""
    by_site = {}
    for row in history:
        by_site.setdefault((row["route"], row["id"]), []).append(row)

    # Exclude ambiguous pairs in either direction, even if only one sensor is fresh.
    matches, reverse = {}, {}
    located = [s for s in stations if s.get("latitude") is not None and s.get("longitude") is not None]
    for station in located:
        key = (station["route"], station["id"])
        for site, samples in by_site.items():
            if key[0] == site[0] and _meters(station, samples[0]) <= MATCH_METERS:
                matches.setdefault(key, set()).add(site)
                reverse.setdefault(site, set()).add(key)

    result = {}
    for station in located:
        key = (station["route"], station["id"])
        if station.get("updated") is None or len(matches.get(key, ())) != 1:
            continue
        site, = matches[key]
        if len(reverse[site]) != 1:
            continue
        update = station["updated"]
        eligible = (s for s in by_site[site] if 0 <= update - s["updated"] <= MATCH_SECONDS)
        # Readings may include corrections to one observation, up to the caller's cutoff.
        sample = max(eligible, key=lambda s: (s["updated"], s.get("received", 0)), default=None)
        if sample is None or _meters(station, sample) > MATCH_METERS:
            continue
        result[key, update] = {
            "route": key[0], "cdotId": key[1], "iemId": site[1],
            "cdotUpdated": update, "iemObserved": sample["updated"],
            "cdotReceived": station.get("received"), "iemReceived": sample.get("received"),
            "offsetSeconds": update - sample["updated"],
            "distanceMeters": round(_meters(station, sample)),
            "airDeltaF": _delta(station, sample, "airF"),
            "pavementDeltaF": _delta(station, sample, "pavementF"),
        }
    return list(result.values())
