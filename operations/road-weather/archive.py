"""Compact private weather history. UTC seconds; no provider payloads or credentials."""
import json
import sqlite3
import zlib

INTERVAL = {"stations": 600, "pavement": 900, "iowa": 3600}
DAY = 86400


def connect(path):
    db = sqlite3.connect(path, timeout=5)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS checks (
            seq INTEGER PRIMARY KEY, feed TEXT NOT NULL, started INTEGER NOT NULL,
            received INTEGER, result TEXT NOT NULL DEFAULT 'interrupted',
            rows_seen INTEGER, members BLOB
        );
        CREATE INDEX IF NOT EXISTS check_time ON checks(feed, started);
        CREATE TABLE IF NOT EXISTS readings (
            seq INTEGER PRIMARY KEY, feed TEXT NOT NULL, route TEXT NOT NULL,
            site TEXT NOT NULL, updated INTEGER NOT NULL,
            received INTEGER NOT NULL, payload BLOB NOT NULL
        );
        CREATE INDEX IF NOT EXISTS reading_time ON readings(feed, updated);
        CREATE TABLE IF NOT EXISTS paused (
            provider TEXT PRIMARY KEY, reason TEXT NOT NULL
        );
    """)
    return db


def provider(feed):
    return "iowa" if feed == "iowa" else "cdot"


def reserve(db, feed, now):
    """Charge before sending, including failures. A second process cannot race the check."""
    with db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM paused WHERE provider=?", (provider(feed),)).fetchone():
            return None
        count, last = db.execute(
            "SELECT count(*),max(started) FROM checks WHERE feed=? AND started>?",
            (feed, now - DAY)).fetchone()
        interval = INTERVAL[feed]
        if count >= DAY // interval or (last is not None and now - last < interval):
            return None
        return db.execute("INSERT INTO checks(feed, started) VALUES(?, ?)", (feed, now)).lastrowid


def fail(db, seq, received, reason, pause=False):
    with db:
        db.execute("UPDATE checks SET received=?, result=? WHERE seq=?", (received, reason, seq))
        if pause:
            feed, = db.execute("SELECT feed FROM checks WHERE seq=?", (seq,)).fetchone()
            db.execute("INSERT OR REPLACE INTO paused VALUES(?,?)", (provider(feed), reason))


def pack(obj):
    return zlib.compress(json.dumps(obj, separators=(",", ":"), sort_keys=True,
                                    allow_nan=False).encode())


def finish(db, seq, received, rows):
    """Keep first receipts and corrections. Record which segments were still present."""
    with db:
        db.execute("BEGIN IMMEDIATE")
        feed, = db.execute("SELECT feed FROM checks WHERE seq=?", (seq,)).fetchone()
        members = []
        for row in rows:
            key = (feed, row["updated"], row["route"], row["id"])
            data = pack(row)
            old = db.execute("""
                SELECT seq,payload FROM readings
                WHERE feed=? AND updated=? AND route=? AND site=? ORDER BY seq DESC LIMIT 1
            """, key).fetchone()
            if old and old[1] == data:
                members.append(old[0])
            else:
                members.append(db.execute("""
                    INSERT INTO readings(feed,updated,route,site,received,payload)
                    VALUES(?,?,?,?,?,?)
                """, (*key, received, data)).lastrowid)
        # Iowa supplies a rolling archive, not a current set of active reports.
        db.execute("UPDATE checks SET result='ok',received=?,rows_seen=?,members=? WHERE seq=?",
                   (received, len(rows), None if feed == "iowa" else pack(members), seq))


def readings(db, feed, since, known_by):
    rows = db.execute("""
        SELECT received,payload FROM readings WHERE feed=? AND updated>=?
        AND updated<=? AND received<=? ORDER BY updated,seq
    """, (feed, since, known_by, known_by))
    return [dict(json.loads(zlib.decompress(data)), received=received) for received, data in rows]


def snapshot(db, feed, known_by):
    """Never substitute the preceding success for a failed check or a valid empty set."""
    if feed not in ("stations", "pavement"):
        raise ValueError("Expected a CDOT feed")
    check = db.execute("""
        SELECT received,result,members FROM checks WHERE feed=? AND coalesce(received,started)<=?
        ORDER BY started DESC LIMIT 1
    """, (feed, known_by)).fetchone()
    if not check:
        return None
    received, result, members = check
    rows = None
    if members is not None:
        ids = json.loads(zlib.decompress(members))
        rows = [json.loads(zlib.decompress(db.execute(
            "SELECT payload FROM readings WHERE seq=?", (key,)).fetchone()[0])) for key in ids]
    return dict(received=received, result=result, rows=rows)
