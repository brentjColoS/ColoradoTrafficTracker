# Optional dashboard readers

Production uses the normal main Compose project and API on loopback port 8080.
The optional readers are separate Compose projects. They use the existing
production database/network but own no data volumes, ingestion or routes service.
Neither belongs in the production Compose invocation or a boot/update timer.

| Reader | Public UI | Loopback port | Compose project |
| --- | --- | --- | --- |
| Original | `/dashboard-old/` | 8084 | `coloradotraffictracker-old` |
| Development | `/dashboard-experimental/` | 8083 | `coloradotraffictracker-experimental` |

Both default to stopped. Restart policy is `no`: an explicitly started reader
does not return after reboot. Production heartbeat and rollback do not depend
on optional health. Keep these URLs out of public navigation and promotional
copy. The Caddy example marks optional responses noindex and returns 404 for an
unavailable optional upstream. An upstream's actual HTTP error remains visible;
primary upstream failures retain their error status.

## Preserved sources

The helper defaults to these committed sources:

- Original: `0bcedf303746ea28398143e1ba6cffe95e31563f`, remotely preserved as
  `checkpoint/dashboard-old-before-promotion-2026-10-10`.
- Development: `e47a291b64564cf4fac01a5df330ec301bfe44ba`, remotely preserved as
  `checkpoint/dashboard-experimental-before-promotion-2026-10-10`.

An ordinary clone has both tagged histories. For a shallow checkout, fetch the
two checkpoint tags before building. An explicit source ref may select a newer
committed development revision; uncommitted files are never used. The source
revision and reader variant are recorded as image labels and in the image tag.

Build creates a temporary Git archive context, not a copy of the populated host
checkout. For the original reader, `prepare-old-dashboard.py` changes only the
original HTML/script asset prefixes and API request prefix. Road-sign image bytes,
CSS, backend source and retained data remain unchanged. The resulting public API
prefix is `/dashboard-old-api/`; Caddy forwards it to `/dashboard-api/` internally.

The `sidecar1` tag suffix identifies the original adaptation recipe. Experimental
revisions containing `scripts/prepare-winter-watch-sidecar.cjs` use `sidecar2`.
The build runs this script from the selected Git archive using the repository's
Node version on the build machine. In the current recipe it adds a Winter Watch
shortcut to the archived dashboard and writes the live overview, two radar
replays and a plow replay under `/dashboard/winter-watch/`. Spring
forwards the directory URL when the index is packaged. The existing proxy
exposes `/dashboard-experimental/winter-watch/`. No fixture switch, runtime
Node process or change to the production dashboard is needed. Previous
revisions retain their original image names and behavior.

## Database access and private configuration

Keep the existing experimental reader credentials and `.env.experimental`.
Create a separate `traffic_dashboard_old_reader` login for the original reader.
Use interactive psql through the production database container; do not put its
password into SQL files or shell command arguments:

```sql
CREATE ROLE traffic_dashboard_old_reader LOGIN;
\password traffic_dashboard_old_reader
SELECT format('GRANT CONNECT ON DATABASE %I TO traffic_dashboard_old_reader', current_database()) \gexec
GRANT USAGE ON SCHEMA public TO traffic_dashboard_old_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO traffic_dashboard_old_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO traffic_dashboard_old_reader;
ALTER ROLE traffic_dashboard_old_reader SET default_transaction_read_only = on;
```

Inspect an existing same-named role instead of recreating or overwriting it.
Run the default-privilege grant as the migration owner. Verify that neither login
is a superuser, inherits a write-capable role, owns application objects, or has
non-SELECT application-table grants. New objects created by a different owner
need reader grants before an API uses them.

Copy `.env.old.example` to `.env.old`, populate the new reader password and a
separate API security key, and set mode 600. Confirm the existing external network
is `colorado-traffic-tracker_default`. Never use the database-owner credentials
for a reader. Both Compose files disable Flyway, mark the pool/root filesystem
read-only, limit resources and logs, and omit provider credentials.

The experimental reader caps Tomcat at 64 HTTP workers so the container's
128-task limit still leaves room for JVM and background threads. The default
API allowance remains 120 requests per minute per client; the private environment
file may override it without changing production. The worker cap does not raise
the database, memory, or CPU limits.

