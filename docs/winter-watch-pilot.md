# Winter Watch live pilot

Open `/dashboard-experimental/winter-watch/` for the current I‑25 and I‑70
overview. No preview flag is needed. The dashboard shortcut preserves the
selected corridor. It opens into a larger banner for fresh snow, ice,
avalanche, traction or chain reports already on the dashboard. A quiet or
historical view keeps a compact link. The shortcut makes no requests.

The overview reads `/dashboard-experimental-api/winter-watch/current` every
30 seconds while visible and on manual sync. This checks the **stored** CDOT
snapshot, not the provider. A fresh collection with no matches can show zero.
Stale or unavailable readings are not zero. Check the individual corridor
status as well as the overall snapshot. See [road reports, weather and storm
replay](winter-watch-conditions-replay.md) for the independent layer clocks.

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
parallel road.

### Reading the map

The map fits the selected corridor as the window changes size. Once you
pan or zoom, it keeps your view through resizes. Use **Reset view** below
the zoom buttons to see the full corridor and resume automatic fitting.
Switching corridors or selecting Both Corridors also fits the new route.

Rings show the reported direction: cyan eastbound, gold westbound, green
northbound and rose southbound. A white pause mark means stopped. Gray
means speed or direction is unknown. Arrows show the direction of travel.
Plows stay at their map positions even when their symbols overlap. The
letters move into nearby space and a thin line connects each to its plow.
Select a plow or its letter to bring it to the front and zoom in without
stopping its movement. **Clear selection** in the report panel returns to
the full corridor and re-enables automatic fitting.

A numbered pin groups nearby plows moving in the same direction at
similar speeds. After the same vehicles advance together on consecutive
fresh checks, a double-plow symbol marks a **possible formation**. Each
plow still counts individually. Select a member for its recorded speed,
time and coordinates. Proximity does not confirm lane use or treatment.

The map plays the last confirmed stretch of road over the next check
interval. For a newly seen moving plow with only one fresh fix, it can
estimate a short approach on the matching carriageway, capped at two
minutes of reported speed or 1.5 miles, whichever is shorter. Both paths
end at the reported position. An early update can continue from the
displayed point. Stops, known turnarounds, stale data, implausible travel
and gaps over 7½ minutes break continuity. Estimated positions never count
as observations or evidence of a formation.
**Locate on map** centers the chosen plow at its latest recorded position
and holds its pin there until the next check, reselection or return to the
page. Reduced motion shows only reported positions.

The experimental API checks the stored singleton once a minute even with
no page open. After two distinct fresh checks, the current response can
include `motionStart` with the prior fixes of matching moving plows only.
These fixes are kept in memory for the current leg, never counted as
another current report or a visit speed sample. After a sidecar restart
only single-fix approaches are available until a second check arrives. There are
no extra CDOT requests or reads from the private history archive.

The current-only snapshot keeps minimal normalized reports with opaque
identifiers, coordinates, route assignment, speed in mph, bearing and source
time. The raw statewide payload is discarded. The API omits provider inventory
IDs and credentials. The feed does not name the vehicles. The page assigns
nicknames in first-seen order for this visit only, even if two plows share a
mile marker and speed. After Zebulon (Z), the next plow is Aspen 2 (A2).
Nicknames are not CDOT identifiers or locations.

For the first minute of a visit, map markers show the letters used in the
plow report and speed board. Grouped markers list all members in one bubble.
Use **Identifiers** above the map to turn letters off early or keep them on.
Once changed, that choice lasts until the page reloads.

In **Plow speeds by direction**, nearby plows appear together in travel order.
Mile markers are estimates from the last reported coordinates, not the
animated position. A row shows **MM unavailable** when the point cannot be
matched reliably to the road.

Select a marker or report to see its observation time, speed and nearby
conditions. The report stays the same size as you switch plows. On busy
reports, scroll through the readings without losing the **Locate on map**
button. The speed chart compares up to six distinct observations held in
page memory for that plow. Rechecking an unchanged timestamp adds no sample.
The live chart is not a stored track. Reloading starts a new session. The
separate [December 21–22 replay](winter-watch-conditions-replay.md#recorded-storms)
uses rounded, anonymized reports and never fills gaps with live or simulated plows.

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

The collector and snapshot schema are prerequisites, **not** steps to repeat
for a dashboard release. When they already exist, verify the read-only role
and continue at step 4. Changing ingestion requires separate production approval.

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

Use the opt-in PostgreSQL snapshot test and the [browser fixtures](browser-testing.md)
to exercise failure, expiry and empty results without requesting a collection
or pausing the live one.

If the sidecar check fails, restore the previous experimental image with the
existing rollback procedure. An ingest or provider issue is handled through
the collector flag in the authorized production release. Existing incident,
sign, flow and retention schedules are independent.
