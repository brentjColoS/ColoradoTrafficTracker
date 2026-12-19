# Winter Watch conditions and storm replay

The local Winter Watch overview puts the selected CDOT report above the map with its direction, mileposts and a link to details. Outlined road ribbons follow the calibrated highway line for ranged reports. Single-milepost reports use a marker. Selecting a section on the map or the report strip updates the highlighted report in both places.

Use the live overview at `/dashboard-experimental/winter-watch/?overview=1&live=1`. Open **Storm replay** and choose a date.

- **December 5, 2026** opens at 4:30 p.m. MST and covers 2:30–11 p.m. in 15-minute steps. Archived CDOT records include the westbound Floyd Hill closure at MM 247, an eastbound closure near Dillon, and chain law reports. A report enters at the first radar frame on or after its first stored observation, then leaves when its recorded end passes. The westbound chain law has no recorded end in this extract, so its overlay stops at the last stored observation. I‑25 has radar coverage in the same replay window. The selected CDOT records describe I‑70.
- **December 9, 2026** opens at 5:15 p.m. MST and covers 4:45–5:45 p.m. in five-minute steps. The recorded CDOT snapshot enters the view at the first radar frame after its 5:13 p.m. capture. Replay keeps its capture timestamp visible when the underlying radar advances.

## Data and rendering

- The live map has independent Radar, Road conditions, and Plows controls. Radar draws beneath the road. Each highway stretch has a single primary color, ordered by closure, ice, snow, wind, and wet pavement. Traction and chain laws are dashed amber markings along the same line. Closures interrupt the markings. Single-milepost reports remain points, and details retain the report's actual direction. The live view uses the CDOT plow snapshot API. Replay pairs the same map styling with historical road and radar records.
- While the live preview is open, it checks the current IEM regional mosaic and the CDOT winter-driving and station feeds at five-minute intervals. It displays the radar observation time and stops showing a frame after 20 minutes. The road layer uses only active, mapped CDOT segments within one hour of their reported update. Weather station summaries use pavement temperature and gust readings made within the last 30 minutes at in-range mileposts. The direct pavement report takes precedence over a generic incident label on an overlapping range.
- Shared pavement reports also resolve conflicting directional incidents on overlapping mileposts. When reports agree on the condition category, their original descriptions and timestamps stay in the details. Explicit CDOT closures and avalanche reports retain their own map colors.
- Each road report panel has a single milepost strip per corridor, matching the map colors and dashed law markings. The totals measure only the milepost ranges drawn on the map and count point reports separately. The road condition and law totals can overlap.
- The optional Stations layer shows the reported CDOT station locations for the selected corridor. The two station summary values locate their source pins. A selected pin shows its time and measured values. The live and replay links carry the corridor selection between views.
- The live preview uses the existing stored incidents and latest CDOT check reads. The outlined green line marks the full tracked corridor. Current, complete reports add colored ribbons, with amber for traction or chain laws and pink for closures. A missing condition cannot establish dry pavement.
- The range projector reuses the directional catalog (I‑25 version 1 and I‑70 version 2), calibrated milepoints and the dashboard's existing line-slicing functions. I‑25 ribbons stop at the last calibrated anchor at MM 270. The dashboard's advertised corridor bound extends to MM 271.
- The live plow card estimates a milepost from that same calibration and uses the pilot's road-matching distance limits. It shows reported pavement and laws that cover that milepost and direction. A stopped plow whose direction is unknown only shows direction-neutral reports. Nearby station readings retain their own milepost and observation time. Their mapped pins are selectable from the card, which also shows the distance between the mileposts.
- An opaque plow keeps its report number for the browser visit across refreshes, so the map, selected card, and speed chart identify the same plow even when the upstream list order changes.
- In the replay, CDOT reported wet areas with icy spots from MM 206 to about MM 259.78 after clipping. A passenger traction requirement overlapped MM 206–228. Equivalent adjacent reports are joined before ranges with different facts are split. Temperature measurements at individual stations provide local context.
- Replay resolves road snapshots by capture time and uses separately timestamped radar frames. The December 9 fixture has one road snapshot. Additional captures can be inserted chronologically in the replay data to show real changes in reported conditions.
- Road highlights link the selected corridor's archived observations to the first radar frame at or after each report or snapshot. Each button shows the original CDOT timestamp. The slider shows the radar frame time.
- The radar frames are cropped IEM NEXRAD N0Q composites. MapLibre draws them over a subdued basemap and beneath the road layers. Each frame is requested locally from the preview as a static image. Replay uses neither the live application API nor a direct browser request to the radar archive.
- The generator interpolates the archived reflectivity grid at display scale, uses a continuous color ramp, and feathers the edge of each echo. The original bounds and missing source cells remain intact. Playback briefly fades between adjacent radar frames. Scrubbing selects the timestamped frame directly. CDOT reports supply the pavement and traction-law labels.

A small development spike verified the road/radar registration on the I‑70 corridor, the radar switch, and scrubbing across the CDOT capture time. The reflectivity raster supplies weather context. The CDOT road ranges determine the pavement labels.

## Run the live preview

Use Node and a Python environment with Pillow 12.2 installed.

```bash
WINTER_WATCH_PREVIEW_PYTHON=/path/to/venv/bin/python node scripts/tests/winter-watch-live-preview.cjs
```

The runner binds to loopback on port 8890. It shares cached upstream results across open tabs and refreshes them on demand. The radar request tries two recent five-minute timestamps to allow for archive publication lag. Restart the process after changing the server or data modules.

## Regenerate the radar files

Use Python with Pillow 12.2 installed in an isolated environment.

```bash
python3 scripts/geometry/build-winter-radar-replay.py scripts/tests/fixtures/winter-watch-radar
python3 scripts/geometry/build-winter-radar-replay.py scripts/tests/fixtures/winter-watch-radar \
  --start 2026-12-05T21:30:00Z --step-minutes 15 --frames 35 --manifest dec5.json
```

The generator fetches PNGs and world files for the curated window, crops the Colorado region, and resamples the rows to Web Mercator. Each sequence has a JSON manifest and paletted transparent PNGs. Keep the frame list and bounds together when replacing the sequence. The source is the [Iowa Environmental Mesonet NEXRAD archive](https://mesonet.agron.iastate.edu/docs/nexrad_mosaic/) from Iowa State University. IEM publishes its [usage terms](https://mesonet.agron.iastate.edu/disclaimer.php).

The December 5 road fixture comes from the site's archived CDOT timeline. The request used `corridor=I70`, `windowMinutes=840`, and `asOf=2026-12-06T09:00:00Z`. The fixture retains reports with bounded intervals that intersect the replay, and the rendered geometry uses the source mileposts and direction.

## Experimental review

The local fixture serves the archive route and its image allowlist. Experimental delivery needs a separate review of the exact integration revision, the cache and deployment plan for live weather, and the archived CDOT captures. Review the rendering and route behavior under the actual sidecar base path, and use the service health and rollback procedure in [the experimental delivery workflow](experimental-delivery-workflow.md). The stored plow API exposes the current snapshot. Storm replay currently includes archived radar and road reports.
