# Private Winter Watch checkpoints

`winter_watch_history` is a 30-day live replay window. Keep longer records
separately, before they expire. The optional checkpoint reads only retained
V31 rows from the local `traffic-db` container, never from CDOT. It neither
changes PostgreSQL retention nor restarts an application. There is no public
endpoint or automatic deletion. Keep location history and opaque IDs private:
do not put the database or restored files in Git, web roots or shared folders.
Review retention and provider permissions before activation. This is a second
local copy, **not** an off-site backup.

## Storage and recovery

First capture reads the retained window. Each subsequent capture checks the
last row against PostgreSQL, then appends only newer snapshots. Interrupted
reads roll back the entire SQLite transaction. Each compressed JSON snapshot
has a SHA-256 digest over the previous digest bytes followed by the canonical
JSON. A successful empty array, a missing check and a repeated vehicle fix
remain different. No receipt times, positions or vehicle movements are
inferred. A failed history write cannot be recovered from these rows.

Run the local unit tests with `python3 -B -m unittest discover -s operations/winter-history`.
On a **disposable copy**, verify integrity and restore to a previously unused
path under a private directory. To obtain a consistent copy, stop the
checkpoint timer and wait for the oneshot to finish, or use the SQLite
backup API. Don't copy a live SQLite file with a transaction in progress.

```sh
python3 -B operations/winter-history/checkpoint.py --database /private/drill/plows.sqlite3 verify
python3 -B operations/winter-history/checkpoint.py --database /private/drill/plows.sqlite3 restore /private/drill/plows.json --sha256 'TRUSTED_CHAIN_DIGEST'
```

Replace the placeholder with the last **capture** digest for that copy from
a trusted journal or separate record. A newly computed digest alone cannot
detect a truncated tail. Check counts, digest and receipt bounds. The restore
publishes a mode-0600 chronological JSON array (`completedAt`, `latestSourceAt`,
`reports`) only after successful verification. It cannot write to PostgreSQL
or replace any existing destination. Treat missing frames as unavailable, not
as zero plows. Use pseudonyms specific to a single event for private replays.
