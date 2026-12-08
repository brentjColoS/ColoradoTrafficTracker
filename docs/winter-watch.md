# Winter Watch

**Status:** Discovery in progress. Supported feed and existing subscription
verified on December 7, 2026; public-display terms, full pagination and polling
budget still require confirmation. The local fixture preview includes a
compact Both Corridors view and expanded single-corridor views, checked in
the browser on desktop and at a narrow breakpoint. A simulated replay animates
plows along the tracked road geometry. Operator design review
and remaining acceptance checks are pending. No production application
changes or releases.

**Tracking:** [Issue #441](https://github.com/brentjColoS/ColoradoTrafficTracker/issues/441).
**Plan review:** [PR #442](https://github.com/brentjColoS/ColoradoTrafficTracker/pull/442).

This is the master plan and living decision/implementation ledger for Winter
Watch. Update it when a decision changes, a topic is accepted, a validation
result is obtained, a blocker is resolved or a release is authorized. Keep
unverified plans separate from observed behavior. Read it with
[AGENTS.md](../AGENTS.md), [the experimental delivery workflow](experimental-delivery-workflow.md),
[primary dashboard behavior](dashboard-primary-behavior.md) and
[map renderer notes](maplibre-renderer.md) before resuming work.

## Product direction

Make winter maintenance activity a first-class, seasonal experience, not
another incident type or a permanent dashboard redesign. A compact Winter Watch
control beside the corridor selector opens a map-first view of both monitored
highways. Retain the existing Dashboard navigation, traffic summaries, graphs,
theme, focus controls and historical behavior when Winter Watch is closed.

The map-first dark concept selected on December 7 is the visual reference:
forest-green shell, restrained gold and ice-blue accents, a large terrain map
with both corridors, amber plow markers, a compact statistics rail and recent
observations. It is a design reference, not actual geography or real readings.
Use the actual existing route catalog, interstate shields, typography, colors,
spacing, segmented controls and basemap attribution; deliver both themes.

### First-release experience

- Winter Watch is a separate view/mode, not a fourth corridor. The existing
  Both Corridors / I-25 / I-70 choice controls the watch layout; Both is the
  compact starting view. Selecting one route expands its native route sign
  and metric strip, all current reports, directional activity and focused
  map. Keep the existing default dashboard unchanged when closed.
- A full-width desktop composition uses a compact left statistics rail and a
  large MapLibre map. On narrow screens, bring the map and headline count above
  the detailed breakdown; avoid nested scrolling and unreadable overlays.
- Use accessible, recognizable plow silhouettes with an independent heading
  chevron. Preserve traffic performance colors and incident symbols; plows do
  not become traffic incidents. Provide traffic/plows/both controls, a legend,
  and one selection shared by the map and compact observation list.
- Show reported counts for both corridors and selected direction, a count of
  unknown direction when needed, moving/stationary/unknown reported speeds,
  source and freshness. Counts represent deduplicated, sufficiently recent,
  confidently assigned reports, not a fleet inventory or verified clearance.
- Direction selection narrows the map markers and full report list, not the
  corridor headline totals. Any mean speed is for reported plows, not traffic;
  include known zero speeds and exclude unknown speeds. Keep unknown direction
  separate from direction-specific counts.
- On selection show reported speed, direction or unknown, approximate mile
  marker only if calibrated, and observation age. Do not display raw vehicle
  IDs, secondary IDs, odometer, free-text operational metadata, or non-plow
  equipment; no individual vehicle tracking history in the initial release.
- Use short, bounded transitions only between accepted observations. Stop at
  the newest reported point; do not predict positions or simulate live motion
  between polls. Unchanged reports do not move. Remove stale markers and
  reconcile counts and selected state. Respect reduced-motion, visibility,
  map failure and page lifecycle.
- A historical graph window cannot show current plows as historical evidence.
  Keep the watch explicitly current, with its own observation label; exit the
  watch before historical map navigation or clearly suppress its live layer.
- Consider a compact Winter Pulse entry cue after the map-first experience is
  validated. Do not pre-emptively add another summary card, new navigation page,
  weather feed, snowfall effect, plowed-road claim or permanent seasonal theme.

## Provider research and verified contract

### Evidence, December 7, 2026

| Source | Finding | Consequence |
| --- | --- | --- |
| [CDOT winter-mode announcement](https://www.codot.gov/news/2024/december/driving-through-holidays-cdot-keeps-colorado-moving) and [COtrip](https://www.cotrip.org/) | COtrip offers a Plow Tracker layer; its current winter map enables it. | The public product precedent exists. |
| [Traveler Information Data Feed Access](https://www.cotrip.org/help/117) | The short list omits snowplows, but links the complete user guide. | Do not infer absence from the short list. |
| [CDOT Traveler Information Data Feeds User Guide, v1.6](https://docs.google.com/document/d/1pVDW5iRiRsAWcixw5Z9umPFRspuOUJUdH2YLpYfltP4/edit) | Version 1.4 introduced snowplows; the current guide has a dedicated Snow Plows section, schema, examples and pagination contract. | Use this supported API, not private website requests. |
| [CDOT GIS integration](https://www.codot.gov/programs/gis/projects) and [public data catalog](https://data-cdot.opendata.arcgis.com/) | GIS plans mention plow feeds; catalog searches for snowplow/snow plow did not reveal a dataset. | No alternative public GIS feed verified. |
| Existing [CDOT subscription portal](https://manage-api.cotrip.org/) | Authenticated JSON API access list includes **Snow Plows**. Its View action returned valid JSON from the documented resource. | Existing entitlement and live response shape verified; no new key or subscription requested. |

The documented resource is `GET https://data.cotrip.org/api/v1/snowPlows`
with the subscriber's `apiKey` query parameter. Never include a populated
request URL or credential in screenshots, logs, fixtures or Git history.
The existing CDOT client configuration uses the same provider origin.

Pagination: the guide specifies a default page size of 100, optional `limit`
subject to a 10 MB response cap, and an opaque `offset` supplied from the
`Next-Offset` response header. The `Page-Size` and `Timestamp` headers are
also documented. There is an optional single-vehicle ID parameter, not a
documented corridor filter. Do not assume one page represents the fleet.
Header behavior and total page count remain to be verified with a bounded
authorized probe. Keep offset tokens out of public artifacts.

The documented schema has an ambiguity in the declared location structure.
Both its response example and the live response confirm that the top-level
object contains a `features` array, each feature containing an
`avl_location` **object**. It resembles a FeatureCollection but is not
GeoJSON. Map-compatible geometry must be generated by our own normalization.

| Live field path (within a feature) | Meaning / normalization |
| --- | --- |
| `avl_location.vehicle.id` | Provider primary vehicle identifier; internal deduplication only. |
| `avl_location.vehicle.type`, `sub_type`, `fleet` | Classification; do not count arbitrary equipment or assume the endpoint is snowplow-only. |
| `avl_location.position.latitude`, `longitude` | WGS-84 degrees; validate finite values/ranges; GeoJSON order is longitude, latitude. |
| `avl_location.position.bearing` | Nullable clockwise degrees from true north; display unknown if absent/invalid. Bearing is not a signed interstate direction. |
| `avl_location.position.speed` | Nullable reported mph; zero is distinct from unknown. |
| `avl_location.current_status.state` | Provider status such as Active, Inactive, Stopped or Unknown; does not attest that a blade is down or pavement treated. |
| `avl_location.source.collection_timestamp` | Fractional POSIX seconds, UTC; authoritative source observation time for freshness. |
| `rtdh_timestamp` | Processing/message time, distinct from vehicle observation time. |
| `avl_location.confidence` | Nullable, meaning/scale unverified; do not guess a numeric accuracy. |

### Live-response validation

On December 7 ~3:10 PM MST, opening Snow Plows through the existing subscribed
resource returned a first page of 100 JSON features (100 distinct primary
identifiers). No raw response, keys, vehicle IDs, specific reported positions,
free-text status or unrelated equipment data were retained or published.

Observed findings from aggregate inspection of that page:

- 19 records were typed `Snow Plow`; 81 represented other equipment, including
  passenger vehicles, utility trucks, loaders and trailers. The plow subtype
  values included `SNOW PLOW` and `6X6 SNOW PLOW`. Start conservatively with
  the verified type; review additional types only with source evidence.
- All 19 plow-typed records had source and processing timestamps. 18 were
  marked Active and one Inactive; 17 had zero reported speed. Active does not
  mean moving, actively removing snow or recently observed.
- Eleven had an in-range bearing; eight had null bearing. Plow confidence
  was null. Nonempty additional information must not be returned to visitors.
- At the time of inspection only 5 of 19 plow-typed records were observed within
  15 minutes, and 3 were older than an hour. The full page included source
  observations dating back to September 24, despite a live API response.
  Processing timestamps lagged collection by up to about 9.6 hours among
  the sampled plows. A successful HTTP fetch cannot establish live activity.
- These are observations of **one page**, not fleet totals or monitored-corridor
  counts. No additional page or statewide count was requested during this
  validation. The public developer guide documents the pagination contract.

A preceding bounded request using the existing local environment configuration
could not resolve the provider hostname in the command environment. The
authenticated portal then established access without moving the credential or
rotating the key. This isn't a provider outage.

### Open discovery gates

- [x] Supported resource, existing subscription entitlement, and first live
  payload shape.
- [ ] Read the accepted subscription terms, specifically permitted public
  display, attribution/disclaimer, derived public API redistribution and
  retention. Follow the existing
  [production CDOT terms gate](cloud-vps-deployment.md); existing incident
  use is not proof of identical terms for this resource. The signed-in
  current-subscription page did not expose a terms link; retrieve the
  accepted agreement from the operator or request clarification from CDOT.
- [ ] Verify complete pagination, approximate record/page count, payload size,
  response headers and acceptable refresh/limit via a bounded authorized
  diagnostic. Obtain provider cadence and per-subscriber allowance if not
  specified. The 15-minute metadata for the general traveler-data catalog is
  not a confirmed plow cadence.
- [ ] Confirm freshness distribution over a small, provider-approved sample
  window; establish reasonable freshness and stopped/unknown policy.
- [ ] Document source classification rules and geometric assignment evidence
  using sanitized/synthetic fixtures; no raw statewide record export.

Only a fixture prototype and non-live validation can advance while the
terms/collection-budget gates remain open. Do not enable a schedule, migrate a
live database, or release actual vehicle readings during discovery.

## Architecture and delivery boundaries

Use the existing application, not another microservice. The existing
`CdotIncidentClient` and `TrafficIncidentPoller` establish the request,
timeout, lease and independent provider patterns; the separately scheduled
variable-speed sign collector is a useful reference for timestamp semantics.
Do not change incident, sign or TomTom schedules, credentials, limits or
historical retention for this feature.

```mermaid
flowchart TD
    A["Authorized CDOT feed"] --> B["Ingest: validate complete pages"]
    R["Existing directional routes"] --> C["Conservative corridor assignment"]
    B --> C
    C --> D["Atomic current snapshot"]
    D --> E["API: cached current read"]
    E --> F["Winter Watch: map and statistics"]
```

### Collection and normalization

- Separate disabled-by-default configuration, scheduled lease, explicit
  bounded request count, per-request timeouts, backoff and total-cycle deadline.
  Handle 401/403 and 429 separately from transport failures; no retry storms.
  Respect pagination termination and guard against repeated/cyclic offsets,
  empty nonterminal pages, shifting records and incomplete batches.
- Fetch a statewide snapshot only within the authorized budget, deduplicate by
  the primary ID and newest accepted source timestamp, validate type and
  location before route matching. Reject invalid/ambiguous records without
  manufacturing an observation. Persist only the allowed corridor-matched
  projection and minimal diagnostic counts.
- Never overwrite newer observation time with an older duplicate. Use provider
  collection time, not processing/fetch time, for per-record age. Distinguish
  successful complete empty snapshots, partial/malformed reads, fetch failures,
  and all-stale snapshots.
- No per-visitor provider requests. Calculate request budget from
  completed/capped page count times collection cycles plus bounded retries;
  e.g., 60-second polling would be 1,440 cycles/day, not necessarily 1,440
  requests/day. Cadence is a decision, not an implemented default.
- Log only result classification, counts, durations and safe metadata; scrub
  request URLs and exception output containing the query key. No raw vehicle
  records in log lines, health reports or public API.

### Route assignment

Reuse the existing route-service corridor definitions, directional paths and
mile-marker anchors. Monitored ranges are I-25 MM 208–271 and I-70 MM 206–274;
recheck the current catalog before implementation rather than hardcoding them
in the new feature. Investigate `CorridorPathProjector`, directional corridor
geometry and incident location enrichment for reusable tested geometry.

There is no verified road designation field in the plow record. A proximity-only
assignment is insufficient near ramps, frontage roads, parallel carriageways and
the I-25/I-70 junction. Compare against directional geometry and calibrated
positions with conservative tolerance and explicit ambiguity handling. Do not
force a route direction for a stopped or unknown-bearing point. Distinguish
the observed point from its approximate route/mile-marker association.
A confidently matched vehicle contributes once to the total; unknown or
ambiguous assignments do not inflate both corridor counts. Validate endpoints,
curving I-70 sections and overlapping paths with synthetic tests.

### Persistence and API

Propose a narrow additive migration for a current snapshot and its current
position rows once the approved retention requirements are established.
Publish the new complete snapshot atomically across both corridors; keep the
previous good snapshot through a failed/partial collection. No historical
traffic data is rewritten. Preserve explicit timestamps for last successful
complete retrieval and source age. Display a count only when completeness and
freshness justify it.

An optional bounded, cached current read is a natural fit for
`DashboardDataController`/the versioned batch snapshot. The exact API shape and
public endpoint are subject to verified terms, existing security and performance
behavior. Use a first-party normalized Point FeatureCollection without raw
provider IDs or arbitrary metadata. A stable internal opaque identity for
animation must not expose fleet inventory identifiers. Start current-only;
aggregate history and individual movement retention are separate decisions.

### Dashboard integration

Use the existing self-hosted MapLibre renderer, separated style/data modules,
`corridor-map.js` and the dashboard's existing snapshot refresh and visibility
lifecycle. Adapt the existing map controller to two-route support in the
opt-in Winter Watch mode; ordinary focused map interaction must not change.
Lazy-load the watch map and fetch only the bounded current snapshot when useful.
Do not create a concurrent hidden map, reload tiles on every plow update, add
a CDN dependency or widen map-key restrictions for preview. Prefer one source
and symbol layers for plows; evaluate a short bounded marker transition against
actual WebGL/browser performance. Stop animation once the latest point is
shown and suspend when hidden; expose a usable list when WebGL fails.

Suggested UI states:

| State | Display |
| --- | --- |
| Complete fresh observations | Reported count, current markers and source age. |
| Complete authoritative empty result | Zero reported plows with scope and timestamp. |
| No usable fresh records in a nonempty/stale feed | Unknown/unavailable, explain no recent usable observations; not zero fleet activity. |
| Partial/error/stale retrieval | Last known good information explicitly aged; hide expired live markers. |
| No permission/configuration, off season, or feature disabled | No misleading counts; hide mode or show unavailable reason as appropriate. |
| Fixture preview | Permanent illustrative/demo label; never pose as current CDOT data. |

## Stages, acceptance gates and topic ownership

These are independently reviewable topics, not permission to merge or deploy.
The plan/documentation topic starts from current main; the map-first fixture
prototype should start from the latest accepted experimental dashboard tip
and return to `experiment/dashboard-reconstruction` if carried into that
integration. Shared production foundations use focused main topics, with
explicit review of the dependency and reconciliation path. Confirm the exact
base, head, unique commits and scope at every PR. Neither fixture preview nor
experimental integration authorizes production promotion.

| Stage | Topic / status | Acceptance |
| --- | --- | --- |
| 0. Discovery | `docs/winter-watch-plan` · in progress | Verified contract, permission/cadence and pagination; sanitized synthetic fixtures; this ledger. |
| 1. Visual prototype | `ui/winter-watch-preview` · draft, compact and focused layouts checked | Fixture-only map-first layout in both themes, actual catalog geometry, states and bounded animations; operator design review and remaining accessibility/failure checks; no provider calls. |
| 2. Collection | `feature/snowplow-collection` · gated | Actual response mapper, typed minimal projection, bounded multi-page fetch, conservative matching, independently scheduled lease and additive current snapshot. |
| 3. Read model | `feature/snowplow-current-api` · gated | Freshness-aware cached read, complete snapshot and counts agree; authorized public data shape / no secrets; API docs. |
| 4. UI integration | `ui/winter-watch` · planned | Reviewed fixture design wired to current read, layer controls, selection, failure/accessibility/performance gates; existing dashboard unchanged off mode. |
| 5. Release | Separate approved operational topic · gated | Feature disabled by default; explicit reviewed revision, no production-provider or schema changes in sidecar; separate main rollout approval. |
| 6. Follow-up | Planned only | Consider seasonal entry cue, aggregates, further winter analytics after real use and permissions. |

### Validation matrix

| Area | Evidence required before acceptance |
| --- | --- |
| Provider contract | Sanitized synthetic cases based on observed wrapper, type, nulls, fractional timestamps and statuses; actual permitted page traversal. |
| Collection | Complete vs partial/empty, duplicate new/old IDs, repeated offset, timeouts/rate limits, cap/deadline, no old snapshot replacement; existing provider schedules unaffected. |
| Matching | Direction, distance, endpoints, junction ambiguity, parallel roads, unknown heading, calibrated marker, one-vehicle-one-count invariant. |
| Persistence | Additive migration, transactional replace, restart recovery, existing data/archives untouched; disposable restore verification if recoverability changes. |
| API | Cache/version and age semantics; absence != zero; auth/read-only boundary; no provider URLs, IDs or unrelated equipment. |
| UI | Fixture states, filter/count synchronization, no impossible motion, stable selected marker, both themes, mobile and keyboard, reduced motion and hidden-page pause, historical navigation, no-WebGL/tiles fallback. |
| Capacity | Compare existing dashboard boot and visible refresh against the feature-off baseline using repeatable browser fixtures; no extra provider calls per viewer, no indefinite animation, no unrelated asset/graph regressions. |
| Operations | Separate snowplow degradation reason and action; inactive winter feature nonfatal; existing healthchecks/traffic freshness/TomTom quotas unaffected. |

Run focused mapper/poller/API and dashboard fixture/browser tests per topic;
Java/API changes require `./mvnw clean verify`; operational/Compose changes
require the focused checks and `./scripts/verify-resilience.sh`. Use applicable
mutation and repository CI gates and require a reviewed checked head.
Do not claim a successful production or sidecar release based solely on green CI.

## Decision register

| Date | Decision | Rationale / revisit |
| --- | --- | --- |
| 2026-12-07 | Map-first Winter Watch is the selected visual direction. | Preserve default dashboard; refine with fixture prototype. |
| 2026-12-07 | Use the supported snowplow feed in the existing subscription. | Official guide and successful live shape confirm access; terms/budget still gated. |
| 2026-12-07 | Filter to verified snowplow type and use source collection time. | Live page contained 81 non-plow equipment records and old observations. |
| 2026-12-07 | Unknown bearing remains unknown; no inferred road treatment. | Null heading and active-but-stopped readings observed; semantics matter. |
| 2026-12-07 | Initial implementation current-only, default off; no separate service. | Reduce storage, privacy, provider and release scope. |
| 2026-12-07 | Reuse the real dashboard chrome, selector, styles, theme and map modules. | Winter Watch must look and behave like another mode of the current site, not a separately styled dashboard. Use the existing Lucide snow icon and a sourced, CC0 snowplow truck symbol. |
| 2026-12-07 | Both is the overview; I-25 and I-70 are expanded drill-downs. | Reuse the dashboard's `data-focus` contract, route signs, metrics, direction badges, chart lane labels and table styles. One fixture view model drives counts, map and roster; do not fork per-corridor implementations. |

## Progress and handoff ledger

| Date | Work / evidence | State |
| --- | --- | --- |
| 2026-12-07 | Current dashboard and map inspected; three concepts evaluated. | Winter Watch selected. |
| 2026-12-07 | Official public guide v1.6, portal entitlement and 100-feature first page verified. | Contract and entitlement confirmed; provider total/cadence/legal use not established. |
| 2026-12-07 | Issue #441 opened and PR #442 created for this master plan. | Initial exact head `9e24ce8318d8b26a7f0ad44bd42e246bf9d13ab8` passed [CI run 1070](https://github.com/brentjColoS/ColoradoTrafficTracker/actions/runs/47932048863); this later ledger update requires its own checks. |
| 2026-12-07 | Draft isolated fixture preview at `2880a206a32b91de58ac283b1f56bc61cdebc01f`. | Syntax, whitespace and required-asset/route checks passed. Loopback server bind denied by command-environment permissions; browser review and focused interaction tests remain outstanding. |
| 2026-12-07 | Network and loopback access restored. Shared-component revision `10ee49cd10121c98f1662c69caaea7fa99375471`. | Verified exact local/remote script match, syntax, whitespace, shared assets, both desktop themes, 8/8 markers inside map, I-70 filter (5), selection, Traffic/Both switching, fixture Sync now, empty (0), stale (unknown/no markers). Operator review and broader acceptance still pending; no PR or deployment. |
| 2026-12-07 | Expanded corridor prototype `dab6638ec5294bd27d09274a1a9abba0b918c539`. | Three fixture model tests passed. Browser verified I-25 (3) and I-70 (5) with the correct sign, metrics and chart lane; direction filtering, keyboard activation/focus, report-to-marker selection, refresh, stale/empty and restoring Both (8). At 390 px in light theme, the focused map sits above the direction details, markers fit within it, and the table scrolls without page overflow. No preview PR or deployment. |
| 2026-12-07 | Route-following fixture replay `ce75a8cd150a7fb9fc6009089e15c52bd5e1df8e`. | Five model tests passed. Browser verified movement between frames of a single report, stable stationary and unknown-speed markers, pause/resume, direction filtering, both manual advance controls, stale-state recovery, reduced-motion stepping and completion at the corridor ends. The active local preview uses port 8877. |
| 2026-12-07 | Directional marker pulse and replay speeds `178953de73beb2d497713f7a1aad8b800fbb87b7`. | Six model tests passed, including distance at 1×, 4× and 16×. Browser verified the blue leading edge in both themes, direction-aware rendering, a static edge when paused, and keyboard selection of all three speeds. The active local preview uses port 8878. |
| 2026-12-07 | Higher-contrast direction cue and smoother motion `40716a12cdaf3602a48a52e3a615c518c423cb86`. | Eight model tests passed, including constant pace between observations and smooth heading across north. Browser verified fractional-pixel movement at 1×, the cyan cap in both themes, the static cap during pause and the 16× I-70 replay. The active local preview uses port 8879. |
| 2026-12-07 | Parchment direction arrows `3655b60fdbc709535872204c08116fa68dff9b64`. | Eight model tests passed. Browser verified the 23 px arrow, forest-green outline, eastbound and westbound orientation, and paused appearance in the two themes. The active local preview uses port 8880. |
| 2026-12-07 | Compact parchment chevron `d5cb50c00679842344e1b536d11cb27d61da0a9a`. | Eight model tests passed. Browser verified the closer marker placement, directional rotation, both themes, and the hidden cue for an unknown heading. The active local preview uses port 8881. |

### Fixture preview

The draft is [`ui/winter-watch-preview`](https://github.com/brentjColoS/ColoradoTrafficTracker/tree/ui/winter-watch-preview),
based on accepted experimental revision
`fa2f11fe0bb1970bd59678f84c7a826a0c981830`, with eight unique commits and
three added fixture-only scripts (preview, view model, and its tests). It has
no PR yet. It is not a packaged dashboard
feature or a production change. A standalone loopback server serves only
whitelisted preview assets, the existing corridor geometries and pinned
MapLibre, with public USGS tiles and the dashboard's existing public fonts.
The fixture assembles the real dashboard header, corridor selector, icon
sprite and toolbar from the canonical HTML, uses the existing dashboard and
readability styles, and reuses BrowserTheme, IncidentTypes, CorridorMapData
and CorridorMapStyle. Snowplow-specific surfaces use the shared design tokens;
the truck icon is [Snow Plow Truck from SVG Repo (CC0)](https://www.svgrepo.com/svg/490222/snow-plow-truck),
adapted for theme color only. Eight synthetic plow reports exercise
directional counts, unknown values, selection, themes, layer filtering,
fresh/empty/stale/unavailable scenarios and a finite automatic replay. Demo
reports arrive every 5.2 seconds. Playback can run at the reported plow speed
(1×), at 4×, or at the default 16× review pace. The marker advances at a
steady rate along measured route distance and uses fractional-pixel map
positioning. A compact parchment chevron with a forest-green outline sits
against the leading edge of the marker and rotates with the plow heading.
Moving plows settle at the
next simulated report and stop at the tracked ends. Pause holds the current
frame, Sync now and Next observation advance a report, and Restart replay
starts a new run after completion. Reduced motion starts with the replay
paused and steps between observations. The baseline graphic is a placement
illustration.
Both Corridors preserves the compact statistics and sample sightings. A
single corridor uses the real route-sign and lane-label markup with native
summary and table styles, filters to the matching graph placement lane, and
expands the direction breakdown and full current report list. The view model
is independent of the DOM and renderer so the same report scope drives
markers, selection and list rows without separate I-25 and I-70 code paths.

From an isolated checkout of the draft topic:

```sh
node --check scripts/tests/winter-watch-preview.cjs
node --test scripts/tests/winter-watch-model.test.cjs
node scripts/tests/winter-watch-preview.cjs --check
node scripts/tests/winter-watch-preview.cjs
```

Open `http://127.0.0.1:8876/` in a local browser. If needed, choose a different
loopback port with `WINTER_WATCH_PREVIEW_PORT`. The active local replay uses
`http://127.0.0.1:8881/`.
The command must be run from an
environment permitted to listen on loopback. No app API or CDOT request is made.
Validate desktop and mobile appearance, counts, filter/selection behavior,
unknown heading, fresh versus stale/empty rendering, visibility, reduced
motion, no-WebGL and basemap failures before opening the experimental-topic PR.
Refine the design with the operator; this draft is not accepted UI behavior.

Initial inspection: local checkout `ui/incident-label-icons` at `c8c93db2`
was unrelated to this work; no tracked changes there were made. Its cached
remote refs were behind GitHub. GitHub main was
`408f3a12fade8ea1f27d07b6c8b35d503f1f9c65` and the accepted experimental
branch was `fa2f11fe0bb1970bd59678f84c7a826a0c981830` at inspection.
The documentation topic is based on main; this ledger is not a new
integration branch. Use the PR linked to issue #441 for the exact docs head
and check state, and record its accepted revision here after review. No
production revision was checked or changed because this is discovery only.

**Next action:** Once the expanded layout is reviewed, mount Winter Watch as a
fixture-only mode in the existing dashboard test harness on the accepted
experimental base. Reuse the real chart painter, corridor focus controller and
map lifecycle rather than adding more standalone lookalikes. Verify entering
and leaving the watch preserves selected corridor, chart range/history and
theme; historical windows must never present current plows as historical data.
Complete remaining UI checks (hidden-tab timing, keyboard map/list and no-WebGL
fallback). Review subscription terms and obtain a safe pagination/cadence
probe before any live-data development. Before
changes, recheck
actual remote tips, local checkout, open PRs and the intended integration
destination. Record the topic branch, scope, head, check results, owner,
accepted revision and any authorized release in this ledger at each stage.
