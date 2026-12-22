"""Incremental private weather exports, separate from PostgreSQL snapshots."""
import argparse
from contextlib import closing, contextmanager
from datetime import datetime, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import tempfile
import zlib

import archive

INDEX = "index.sha256"
ENTRY = re.compile(r"([0-9a-f]{64})  (weather-(\d{8})-(\d{8}T\d{6}Z)\.json\.gz)\n")
COLUMNS = {
    "readings": "seq,feed,route,site,updated,received,payload",
    "checks": "seq,feed,started,received,result,rows_seen,members",
}
STAMP = "%Y%m%dT%H%M%SZ"


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def parts(directory, index):
    if not index:
        raise ValueError("Empty weather index")
    for n, line in enumerate(index.decode("ascii").splitlines(keepends=True), 1):
        match = ENTRY.fullmatch(line)
        if not match or int(match[3]) != n:
            raise ValueError(f"Bad weather index entry {n}")
        datetime.strptime(match[4], STAMP)
        path = directory / match[2]
        if path.is_symlink() or digest(path) != match[1]:
            raise ValueError(f"Weather checksum mismatch: {path.name}")
        yield path, match[1]


def encode(obj):
    return (json.dumps(obj, separators=(",", ":"), allow_nan=False) + "\n").encode()


def unpack(row):
    *values, blob = row
    return [*values, None if blob is None else json.loads(zlib.decompress(blob))]


def validate_members(check, reading_count):
    _, feed, _, _, result, rows_seen, members = check
    if feed == "iowa" or result != "ok":
        if members is not None:
            raise ValueError("Unexpected weather membership")
        return
    if (not isinstance(members, list) or len(members) != rows_seen or
            any(type(key) is not int or not 1 <= key <= reading_count for key in members)):
        raise ValueError("Invalid weather membership")


def anchor(db, table, seq):
    if not seq:
        return None
    record = db.execute(f"SELECT {COLUMNS[table]} FROM {table} WHERE seq=?", (seq,)).fetchone()
    if not record:
        raise ValueError(f"Source is missing {table} row {seq}; check recovery history")
    return hashlib.sha256(encode(unpack(record))).hexdigest()


@contextmanager
def source_view(source):
    # A committed request reservation can still be awaiting its response.
    # Pin a read transaction between collector cycles, never midway through one.
    import fcntl
    with source.with_suffix(".lock").open("rb") as lock:
        fcntl.flock(lock, fcntl.LOCK_SH)
        with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            db.execute("BEGIN")
            yield db


def delta(db, prior):
    limits = {}
    marks = {}
    changes = {}
    for table, fields in COLUMNS.items():
        last = prior.get("limits", {}).get(table, 0)
        if last and anchor(db, table, last) != prior["anchors"][table]:
            raise ValueError(f"History mismatch at {table} checkpoint {last}")
        end = db.execute(f"SELECT max(seq) FROM {table}").fetchone()[0] or 0
        limits[table] = end
        marks[table] = anchor(db, table, end)
        # Only new rows; compress after releasing the collector lock.
        changes[table] = db.execute(
            f"SELECT {fields} FROM {table} WHERE seq>? ORDER BY seq", (last,)).fetchall()
        if len(changes[table]) != end - last:
            raise ValueError(f"Gap in {table} history")
    pauses = [list(row) for row in db.execute("SELECT provider,reason FROM paused ORDER BY provider")]
    return {"limits": limits, "anchors": marks, "paused": pauses}, changes


def publish(path, content, group):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        temp = Path(out.name)
        try:
            content(out)
            out.flush()
            if group:
                shutil.chown(temp, group=group)
                temp.chmod(0o640)
            os.fsync(out.fileno())
            if path.name == INDEX:
                os.replace(temp, path)
            else:
                os.link(temp, path)
        finally:
            temp.unlink(missing_ok=True)
    directory = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)
    return digest(path)


