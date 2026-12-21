# Winter Watch conditions and storm replay

Open `/dashboard-experimental/winter-watch/` for the current overview. Select
I‑25 or I‑70, then choose **Storm replay** to see the same corridor on a
recorded date. The date links and **Back to live Winter Watch** preserve
that choice. No query flag is required.

## Plow history

On a fresh check with no recent positions, the map stays live and the empty
speed board steps aside for a dated activity card. No plows reported does
**not** mean clear pavement. Stale or unavailable feeds retain their warnings.
Open **Plow history** at any time, including during active operations.
Playing, scrubbing or jumping to the peak never changes the live counts,
positions or radar. Playback stops on close or when the tab is hidden.

The optional [reader](dashboard-sidecar-operations.md) serves
`/dashboard-experimental-api/winter-watch/history?corridor=I70` for
`I25`, `I70` or `both`. It looks back 30 days for the latest eligible
plow check and returns up to six hours ending at that check. This is an
activity window, not an estimate of when a storm started or ended.
The browser requests history only for a quiet corridor or on demand, and
reuses the result in memory for five minutes. Each step is one check;
a gap longer than 7½ minutes at the five-minute cadence gets a separate
missing step. Stale checks are also gaps. Zero means a completed check
with no matching reports. The clock, axis labels and slider follow the
recorded checks, not a uniform wall-clock interval. When both routes have
positions, switch corridors in the dialog without losing the selected check.
**Jump to run** goes to the first of at least three consecutive moving
positions for the same plow, corridor and direction. Press **Play** to
continue from there. During playback, icons follow the mapped road for
that direction between consecutive moving reports. This motion is an
estimate. The clock, speeds and counts stay on the last recorded check.
Pause freezes the animation; scrubbing goes directly to a recorded check.
Fading dots show up to four earlier observations, not additional plows.
Stops, changes of direction, repeated positions or timestamps, missing or
stale checks, and observation gaps over 7½ minutes break the trail.
Reduced motion and the fallback corridor strip show discrete checks only.
Neither a report nor an animated path proves that a lane was cleared.

Without usable history, I‑70 and the combined view have a dated **I‑70**
example: 48 checks from Dec 11–12, 2026, peaking at 15 plows. The chart
uses snapshot completion times. These recordings held counts only. To
verify the small published fixture from the two private local recordings,
run `node scripts/geometry/build-winter-plow-recap.cjs observations.ndjson winter-weather.ndjson`
and compare stdout with `scripts/tests/fixtures/winter-watch-radar/dec11-plows.json`.
For repeated snapshots the earliest available capture wins; capture time
is distinct from CDOT observation time. I‑25 instead links to the Dec 9
high wind report. Neither example is presented as the latest storm.

## Reading the live map

**Radar**, **Road conditions**, **Plows** and **Stations** are separate
layers, all enabled by default. The green line identifies the monitored
highway, not a clear road.
Select a road section on the map or milepost strip to see the report,
direction, mileposts and timestamp. Ranged reports follow the calibrated
road. Point reports stay at a point. A directional closure marks where
traffic enters the affected stretch and takes precedence over dashed
amber chain or traction requirements. Reported lengths can overlap.

The map and strip use the dashboard’s route geometry and milepost anchors.
I‑25 road ribbons stop at MM 270, the last calibrated anchor, even though
the tracked segment extends to MM 271. A plow’s milepost is an estimate.
Its card matches reports at that milepost and in that direction. If the
direction is unknown, only direction-neutral reports apply.

## Sources and freshness

The layers do **not** represent one simultaneous observation. The live page
pauses automatic requests in a hidden tab. **Sync now** checks the application
again; it does not trigger CDOT collection or bypass the shared weather caches.

| Layer | What the page checks | When the data stops being current |
| --- | --- | --- |
| [Plows](winter-watch-pilot.md) | Stored CDOT snapshot every 30 seconds | Pilot age limit of 15 minutes. Check stale corridors separately. |
| Road reports | Stored CDOT check time and recent incident records every two minutes | Both the check and the last match must be less than an hour old. Ended reports drop out earlier. |
| Roadside weather | Latest usable reading per Colorado station via Iowa State’s Iowa Environmental Mesonet (IEM) every five minutes | Labeled delayed at 30 minutes and removed at two hours, measured from observation time. |
| Radar | Regional IEM NEXRAD N0Q composite every five minutes while enabled and the map is ready | Removed 20 minutes after the frame timestamp. |

Road reports include active closures, restrictions, weather and vehicle
incidents. The page flags partial responses, omits expired reports and
withholds map overlays when a corridor hits the 1,000-record response limit.
No reports is not evidence of dry pavement.