The experimental reader also prepares its initial current view before readiness
using its existing read-only connections. Startup does not start ingestion or
make provider requests. Failed preparation keeps the candidate unready so deployment
can roll back. Both settings are specific to the preview: use
`EXPERIMENT_HTTP_THREADS_MAX` to tune the worker cap or
`EXPERIMENT_STARTUP_PREPARATION_ENABLED=false` to keep startup cold.

The [live pilot](winter-watch-pilot.md) uses
`EXPERIMENT_WINTER_WATCH_LIVE_ENABLED=true` and
`EXPERIMENT_WINTER_WATCH_MAX_AGE_SECONDS=900`. The flag enables the snapshot
reader and [weather endpoints](winter-watch-conditions-replay.md). These read
stored CDOT data and cache public Iowa Environmental Mesonet (IEM) weather
on demand. Live weather requires outbound HTTPS to `mesonet.agron.iastate.edu`.
The reader does not require provider keys or a database writer.
The two replays use packaged road and radar records.

### Current weather handoff

Optional, experimental only. Before enabling, confirm display, retention
and attribution rights for the CDOT station and winter driving map feeds.
The subscription sign-off alone is not confirmation for these sources.
On December 21, 2026 (Mountain time) the project owner confirmed current
display on experimental with CDOT via COtrip attribution. This does not
authorize publishing the private archive or exposing historical records.
Without this opt-in the reader uses IEM stations, radar and stored incidents.

The existing private weather collector must already be running on the
host. Do not change its settings or mount its database. From the reviewed
experimental checkout, as root, install the projection and its file watcher:

```bash
install -D -m 0644 scripts/winter_current.py /usr/local/lib/ctt-winter/winter_current.py
install -m 0644 deploy/systemd/ctt-winter-current.{service,path} /etc/systemd/system/
systemctl daemon-reload
systemctl start ctt-winter-current.service
systemctl enable --now ctt-winter-current.path
```

The network-isolated service uses the deployed collector’s snapshot reader
to publish one root-only file in /run. It watches archive writes; it does
not schedule collections. Check its journal and compare the check times
and counts with the archive. Pass `EXPERIMENT_WINTER_SNAPSHOT=1` in the
shell environment for experimental config, preflight, start and verify.
The optional Compose overlay mounts only `/run/ctt-winter` read-only.
Verify current station sources, check times and report ranges through
`/dashboard-experimental-api/winter-watch/weather/observations`. No CDOT
request is necessary. If the file is missing or old the reader falls back.

To disconnect the handoff, start the reviewed reader without the switch,
verify the mount is absent, then disable the watcher with
`systemctl disable --now ctt-winter-current.path`. This does not stop or
alter collection, history, or backups.

After a reboot, `/run` starts empty. Before manually starting the
experimental dashboard, check that the watcher is active and run
`systemctl start ctt-winter-current.service` to refresh the file if needed.

## Build and lifecycle

Building the preserved revisions requires no private environment file and does
not start a container:

```bash
./scripts/dashboard-sidecar.sh old build
./scripts/dashboard-sidecar.sh experimental build
```

Validate host-local configuration without rendering secrets, then start only
the selected reader:

```bash
./scripts/dashboard-sidecar.sh old config .env.old
./scripts/dashboard-sidecar.sh old start .env.old
./scripts/dashboard-sidecar.sh old status .env.old
./scripts/dashboard-sidecar.sh old verify .env.old
./scripts/dashboard-sidecar.sh old stop .env.old
```

Replace `old` with `experimental` and `.env.old` with `.env.experimental` for the
other reader. Start refuses a missing or mismatched image. If activation fails,
it restores the previously running image, or removes the new reader to restore
its stopped state. A failed operation returns failure even after rollback.
Stop removes only that Compose project's containers and retains all images/data.

Run `preflight` with the same environment file and full source SHA before a
release. It checks the selected image, configuration and actual execution of
required Docker/curl tools without starting or stopping anything. A readable or
executable-looking file can still be blocked by a `noexec` mount; this check
executes each tool's harmless version command instead of trusting file mode.

For the experimental sidecar, preflight also checks that Python can run the
packaged-asset verifier, audits the candidate image, and verifies the currently
running reader as a rollback baseline. If the baseline fails, preflight leaves
the running sidecar alone. After startup or rollback, verification compares the
served pages and assets to the image actually in use. The archived `old` reader
retains its existing readiness checks.

