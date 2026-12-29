"""Read-only winter archive checks. Output is restricted to operational summaries."""

from contextlib import closing
from datetime import UTC, datetime
import hashlib
from pathlib import Path
import re
import sqlite3
import time

import checkpoint


WEATHER = Path("/var/lib/ctt-road-weather/archive.sqlite3")
EXPORT = Path("/var/backups/colorado-traffic-tracker/database/weather")
INTERVALS = {"stations": 600, "pavement": 900, "iowa": 3600}

STATUS = """
    with recent as (
        select completed_at - lag(completed_at) over (order by completed_at) as gap
        from winter_watch_history where completed_at >= now() - interval '12 hours'
    )
    select json_build_object(
        'live', extract(epoch from s.completed_at),
        'failure', s.failure is not null,
        'last', extract(epoch from (select max(completed_at) from winter_watch_history)),
        'same', h.reports = s.reports and h.latest_source_at is not distinct from s.latest_source_at,
        'gaps', (select count(*) from recent where gap > interval '450 seconds')
    )
    from winter_watch_snapshot s
    left join winter_watch_history h on h.completed_at = s.completed_at
"""


def stale(now, at, seconds):
    return at is None or not -60 <= now - at <= seconds


def plows(now):
    row, = checkpoint.query(STATUS)
    if stale(now, row["live"], 900):
        yield "PLOW_STALE: no current completed check; inspect collector and lease"
    elif row["failure"]:
        yield "PLOW_FETCH: latest attempt unsuccessful; inspect ingest logs, wait for normal poll"
    if stale(now, row["last"], 900) or (not row["same"] and now - (row["live"] or 0) > 30):
        yield "PLOW_HISTORY: delayed or inconsistent write; check V31, locks and ingest logs"
    if row["gaps"]:
        print(f"Plow history: {row['gaps']} intervals over 450s in 12h; check fetch and history logs")


def saved(now):
    with closing(checkpoint.open_private(checkpoint.DATABASE)) as db:
        latest, = db.execute("select max(completed) from frames").fetchone()
    stamp = datetime.strptime(latest, checkpoint.STAMP).replace(tzinfo=UTC).timestamp() if latest else None
    if stale(now, stamp, 1800):
        yield "PLOW_CHECKPOINT: archive over 30 minutes behind; check timer, space and source continuity"


def weather(now):
    with closing(sqlite3.connect(WEATHER.as_uri() + "?mode=ro", uri=True, timeout=2)) as db:
        db.execute("begin")
        if db.execute("select 1 from paused limit 1").fetchone():
            yield "WEATHER_PAUSED: inspect provider policy and archive pauses before resuming"
        for feed, interval in INTERVALS.items():
            latest = db.execute(
                "select received from checks where feed=? and result='ok' order by started desc limit 1",
                (feed,)).fetchone()
            if not latest or stale(now, latest[0], interval * 2 + 300):
                yield f"WEATHER_STALE: check {feed} collection, disk and timer"


def weather_export(now):
    # Do not use file mtime: copying a stale export does not make it current.
    line = (EXPORT / "index.sha256").read_text(encoding="ascii").splitlines()[-1]
    match = re.fullmatch(r"([0-9a-f]{64})  (weather-[0-9]{8}-([0-9]{8}T[0-9]{6}Z)\.json\.gz)", line)
    if not match:
        raise ValueError("Invalid index")
    stamp = datetime.strptime(match[3], "%Y%m%dT%H%M%SZ").replace(tzinfo=UTC).timestamp()
    part = EXPORT / match[2]
    if stale(now, stamp, 30 * 3600):
        yield "WEATHER_EXPORT: last export over 30 hours old; check backup timer"
    if part.is_symlink() or hashlib.sha256(part.read_bytes()).hexdigest() != match[1]:
        yield "WEATHER_EXPORT: latest checksum mismatch; verify weather backups"


def main():
    failures = []
    now = time.time()
    for check in (plows, saved, weather, weather_export):
        try:
            failures.extend(check(now))
        except Exception:
            # Don't expose private paths, SQL or station data to external monitoring.
            failures.append(f"WINTER_READ: cannot verify {check.__name__}; check source, permissions and logs")
    for failure in failures:
        print(failure)
    if failures:
        return 1
    print("Winter checks: live plows, history, checkpoint, weather collection and local export current")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
