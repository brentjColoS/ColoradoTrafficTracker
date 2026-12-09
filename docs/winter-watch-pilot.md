# Winter Watch live pilot

Winter Watch shows snowplows reported by CDOT via COtrip on the monitored I‑25
and I‑70 segments. The experimental pilot uses
`/dashboard-experimental/winter-watch/?live=1`. The existing fixture link keeps
its synthetic label. The pilot retrieves the current snapshot from
`/dashboard-experimental-api/winter-watch/current` through the existing sidecar
proxy. It refreshes every 30 seconds while visible and on manual sync. Visitors
never contact CDOT directly.

## Feed verification and matching

Two bounded reads completed in two pages each. The second contained 3,535
equipment records, including 865 snowplows, with zero duplicate equipment IDs.
Of the plow reports, 329 had observations within 15 minutes. The feed supplied
a `Next-Offset` header such as `b'example+/='`. The collector unwraps and
URL-encodes the opaque value and follows it to the terminal header. The
subscription allowance and update cadence were unavailable in the response
headers and feed guide. The 15-minute observation grouping was a diagnostic.

The matcher uses directional geometry from the routes service. A moving
observation with a bearing must be within 30 meters of a path and 45 degrees
of its heading. Stopped observations and observations with unknown speed or
bearing must be within 15 meters, and their corridor direction remains unknown.
If competing corridors are within 15 meters of each other by projected
distance, the observation is excluded. Estimates can still include a nearby
parallel road. Markers retain the coordinates CDOT supplied. Live motion
transitions between reported fixes and stops at the newest position.

The current-only snapshot keeps minimal normalized reports with opaque
identifiers, coordinates, route assignment, speed in mph, bearing and source
time. The raw statewide payload is discarded. The API omits provider inventory
IDs and credentials. Winter Watch displays an opaque report label because
vehicle names were absent from the sampled feed.

## Pilot cadence

Start with a supervised two-hour window. Use a five-minute collection interval,
2,500 records per page, a three-page cap, and a daily request budget of 864.
These values are in `.env.example` with collection disabled. At the observed two
pages per refresh, expect 48 requests in the window and 576 per full day. The
three-page cap bounds those totals at 72 and 864.

Use a 15-minute observation age limit for the initial pilot. Check how often
CDOT's source timestamps advance during active plowing before changing the
collection interval. Disable the collector if CDOT returns HTTP 429 or the
existing CDOT feeds lose freshness during the trial.

## Activation and verification

1. Record the pilot request allocation alongside the subscription's other
   feeds. Confirm attribution and current-only retention using the
   [production CDOT terms gate](cloud-vps-deployment.md). Public display through
   the subscription was confirmed by the project owner on December 8, 2026.
2. Release the collection and additive `V30` migration through a separately
   reviewed production change. Confirm that the existing experimental reader
   can select from `winter_watch_snapshot` and retains read-only access.
3. Enable `CDOT_SNOWPLOWS_ENABLED` on the existing ingest service. Set
   `CDOT_SNOWPLOWS_POLL_SECONDS=300` and `CDOT_SNOWPLOWS_DAILY_REQUEST_BUDGET=864`
   for this pilot. If the interval or page cap changes, the budget must cover
   the maximum page count times the number of scheduled polls in a day.
   The collector uses a separate scheduler and database lease. Each refresh
   stops without retry on a failed page,
   repeated cursor or exhausted page allowance. A failed refresh preserves
   the previous successful snapshot and records the failure reason.
4. Set `EXPERIMENT_WINTER_WATCH_LIVE_ENABLED=true` and
   `EXPERIMENT_WINTER_WATCH_MAX_AGE_SECONDS=900` for the pilot. Build and
   release the exact reviewed experimental revision using the
   [sidecar procedure](dashboard-sidecar-operations.md).
   Flyway remains disabled in the sidecar.
5. Verify the public pilot URL, read-only endpoint and both corridor
   selections. Check live reports where available, stale state when collection
   pauses, and zero after a complete fresh collection with no corridor matches.
   Cross-check production traffic freshness, service container IDs and
   provider status with the pre-release baseline.

For a disposable pilot, apply the scheduler lease and snapshot migrations
to a local database, run the collector once against the routes catalog and
use a read-only API role. Verify the three response states before connecting
the UI. The repository includes an opt-in PostgreSQL snapshot test and a
browser test for freshness, selection and zero.

If the sidecar check fails, restore the previous experimental image with the
existing rollback procedure. An ingest or provider issue is handled through
the collector flag in the authorized production release. Existing incident,
sign, flow and retention schedules are independent.