def export(source, directory, group=None):
    import fcntl
    if directory.is_symlink():
        raise ValueError("Unexpected symlink in export directory")
    directory.mkdir(mode=0o700, exist_ok=True)
    if group:
        shutil.chown(directory, group=group)
        directory.chmod(0o750)
    with (directory / ".export.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return append_part(source, directory, group)


def append_part(source, directory, group):
    manifest = directory / INDEX
    if manifest.is_symlink():
        raise ValueError("Unexpected symlink in weather index")
    index = manifest.read_bytes() if manifest.exists() else b""
    previous = None
    prior = {}
    number = 1
    if index:
        chain = list(parts(directory, index))
        if set(directory.glob("weather-*.json.gz")) != {path for path, _ in chain}:
            raise ValueError("Unindexed weather part; check for an interrupted export")
        last, previous = chain[-1]
        with gzip.open(last, "rb") as file:
            prior = json.loads(file.readline())
        if prior["version"] != 1 or prior["name"] != last.name:
            raise ValueError("Unexpected weather archive format")
        number += len(chain)
    elif manifest.exists() or any(directory.glob("weather-*.json.gz")):
        raise ValueError("Missing or empty index; recover it before exporting")
    with source_view(source) as db:
        state, changes = delta(db, prior)
    if not any(changes.values()) and state["paused"] == prior.get("paused"):
        return digest(manifest)
    if not state["limits"]["checks"]:
        raise ValueError("No weather checks to back up")
    stamp = datetime.now(timezone.utc).strftime(STAMP)
    name = f"weather-{number:08d}-{stamp}.json.gz"
    header = dict(state, version=1, name=name, previous=previous)

    def write(output):
        with gzip.GzipFile(filename="", fileobj=output, mode="wb", compresslevel=6, mtime=0) as data:
            data.write(encode(header))
            for table in COLUMNS:
                for row in changes[table]:
                    values = unpack(row)
                    if table == "checks":
                        validate_members(values, state["limits"]["readings"])
                    data.write(encode(values))

    sha = publish(directory / name, write, group)
    new_index = index + f"{sha}  {name}\n".encode("ascii")
    return publish(manifest, lambda out: out.write(new_index), group)


def replay_part(db, path, previous, counts):
    with gzip.open(path, "rb") as file:
        header = json.loads(file.readline())
        if header["version"] != 1 or header["name"] != path.name or header["previous"] != previous:
            raise ValueError(f"Broken weather chain at {path.name}")
        for table, fields in COLUMNS.items():
            end = header["limits"][table]
            if end < counts[table]:
                raise ValueError("Weather history moved backwards")
            for seq in range(counts[table] + 1, end + 1):
                values = json.loads(file.readline())
                if len(values) != 7 or values[0] != seq:
                    raise ValueError(f"Invalid {table} sequence in {path.name}")
                payload = values[-1]
                if table == "checks":
                    validate_members(values, counts["readings"])
                values[-1] = None if payload is None else archive.pack(payload)
                db.execute(f"INSERT INTO {table}({fields}) VALUES(?,?,?,?,?,?,?)", values)
            counts[table] = end
            if anchor(db, table, end) != header["anchors"][table]:
                raise ValueError(f"Invalid {table} checkpoint")
        if file.read(1):
            raise ValueError("Unexpected data after weather part")
        db.execute("DELETE FROM paused")
        db.executemany("INSERT INTO paused(provider,reason) VALUES(?,?)", header["paused"])


def restore(directory, target, checksum=None):
    if target.exists() or target.is_symlink():
        raise FileExistsError(f"Refusing to replace {target}")
    index = (directory / INDEX).read_bytes()
    if checksum is None:
        sidecar = (directory / (INDEX + ".sha256")).read_text(encoding="utf-8").strip()
        checksum, name = sidecar.split()
        if name != INDEX:
            raise ValueError("Wrong weather index filename")
    if hashlib.sha256(index).hexdigest() != checksum:
        raise ValueError("Weather index checksum mismatch")
    counts = dict.fromkeys(COLUMNS, 0)
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        restored = Path(tmp) / "restore.sqlite3"
        with closing(archive.connect(restored)) as db:
            previous = None
            for path, sha in parts(directory, index):
                with db:
                    replay_part(db, path, previous, counts)
                previous = sha
            if not counts["checks"] or db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise ValueError("Invalid restored database")
        restored.chmod(0o600)
        os.link(restored, target)
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="operation", required=True)
    save = commands.add_parser("export")
    save.add_argument("database", type=Path)
    save.add_argument("directory", type=Path)
    save.add_argument("--group")
    recover = commands.add_parser("restore")
    recover.add_argument("directory", type=Path)
    recover.add_argument("destination", type=Path)
    recover.add_argument("--sha256", help="trusted index digest instead of the Windows sidecar")
    os.umask(0o077)
    args = parser.parse_args()
    if args.operation == "export":
        print("Weather index SHA-256:", export(args.database, args.directory, args.group))
    else:
        print("Restored weather:", restore(args.directory, args.destination, args.sha256))


if __name__ == "__main__":
    main()