Docker health is liveness, not application readiness. Verification gives only
the readiness endpoint a bounded retry budget (15 retries, one-second spacing,
30-second retry budget and three-second request limit). Other page/API failures
still fail immediately. An unavailable candidate cannot pass merely because its
container is running or live. No temporary curl wrapper is needed.

`start` is the sole automatic rollback owner. Callers must report its failure,
not wrap it in another automatic `start previous-SHA` recovery loop. The command
returns failure even when its one restoration succeeds; inspect that result
before making another activation attempt.

For a reviewed development release, use the helper from a separate checkout
of that experimental revision. The helper in the production checkout may use
an earlier build recipe. Keep the primary checkout on `main` and pass the
existing private environment file by absolute path. Use the same full source
SHA for build, preflight, and start.

```bash
./scripts/dashboard-sidecar.sh experimental build /opt/colorado-traffic-tracker/.env.experimental "$reviewed_sha"
./scripts/dashboard-sidecar.sh experimental preflight /opt/colorado-traffic-tracker/.env.experimental "$reviewed_sha"
./scripts/dashboard-sidecar.sh experimental start /opt/colorado-traffic-tracker/.env.experimental "$reviewed_sha"
```

Set `reviewed_sha` to the recorded full SHA of the reviewed candidate.
When there are no preview-only topics, reconcile the experimental branch to
accepted `main` through a PR and verify the trees differ only by the experimental
delivery marker. Keep deployment differences in this reader's configuration;
do not carry older application or CI code just to keep the reader separate.
To roll back deliberately, start the previous full SHA with its existing image.
Preserve/restore private configuration separately if it was changed. Do not prune
reader or primary rollback images as part of this lifecycle.

## Verification

Holiday mode starts on at `/dashboard-experimental/`. The tree button beside
the theme control switches between the standard appearance and the snow globe,
header lights, postcard trim, snow, and ice effects. The browser remembers the
visitor's choice and follows the existing motion setting. The effects render
entirely in the browser.

On the experimental dashboard, `?snow=0` skips falling flakes for that URL
without changing the other holiday effects or saving a preference. Use
`?snow=1` or omit the parameter to allow snow when holiday mode and the
shared motion setting permit it.

During map movement, the lighter foreground snowfall continues while the
heavier flurry, ice buildup, and light twinkles yield. The holiday release
does not change traffic collection or the dashboard's API request policy.

After activation, verify readiness, the public HTML/assets and the corresponding
public API prefix. Compare I25/I70 observation times and CDOT metadata with
primary; polls can finish between reads. Inspect resource use and actual reader
permissions. No provider diagnostics or ingestion startup is needed.

For a Winter Watch release, automatic activation checks that the packaged
directory serves the map geometry. Also verify the following through the public
experimental proxy:

1. Follow the shortcut with I‑70 selected. Verify the selection survives the
   return trip and check I‑25 separately.
2. Compare the page with `/dashboard-experimental-api/winter-watch/current`.
   Check the road timestamps separately. A stale or unavailable plow feed must
   not appear as a fresh count of zero.
3. Check the roadside readings and radar time. If either is unavailable, check
   its endpoint and reader logs before retrying. An IEM outage should leave
   stored CDOT reports usable. Do not trigger a CDOT poll.
4. Open both radar dates, scrub across a recorded change and return to live.
   Confirm archived frames load from `winter-watch/storm-radar/` and no
   current plows appear in the archive.
5. Open **Plow replay · Dec 21–22**. Verify movement, pause, seek and
   corridor selection. The replay must not fetch live readings.

Historical navigation reads retained observations, including archive-inclusive
datasets. It neither reconstructs missing coverage nor freezes the whole database
at an earlier schema. The original interface remains a preserved interface and
does not gain the newer historical-scroll controls. Shared-database replay loops
remain disabled; use the guarded local replay workflow for that diagnostic.

After stopping, verify the UI/API/health prefixes return 404 and primary remains
healthy. Validate independent operation with `scripts/test-dashboard-sidecar.sh`
and real proxy behavior with `scripts/test-dashboard-routing.sh`. The latter
uses only isolated Docker fixtures and cleans up its own containers/network.
