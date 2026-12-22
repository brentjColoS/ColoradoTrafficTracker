"""One bounded weather collection cycle, independent of dashboard traffic."""
import argparse
import fcntl
import http.client
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import time
from urllib.parse import urlsplit

import archive
import cdot
import iowa

BASE = "https://api-511x-co.carsprogram.org"
SOURCES = {
    "stations": (lambda _: BASE + "/rwis/map-features", cdot.stations),
    "pavement": (lambda _: BASE + "/events/map-features?eventClassifications=winterDriving", cdot.pavement),
    "iowa": (iowa.url, iowa.observations),
}
MAX_BYTES = 12_000_000
MIN_FREE = 10 * 1024**3


def fetch(url):
    parts = urlsplit(url)
    target = parts.path + ("?" + parts.query if parts.query else "")
    conn = http.client.HTTPSConnection(parts.hostname, timeout=18)
    try:
        conn.request("GET", target, headers={
            "User-Agent": "ColoradoTrafficTracker/1.0 (+https://coloradotraffictracker.net)",
            "Accept": "application/json, text/plain, text/csv",
        })
        response = conn.getresponse()
        if response.status == 503 and response.getheader("Retry-After"):
            return "503 Retry-After", None
        if response.status != 200:
            return response.status, None
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES or response.length:
            raise ValueError("Oversize or incomplete response")
        return 200, body
    finally:
        conn.close()


def collect(db, feed, request=fetch, clock=time.time):
    start = int(clock())
    seq = archive.reserve(db, feed, start)
    if seq is None:
        return True
    url, parse = SOURCES[feed]
    try:
        status, body = request(url(start))
        received = int(clock())
        if status != 200:
            reason = f"HTTP {status}"
            # Do not try a sibling CDOT feed after a provider refusal.
            archive.fail(db, seq, received, reason, pause=status in (401, 403, 429, "503 Retry-After"))
            print(feed, reason, "check provider status and pause state before resuming", file=sys.stderr)
            return False
        rows = parse(body, received)
    except (OSError, http.client.HTTPException, ValueError) as exc:
        reason = type(exc).__name__
        archive.fail(db, seq, int(clock()), reason)
        print(feed, reason, "check connectivity and response format; next normal interval only", file=sys.stderr)
        return False
    archive.finish(db, seq, received, rows)
    print(feed, "received", received, "records", len(rows))
    return True


def summary(db, now):
    def recent(feed):
        return archive.readings(db, feed, now - archive.DAY, now)

    stations, history = recent("stations"), recent("iowa")
    return {
        "checks": {feed: db.execute("""
            SELECT started,received,result,rows_seen FROM checks WHERE feed=?
            ORDER BY started DESC LIMIT 1
        """, (feed,)).fetchone() for feed in SOURCES},
        "paused": dict(db.execute("SELECT provider,reason FROM paused")),
        "requests24h": dict(db.execute("""
            SELECT feed,count(*) FROM checks WHERE started>? GROUP BY feed
        """, (now - archive.DAY,))),
        "stations24h": len(stations),
        "iowa24h": len(history),
        "comparisons24h": iowa.compare(stations, history),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--report", action="store_true", help="read local history only")
    mode.add_argument("--initialize", action="store_true", help="create an empty archive offline")
    args = parser.parse_args()
    os.umask(0o077)
    if args.report:
        db = sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)
        print(json.dumps(summary(db, int(time.time()))))
        return 0

    if shutil.disk_usage(args.database.parent).free < MIN_FREE:
        sys.exit("Less than 10 GiB free; review storage before collecting weather.")
    with args.database.with_suffix(".lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 0
        if args.initialize:
            args.database.touch(exist_ok=False)
            archive.connect(args.database).close()
            return 0
        # Never silently reset a missing archive's request budget.
        db = sqlite3.connect(args.database.resolve().as_uri() + "?mode=rw", uri=True)
        outcomes = [collect(db, feed) for feed in SOURCES]
        paused = dict(db.execute("SELECT provider,reason FROM paused"))
        if paused:
            print("Collection paused:", paused, "check provider allowance and runbook", file=sys.stderr)
        return int(bool(paused) or not all(outcomes))


if __name__ == "__main__":
    sys.exit(main())