The **Roadside weather** cards cover CO 7 and Berthoud on I‑25 and
Silverthorne, Georgetown, Floyd Hill and Genesee on I‑70 when readings are
available. Match each colored dot to its purple-ringed map pin, or select a
card to locate it. Hover or focus the pin for the nearest estimated milepost.
Squares mark pavement temperature and circles mark air temperature on a
shared scale. The windsock responds to gust speed (sustained wind if gusts
are unavailable), not wind direction. Pavement and air temperatures,
surface description, wind, gusts and visibility are local measurements.
The 32°F reference is not an ice warning. Neither a station reading nor
a radar echo determines the road color.

## Weather delivery

The [experimental reader](dashboard-sidecar-operations.md) shares separate
in-memory caches for two routes under
`/dashboard-experimental-api/winter-watch/weather/`. Concurrent readers
share each refresh, including failures. Each source is checked on demand
at most once per five-minute interval per reader. There is no scheduled
weather ingestion or database history.

- `observations` reads the public IEM `CO_RWIS` feed. A failed read sets
  `failed` and retains only unexpired readings with their original times.
  A successful empty result is distinct from a failed read.
- `radar` returns the frame time, expiry, bounds and PNG filename. The
  reader tries the preceding five-minute slot and, if not yet published,
  one earlier slot. Some IEM archive edges redirect to `iem.weather.im`.
  Only one HTTP 302 to that exact HTTPS host and the same N0Q file is
  accepted, within the original timeout. Station reads never redirect.
  The reader crops the mosaic server-side. With no usable frame,
  metadata returns HTTP 503. The visible map starts on the latest scan.
  Once two consecutive scans have arrived, it loops recent, unexpired
  scans in memory. **Show latest** stops the loop. Gaps reset the sequence
  and reduced motion keeps the latest scan still unless playback is requested.
  Looping adds no radar requests. A failed refresh does not extend
  the lifetime of either radar or station readings. A request for
  `radar/{file}` can only read the
  current or previous unexpired image; a miss returns 404 without fetching
  an archive file.

If a layer is unavailable, check its timestamp and use **Sync now**. For
persistent failures, inspect the corresponding reader logs and IEM availability.
Other layers can remain useful. No direct CDOT weather request is needed.

## Recorded storms

The slider shows radar time in Mountain Time. A **Road highlights** button
jumps to the first frame at or after the stored report or snapshot. The
archive uses packaged radar images and road records, not the live APIs.
It contains no historical or simulated plow tracks.

**Play Dec 5 storm** opens `dec5.html?play=1` at the first frame and loops
the archive, pausing briefly on the final frame. With reduced motion, use
**Play radar** to start manually. Scrubbing, choosing a highlight or hiding
the tab pauses playback.

- **December 5, 2026** (`dec5.html`): 2:30–11 p.m. MST in 15-minute steps,
  opening at 4:30 p.m. I‑70 includes the westbound Floyd Hill closure at
  MM 247, an eastbound closure near Dillon and chain laws. A report is shown
  from the first eligible frame until its recorded end. The westbound chain
  law has no recorded end in the extract, so the overlay stops at the last
  stored observation. I‑25 has radar but no selected road records that day.
- **December 9, 2026** (`dec9.html`): 4:45–5:45 p.m. MST in five-minute
  steps, opening at 5:15 p.m. One CDOT snapshot, captured at 5:13 p.m.,
  first appears at 5:15. It includes I‑25 high wind and I‑70 wet areas
  with icy spots, a passenger traction requirement and two station readings.
  Its capture time stays fixed as radar advances.

See [browser testing](browser-testing.md) for the loopback review and
automated checks. Normal builds use the checked-in files without contacting
the radar archive.

## Regenerate the radar files

Only for deliberate archive updates, use Python with Pillow 12.2 installed
in an isolated environment. These commands contact IEM.

```bash
python3 scripts/geometry/build-winter-radar-replay.py scripts/tests/fixtures/winter-watch-radar
python3 scripts/geometry/build-winter-radar-replay.py scripts/tests/fixtures/winter-watch-radar \
  --start 2026-12-05T21:30:00Z --step-minutes 15 --frames 35 --manifest dec5.json
```

The generator fetches PNGs and world files for the curated window, crops the Colorado region, and resamples the rows to Web Mercator. Each sequence has a JSON manifest and paletted transparent PNGs. Keep the frame list and bounds together when replacing the sequence. The source is the [Iowa Environmental Mesonet NEXRAD archive](https://mesonet.agron.iastate.edu/docs/nexrad_mosaic/) from Iowa State University. IEM publishes its [usage terms](https://mesonet.agron.iastate.edu/disclaimer.php).

The December 5 road fixture comes from the site's archived CDOT timeline. The request used `corridor=I70`, `windowMinutes=840`, and `asOf=2026-12-06T09:00:00Z`. The fixture retains reports with bounded intervals that intersect the replay, and the rendered geometry uses the source mileposts and direction.
