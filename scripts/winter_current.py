"""Project only the current CDOT checks for the optional Winter Watch reader."""
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import time

DATABASE = Path("/var/lib/ctt-road-weather/archive.sqlite3")
OUTPUT = Path("/run/ctt-winter/current.json")
DIRECTIONS = {
    "NOT_DIRECTIONAL": "shared", "BOTH": "shared", "BOTH_DIRECTIONS": "shared",
    "EASTBOUND": "EASTBOUND", "WESTBOUND": "WESTBOUND",
    "NORTHBOUND": "NORTHBOUND", "SOUTHBOUND": "SOUTHBOUND",
}


def station(row):
    return dict(code=row["route"], marker=row["mm"],
                coordinates=[row["longitude"], row["latitude"]],
                updated=row["updated"], temperature=row.get("pavementF"),
                gust=row.get("gustMph"), airF=row.get("airF"), windMph=row.get("windMph"),
                visibilityMiles=row.get("visibilityMiles"), surface=row.get("surface"))


def road(row):
    return dict(code=row["route"], start=row["start"], end=row["end"],
                updated=row["updated"], direction=DIRECTIONS[row["direction"]], label=row["text"])


def current(snapshot, db, now):
    result = {"stationsCheckedAt": None, "stations": [], "pavementCheckedAt": None, "surface": []}
    for feed, key, limit in (("stations", "stations", 1500), ("pavement", "surface", 1800)):
        check = snapshot(db, feed, now)
        if not check or check["result"] != "ok" or check["received"] is None:
            continue
        if not now - limit < check["received"] <= now:
            continue
        rows = check["rows"]
        if feed == "stations":
            values = [station(r) for r in rows if now - 1800 < r["updated"] <= check["received"]]
        else:
            # Unknown direction must never be promoted to a shared condition.
            if any(r["direction"] not in DIRECTIONS for r in rows):
                continue
            values = [road(r) for r in rows]
        result[feed + "CheckedAt"] = check["received"]
        result[key] = values
    return result


def publish(data, path):
    payload = json.dumps(data, allow_nan=False, separators=(",", ":")).encode()
    if len(payload) > 128 * 1024:
        raise ValueError("Weather projection too large; check current corridor membership")
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
        tmp = Path(output.name)
        try:
            output.write(payload)
            output.flush()
            os.fsync(output.fileno())
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)


def main():
    # Read the deployed collector's exact schema and membership rules. No network client.
    sys.path.insert(0, "/opt/colorado-traffic-tracker/operations/road-weather")
    from archive import snapshot

    db = sqlite3.connect(DATABASE.as_uri() + "?mode=ro", uri=True)
    try:
        db.execute("BEGIN")
        data = current(snapshot, db, int(time.time()))
    finally:
        db.close()
    publish(data, OUTPUT)


if __name__ == "__main__":
    main()
