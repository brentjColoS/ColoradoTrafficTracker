# Winter Watch conditions and storm replay

Open `/dashboard-experimental/winter-watch/` for the current overview. Select
I‑25 or I‑70, then choose **Storm replay** to see the same corridor on a
recorded date. The date links and **Back to live Winter Watch** preserve
that choice. No query flag is required.

## Reading the live map

**Radar**, **Road conditions**, **Plows** and **Stations** are separate
layers. The green line identifies the monitored highway, not a clear road.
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
| Roadside weather | Every five minutes, prefer CDOT stations on each corridor with current coverage. Otherwise use Iowa State’s Iowa Environmental Mesonet (IEM) for that corridor. | CDOT: station update under 30 minutes and check under 25 minutes. IEM: delayed at 30 minutes, removed after two hours from observation. |
| Pavement reports | Current CDOT winter driving ranges, checked separately from station temperatures and incident notices | Remove after 30 minutes without a successful check or when no longer listed. A confirmed report can have an earlier update time. |
| Radar | Regional IEM NEXRAD N0Q composite every five minutes while enabled and the map is ready | Removed 20 minutes after the frame timestamp. |

Road reports include active closures, restrictions, weather and vehicle
incidents. The page flags partial responses, omits expired reports and
withholds map overlays when a corridor hits the 1,000-record response limit.
No reports is not evidence of dry pavement.

With more than six stations, **Roadside weather** highlights the coldest
pavement and highest gust on each corridor. Expand for every station or
select a card to locate it. CDOT timestamps are feed updates, not guaranteed
sensor observation times. IEM timestamps are observations. The backup covers
CO 7 and Berthoud on I‑25 and Silverthorne, Georgetown, Floyd Hill and Genesee
on I‑70 when available. We never fill individual fields from a different
station or source. Pavement and air temperatures,
surface description, wind, gusts and visibility are local measurements.
The 32°F reference is not an ice warning. Neither a station reading nor
a radar echo determines the road color.

## Weather delivery

The [experimental reader](dashboard-sidecar-operations.md#current-weather-handoff)
serves two routes under `/dashboard-experimental-api/winter-watch/weather/`.
Only IEM uses network reads here. Concurrent readers share each IEM refresh,
including failures, at most once per five minutes per source.

- `observations` reads a bounded current-only file. Each station has a
  `source` and CDOT stations have a `marker`. The `surface` array gives
  separate road reports. A null `pavementCheckedAt` indicates no usable
  check, not dry pavement. The optional handoff never sends history.
  If either corridor lacks current stations, the reader consults IEM
  `CO_RWIS` only for uncovered corridors. A failed IEM read sets `failed`
  and retains unexpired observations without invalidating CDOT results.
- `radar` returns the frame time, expiry, bounds and PNG filename. The
  reader tries the preceding five-minute slot and, if not yet published,
  one earlier slot. Some IEM archive edges redirect to `iem.weather.im`.
  Only one HTTP 302 to that exact HTTPS host and the same N0Q file is
  accepted, within the original timeout. Station reads never redirect.
  The reader crops the same national mosaic server-side, extending the live
  view about 200 miles beyond each edge of the original regional crop.
  The browser keys cached images by time and bounds. With no usable frame,
  metadata returns HTTP 503. A request for `radar/{file}` can only read the
  current or previous unexpired image; a miss returns 404 without fetching
  an archive file.

If a layer is unavailable, check its timestamp and use **Sync now**. For
persistent failures, inspect the corresponding reader logs and IEM availability.
Other layers can remain useful. No direct CDOT weather request is needed.

Live and replay radar fade into the basemap at the edge of the regional
crop. This is a display boundary, not a change in precipitation. Neither
tracked corridor is in the fade. Archived frames retain their recorded bounds.

## Recorded storms

**Plow replay · Dec 21–22** (`dec21.html`) opens at the selected corridor's
peak, or 34 plows at 5:53 a.m. MST on December 22, 2026 for both corridors.
Play at 60×, change speed, drag the activity timeline or jump to a possible
formation. Reduced motion starts paused and steps through recorded positions.
The clock follows completed checks, not the current date. Only compatible
consecutive moving reports follow a directional path. The missed 1:33 a.m.
check stays blank. No live reports, weather, radar or synthetic fixes are added.

The owner confirmed display of this attributed CDOT via COtrip replay.
`scripts/tests/fixtures/winter-watch-dec21.json` holds check times, stale
corridors and tuples of event-only ordinal, highway, direction, distance in
tenths of a mile along the corresponding geometry, whole mph and observation
time. Both times are Unix seconds. Unknown directions use the shared road.
Rounding can change inferred groupings. Do not add raw fixes, equipment
identifiers or the private archive to a dashboard build.

For the **radar replays**, the slider shows Mountain Time. A **Road highlights** button
jumps to the first frame at or after the stored report or snapshot. The
two pages use packaged radar images and road records, not live APIs or plow tracks.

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
