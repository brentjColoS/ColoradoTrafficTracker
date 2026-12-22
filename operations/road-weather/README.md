# Private corridor weather archive

Collect only I-25 MM 208–271 and I-70 MM 206–274. No dashboard, application
database, API key, or Docker access is required. Use Python 3.12 on one host.
This is for private analysis. Verify rights, retention and attribution
before using the archive in a public product.

| Source | Minimum spacing | Rolling 24 h cap |
| --- | ---: | ---: |
| [CDOT stations](https://api-511x-co.carsprogram.org/rwis/map-features) | 10 min | 144 |
| [CDOT winter driving](https://api-511x-co.carsprogram.org/events/map-features?eventClassifications=winterDriving) | 15 min | 96 |
| [Iowa State CO_RWIS](https://mesonet.agron.iastate.edu/cgi-bin/request/rwis.py) | 60 min | 24 |

These are local ceilings for this collector, not published allowances.
Each request serves both corridors. The CDOT map feeds do not use the
subscription or plow budget. No retries, redirects or per-site fetches.
A minute timer checks durable deadlines. Attempts count before network I/O,
even on timeout, process death or restart. A 401, 403, 429 or 503 with
Retry-After pauses the provider, including both CDOT feeds for a CDOT
refusal. Check the response and provider policy before lifting a pause.
Other failures wait for the normal interval. Below 10 GiB free the job stops
writing; check disk usage rather than deleting history.

## Reading the archive

Run `python3 -B operations/road-weather/collect.py PATH --report` for a
read-only summary. Checks show UTC epoch seconds (start, receipt), result
and number of records, not necessarily fresh or new. No network access.
A failed check, no matching segments and an unchanged result are different.
Use `archive.snapshot(db, feed, known_by)` for a recorded CDOT set at a
receipt cutoff. Use `archive.readings(db, feed, since, known_by)` for
source history, including corrections. Original statewide payloads are
discarded. Repeated rows refer to compressed history.

- Station `updated` is CDOT's dataUpdated, not necessarily observation time.
  A station status, surface temperature and road condition mean different
  things. No filling missing fields or inferring ice. Compare update and
  receipt times before interpreting stale observations.
- Pavement reports retain CDOT text, direction and clipped mileposts. No
  report does not mean dry or open. A report's disappearance is not an
  exact end timestamp.
- Iowa's hourly request overlaps 24 hours at six sites to recover late
  readings. Its `updated` is observation time. Never backdate its receipt
  or silently replace CDOT. The report compares only unambiguous same-road
  sites within 100 m with an Iowa observation 0–120 seconds before the
  CDOT update. Differences are CDOT minus Iowa, in °F. These may be two
  deliveries from the same sensor, not independent measurements.

## Opt-in operation

From reviewed main in `/opt/colorado-traffic-tracker`, run
`python3 -B -m unittest discover -s operations/road-weather`. Install the
weather service and timer from `deploy/systemd` under `/etc/systemd/system`,
verify with `systemd-analyze verify`, then `systemctl daemon-reload`.
Use the service identity and private state directory for setup:

```sh
systemd-run --wait --pipe --collect -p DynamicUser=yes -p User=ctt-road-weather \
  -p StateDirectory=ctt-road-weather -p StateDirectoryMode=0700 -p UMask=0077 \
  /usr/bin/python3 -B /opt/colorado-traffic-tracker/operations/road-weather/collect.py \
  /var/lib/ctt-road-weather/archive.sqlite3 --initialize
systemctl enable --now colorado-traffic-tracker-weather.timer
```

Use **initialize only on a first-ever installation**. For a handoff, stop
the previous writer, make a consistent SQLite backup with the SQLite backup
API, and restore it under that identity **instead of initializing**. Preserve
checks and pauses. Verify integrity, permissions, counts and last request
times before starting. If request history is incomplete, reconcile pauses
and wait at least 24 hours since the last possible attempt.

Inspect `journalctl -u colorado-traffic-tracker-weather.service`, the timer,
and the read-only summary after scheduled requests. An idle success is not
a fresh observation. If paused, stop the timer, check authorization and
provider limits, then clear **only** the approved provider's row in
`paused` under the service identity. Leave `checks` intact.

Rollback: disable and stop the timer, let any running check finish and keep
the archive. No application restart or migration. This standalone SQLite
file is not in PostgreSQL dumps. Use the separate [incremental weather
export and Windows restore drill](../../docs/windows-offsite-backups.md#weather-archive).
Keep every part private. No automatic pruning.
