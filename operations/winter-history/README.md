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

## Unattended operation (opt-in, separate rollout)

1. Confirm the V31 collector writes every five minutes, both weather jobs
   are current and a recent backup has passed a restore drill. Check there
   is over 10 GiB free. The first archive row can only be as old as the
   oldest retained plow history. Do not grant the sidecar access.
2. From reviewed main in `/opt/colorado-traffic-tracker`, **first install
   only**, as root, create `/var/lib/ctt-winter-history` with mode 0700.
   Run `python3 -B operations/winter-history/checkpoint.py initialize` once.
   Never initialize over a missing checkpoint; investigate lost files or
   mounts and restore the verified copy instead.
3. Run `python3 -B operations/winter-history/checkpoint.py capture`.
   Compare the first count and last completion with PostgreSQL history.
   Repeat for idempotence (only newer checks should be added). Verify and
   restore a copy as above. Save the digest independently of the copy.
4. Install the matching `colorado-traffic-tracker-winter-history.service`
   and `.timer` from `deploy/systemd` to `/etc/systemd/system`. Check them
   with `systemd-analyze verify`, run `systemctl daemon-reload`, then
   `systemctl enable --now colorado-traffic-tracker-winter-history.timer`.
   Check two runs in the journal for new counts and SHA-256 chain values.
   Only local Docker access is needed; no ports, network or provider keys.
5. Run `python3 -B operations/winter-history/health.py` manually. Once green,
   opt in to the existing twice-daily [health report](../../docs/healthchecks-io-monitoring.md)
   with `REQUIRE_WINTER_HISTORY=true` in the private Healthchecks environment.
   This independent check can detect a stopped checkpoint timer. It does
   not verify off-site delivery.

The timer runs every ten minutes, including catch-up after a missed
activation. The service checks health **after** capture so weather failures
cannot prevent preserving plows. A failed capture itself fails the unit.
The separate read-only check compares the latest live snapshot with history
after a 30-second commit allowance, flags the latest failed attempt, rejects
completed checks older than 15 minutes, and reports gaps over 450 seconds
in the preceding 12 hours. A recovered gap is informational: it does not
prove whether a fetch, publisher or history write failed. Review the ingest
journal before attributing it.

It flags a saved archive older than 30 minutes, paused weather providers,
no successful feed check in two intervals plus five minutes, or a weather
export older than 30 hours or with a broken latest part. Check the relevant
service journals. Do not retry providers or reset quotas. Successful checks
do not guarantee fresh sensor observations. A complete integrity verification
is separate from these freshness checks.

If an anchor no longer matches, retain the archive and examine a backup of
the missing interval. Resolve history before retrying. Do not shorten the
archive or bridge missing frames. For rollback remove the opt-in health flag,
stop and disable the timer, let any running job finish, and keep the files.
There is no database migration or application restart.
