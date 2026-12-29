"""Private, append-only Winter Watch history. No live writes or provider calls."""

import argparse
from contextlib import closing
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import tempfile
import zlib


DATABASE = Path("/var/lib/ctt-winter-history/plows.sqlite3")
DATABASE_CONTAINER = "traffic-db"
STAMP = "%Y-%m-%dT%H:%M:%S.%fZ"
REPORT_FIELDS = {"id", "route", "direction", "longitude", "latitude", "speed", "bearing", "observedAt"}


class CheckpointError(ValueError):
    """A message safe for the journal."""


def query(sql):
    # Inherit only the database container's existing local psql defaults.
    args = ["docker", "exec", "-e", "PGOPTIONS=-c default_transaction_read_only=on "
            "-c timezone=UTC -c statement_timeout=20000 -c lock_timeout=500 "
            "-c max_parallel_workers_per_gather=0", DATABASE_CONTAINER, "sh", "-c",
            'exec psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"',
            "winter-history", sql]
    with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
        with proc.stdout:
            for line in proc.stdout:
                yield json.loads(line)
        if proc.wait(timeout=5):
            raise CheckpointError("Read failed; inspect the database, schema and permissions")


def since(anchor):
    lower = ""
    if anchor:
        datetime.strptime(anchor, STAMP)
        lower = f"where completed_at >= timestamptz '{anchor}'"
    return query(f"""
        select json_build_object('completedAt', to_char(completed_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                                 'latestSourceAt', latest_source_at, 'reports', reports)
          from winter_watch_history {lower} order by completed_at
    """)


def open_private(path, writable=False):
    if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o077:
        raise CheckpointError("Missing or non-private history; check the archive before proceeding")
    return sqlite3.connect(path.as_uri() + ("?mode=rw" if writable else "?mode=ro"), uri=True)


def initialize(path):
    # Never silently replace a lost or moved archive with the trailing 30 days.
    path.touch(mode=0o600, exist_ok=False)
    with closing(open_private(path, writable=True)) as db:
        db.execute("""create table frames (
            completed text primary key, payload blob not null, digest blob not null
        ) without rowid""")


def encode(frame):
    if set(frame) != {"completedAt", "latestSourceAt", "reports"} or not isinstance(frame["reports"], list):
        raise CheckpointError("Unexpected snapshot schema; inspect the collector version")
    datetime.strptime(frame["completedAt"], STAMP)
    for report in frame["reports"]:
        if (set(report) != REPORT_FIELDS or report["route"] not in ("I25", "I70")
                or not re.fullmatch("[0-9a-f]{32}", report["id"])):
            raise CheckpointError("Unexpected report shape; inspect the collector version")
    return json.dumps(frame, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def capture(path):
    if shutil.disk_usage(path.parent).free < 10 * 1024**3:
        raise CheckpointError("Below 10 GiB free; inspect storage before checkpointing")
    with closing(open_private(path, writable=True)) as db, db:
        db.execute("begin immediate")
        previous = db.execute("select * from frames order by completed desc limit 1").fetchone()
        last, digest = None, b""
        rows = iter(since(previous[0] if previous else None))
        if previous:
            last, payload, digest = previous
            anchor = next(rows, None)
            if not anchor or encode(anchor) != zlib.decompress(payload):
                raise CheckpointError("Source checkpoint missing or changed; reconcile with a verified backup")
        added = 0
        for frame in rows:
            data = encode(frame)
            stamp = frame["completedAt"]
            if last and stamp <= last:
                raise CheckpointError("Snapshot order changed; check source history")
            digest = hashlib.sha256(digest + data).digest()
            db.execute("insert into frames values (?,?,?)", (stamp, zlib.compress(data), digest))
            added += 1
            last = stamp
        if not last:
            raise CheckpointError("No source history; check plow collection and history recording")
        return added, last, digest.hex()


def verify(path, output=None):
    digest = b""
    count = 0
    with closing(open_private(path)) as db:
        db.execute("begin")
        if db.execute("pragma integrity_check").fetchall() != [("ok",)]:
            raise CheckpointError("SQLite integrity check failed; recover from a verified copy")
        for stamp, payload, expected in db.execute("select * from frames order by completed"):
            data = zlib.decompress(payload)
            digest = hashlib.sha256(digest + data).digest()
            frame = json.loads(data)
            if digest != expected or stamp != frame["completedAt"] or encode(frame) != data:
                raise CheckpointError("Invalid frame or digest; recover from a verified copy")
            if output:
                output.write((b",\n" if count else b"[\n") + data)
            count += 1
    if not count:
        raise CheckpointError("Empty archive; check the first capture")
    if output:
        output.write(b"\n]\n")
    return count, digest.hex()


def restore(path, destination, checksum):
    if destination.exists() or destination.is_symlink():
        raise CheckpointError("Refusing to overwrite the destination")
    with tempfile.NamedTemporaryFile(dir=destination.parent) as temp:
        count, digest = verify(path, temp)
        if digest != checksum:
            raise CheckpointError("Wrong checkpoint digest; check the archive version and restore input")
        temp.flush()
        os.fsync(temp.fileno())
        os.link(temp.name, destination)
    return count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=DATABASE)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("initialize")
    commands.add_parser("capture")
    commands.add_parser("verify")
    recover = commands.add_parser("restore")
    recover.add_argument("destination", type=Path)
    recover.add_argument("--sha256", required=True)
    args = parser.parse_args()
    os.umask(0o077)
    path = args.database.absolute()
    if args.command == "initialize":
        initialize(path)
    elif args.command == "capture":
        added, end, checksum = capture(path)
        print(f"Archived {added} additional snapshots through {end}; SHA-256 chain {checksum}")
    elif args.command == "verify":
        count, checksum = verify(path)
        print(f"Verified {count} snapshots; SHA-256 chain {checksum}")
    else:
        print("Restored snapshots:", restore(path, args.destination, args.sha256))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, sqlite3.Error, subprocess.SubprocessError, zlib.error) as exc:
        # Never print a database error, SQL command or malformed private record.
        reason = str(exc) if isinstance(exc, CheckpointError) else ""
        raise SystemExit(reason or f"Winter checkpoint failed ({type(exc).__name__}); check source and private archive")
