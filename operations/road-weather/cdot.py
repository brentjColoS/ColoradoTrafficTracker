"""Normalize CDOT station points and winter driving segments separately."""

import json
import math
import re


BOUNDS = {"I25": (208, 271), "I70": (206, 274)}


def _features(body):
    catalog = json.loads(body)
    if not isinstance(catalog, dict) or not isinstance(catalog.get("features"), list):
        raise ValueError("Expected a CDOT feature collection")
    for feature in catalog["features"]:
        if not isinstance(feature, dict) or not isinstance(feature.get("properties"), dict):
            raise ValueError("Invalid CDOT feature")
        yield feature, feature["properties"]


def _route(value):
    if isinstance(value, str):
        code = value.upper().replace(" ", "").replace("-", "")
        if code in BOUNDS:
            return code
    return None


def _in_range(value, low, high):
    return type(value) in (int, float) and low <= value <= high and math.isfinite(value)


def _updated(value, now):
    # Both catalogs publish epoch milliseconds, not the physical sensor's read time.
    if _in_range(value, 1_000_000_000_000, now * 1000 + 999):
        return int(value // 1000)
    return None


def _id(value):
    if type(value) in (str, int) and re.fullmatch(r"[A-Za-z0-9_.:-]{1,100}", str(value)):
        return str(value)
    return None


def _text(value, limit):
    if not isinstance(value, str):
        return None
    text = " ".join(value.split())
    if text and len(text) <= limit and not re.search(r"[<>\x00-\x1f]", text):
        return text
    return None


def _measurements(fields):
    values = {}
    for field in fields:
        if not isinstance(field, dict) or not isinstance(field.get("name"), str):
            raise ValueError("Invalid CDOT station measurement")
        value = _text(field.get("value"), 100)
        if value and value.lower() not in ("unknown", "no report", "n/a"):
            values[field["name"]] = value

    def read(key, unit, low, high):
        match = re.fullmatch(r"(-?\d+(?:\.\d+)?)\s*" + unit, values.get(key, ""))
        if match:
            number = float(match[1])
            if low <= number <= high:
                return number
        return None

    result = {
        "airF": read("TEMP_AIR_TEMPERATURE", r"°\s*F", -80, 140),
        "pavementF": read("PAVEMENT_SURFACE_TEMPERATURE", r"°\s*F", -85, 185),
        "dewPointF": read("TEMP_DEW_POINT", r"°\s*F", -100, 140),
        "wetBulbF": read("TEMP_WET_BULB_TEMPERATURE", r"°\s*F", -100, 140),
        "highF": read("TEMP_MAXIMUM_TEMPERATURE", r"°\s*F", -80, 140),
        "lowF": read("TEMP_MINIMUM_TEMPERATURE", r"°\s*F", -80, 140),
        "windMph": read("WIND_AVG_SPEED", "miles? per hour", 0, 180),
        "gustMph": read("WIND_MAX_SPEED", "miles? per hour", 0, 180),
        "windDirection": values.get("WIND_AVG_DIRECTION"),
        "gustDirection": values.get("WIND_MAX_DIRECTION"),
        "visibilityMiles": read("VIS_VISIBILITY", "miles?", 0, 80),
        "precipRateInchesPerHour": read("PRECIP_RATE", "inch(?:es)?/hour", 0, 25),
        "precipitationInches": read("PRECIP_PAST_HOUR", "inch(?:es)?", 0, 25),
        "precipSituation": values.get("PRECIP_SITUATION"),
        "surface": values.get("PAVEMENT_SURFACE_STATUS"),
    }
    for hours in (3, 6, 12, 24):
        result[f"precip{hours}hInches"] = read(f"PRECIP_PAST_{hours}_HOURS", "inch(?:es)?", 0, 100)
    return result


def stations(body: bytes, now: int) -> list[dict]:
    result = {}
    for feature, p in _features(body):
        route = _route(p.get("routeId") or p.get("route"))
        mm = p.get("linearReference")
        if not route or p.get("localRoad") is True or not _in_range(mm, *BOUNDS[route]):
            continue
        if p.get("route") and route != _route(p["route"]):
            continue
        station = _id(p.get("stationIdentifier"))
        updated = _updated(p.get("dataUpdated"), now)
        if not station or updated is None:
            continue
        geometry = feature.get("geometry")
        if not isinstance(geometry, dict) or geometry.get("type") != "Point":
            continue
        point = geometry.get("coordinates")
        if not isinstance(point, list) or len(point) < 2:
            continue
        lon, lat = point[:2]
        if not _in_range(lon, -110, -102) or not _in_range(lat, 37, 41):
            continue
        if not isinstance(p.get("rwisData"), list):
            raise ValueError("Invalid CDOT station fields")
        readings = _measurements(p["rwisData"])
        if not any(value is not None for value in readings.values()):
            continue
        key = (route, station)
        if key not in result or result[key]["updated"] < updated:
            # CDOT's FREEZING status can coexist with above-freezing pavement.
            result[key] = dict(route=route, id=station, mm=mm, latitude=lat, longitude=lon,
                               updated=updated, stationStatus=_text(p.get("status"), 40), **readings)
    if not result:
        raise ValueError("No usable stations on the tracked corridors")
    return list(result.values())


def pavement(body: bytes, now: int) -> list[dict]:
    result = {}
    for _, p in _features(body):
        event = p.get("eventReport")
        if not isinstance(event, dict) or not isinstance(event.get("location"), dict):
            raise ValueError("Invalid CDOT winter road report")
        location = event["location"]
        route = _route(location.get("routeDesignator"))
        if not route or route != _route(p.get("route")):
            continue
        if p.get("active") is not True or event.get("active") is False or p.get("eventDelayed"):
            continue
        agency = event.get("agencyAttribution")
        if not isinstance(agency, dict) or agency.get("agencyName") != "Colorado Department of Transportation":
            continue
        first, last = location.get("primaryPoint"), location.get("secondaryPoint")
        if not isinstance(first, dict) or not isinstance(last, dict):
            continue
        a, b = first.get("linearReference"), last.get("linearReference")
        if not _in_range(a, 0, 1000) or not _in_range(b, 0, 1000):
            continue
        low, high = BOUNDS[route]
        start, end = max(low, min(a, b)), min(high, max(a, b))
        if start >= end:
            continue
        identifier = _id(p.get("id") or event.get("id"))
        updated = _updated(p.get("updated"), now)
        description = event.get("eventDescription")
        if not identifier or updated is None or not isinstance(description, dict):
            continue
        text = _text(description.get("tellMeText"), 700)
        direction = _text(location.get("linkDirection"), 32) or "UNKNOWN"
        key = (route, identifier)
        if text and (key not in result or result[key]["updated"] < updated):
            result[key] = dict(route=route, id=identifier, start=start, end=end,
                               updated=updated, direction=direction, text=text)
    return list(result.values())
