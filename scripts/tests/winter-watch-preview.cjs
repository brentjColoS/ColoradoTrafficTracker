"use strict";

// Winter Watch preview and experimental packaging use the dashboard's
// fonts, route assets and public USGS map tiles.
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createWinterWatchModel } = require("./winter-watch-model.cjs");
const { createWinterWatchLiveClient } = require("./winter-watch-live-client.cjs");
const { createPlowMotion } = require("./winter-watch-plow-motion.cjs");
const { reportPanel: liveReportPanel, createWinterWatchReport } = require("./winter-watch-report-preview.cjs");
const { speedBoard: liveSpeedBoard, createWinterWatchSpeedBoard } = require("./winter-watch-speed-board.cjs");
const { conditionsMarkup, conditionSummaryMarkup, createConditionPanel } = require("./winter-watch-conditions.cjs");
const { createConditionModel } = require("./winter-watch-condition-model.cjs");
const { stormReplayMarkup, storms, createStormReplay } = require("./winter-watch-storm-replay.cjs");
const { createRadarLayer } = require("./winter-watch-radar-layer.cjs");
const { createLiveWeather, liveLayerControls, liveStationPanel, roadsidePanel } = require("./winter-watch-live-weather.cjs");
const { shortcutStyle } = require("./winter-watch-shortcut-preview.cjs");

const root = path.resolve(__dirname, "../..");
const staticRoot = "api-service/src/main/resources/static/dashboard/";
const routesRoot = "routes-service/src/main/resources/routes/";
const renderer = "vendor/maplibre-gl/6.10.0/";
const assets = new Map([
  ...["dashboard.css", "readability.css", "browser-motion.css"].map(name =>
    ["/" + name, [staticRoot + name, "text/css"]]),
  ...["browser-theme.js", "browser-motion.js", "incident-types.js", "corridor-map-data.js", "corridor-map-style.js"].map(name =>
    ["/" + name, [staticRoot + name, "text/javascript"]]),
  ...["interstate-25.svg", "interstate-70.svg"].map(name =>
    ["/" + name, [staticRoot + name, "image/svg+xml"]]),
  ...["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs", "maplibre-gl.css"].map(name =>
    ["/" + renderer + name, [staticRoot + renderer + name, name.endsWith(".css") ? "text/css" : "text/javascript"]])
]);

function replayScript(archive) {
  if (!archive) return "null";
  if (archive.plows) {
    const {plowTimeline, createPlowReplay} = require("./winter-watch-plow-replay.cjs");
    const {checks} = require("./fixtures/winter-watch-dec21.json");
    return `(conditions, format, reduced, radar, pathBearing) => (${createPlowReplay})(
      (${plowTimeline})(${JSON.stringify(checks).replaceAll("<", "\\u003c")}, conditions.replayPosition, pathBearing), format, reduced)`;
  }
  return '(...options) => (' + createStormReplay.toString() + ')(' + JSON.stringify(archive) + ', ...options)';
}

const pageTemplate = (assetHref, overview) => `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex,nofollow">
<title>Winter Watch · ${overview?.archive ? overview.archive.date + " storm replay" : overview?.live ? "Roads, weather and plows" : overview ? "Road overview" : "Fixture preview"}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${assetHref}${renderer}maplibre-gl.css">
<link rel="stylesheet" href="${assetHref}dashboard.css">
<link rel="stylesheet" href="${assetHref}readability.css">
<link rel="stylesheet" href="${assetHref}browser-motion.css">
<script src="${assetHref}browser-motion.js" defer></script>
<script src="${assetHref}browser-theme.js" defer></script>
<script src="${assetHref}incident-types.js" defer></script>
<script src="${assetHref}corridor-map-data.js" defer></script>
<script src="${assetHref}corridor-map-style.js" defer></script>
<style>
.winter-mode {
  display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
  min-height: 34px; padding: 0 10px; border: 1px solid var(--line-strong);
  border-radius: 8px; background: color-mix(in srgb, var(--gold) 9%, var(--panel));
  color: var(--control-accent-text); font-size: var(--read-small); font-weight: 600;
}
[data-winter-symbol] { display: inline-flex; align-items: center; color: var(--incident-weather); }
[data-winter-symbol] svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; }
.shield { width: 20px; height: 19px; vertical-align: middle; }
.winter-summary[hidden], .winter-direction-detail[hidden], .winter-roster[hidden], .sightings[hidden], .total-box[hidden], .overview-stats[hidden] { display: none; }
body:not([data-winter-overview]) .winter-summary .corridor-metrics { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.winter-summary .metric-icon.mini-plow { color: var(--gold-data); fill: currentColor; }
.winter-summary .metric-note { display: block; color: var(--muted); font: var(--read-small)/1.3 var(--font-mono); margin-top: 3px; white-space: normal; }
.watch {
  display: grid; grid-template-columns: minmax(285px, 330px) minmax(0, 1fr);
  min-height: 530px; overflow: hidden; margin-bottom: 7px;
}
.rail { padding: 14px; display: flex; flex-direction: column; gap: 14px; border-right: 1px solid var(--line); }
.rail h1, .rail p, .sightings h2, .chart-placement h2 { margin: 0; }
.rail h1 { font-size: var(--read-heading); letter-spacing: -.025em; display: flex; align-items: center; gap: 8px; }
.rail p { color: var(--muted); font-size: var(--read-small); }
.winter-direction-detail { display: grid; gap: 8px; }
.winter-direction-detail h2 { margin: 0; font-size: var(--read-body); }
.winter-direction-detail .range-control { width: fit-content; }
.winter-direction-detail .range-control button { min-height: 30px; font-size: var(--read-small); }
.direction-list { display: grid; gap: 7px; }
.direction-card { width: 100%; padding: 9px 10px; text-align: left; border-radius: 8px; color: var(--ink); background: var(--panel); border: 1px solid var(--line); cursor: pointer; }
.direction-card[aria-pressed="true"] { background: color-mix(in srgb, var(--gold) 9%, var(--panel)); border-color: var(--gold-data); }
.direction-card .stat-head { font-size: var(--read-small); }
.direction-card .stat-head > span { display: flex; align-items: center; gap: 7px; }
.direction-card .bar { margin: 7px 0; }
.direction-card .details { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 3px 8px; }
.direction-card .details strong { color: var(--ink); font-weight: 600; }
.direction-card .incident-direction { font-size: 11px; }
.eyebrow { font: 600 var(--read-small)/1.4 var(--font-mono); text-transform: uppercase; color: var(--muted); letter-spacing: .035em; }
.total-box { display: flex; align-items: end; justify-content: space-between; border-bottom: 1px solid var(--line); padding-bottom: 14px; }
.total { font-size: clamp(42px, 4vw, 58px); line-height: 1; font-weight: 800; letter-spacing: -.04em; }
.total-label { display: block; font-size: var(--read-small); color: var(--muted); margin-top: 5px; }
.big-plow { width: 55px; height: 55px; color: var(--gold-data); margin: 0 0 3px; fill: currentColor; }
.by-corridor { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.corridor-stat { min-width: 0; }
.corridor-stat + .corridor-stat { border-left: 1px solid var(--line); padding-left: 12px; }
.stat-head { display: flex; gap: 6px; align-items: center; justify-content: space-between; font-weight: 700; }
.stat-head strong { font-size: 24px; }
.direction { display: grid; grid-template-columns: 35px 18px 1fr; align-items: center; gap: 6px; margin: 6px 0; font: 11px var(--font-mono); color: var(--muted); }
.bar { height: 5px; border-radius: 5px; background: var(--line); overflow: hidden; }
.bar i { display: block; height: 100%; background: var(--gold-data); border-radius: 5px; }
.status-strip { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 10px 0; border-block: 1px solid var(--line); }
.status-strip strong { font-size: 22px; display: block; }
.status-strip span { font-size: var(--read-small); color: var(--muted); }
.source { display: flex; align-items: center; justify-content: space-between; gap: 7px; font: 11px var(--font-mono); color: var(--muted); }
.source-dot { display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: var(--forest-soft); }
.source-dot.degraded { background: var(--gold-data); }
.selection { padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel-muted); min-height: 83px; }
.selection[data-selected="true"] { border-color: var(--incident-weather); }
.selection strong { display: block; font-size: 16px; margin: 4px 0; }
.selection .eyebrow { color: var(--incident-weather); }
.selection .plow-report-name, .sighting[data-selected="true"] .plow-report-name,
.report-row[data-selected="true"] .plow-report-name { color: var(--incident-weather); }
.details { font: 12px/1.6 var(--font-mono); color: var(--muted); }
.map-wrap { display: grid; min-width: 0; grid-template-rows: auto minmax(365px, 1fr) auto; }
.map-wrap header { flex-wrap: wrap; gap: 6px 12px; min-height: 42px; }
.map-wrap header p { font-size: var(--read-small); }
.map-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.map-controls .refresh-button { font-size: var(--read-small); }
.map-wrap .range-control button { padding-inline: 12px; font-size: var(--read-small); }
.map-wrap .corridor-map-stage { min-height: 365px; }
#winter-reset-control[hidden] { display: none; }
#winter-reset-view svg { display: block; margin: auto; color: #162c26; }
body[data-focus="I25"] .watch, body[data-focus="I70"] .watch { min-height: 540px; }
body[data-focus="I25"] .watch .map-wrap, body[data-focus="I70"] .watch .map-wrap { grid-template-rows: auto minmax(410px, 1fr) auto; }
.map-wrap .corridor-map-status { font-size: 11px; max-width: min(280px,calc(100% - 64px)); }
.corridor-map-status b { display: block; color: var(--incident-weather); margin-bottom: 3px; }
.mini-plow { width: 19px; height: 19px; vertical-align: middle; color: var(--gold-data); fill: currentColor; }
.plow-pin { --ring: #aebfca; --pin-bg: #0b2421; }
.plow-pin[data-direction="EB"] { --ring: #4cd9ff; }
.plow-pin[data-direction="WB"] { --ring: #ffc342; }
.plow-pin[data-direction="NB"] { --ring: #65e5a2; }
.plow-pin[data-direction="SB"] { --ring: #ff8da2; }
.plow-pin[data-motion="unknown"] { --ring: #aebfca; }
.plow-pin[data-motion="stopped"] { --ring: #f8f7ed; }
.plow-tag {
  display: inline-flex; flex: none; align-items: center; gap: 4px; padding: 3px 6px;
  color: var(--ring); background: var(--pin-bg); border-radius: 5px;
  border: 1px solid color-mix(in srgb, var(--ring) 68%, var(--pin-bg));
  font: 750 14px/1 var(--font-body, sans-serif); letter-spacing: 0;
}
.plow-tag.plow-pin > svg { width: 17px; height: 17px; }
.plow-marker.plow-pin {
  --pin-size: 36px;
  display: grid; place-items: center; box-sizing: border-box; padding: 0;
  width: var(--pin-size); height: var(--pin-size); overflow: visible;
  background: var(--pin-bg); color: #fffcef; border: 3px solid var(--ring);
  border-radius: 50%; box-shadow: 0 0 0 4px var(--pin-bg), 0 2px 7px #001d1b80;
}
.plow-marker { cursor: pointer; z-index: 1; }
.plow-identifier {
  position: absolute; left: 50%; top: 50%; translate: -50% -50%;
  transform: translate(var(--label-x, 0px), var(--label-y, -39px));
  min-width: 26px; padding: 2px 6px; box-sizing: border-box;
  border: 1.5px solid var(--ring); border-radius: 12px;
  background: var(--pin-bg); color: #fffcef; box-shadow: 0 1px 4px #001d1b80;
  font: 750 14px/18px var(--font-mono); text-align: center; white-space: pre;
  pointer-events: auto;
}
#map:not([data-identifiers]) .plow-identifier, [data-no-label] .plow-identifier { display: none; }
@media (max-width: 48rem) {
  [data-winter-overview][data-live-watch][data-winter-overview-report-detail="true"] .watch .map-wrap {
    grid-template-rows: auto 460px auto;
  }
}
.plow-pin > svg { width: 78%; height: 78%; fill: currentColor; pointer-events: none; }
.plow-pin[data-grouped-away="true"] { visibility: hidden; pointer-events: none; }
.plow-leaders { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 0; pointer-events: none; }
.plow-leader { stroke: var(--ring); stroke-width: 1.5; stroke-linecap: round; }
.plow-pin .plow-crew-icon, .plow-pin[data-formation] .plow-single-icon { display: none; }
.plow-pin[data-formation] .plow-crew-icon { display: block; width: 94%; height: 94%; }
.corridor-map .plow-pin[data-formation] { z-index: 2; }
.plow-pin[data-plow-count]::after, .plow-marker[data-motion="stopped"]::after {
  content: attr(data-plow-count); position: absolute; top: -8px; right: -10px;
  min-width: 20px; padding: 0 4px; box-sizing: border-box; text-align: center;
  background: var(--ring); color: var(--pin-bg); border: 1.5px solid var(--pin-bg);
  font: 800 13px/17px var(--font-body, sans-serif); border-radius: 20px;
}
.plow-pin[data-plow-count]:not([data-formation])::after {
  background: var(--pin-bg); color: #fffcef; border-color: var(--ring);
}
.plow-pin[data-plow-count][data-count-left]::after {
  top: auto; bottom: -8px; right: auto; left: -10px;
}
.plow-marker[data-motion="stopped"]::after {
  content: ""; height: 18px; min-width: 18px; top: -6px; right: -7px;
  background: linear-gradient(var(--pin-bg) 0 0) 4px center / 3px 8px no-repeat,
    linear-gradient(var(--pin-bg) 0 0) 9px center / 3px 8px no-repeat, var(--ring);
}
.corridor-map .plow-marker:is([data-selected=true], :focus-visible) {
  z-index: 3; outline: 2px solid #fff; outline-offset: 1px;
}
.corridor-map .plow-marker:focus-visible { z-index: 4; }
.travel-bearing { position: absolute; inset: 0; pointer-events: none; transform: rotate(var(--heading)); }
.travel-arrow {
  position: absolute; left: 50%; top: -25px; translate: -50% 0;
  width: 24px; height: 20px; fill: var(--ring); stroke: var(--pin-bg);
  stroke-width: 3; stroke-linejoin: round; paint-order: stroke fill;
}
.plow-marker:not([data-heading=true]) .travel-bearing { display: none; }
.plow-marker[data-in-transit] .travel-tip { animation: plow-advance 2.2s ease-in-out infinite; }
@keyframes plow-advance {
  0%, 65%, 100% { transform: translateY(0); opacity: 1; }
  25% { transform: translateY(2px); opacity: .25; }
  48% { transform: translateY(-1px); opacity: 1; }
}
.plow-key { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.plow-key:empty { display: none; }
.plow-key span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.plow-key i { height: 12px; width: 12px; border: 3px solid var(--ring); background: var(--pin-bg);
  box-sizing: border-box; border-radius: 50%; box-shadow: 0 0 0 1px var(--pin-bg); }
.plow-key .crew-total { font-weight: 700; }
#plow-space { white-space: normal; }
.crew-total svg { --pin-bg: #0b2421; --ring: #ffc342; width: 22px; height: 22px;
  background: var(--pin-bg); color: #fffcef; border-radius: 50%; }
.plow-name-layer { position: absolute; inset: 0; z-index: 1; pointer-events: none; }
.plow-name-tag {
  position: absolute; inset: 0 auto auto 0; z-index: 1; overflow: hidden; width: max-content;
  visibility: hidden; border-radius: 5px; --tag-in-x: 0%; --tag-in-y: 0%;
}
.plow-name-leader {
  position: absolute; top: -.75px; left: 0; height: 1.5px; transform-origin: left center;
  background: var(--gold-data); box-shadow: 0 0 0 1px var(--panel);
  opacity: 0; transition: opacity .18s ease;
}
.plow-name-tag[data-placed="true"][data-open="true"] + .plow-name-leader { opacity: 1; }
.plow-name-tag[data-placed="true"] { visibility: visible; }
.plow-name-tag[data-side="above"] { --tag-in-y: 100%; }
.plow-name-tag[data-side="below"] { --tag-in-y: -100%; }
.plow-name-tag[data-side="left"] { --tag-in-x: 100%; }
.plow-name-tag[data-side="right"] { --tag-in-x: -100%; }
.plow-name-label {
  display: block; padding: 4px 8px; border: 1px solid var(--gold-data); border-radius: 5px;
  background: var(--panel); color: var(--ink); white-space: nowrap; font: 700 11px/1.25 var(--font-mono);
  transform: translate(var(--tag-in-x), var(--tag-in-y)); opacity: 0;
}
.plow-name-tag[data-placed="true"] .plow-name-label {
  transition: transform .24s cubic-bezier(.22,.7,.26,1), opacity .18s ease;
}
.plow-name-tag[data-open="true"] .plow-name-label { transform: translate(0, 0); opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .plow-name-tag[data-placed="true"] .plow-name-label, .plow-name-leader { transition: none; }
}
.sightings { display: grid; grid-template-columns: 190px repeat(3, minmax(0, 1fr)); align-items: center; overflow: hidden; margin-bottom: 7px; }
.sightings h2 { padding: 10px 14px; font-size: var(--read-heading); }
.sightings .eyebrow { font-size: 11px; }
.sighting { border: 0; border-left: 1px solid var(--line); text-align: left; color: var(--ink); background: transparent; padding: 9px 12px; min-height: 56px; display: flex; align-items: center; gap: 9px; cursor: pointer; }
.sighting strong { font-size: var(--read-small); display: block; }
.sighting small { font: 11px var(--font-mono); color: var(--muted); }
.sighting svg { width: 26px; height: 26px; color: var(--gold-data); fill: currentColor; flex-shrink: 0; }
.sighting[data-selected=true] { background: var(--panel-muted); }
.winter-roster { overflow: hidden; margin-bottom: 7px; }
.winter-roster .route-incidents { padding-block: 8px; }
.winter-roster .route-incidents table { min-width: 34rem; }
.winter-roster .route-incidents th:nth-child(1) { width: 31%; }
.winter-roster .route-incidents th:nth-child(2) { width: 15%; }
.winter-roster .route-incidents th:nth-child(3) { width: 18%; }
.winter-roster .route-incidents th:nth-child(4) { width: 18%; }
.winter-roster .route-incidents th:nth-child(5) { width: 18%; }
.winter-roster .report-row[data-selected="true"] { background: color-mix(in srgb, var(--gold-data) 12%, var(--panel)); }
.report-select { display: inline-flex; align-items: center; gap: 8px; padding: 3px 0; color: var(--control-link, var(--forest)); font: inherit; font-weight: 600; background: none; border: 0; cursor: pointer; text-align: left; }
.report-select .mini-plow { width: 25px; height: 25px; flex-shrink: 0; }
.winter-roster .report-select:hover { text-decoration: underline; }
.chart-placement .comparison-header { display: flex; justify-content: space-between; gap: 10px; align-items: center; flex-wrap: wrap; }
.chart-placement h2 { font-size: var(--read-heading); margin: 0; }
.chart-placement .chart-lane { --chart-height: 100px; }
body[data-focus] .chart-placement .chart-lane[data-corridor] { --chart-height: 145px; }
.chart-placement .chart-canvas-wrap { padding: 6px 12px; display: grid; align-items: center; }
.chart-placement .chart-canvas-wrap svg { width: 100%; height: 100%; max-height: 150px; }
body[data-focus="I70"] .chart-placement .chart-lane[data-corridor="I70"] { border-top: 0; }
.demo-controls { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-top: 7px; font-size: var(--read-small); color: var(--muted); }
.demo-controls label { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.demo-controls select { background: var(--panel); border: 1px solid var(--line-strong); padding: 6px; color: var(--ink); border-radius: 8px; }
.demo-controls .refresh-button { font-size: var(--read-small); }
body[data-live-watch] :is(.demo-controls, .chart-placement, .map-controls, .corridor-map-key .corridor-map-flow-swatch) { display: none; }
body[data-live-watch] .corridor-map-key > span:has(.corridor-map-flow-swatch) { display: none; }
@media (max-width: 64rem) {
  .watch { grid-template-columns: minmax(275px, 300px) minmax(0, 1fr); }
  .sightings { grid-template-columns: 155px repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 48rem) {
  .watch { grid-template-columns: minmax(0, 1fr); }
  .rail { border-right: 0; border-bottom: 1px solid var(--line); }
  .map-wrap { grid-template-rows: auto 400px auto; }
  body[data-focus="I25"] .watch .map-wrap, body[data-focus="I70"] .watch .map-wrap { grid-template-rows: auto 390px auto; grid-row: 1; }
  body[data-focus="I25"] .watch .rail, body[data-focus="I70"] .watch .rail { border-top: 1px solid var(--line); border-bottom: 0; }
  body:not([data-winter-overview]) .winter-summary .corridor-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sightings { grid-template-columns: 1fr; }
  .sighting { border-left: 0; border-top: 1px solid var(--line); }
}
</style>
${overview ? "<style>" + overview.css + "</style>" : ""}
</head>
<body${overview ? ' data-winter-overview' : ""}${overview?.live ? ' data-live-watch data-winter-overview-state="loading"' : ""}${overview?.archive ? ' data-storm-replay' : ""}${overview?.archive?.plows ? ' data-plow-replay' : ""}>
__DASHBOARD_ICONS__
__DASHBOARD_HEADER__
<main class="dashboard-shell">
  __DASHBOARD_TOOLBAR__
  ${overview?.summary ?? `<section class="winter-summary corridor-summary-grid" id="winter-summary" aria-label="Focused winter corridor summary" hidden>
    <article class="corridor-summary" data-corridor="I25">__I25_SIGN__<dl class="corridor-metrics" id="i25-winter-metrics"></dl></article>
    <article class="corridor-summary" data-corridor="I70">__I70_SIGN__<dl class="corridor-metrics" id="i70-winter-metrics"></dl></article>
  </section>`}
  ${overview?.header ?? ""}
  ${overview?.returnBar ?? ""}
  ${overview?.archive ? stormReplayMarkup(overview.archive, overview.initialCorridor) : ""}
  <section class="watch comparison-panel" aria-label="Winter Watch">
    <aside class="rail">
      <div><h1><span data-winter-symbol></span> <span id="watch-title">Winter Watch</span></h1><p id="watch-subtitle">Reported plows on tracked corridors</p></div>
      ${overview && !overview.live ? overview.rail : ""}
      <div class="total-box" id="total-box"><div><div class="eyebrow">Reported snowplows</div><div class="total" id="total">–</div><span class="total-label" id="total-label">Loading reports</span></div><svg class="big-plow" viewBox="0 0 50 50" aria-hidden="true"><use href="#snowplow"/></svg></div>
      <div class="overview-stats" id="overview-stats"><div class="eyebrow">By corridor and direction</div><div class="by-corridor" id="corridor-stats"></div></div>
      <div class="status-strip overview-stats" id="motion-stats"></div>
      ${overview?.live ? "" : '<section class="winter-direction-detail" id="direction-detail" aria-label="Direction breakdown" hidden></section>'}
      <div class="source"><span><i class="source-dot" id="source-dot"></i><span id="source-state">Checking reports</span></span><span id="age">—</span></div>
      ${overview?.live ? liveReportPanel : `<div class="selection" aria-live="polite" id="selection"><div class="eyebrow">Selected report</div><strong>Select a plow</strong><div class="details">Choose an icon on the map or a sighting below.</div></div>`}
      ${overview?.live ? overview.rail : ""}
      ${overview?.live && !overview.archive ? liveStationPanel : ""}
      <p>A reported position does not establish that a lane has been plowed or is safe to travel.</p>
    </aside>
    <div class="map-wrap corridor-map-panel">
      <header>
        <div><h2 id="map-title">I-25 &amp; I-70 · Winter operations</h2><p id="map-subtitle">${overview?.live ? "Loading tracked corridors" : "Actual tracked route geometry · Illustrative traffic and snowplows"}</p></div>
        ${overview?.live ? '<div class="range-control winter-map-directions" role="group" aria-label="Filter plows by direction" id="direction-detail" hidden></div>' : ""}
        ${overview?.live ? "" : `<div class="map-controls">
          <button type="button" class="refresh-button" id="replay-toggle" aria-describedby="map-note" disabled>Play replay</button>
          <div class="range-control" role="group" aria-label="Replay speed">
            <button type="button" data-replay-rate="1" aria-label="Real pace, one times" aria-pressed="false" title="Distance based on reported speed">1×</button>
            <button type="button" data-replay-rate="4" aria-label="Four times pace" aria-pressed="false" title="Slightly faster replay">4×</button>
            <button type="button" data-replay-rate="16" aria-label="Review pace, sixteen times" aria-pressed="true" class="active" title="Faster visual review">16×</button>
          </div>
          <div class="range-control" role="group" aria-label="Map layers"><button type="button" data-layer="traffic" aria-pressed="false">Traffic</button><button type="button" data-layer="plows" aria-pressed="false">Snowplows</button><button type="button" data-layer="both" class="active" aria-pressed="true">Both</button></div>
        </div>`}
        ${overview?.live && (!overview.archive || overview.archive.plows) ? '<button type="button" class="refresh-button winter-identifiers" id="winter-identifiers" aria-controls="map" aria-pressed="true" title="Show plow letters. On for the first minute unless you change it.">Identifiers</button>' : ""}
        ${overview?.live && !overview.archive ? liveLayerControls : ""}
        ${overview?.live ? conditionSummaryMarkup : ""}
      </header>
      <div class="corridor-map-stage"><div id="map" class="corridor-map" aria-labelledby="map-title"></div><div class="plow-name-layer" id="plow-names" aria-hidden="true"></div><p class="corridor-map-status" id="map-note"><b id="map-note-title">Loading map</b><span id="map-note-detail"></span></p></div>
      <div id="winter-reset-control" class="maplibregl-ctrl maplibregl-ctrl-group" hidden>
        <button type="button" id="winter-reset-view" title="Reset view" aria-label="Reset view" aria-controls="map">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
        </button>
      </div>
      <footer class="corridor-map-key" aria-label="Map legend">
        ${overview?.live ? "" : `<span><i class="corridor-map-flow-swatch is-above" aria-hidden="true"></i>Above expected</span>
        <span><i class="corridor-map-flow-swatch is-expected" aria-hidden="true"></i>Expected</span>
        <span><i class="corridor-map-flow-swatch is-slowing" aria-hidden="true"></i>Slowing</span>`}
        ${overview && !overview.live ? '<span><i class="winter-overview-legend-closure" aria-hidden="true"></i>Snow report</span>' : ""}
        ${overview?.live ? '<span class="winter-corridor-key">Tracked corridor</span>' : ""}
        <div id="plow-key" class="plow-key" data-overview-plow-key></div>
        <span id="plow-space" hidden>Plows close together? Select a letter or a plow below to bring it forward.</span>
        ${overview?.live ? '<span id="winter-map-stale-key" hidden><i class="winter-stale-swatch" aria-hidden="true"></i> Last known position</span><span id="winter-condition-map-key" hidden></span>' : ""}
        ${overview?.live && !overview.archive ? '<span id="winter-live-station-legend" hidden>Weather station</span>' : ""}
        ${overview?.live && !overview.archive ? '<span id="winter-pavement-status" hidden></span>' : ""}
      </footer>
    </div>
  </section>
  ${overview?.live ? conditionsMarkup + liveSpeedBoard : ""}
  ${overview?.live && !overview.archive ? roadsidePanel : ""}
  ${overview?.brief ?? ""}
  <section class="sightings incident-panel" id="sightings" aria-label="Recent sightings"${overview?.live ? " hidden" : ""}><h2>Recent sightings<br><span class="eyebrow">Illustrative only</span></h2></section>
  ${overview?.live ? "" : `<section class="winter-roster incident-panel" id="winter-roster" aria-labelledby="roster-title" hidden>
    <article class="route-incidents"><header><h2 id="roster-title">Current reported plows</h2><span class="incident-count" id="roster-count"></span></header>
      <div class="incident-table-wrap"><table><thead><tr><th scope="col">Report · Select to locate</th><th scope="col">Direction</th><th scope="col">Reported speed</th><th scope="col">Motion</th><th scope="col">Observation</th></tr></thead><tbody id="roster-rows"></tbody></table></div>
    </article>
  </section>`}
  ${overview?.archive?.plows ? '<footer class="winter-credit">Plow reports: CDOT via COtrip · Possible formations are inferred, not confirmed assignments.</footer>' :
    overview?.live ? '<footer class="winter-credit">Roads, plows and stations: CDOT via COtrip · Additional station data: NOAA MADIS via Iowa State · Radar: Iowa Environmental Mesonet</footer>' : `<section class="chart-placement comparison-panel" aria-label="Traffic graph placement"><header class="comparison-header"><h2>Corridor Speed vs 3-Month Baseline</h2><span class="eyebrow">Illustrative placement · Existing graphs retained</span></header>__CHART_LANES__</section>
  <div class="demo-controls"><label>Fixture scenario <select id="scenario"><option value="fresh">Recent reports</option><option value="empty">Complete empty</option><option value="stale">Stale observations</option><option value="unavailable">Unavailable</option></select><button class="refresh-button" type="button" id="advance">Next observation →</button></label><span>Synthetic replay · <a href="https://www.svgrepo.com/svg/490222/snow-plow-truck" target="_blank" rel="noopener">Plow icon (CC0)</a></span></div>`}
</main>
<svg class="icon-sprite" aria-hidden="true"><symbol id="winter-travel-arrow" viewBox="0 0 24 20">
  <path id="winter-arrow-shell" d="M12 2 22 18 12 14 2 18Z"/>
  <path id="winter-arrow-tip" d="M12 5 17 13.8 12 11.7 7 13.8Z" stroke="none" fill="white" fill-opacity=".88"/>
</symbol></svg>
<svg class="icon-sprite" aria-hidden="true"><symbol id="winter-crew" viewBox="0 0 40 40">
  <use href="#snowplow" x="11" y="0" width="25" height="25" style="color:var(--ring)"/>
  <use href="#snowplow" x="2" y="13" width="28" height="28" stroke="var(--pin-bg)" stroke-width="3" paint-order="stroke"/>
</symbol></svg>
<!-- Snow Plow Truck by SVG Repo (CC0), adapted only to use currentColor.
     https://www.svgrepo.com/svg/490222/snow-plow-truck -->
<svg class="icon-sprite" aria-hidden="true"><symbol id="snowplow" viewBox="0 0 50 50"><path fill="currentColor" d="M23.8125 5C22.863281 5 22.058594 5.664063 21.875 6.59375L21.375 9L14.46875 9C11.996094 9 9.882813 10.835938 9.53125 13.28125L8.125 23.09375C6.34375 23.496094 5 25.097656 5 27L5 30L10 30L10 28C10 27.449219 10.449219 27 11 27L15 27C15.550781 27 16 27.449219 16 28L16 30L34 30L34 28C34 27.449219 34.449219 27 35 27L39 27C39.550781 27 40 27.449219 40 28L40 30L45 30L45 27C45 25.097656 43.65625 23.496094 41.875 23.09375L40.46875 13.28125C40.117188 10.832031 38.003906 9 35.53125 9L28.625 9L28.15625 6.59375C27.96875 5.664063 27.136719 5 26.1875 5 Z M 14.46875 11L35.53125 11C37.011719 11 38.289063 12.09375 38.5 13.5625L39.40625 20L10.59375 20L11.5 13.5625C11.710938 12.09375 12.984375 11 14.46875 11 Z M 7 14C5.898438 14 5 14.898438 5 16L5 20C5 20.773438 5.449219 21.449219 6.09375 21.78125C6.167969 21.742188 6.238281 21.695313 6.3125 21.65625L7.40625 14 Z M 42.59375 14L43.6875 21.65625C43.761719 21.695313 43.832031 21.742188 43.90625 21.78125C44.550781 21.449219 45 20.773438 45 20L45 16C45 14.898438 44.101563 14 43 14 Z M 2 32C1.710938 32 1.441406 32.125 1.25 32.34375C1.058594 32.5625 0.957031 32.871094 1 33.15625C1.953125 39.769531 0.0820313 43.574219 0.0625 43.625C-0.0585938 43.933594 0 44.289063 0.1875 44.5625C0.375 44.835938 0.667969 45 1 45L49 45C49.328125 45 49.625 44.835938 49.8125 44.5625C50 44.289063 50.054688 43.933594 49.9375 43.625C49.917969 43.578125 48.085938 39.746094 49 33.125C49.039063 32.839844 48.941406 32.5625 48.75 32.34375C48.558594 32.125 48.289063 32 48 32Z"/></symbol></svg>
<script id="winter-watch-geometry" type="application/json">__ROUTE_GEOMETRY__</script>
<script type="module">
const createModel = (${createWinterWatchModel.toString()});
const createLiveClient = (${createWinterWatchLiveClient.toString()});
const app = (${browserApp.toString()});
const examples = ${overview?.live ? "[]" : JSON.stringify(demoReports)};
const createRoadContext = ${overview?.live
    ? 'options => (' + overview.createRoadContext.toString() + ')(' + JSON.stringify(overview.roadPaths) + ', ' + overview.incidentLimit + ', options)'
    : "null"};
const overview = ${overview ? 'callbacks => (' + overview.createWinterWatchOverview.toString() + ')(' + JSON.stringify(overview.routes) + ', callbacks, createRoadContext)' : "null"};
const createReportPanel = ${overview?.live ? "(" + createWinterWatchReport.toString() + ")" : "null"};
const createSpeedBoard = ${overview?.live ? "(" + createWinterWatchSpeedBoard.toString() + ")" : "null"};
const createConditions = ${overview?.live ? '(' + createConditionPanel.toString() + ')' : "null"};
const conditionModel = ${overview?.live ? '(' + createConditionModel.toString() + ')' : "null"};
const conditionRoutes = ${JSON.stringify(overview?.conditionRoutes ?? null)};
const replay = ${replayScript(overview?.archive)};
const radarLayer = ${overview?.live ? '(' + createRadarLayer.toString() + ')' : "null"};
const liveWeather = ${overview?.live && !overview.archive ? '(' + createLiveWeather.toString() + ')' : "null"};
const module = await import("${assetHref}${renderer}maplibre-gl.mjs").catch(() => null);
app(module ? (module.default || module) : null, createModel(), createLiveClient, overview, createReportPanel, createSpeedBoard,
  conditionRoutes ? (mapData, observationTime) => createConditions(conditionModel(mapData, conditionRoutes), observationTime) : null,
  replay, radarLayer, liveWeather, examples, (${createPlowMotion.toString()}));
</script>
</body></html>`;

function dashboardFragment(source, pattern, label) {
  const fragment = source.match(pattern)?.[0];
  if (!fragment) throw new Error("Winter Watch preview: missing dashboard " + label);
  return fragment;
}

function illustrativeChart(source, code) {
  const lane = dashboardFragment(source, new RegExp('<div class="chart-lane" data-corridor="'+code+'">\\s*<div class="lane-label">[\\s\\S]*?<\\/div>'), code+" chart label");
  const points = code === "I25"
    ? "M0 30L60 33 120 29 180 39 240 24 300 28 360 35 420 29 480 29 540 35 600 30 660 30 720 39 780 28 840 24 900 35 1000 29"
    : "M0 52L60 49 120 53 180 61 240 48 300 52 360 45 420 43 480 49 540 63 600 52 660 57 720 50 780 60 840 53 900 55 1000 51";
  const baseline = code === "I25" ? "M0 32L140 27 225 34 360 31 475 28 565 36 710 30 850 34 1000 29" : "M0 48L140 50 225 46 360 48 475 45 565 49 710 47 850 50 1000 48";
  return lane+'<div class="chart-canvas-wrap"><svg viewBox="0 0 1000 85" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12H1000M0 40H1000M0 68H1000" stroke="currentColor" stroke-opacity=".12" stroke-dasharray="4 4"/><path d="'+baseline+'" fill="none" stroke="currentColor" stroke-opacity=".42" stroke-dasharray="5 6"/><path d="'+points+'" fill="none" stroke="var('+(code==="I25"?"--gold-data":"--rose")+')" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg></div></div>';
}

async function readRoute(code) {
  const file = path.join(root, routesRoot, code.toLowerCase() + ".geojson");
  const geometry = JSON.parse(await fs.readFile(file, "utf8"));
  if (geometry.type !== "LineString" || geometry.coordinates.length < 2) throw new Error("Expected corridor LineString for " + code);
  return [code, geometry];
}

async function readConditionRoutes(routes) {
  const { corridorAnchors } = require("./dashboard-preview.cjs");
  const entries = await Promise.all(routes.map(async ([code, geometry]) => {
    const version = code === "I25" ? "v1" : "v2";
    const file = path.join(root, routesRoot, "directional", version, code.toLowerCase() + ".geojson");
    const {features} = JSON.parse(await fs.readFile(file, "utf8"));
    return [code, {geometry, directional: Object.fromEntries(features.map(feature => [feature.properties.direction, feature.geometry])),
      anchors: corridorAnchors[code].map(([mileMarker, longitude, latitude]) => ({mileMarker, longitude, latitude}))}];
  }));
  return Object.fromEntries(entries);
}

async function createPage({ dashboardHref = "https://coloradotraffictracker.net/dashboard/", assetHref = "./", overviewPreview = false, liveOverview = false, initialCorridor = null, archive = null } = {}) {
  // Re-use the actual chrome, controls and icon sprite instead of maintaining
  // lookalike copies. The fixture does not execute dashboard ingestion or reads.
  const [source, routes] = await Promise.all([
    fs.readFile(path.join(root, staticRoot, "index.html"), "utf8"),
    Promise.all(["I25", "I70"].map(readRoute))
  ]);
  const icons = dashboardFragment(source, /<svg class="icon-sprite"[^>]*>[\s\S]*?<\/svg>/, "icon sprite");
  let header = dashboardFragment(source, /<header class="site-header">[\s\S]*?<\/header>/, "header")
    .replace(/href="(\.\/|why\.html|system\.html|data\.html|api\.html)"/g, (_, href) =>
      'href="' + dashboardHref + (href === "./" ? "" : href) + '"');
  const originalToolbar = dashboardFragment(source, /<section class="dashboard-toolbar"[^>]*>[\s\S]*?<\/section>/, "toolbar");
  const initialStatus = liveOverview ? "Checking CDOT plow reports…" : "Winter Watch · Demo data";
  const syncTitle = liveOverview ? "Refresh the latest stored plow and winter road reports" : "Advance a synthetic observation.";
  const toolbar = originalToolbar
    .replace(/(<\/div>\s*<div class="toolbar-status">)/,
      '<span class="winter-mode"><span data-winter-symbol></span>Winter Watch</span>$1')
    .replace(/(<span id="statusText"[^>]*>)[^<]*(<\/span>)/, "$1" + initialStatus + "$2")
    .replace(/(id="refreshButton"[^>]*title=")[^"]*"/, '$1' + syncTitle + '"');
  if (!toolbar.includes('class="winter-mode"') || !toolbar.includes('data-corridor-focus="ALL"') || !toolbar.includes('id="refreshButton"')) {
    throw new Error("Winter Watch preview: dashboard toolbar contract changed");
  }
  const sign = code => dashboardFragment(source, new RegExp('<article id="'+code.toLowerCase()+'Summary"[^>]*>\\s*(<div class="route-sign-card"[\\s\\S]*?<\\/div>)'), code+" summary road sign")
    .match(/<div class="route-sign-card"[\s\S]*?<\/div>/)[0].replace(/<button[^>]*id="i70VariableLimitBadge"[^>]*><\/button>/, "");
  let overview = null;
  if (overviewPreview) {
    const params = new URLSearchParams({ "winter-watch": liveOverview ? "live" : "sample" });
    if (["I25", "I70"].includes(initialCorridor)) params.set("corridor", initialCorridor);
    const returnPath = `${dashboardHref}?${String(params).replaceAll("&", "&amp;")}`;
    header = header.replace(/<a class="active" href="([^"]*)" aria-current="page">Dashboard<\/a>/,
      '<a href="$1">Dashboard</a>').replaceAll(`href="${dashboardHref}"`, `href="${returnPath}" data-winter-back`);
    const page = require("./winter-watch-overview-preview.cjs");
    const storm = liveOverview ? storms.get(archive) : null;
    overview = {
      ...page,
      live: liveOverview,
      header: storm?.plows ? "" : liveOverview ? page.liveHeader : page.header,
      returnBar: storm?.plows ? "" : page.returnShortcut(returnPath),
      rail: liveOverview ? page.liveRail : page.rail,
      brief: liveOverview ? page.liveBrief : page.brief,
      initialCorridor,
      archive: storm,
      conditionRoutes: liveOverview ? await readConditionRoutes(routes) : null,
      css: [shortcutStyle, ...await Promise.all([
        fs.readFile(path.join(__dirname, "winter-watch-overview-preview.css"), "utf8"),
        fs.readFile(path.join(__dirname, "winter-watch-return-scene.css"), "utf8"),
        liveOverview ? fs.readFile(path.join(__dirname, "winter-watch-report-preview.css"), "utf8") : "",
        liveOverview ? fs.readFile(path.join(__dirname, "winter-watch-speed-board.css"), "utf8") : "",
        liveOverview ? fs.readFile(path.join(__dirname, "winter-watch-conditions.css"), "utf8") : ""
      ])].join("\n")
    };
  }
  const geometry = JSON.stringify(Object.fromEntries(routes)).replaceAll("<", "\\u003c");
  return pageTemplate(assetHref, overview).replace("__ROUTE_GEOMETRY__", () => geometry)
    .replace("__DASHBOARD_ICONS__", () => icons)
    .replace("__DASHBOARD_HEADER__", () => header)
    .replace("__DASHBOARD_TOOLBAR__", () => toolbar)
    .replace("__I25_SIGN__", () => sign("I25"))
    .replace("__I70_SIGN__", () => sign("I70"))
    .replace("__CHART_LANES__", () => ["I25", "I70"].map(code => illustrativeChart(source, code)).join(""))
    .replace(/src="(interstate-(?:25|70)\.svg)"/g, (_, file) => 'src="' + assetHref + file + '"');
}

function createSidecarPage({ overviewPreview = false, liveOverview = false, initialCorridor = null, archive = null } = {}) {
  return createPage({ dashboardHref: "../", assetHref: "../", overviewPreview, liveOverview, initialCorridor, archive });
}

const demoReports = [
    {id:"demo-1",route:"I25",fraction:.20,direction:"SB",speed:32,name:"Fresh Plowder"},
    {id:"demo-2",route:"I25",fraction:.46,direction:"NB",speed:25},
    {id:"demo-3",route:"I25",fraction:.78,direction:"NB",speed:0},
    {id:"demo-4",route:"I70",fraction:.12,direction:"EB",speed:31,name:"Darth Blader"},
    {id:"demo-5",route:"I70",fraction:.27,direction:"WB",speed:22,name:"Eisenplower"},
    {id:"demo-6",route:"I70",fraction:.45,direction:"EB",speed:27,name:"Snowtorious B.I.G."},
    {id:"demo-7",route:"I70",fraction:.68,direction:"WB",speed:19},
    {id:"demo-8",route:"I70",fraction:.83,direction:"Unknown",speed:null}
  ];
async function browserApp(renderer, model, createLiveClient, createOverview, createReportPanel, createSpeedBoard,
  createConditions, createReplay, createRadar, createWeather, initialReports, createMotion) {
  const $ = id => document.getElementById(id);
  const icon = '<svg class="plow-single-icon" viewBox="0 0 50 50" aria-hidden="true"><use href="#snowplow"/></svg>';
  const pinIcon = icon + '<svg class="plow-crew-icon" viewBox="0 0 40 40" aria-hidden="true"><use href="#winter-crew"/></svg>';
  const pinMotion = report => report.speed == null ? "unknown" : report.speed === 0 ? "stopped" : "moving";
  function stylePin(element, report, group) {
    element.classList.add("plow-pin");
    element.dataset.direction = report.direction;
    element.dataset.motion = pinMotion(report);
    if (group) element.dataset.plowCount = group.members.length;
    else delete element.dataset.plowCount;
    if (group?.formation) element.dataset.formation = "true";
    else delete element.dataset.formation;
  }
  function plowKey(key, items, groups) {
    const directions = new Set(items.map(p => p.speed === 0 ? "Stopped" :
      p.speed == null || p.direction === "Unknown" ? "Unknown" : p.direction));
    const crews = [...groups].filter(group => group.formation);
    const legend = [];
    for (const name of ["EB", "WB", "NB", "SB", "Stopped", "Unknown"]) {
      if (!directions.has(name)) continue;
      const swatch = document.createElement("i");
      swatch.className = "plow-pin";
      swatch.dataset.direction = name;
      if (name === "Stopped") swatch.dataset.motion = "stopped";
      const label = document.createElement("span");
      label.append(swatch, name === "Unknown" ? "Speed or direction unknown" : model.directionNames[name] ?? name);
      legend.push(label);
    }
    if (crews.length) {
      const crew = document.createElement("span");
      crew.className = "crew-total";
      crew.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><use href="#winter-crew"/></svg>';
      crew.append(crews.length + (crews.length === 1 ? " possible crew" : " possible crews") +
        " · " + crews.reduce((count, group) => count + group.members.length, 0) + " plows");
      legend.push(crew);
    }
    key.replaceChildren(...legend);
  }
  // Reserve the pointer only on its leading side, so parallel plows can stay close.
  function pinFootprint(pin, size) {
    const element = pin.getElement();
    const parts = [{x: 0, y: 0, r: size / 2 + 4}];
    const heading = markerPoses.get(pin)?.screenHeading;
    if (heading != null) {
      const angle = heading * Math.PI / 180;
      parts.push({x: 30 * Math.sin(angle), y: -30 * Math.cos(angle), r: 12});
    }
    if (element.dataset.plowCount || element.dataset.motion === "stopped") {
      const side = element.hasAttribute("data-count-left") ? -1 : 1;
      parts.push({x: side * (size / 2 - 3), y: -side * (size / 2 - 5), r: 10});
    }
    return parts;
  }
  const identifierSizes = new WeakMap();
  function placeIdentifier(label, point, width, height, reserved) {
    const fits = (dx, dy) => {
      const x = point.x + dx, y = point.y + dy;
      if (x < label.w + 3 || x > width - label.w - 3 ||
          y < label.h + 3 || y > height - label.h - (width < 640 ? 50 : 26)) return false;
      if (x + label.w > width - 46 && y - label.h < mapControlsBottom() + 2) return false;
      return reserved.every(p => Math.abs(p.x - x) > label.w + p.w + 3 ||
        Math.abs(p.y - y) > label.h + p.h + 3);
    };
    // Keep a legal slot through bends. Only letters move to make room for traffic.
    if (label.offset && fits(...label.offset)) return label.offset;
    for (const gap of [47, 78]) {
      for (const shift of [0, 22, -22, 44, -44]) {
        const dx = Math.max(label.w + 3 - point.x, Math.min(shift, width - 3 - label.w - point.x));
        for (const side of [label.side, -label.side]) {
          const dy = side * (gap + label.h);
          if (fits(dx, dy)) return [dx, dy];
        }
      }
    }
  }
  // A marker's transform creates its own stacking context. Keep all leaders
  // in one plane above the road but below every marker, including the selected one.
  const leaders = new Map();
  let leaderLayer;
  function drawLeader(pin, point, dx, dy) {
    let line = leaders.get(pin);
    if (!dx && !dy) {
      line?.remove();
      leaders.delete(pin);
      return;
    }
    const element = pin.getElement();
    if (!line) {
      const ns = "http://www.w3.org/2000/svg";
      if (!leaderLayer) {
        leaderLayer = document.createElementNS(ns, "svg");
        leaderLayer.classList.add("plow-leaders");
        leaderLayer.setAttribute("aria-hidden", "true");
        map.getCanvasContainer().append(leaderLayer);
      }
      line = document.createElementNS(ns, "line");
      line.classList.add("plow-leader", "plow-pin");
      leaderLayer.append(line);
      leaders.set(pin, line);
    }
    line.dataset.direction = element.dataset.direction;
    line.dataset.motion = element.dataset.motion;
    line.setAttribute("x1", point.x);
    line.setAttribute("y1", point.y);
    line.setAttribute("x2", point.x + dx);
    line.setAttribute("y2", point.y + dy);
  }
  function followPin(pin) {
    const offset = identifierSizes.get(pin.getElement())?.offset;
    if (offset && leaders.has(pin)) drawLeader(pin, map.project(pin.getLngLat()), ...offset);
  }
  function layoutIdentifiers() {
    if (!mapReady) return;
    const {clientWidth: width, clientHeight: height} = map.getContainer();
    const enabled = identifiers?.getAttribute("aria-pressed") === "true";
    const reserved = [], visiblePins = [], stationObstacles = [];
    let crowded = false;
    // Reserve every truck before placing any letters. Never change a truck's
    // projected position, even when several reports share a single road point.
    for (const pin of markers.values()) {
      const element = pin.getElement();
      const point = map.project(pin.getLngLat());
      if (element.dataset.groupedAway || point.x < 0 || point.y < 0 || point.x > width || point.y > height) {
        drawLeader(pin, null, 0, 0);
        element.toggleAttribute("data-no-label", true);
        continue;
      }
      crowded ||= visiblePins.some(other => Math.hypot(point.x - other.point.x, point.y - other.point.y) < 44);
      visiblePins.push({pin, point, element});
      const gap = element.dataset.heading === "true" ? 47 : 34;
      stationObstacles.push({x: point.x, y: point.y, w: gap, h: gap});
      if (enabled) {
        for (const part of pinFootprint(pin, 36)) {
          reserved.push({x: point.x + part.x, y: point.y + part.y, w: part.r, h: part.r});
        }
      }
    }
    for (const {pin, point, element} of visiblePins) {
      const label = identifierSizes.get(element);
      const offset = enabled && label && placeIdentifier(label, point, width, height, reserved);
      element.toggleAttribute("data-no-label", !offset);
      if (!offset) {
        if (enabled && label) crowded = true;
        drawLeader(pin, null, 0, 0);
        continue;
      }
      const [dx, dy] = offset;
      if (label.offset !== offset) {
        element.style.setProperty("--label-x", dx + "px");
        element.style.setProperty("--label-y", dy + "px");
        label.offset = offset;
      }
      drawLeader(pin, point, dx, dy);
      const box = {x: point.x + dx, y: point.y + dy, w: label.w, h: label.h};
      reserved.push(box);
      stationObstacles.push({...box, w: box.w + 10, h: box.h + 10});
    }
    weather?.arrangeStations(stationObstacles);
    $("plow-space").hidden = !crowded;
  }
  const reduceMotion = window.BrowserMotion?.media() ?? matchMedia("(prefers-reduced-motion: reduce)");
  const returnScene = $("winter-return-shortcut");
  if (returnScene) {
    let visible = false;
    const updateScene = () => returnScene.toggleAttribute("data-visible", visible && !document.hidden);
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updateScene();
    }).observe(returnScene);
    document.addEventListener("visibilitychange", updateScene);
  }
  const reportInterval = 5200, manualTravelTime = 1300;
  const query = new URLSearchParams(location.search);
  const live = Boolean(createReportPanel) || (location.pathname.startsWith("/dashboard-experimental/") && query.get("live") === "1");
  const previewRoute = createOverview && ["I25", "I70"].includes(query.get("corridor")) ? query.get("corridor") : "both";
  const previewScenario = createOverview && query.get("state") === "fresh" ? "fresh" : "empty";
  const liveClient = live ? createLiveClient(window.fetch.bind(window)) : null;
  const observationTime = new Intl.DateTimeFormat("en-US", {timeZone: "America/Denver", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short"});
  let liveSnapshot = null, liveTimer = 0, liveBusy = false;
  let lastGroupCheck, localPrevious;
  const groupsById = new Map();
  function groupSnapshot(snapshot, motionStart) {
    groupsById.clear();
    if (!conditions || snapshot?.status !== "FRESH") {
      lastGroupCheck = localPrevious = null;
      return;
    }
    // Page refreshes are more frequent than the collector. Only distinct checks count.
    if (snapshot.completedAt !== lastGroupCheck?.completedAt) localPrevious = lastGroupCheck;
    // Once the API supplies starts it can also expire them on a repeat read.
    if (motionStart) localPrevious = null;
    const previousCheck = motionStart ?? localPrevious;
    const reports = snapshot.reports.filter(p => !snapshot.staleCorridors.includes(p.route));
    lastGroupCheck = {...snapshot, reports};
    for (const group of conditions.plowGroups(reports, snapshot.completedAt, previousCheck)) {
      for (const member of group.members) groupsById.set(member.id, group);
    }
    return previousCheck;
  }
  let reports = live ? [] : initialReports;
  let corridor = previewRoute, direction = "all", layer = live ? "plows" : "both", scenario = live ? (createOverview ? "loading" : "unavailable") : createOverview ? previewScenario : "fresh", step = 0, selected = null;
  let map, mapReady = false, mapFailed = false;
  let corridorBounds = null;
  const resetControl = $("winter-reset-control");
  const mapControlsBottom = () => resetControl.hidden ? 73 : 112;
  function resetView() {
    map.stop();
    resetControl.hidden = true;
    map.resize();
  }
  const reportNumbers = new Map();
  let nextReportNumber = 1;
  const reportNumber = report => reportNumbers.get(report.id);
  let replayEnabled = !live && !createOverview && !reduceMotion.matches, replayFinished = false, reportTimer = 0, replayRate = 16;
  if (live) document.body.dataset.liveWatch = "";
  let transition = null, animationFrame = 0, resumeOnVisible = false;
  const routes = JSON.parse($("winter-watch-geometry").textContent);
  const measuredRoutes = {}, markers = new Map();
  const markerPoses = new WeakMap();
  const nameTags = new Map();
  let namesUntil = 0, nameMapLayout, nameTagTimer;
  const empty = {type:"FeatureCollection",features:[]};
  const mapData = window.CorridorMapData.create({emptyCollection:empty, types:window.IncidentTypes});
  const conditions = createConditions?.(mapData, observationTime);
  const radar = createRadar?.(reduceMotion);
  const replay = createReplay?.(conditions, observationTime, reduceMotion, radar, model.pathBearing);
  const motion = replay?.plows ? createMotion(conditions.plowPath) : conditions && !replay
    ? createMotion(conditions.plowPath, conditions.plowApproach, conditions.plowJoin) : null;
  const located = new Set();
  let leg = null, firstSeen, onScreen = true, movingPins = false;
  const animateLeg = () => leg && !reduceMotion.matches;
  const legProgress = () => replay?.plows ? replay.progress : motion.progress(leg, Date.now());
  const movementPath = id => !located.has(id) && leg?.paths.get(id);
  const estimating = id => Boolean(animateLeg() && movementPath(id) && legProgress() < 1);
  const weather = createWeather?.(radar, conditions, observationTime, () =>
    applyTheme(document.documentElement.dataset.theme));
  const plowToggle = $("winter-live-plows");
  const identifiers = $("winter-identifiers");
  if (identifiers) {
    const showIdentifiers = enabled => {
      identifiers.setAttribute("aria-pressed", String(enabled));
      $("map").toggleAttribute("data-identifiers", enabled);
      if (mapReady) layoutIdentifiers();
    };
    showIdentifiers(true);
    const intro = setTimeout(() => showIdentifiers(false), 60_000);
    identifiers.addEventListener("click", () => {
      clearTimeout(intro);
      showIdentifiers(identifiers.getAttribute("aria-pressed") !== "true");
    });
  }
  const overview = createOverview?.({ selectScenario, live, observationTime, onConditions: conditions?.setReports, replay });
  const sharedMapStyle = window.CorridorMapStyle.create({emptyCollection:empty, usgsBasemap:{
    tileUrl:"https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}",
    overviewTileUrl:null, detailMinZoom:0, maxZoom:16, attribution:"USGS The National Map"
  }}).mapStyle;
  function mapStyle(theme) {
    const style = sharedMapStyle(theme);
    const dark = theme === "dark";
    if (conditions) {
      const casing = style.layers.find(entry => entry.id === "corridor-casing");
      const route = style.layers.find(entry => entry.id === "corridor-route");
      Object.assign(casing.paint, {"line-color": "#222c42", "line-width": 9, "line-opacity": 1});
      Object.assign(route.paint, {"line-color": "#78c15c", "line-width": 5});
    }
    const topo = style.layers.find(entry => entry.id === "base-map");
    if (topo && (replay || weather?.visible())) {
      const background = style.layers.find(entry => entry.id === "map-background");
      background.paint["background-color"] = dark ? "#1c293d" : "#e4eaf2";
      Object.assign(topo.paint, {
        "raster-brightness-min": dark ? .12 : .26,
        "raster-brightness-max": dark ? .76 : .94,
        "raster-contrast": .04,
        "raster-saturation": -.56,
        "raster-opacity": .9
      });
    } else if (topo) {
      Object.assign(topo.paint, {"raster-brightness-min": 0, "raster-brightness-max": dark ? .62 : 1,
        "raster-saturation": dark ? -.35 : 0, "raster-contrast": 0, "raster-opacity": 1});
    }
    return style;
  }
  document.querySelectorAll("[data-winter-symbol]").forEach(el=>el.appendChild(window.IncidentTypes.svg(document,"Snow")));
  const routeName = code => model.routes[code].name;
  const markerNumber = new Intl.NumberFormat("en-US", {maximumFractionDigits: 1});
  function plowLabel(report) {
    const index = reportNumber(report);
    const {name, code} = model.plowAlias(index);
    const marker = conditions?.milepostForPlow(report)?.marker;
    const location = Number.isFinite(marker) ? "Near MM " + markerNumber.format(marker) : "MM unavailable";
    const road = routeName(report.route) + (report.direction === "Unknown" ? "" : " " + report.direction);
    const motion = pinMotion(report);
    const badge = '<span class="plow-pin plow-tag" aria-hidden="true" data-direction="' + report.direction +
      '" data-motion="' + motion + '">' + icon + code + '</span>';
    return {name, code, index, road, marker, location, badge, motion};
  }
  const reportPanel = createReportPanel?.({
    dateFormat: observationTime,
    routeName,
    directionNames: model.directionNames,
    motion: model.motion,
    reportNumber, plowLabel, select, clearSelection, archived: replay?.plows,
    locate: id => select(id, true),
    openRoadReport: id => conditions.openReport(id),
    openStation: weather?.locateStation
  });
  function liveScenario() {
    const stale = liveSnapshot?.staleCorridors ?? [];
    return scenario === "fresh" && (corridor === "both" ? stale.length > 0 : stale.includes(corridor)) ? "stale" : scenario;
  }
  const isReportStale = report => scenario !== "fresh" || Boolean(liveSnapshot?.staleCorridors.includes(report.route));
  const currentView = () => model.view(reports, { corridor, direction, scenario: live ? liveScenario() : scenario, retainStale: live });
  const activeRoutes = () => currentView().codes;
  const visible = () => currentView().shown;
  const displaySpeed = value => value == null ? "Speed unknown" : value + " mph";
  function reportTitle(report, fallback) {
    if (!report.name) return fallback;
    const name = report.name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    return '<span class="plow-report-name">' + name + '</span>';
  }
  const value = number => number == null ? "–" : number;
  const observationLabel = report => live ? observationTime.format(new Date(report.observedAt)) :
    overview ? overview.positionLabel(report.route) : "Demo report " + (step + 1);
  const stat = (name, count) => '<div><strong>'+value(count)+'</strong><span>'+name+'</span></div>';
  const bar = (count, total) => '<div class="bar" aria-hidden="true"><i style="width:'+(total?100*count/total:0)+'%"></i></div>';
  const directionBadge = dir => '<span class="incident-direction" data-direction="'+(dir==="Unknown"?"U":dir[0])+'" title="'+model.directionNames[dir]+'">'+(dir==="Unknown"?"?":'<svg aria-hidden="true"><use href="#icon-arrow"/></svg>'+dir)+'</span>';
  const speedBoard = createSpeedBoard?.({
    dateFormat: observationTime, directionBadge, plowLabel,
    select: id => select(id), locate: id => select(id, true)
  });
  const metric = (name, count, symbol, note, unit="") => '<div class="corridor-metric"><svg class="metric-icon '+(symbol==="snowplow"?"mini-plow":"")+'" aria-hidden="true"'+(symbol==="snowplow"?' viewBox="0 0 50 50"':'')+'><use href="#'+symbol+'"/></svg><dt>'+name+'</dt><dd><span>'+value(count)+'</span>'+(count!=null&&unit?' <small>'+unit+'</small>':'')+'<small class="metric-note">'+note+'</small></dd></div>';
  function renderOverview(view) {
    $("total").textContent=value(view.totals.count);
    $("total-label").textContent=view.known?"Across both tracked corridors":"No current count";
    const assetPrefix = /\/winter-watch\/(?:index\.html)?$/.test(location.pathname) ? "../" : "./";
    $("corridor-stats").innerHTML=view.byRoute.map(route=>'<div class="corridor-stat"><div class="stat-head"><span><img class="shield" src="'+assetPrefix+'interstate-'+route.code.slice(1)+'.svg" alt=""> '+route.name+'</span><strong>'+value(route.count)+'</strong></div>'+route.directions.map(d=>'<div class="direction"><span>'+(d.direction==="Unknown"?"Unk.":d.direction)+'</span><b>'+value(d.count)+'</b>'+bar(d.count,route.count)+'</div>').join("")+'</div>').join("");
    $("motion-stats").innerHTML=stat("Moving",view.totals.moving)+stat("Stationary",view.totals.stationary)+stat("Unknown speed",view.totals.unknownSpeed);
    // Show reports from both corridors before adding a third sample.
    const sample = view.byRoute.map(route=>view.items.find(p=>p.route===route.code)).filter(Boolean);
    const sightings = [...sample,...view.items.filter(p=>!sample.includes(p))].slice(0,3);
    $("sightings").innerHTML='<h2>'+(live && !view.known ? 'Last reported positions' : 'Recent sightings')+(live?'':'<br><span class="eyebrow">Illustrative sample</span>')+'</h2>'+sightings.map(p=>'<button class="sighting" data-id="'+p.id+'" data-selected="'+(p.id===selected)+'" aria-pressed="'+(p.id===selected)+'">'+icon+'<span><strong>'+reportTitle(p, routeName(p.route)+' '+p.direction)+'</strong><small>'+displaySpeed(p.speed)+' · '+(live || overview ? observationLabel(p) : 'Demo')+'</small></span></button>').join("")+(sightings.length?"":'<div class="sighting">No recent usable reports</div>');
  }
  function renderFocused(view) {
    const focus=view.focus, titles=model.directionNames;
    if (speedBoard) {
      const directions = [{ direction: "all", name: "All directions" }, ...focus.directions.filter(group =>
        group.direction !== "Unknown" || view.items.some(report => report.direction === "Unknown"))];
      $("direction-detail").innerHTML = directions.map(({ direction: key, name }) =>
        '<button type="button" data-direction-filter="' + key + '" aria-pressed="' + (view.filter === key) + '">' + name + '</button>').join("");
      return;
    }
    if (!overview) $(focus.code.toLowerCase()+"-winter-metrics").innerHTML=
      metric("Reported snowplows",focus.count,"snowplow",live ? "Tracked extent · CDOT" : "Tracked extent · Demo")+
      metric("Mean reported plow speed",focus.meanSpeed,"icon-speed",view.known?focus.speedCount+" known speeds · includes stops":"No usable speeds","mph")+
      metric("Moving",focus.moving,"icon-arrow","Reported speed > 0")+
      metric("Stationary",focus.stationary,"icon-clock","Speed unknown: "+value(focus.unknownSpeed));
    $("direction-detail").innerHTML='<div><div class="eyebrow">Directional breakdown</div><h2>Reports by direction</h2></div><div class="range-control" role="group" aria-label="Reset direction filter"><button type="button" data-direction-filter="all" aria-pressed="'+(view.filter==="all")+'">All directions</button></div><div class="direction-list" role="group" aria-label="Filter reports by direction">'+focus.directions.map(d=>
      '<button type="button" class="direction-card" data-direction-filter="'+d.direction+'" aria-pressed="'+(view.filter===d.direction)+'"><div class="stat-head"><span>'+directionBadge(d.direction)+d.name+'</span><strong>'+value(d.count)+'</strong></div>'+bar(d.count,focus.count)+'<div class="details"><span><strong>'+value(d.moving)+'</strong> moving · <strong>'+value(d.stationary)+'</strong> stopped</span><span><strong>'+value(d.meanSpeed)+'</strong>'+(d.meanSpeed==null?'':' mph')+' mean</span></div><div class="details"><span>'+value(d.unknownSpeed)+' unknown speed</span></div></button>').join("")+'</div><p>Choose a direction to filter the map and report list. The summary above stays corridor-wide.</p>';
    $("roster-title").textContent=focus.name+(live && !view.known ? " · Last reported plows" : " · Current reported plows");
    $("roster-count").textContent=view.known?view.shown.length+" of "+focus.count+" reports · "+(view.filter==="all"?"All directions":titles[view.filter]):"Current reports unavailable";
    $("roster-rows").innerHTML=view.shown.map(p=>'<tr class="report-row" data-selected="'+(p.id===selected)+'"><td><button type="button" class="report-select" data-id="'+p.id+'" aria-pressed="'+(p.id===selected)+'"><svg class="mini-plow" viewBox="0 0 50 50" aria-hidden="true"><use href="#snowplow"/></svg><span>'+reportTitle(p, live ? plowLabel(p).name : 'Plow '+(reports.indexOf(p)+1))+' · Locate on map</span></button></td><td>'+directionBadge(p.direction)+'</td><td>'+displaySpeed(p.speed)+'</td><td>'+model.motion(p)+'</td><td data-demo-observation>'+observationLabel(p)+'</td></tr>').join("")||'<tr><td colspan="5">'+(view.known?"No reports in this view.":"No current usable reports.")+'</td></tr>';
  }
  function renderLiveState() {
    const state = liveScenario();
    const label = {loading: "Checking CDOT reports", fresh: "CDOT reports current", stale: "CDOT reports stale", unavailable: "CDOT reports unavailable"}[state];
    const last = liveSnapshot?.completedAt;
    $("source-state").textContent = label;
    $("source-dot").classList.toggle("degraded", state !== "fresh");
    $("age").textContent = last ? observationTime.format(new Date(last)) : "Awaiting a complete snapshot";
    if (!overview) $("statusText").textContent = "Winter Watch · " + label;
    $("refreshButton").disabled = liveBusy;
    $("refreshButton").title = overview ? "Refresh the latest stored plow and winter road reports" : "Refresh the latest stored CDOT snapshot";
    $("map-note-title").textContent = mapFailed ? "Map unavailable" : label;
    $("map-note-detail").textContent = mapFailed ? "Use the report list for observations." : state === "fresh"
      ? "Positions from CDOT" : "Check again after the next CDOT refresh.";
  }
  function renderReplayState() {
    if (replay?.plows) {
      $("map-note-title").textContent = mapFailed ? "Map unavailable" : "Archived plow reports";
      $("map-note-detail").textContent = "See the plow speeds below.";
      return;
    }
    if (live) return renderLiveState();
    if (overview) return;
    const fresh = scenario === "fresh";
    const replayState = mapFailed ? "Map unavailable" : !mapReady ? "Loading replay" :
      replayFinished ? "Replay complete" : replayEnabled ? "Replay running" : "Replay paused";
    const source = fresh ? replayState : { empty: "Complete demo", stale: "Stale demo", unavailable: "Unavailable" }[scenario];
    const age = { fresh: observationLabel(), empty: "No reports", stale: "Last report expired", unavailable: "No usable response" }[scenario];
    $("source-state").textContent = source;
    $("source-dot").classList.toggle("degraded", !fresh && scenario !== "empty");
    $("age").textContent = age;
    document.querySelectorAll("[data-demo-observation]").forEach(cell => { cell.textContent = age; });
    const status = "Winter Watch · " + source;
    if ($("statusText").textContent !== status) $("statusText").textContent = status;
    const button = $("replay-toggle");
    button.disabled = !mapReady || !fresh;
    button.textContent = replayFinished ? "Restart replay" : replayEnabled ? "Pause replay" : "Play replay";
    document.querySelectorAll("[data-replay-rate]").forEach(control => {
      const active = Number(control.dataset.replayRate) === replayRate;
      control.classList.toggle("active", active);
      control.setAttribute("aria-pressed", String(active));
    });
    $("advance").disabled = $("refreshButton").disabled = !mapReady || !fresh || replayFinished;
    $("map-note-title").textContent = mapFailed ? "Map unavailable" : "Demo replay";
    $("map-note-detail").textContent = mapFailed ? "The fixture statistics and sightings remain usable." :
      !fresh ? age : "Demo positions and names · " + (mapReady ? age + " · " + replayRate + "×" : "Loading map");
  }
  function render() {
    const active=document.activeElement, priorId=active?.dataset.id, priorDirection=active?.dataset.directionFilter;
    const view=currentView(), {focus,known,shown:items}=view;
    direction=view.filter;
    if(focus)document.body.dataset.focus=focus.code;else delete document.body.dataset.focus;
    if (!overview) $("winter-summary").hidden=!focus;
    $("direction-detail").hidden=!focus || Boolean(speedBoard && !view.items.length);
    if (!speedBoard) $("winter-roster").hidden=!focus;
    $("sightings").hidden=Boolean(focus || speedBoard);
    ["total-box","overview-stats","motion-stats"].forEach(id=>$(id).hidden=!!focus);
    $("watch-title").textContent=focus?focus.name+" Winter Watch":"Winter Watch";
    $("watch-subtitle").textContent=(focus?focus.subtitle:"Reported plows on tracked corridors")+(live ? " · CDOT" : " · Synthetic observations");
    if (selected && !items.some(p => p.id === selected)) {
      selected = null;
      located.clear();
    }
    if (focus) renderFocused(view);
    else if (!speedBoard) renderOverview(view);
    speedBoard?.render({ view, selected, scenario, staleCorridors: liveSnapshot?.staleCorridors, canLocate: mapReady });
    renderReplayState();
    $("map-title").textContent=(corridor==="both"?"I-25 & I-70":routeName(corridor))+" · Winter operations";
    $("map-subtitle").textContent=live ? (focus ? (view.filter==="all"?"All directions":model.directionNames[view.filter])+" · " : "") +
      (known ? items.length + " reported " + (items.length === 1 ? "plow" : "plows") : "Current count unavailable")
      : focus?(view.filter==="all"?"All directions":model.directionNames[view.filter])+" · "+(known?items.length+" fixture reports":"Reports unavailable")+" · Illustrative traffic":"Actual tracked route geometry · Illustrative traffic and snowplows";
    const picked=items.find(p=>p.id===selected);
    if (reportPanel) {
      const current = items.filter(item => !isReportStale(item));
      const report = picked ?? (current.length ? current : items).reduce((newest, item) =>
        !newest || Date.parse(item.observedAt) > Date.parse(newest.observedAt) ? item : newest, null);
      reportPanel.render({
        report, selected: Boolean(picked), group: groupsById.get(report?.id),
        estimated: estimating(report?.id),
        stale: Boolean(report && isReportStale(report)),
        state: liveScenario(), canLocate: mapReady
      });
      conditions.setPlowContext(report && !isReportStale(report) ? report : null, reportPanel.renderRoadContext);
      $("winter-map-stale-key").hidden = !items.some(isReportStale);
    } else {
      const selection = $("selection");
      selection.dataset.selected = String(Boolean(picked));
      if (picked) {
        const route = routeName(picked.route) + " · " + model.directionNames[picked.direction];
        const details = [picked.name && route, displaySpeed(picked.speed), picked.speed != null && model.motion(picked), (live || overview) && observationLabel(picked)];
        selection.innerHTML = '<div class="eyebrow">Selected report'+(live?'':' · Fixture only')+'</div><strong>' + reportTitle(picked, route) +
          '</strong><div class="details">' + details.filter(Boolean).join(" · ") + '</div>';
      } else {
        selection.innerHTML='<div class="eyebrow">Selected report</div><strong>'+(known?(items.length?"Select a plow":"No reported plows"):"Current reports unavailable")+'</strong><div class="details">'+(known?(items.length?"Choose an icon on the map or a report below.":"No reports in this view."):"No expired or invented positions are shown.")+'</div>';
      }
    }
    document.querySelectorAll("[data-corridor-focus]").forEach(b=>{
      const active=b.dataset.corridorFocus===(corridor==="both"?"ALL":corridor);
      b.setAttribute("aria-pressed",String(active));b.classList.toggle("active",active);
    });
    document.querySelectorAll("[data-layer]").forEach(b=>{
      const active=b.dataset.layer===layer;
      b.setAttribute("aria-pressed",String(active));b.classList.toggle("active",active);
    });
    overview?.render({ scenario, corridor, view, mapFailed, snapshot: liveSnapshot, reports });
    conditions?.setScope(corridor, {NB:"NORTHBOUND", SB:"SOUTHBOUND", EB:"EASTBOUND", WB:"WESTBOUND"}[direction]);
    replay?.setScope(corridor);
    weather?.setScope(corridor);
    if(active&&!active.isConnected) {
      if(priorDirection)$("direction-detail").querySelector('[data-direction-filter="'+priorDirection+'"]')?.focus({preventScroll:true});
      else if(priorId)$(speedBoard || focus ? "winter-roster" : "sightings").querySelector('[data-id="'+priorId+'"]')?.focus({preventScroll:true});
    }
  }
  function clearSelection() {
    selected = null;
    located.clear();
    render();
    if (!mapReady) return;
    resetView();
    syncMarkers();
    map.getCanvas().focus({preventScroll: true});
  }
  function select(id, locate=false) {
    selected=id;
    located.clear();
    if (locate && motion && !replay) {
      located.add(id);
      // A crew shares one pin, even if a different member represents it later.
      const group = groupsById.get(id);
      if (group?.formation) for (const member of group.members) located.add(member.id);
    }
    if (plowToggle?.getAttribute("aria-pressed") === "false") setPlowsVisible(true);
    if(layer==="traffic"){layer="both";render();applyMap();}
    else {render();syncMarkers();}
    if ((locate || motion) && mapReady && markers.has(id)) {
      const marker=markers.get(id), pos=marker.getLngLat();
      if (motion) {
        resetControl.hidden = false;
        map.easeTo({center: pos, zoom: Math.max(map.getZoom(), 11.5), duration: reduceMotion.matches ? 0 : 500});
      } else if (!map.getBounds().contains(pos)) {
        map.easeTo({center:pos,duration:reduceMotion.matches?0:250});
      }
      if (!locate) return;
      $("map").scrollIntoView({block:"nearest",behavior:reduceMotion.matches?"instant":"auto"});
      marker.getElement().focus({preventScroll:true});
    }
  }
  function markSelected(marker,id) {
    const active=String(id===selected), element=marker.getElement();
    element.dataset.selected=active;
    element.setAttribute("aria-pressed",active);
  }
  function progressAt(now) {
    if (live) return animateLeg() ? legProgress() : 1;
    if (!transition) return 1;
    const running = transition.startedAt == null ? 0 : Math.max(0, now - transition.startedAt);
    return Math.min(1, (transition.elapsed + running) / transition.duration);
  }
  function displayedDistance(report, progress) {
    const from = transition?.from.get(report.id) ?? report.distance;
    return model.interpolateDistance(from, report.distance, progress);
  }
  function placeMarker(marker, report, progress, now) {
    const route = measuredRoutes[report.route];
    const previous = markerPoses.get(marker);
    const distance = live ? null : displayedDistance(report, progress);
    const path = live && progress < 1 && movementPath(report.id);
    let position;
    if (live) {
      position = path ? mapData.pointAtRouteDistance(path, path.length * progress) : [report.longitude, report.latitude];
      if (previous?.position?.[0] !== position[0] || previous?.position?.[1] !== position[1]) marker.setLngLat(position);
    } else if (previous?.distance !== distance) marker.setLngLat(mapData.pointAtRouteDistance(route, distance));
    const element = marker.getElement();
    const target = path ? model.pathBearing(mapData.pointAtRouteDistance, path, path.length * progress)
      : live ? (report.speed > 0 ? report.bearing : null)
      : (report.speed > 0 || Math.abs(distance - report.distance) > .0001)
        ? model.routeBearing(mapData.pointAtRouteDistance, route, distance, report.direction) : null;
    // A static fix has no next animation frame to finish a turn.
    const bearing = reduceMotion.matches || (live && !path) ? target
      : model.smoothBearing(previous?.bearing, target, now - (previous?.time ?? now));
    const screenHeading = bearing == null ? null : bearing - map.getBearing();
    const hasHeading = String(screenHeading != null);
    if (element.dataset.heading !== hasHeading) element.dataset.heading = hasHeading;
    if (screenHeading != null && previous?.screenHeading !== screenHeading) {
      element.style.setProperty("--heading", screenHeading + "deg");
      const angle = (screenHeading % 360 + 360) % 360;
      element.toggleAttribute("data-count-left", angle > 345 || angle < 105);
    }
    markerPoses.set(marker, { distance, position, bearing, screenHeading, time: now });
  }
  function createNameTag(report, markerElement) {
    const element = document.createElement("div");
    element.className = "plow-name-tag";
    element.dataset.plowId = report.id;
    const label = document.createElement("span");
    label.className = "plow-name-label";
    label.textContent = report.name;
    element.append(label);
    const leader = document.createElement("div");
    leader.className = "plow-name-leader";
    $("plow-names").append(element, leader);
    const tag = {
      element, leader, markerHalfWidth: markerElement.offsetWidth / 2,
      size: { width: element.offsetWidth, height: element.offsetHeight }, closingUntil: 0
    };
    const listen = (event, state, value) => markerElement.addEventListener(event, () => {
      tag[state] = value;
      layoutNameTags();
    });
    listen("pointerenter", "hovered", true);
    listen("pointerleave", "hovered", false);
    listen("focus", "focused", true);
    listen("blur", "focused", false);
    label.addEventListener("transitionend", event => {
      if (event.propertyName !== "transform" || tag.wanted) return;
      tag.closingUntil = 0;
      layoutNameTags();
    });
    nameTags.set(report.id, tag);
  }
  function measureNameMap() {
    const layer = $("plow-names");
    const viewport = { width: layer.clientWidth, height: layer.clientHeight };
    const origin = layer.getBoundingClientRect();
    const controls = [$('map-note'), ...$("map").querySelectorAll(".maplibregl-ctrl")];
    const obstacles = controls.filter(control => control.getClientRects().length).map(control => {
      const rect = control.getBoundingClientRect();
      return { left: rect.left - origin.left, top: rect.top - origin.top, right: rect.right - origin.left, bottom: rect.bottom - origin.top };
    });
    const roads = activeRoutes().map(code => measuredRoutes[code].coordinates.map(point => map.project(point)));
    return { viewport, obstacles, crossesRoad: model.roadCollision(roads, viewport) };
  }
  function hideNameTag(tag) {
    if (!tag.placement) return;
    tag.element.dataset.placed = "false";
    tag.element.dataset.open = "false";
    tag.placement = null;
  }
  function positionNameLeader(tag, center, { left, right, top, bottom, side }) {
    const edgeX = side === "left" ? right : side === "right" ? left : Math.max(left + 6, Math.min(center.x, right - 6));
    const edgeY = side === "above" ? bottom : side === "below" ? top : Math.max(top + 6, Math.min(center.y, bottom - 6));
    const dx = edgeX - center.x, dy = edgeY - center.y;
    const markerEdge = tag.markerHalfWidth / Math.max(Math.abs(dx), Math.abs(dy));
    const x = center.x + dx * markerEdge, y = center.y + dy * markerEdge;
    tag.leader.style.width = Math.hypot(dx, dy) * (1 - markerEdge) + "px";
    tag.leader.style.transform = `translate(${x}px, ${y}px) rotate(${Math.atan2(dy, dx)}rad)`;
  }
  function layoutNameTags(now = performance.now()) {
    if (!mapReady) return;
    const active = [];
    for (const [id, tag] of nameTags) {
      const wanted = now < namesUntil || tag.hovered || tag.focused;
      if (!wanted && tag.wanted && tag.placement && !reduceMotion.matches) tag.closingUntil = now + 260;
      if (wanted) tag.closingUntil = 0;
      tag.wanted = Boolean(wanted);
      if (wanted || now < tag.closingUntil) active.push([id, tag]);
      else hideNameTag(tag);
    }
    if (!active.length) return;
    nameMapLayout ??= measureNameMap();
    const { viewport, obstacles, crossesRoad } = nameMapLayout;
    const blocked = [...obstacles];
    const centers = new Map();
    for (const [id, marker] of markers) {
      const { x, y } = map.project(marker.getLngLat());
      centers.set(id, { x, y });
      blocked.push({ left: x - 26, right: x + 26, top: y - 26, bottom: y + 26 });
    }
    active.sort(([, a], [, b]) => Number(Boolean(b.hovered || b.focused)) - Number(Boolean(a.hovered || a.focused)));
    for (const [id, tag] of active) {
      const center = centers.get(id);
      const next = model.placeNameTag(center, tag.size, viewport, blocked, crossesRoad, tag.placement);
      if (!next) {
        hideNameTag(tag);
        continue;
      }
      blocked.push(next);
      const previous = tag.placement;
      if (previous?.left !== next.left || previous?.top !== next.top) {
        tag.element.style.transform = `translate3d(${next.left}px, ${next.top}px, 0)`;
      }
      positionNameLeader(tag, center, next);
      if (previous?.side !== next.side) tag.element.dataset.side = next.side;
      if (!previous) {
        // Resolve the new side's clipped position before enabling the transition.
        void tag.element.offsetWidth;
        tag.element.dataset.placed = "true";
      }
      tag.placement = next;
      const open = String(tag.wanted);
      if (tag.element.dataset.open !== open) tag.element.dataset.open = open;
    }
  }
  function paintPositions(now = performance.now()) {
    const progress = progressAt(now);
    for (const report of reports) {
      const marker = markers.get(report.id);
      if (marker) placeMarker(marker, report, progress, now);
    }
    layoutNameTags(now);
  }
  function syncMarkers() {
    if (!mapReady) return;
    const items = layer === "traffic" || plowToggle?.getAttribute("aria-pressed") === "false" ? [] : visible();
    plowKey($("plow-key"), items, new Set(items.map(p => groupsById.get(p.id)).filter(Boolean)));
    const shown = new Set(items.map(report => report.id));
    for (const [id, marker] of markers) {
      if (shown.has(id)) continue;
      drawLeader(marker, null, 0, 0);
      marker.remove();
      markers.delete(id);
      const tag = nameTags.get(id);
      tag?.element.remove();
      tag?.leader.remove();
      nameTags.delete(id);
    }
    const now = performance.now();
    const progress = progressAt(now);
    movingPins = false;
    for (const report of items) {
      let marker = markers.get(report.id);
      if (!marker) {
        const element = document.createElement("button");
        element.className = "plow-marker";
        element.type = "button";
        element.innerHTML = pinIcon + '<span class="travel-bearing" aria-hidden="true"><svg class="travel-arrow" viewBox="0 0 24 20">' +
          '<use href="#winter-arrow-shell"/><use class="travel-tip" href="#winter-arrow-tip"/></svg></span>';
        if (identifiers) element.insertAdjacentHTML("beforeend", '<span class="plow-identifier" aria-hidden="true"></span>');
        element.addEventListener("click", () => select(report.id));
        marker = new renderer.Marker({ element, anchor: "center", subpixelPositioning: true });
        placeMarker(marker, report, progress, now);
        marker.addTo(map);
        markers.set(report.id, marker);
        if (report.name) createNameTag(report, element);
      } else {
        placeMarker(marker, report, progress, now);
      }
      const identity = live ? plowLabel(report) : null;
      const name = report.name ? report.name + ", " : "";
      const element = marker.getElement();
      const stale = live && isReportStale(report);
      element.dataset.positionStale = String(stale);
      // A single meeting at the latest fix does not describe the trip there.
      let group = groupsById.get(report.id);
      if (group && !group.formation && progress < 1 &&
          group.members.some(p => movementPath(p.id) && !leg.approaches.has(p.id))) group = null;
      const label = group ? group.members.length + " plows · " + routeName(report.route) + " " + report.direction + " · " + group.label : "";
      const representative = group?.members.find(p => p.id === selected) ?? group?.members[0];
      if (group && representative !== report) element.dataset.groupedAway = "true";
      else delete element.dataset.groupedAway;
      element.dataset.route = report.route;
      stylePin(element, report, representative === report ? group : null);
      const estimated = progress < 1 && movementPath(report.id);
      element.toggleAttribute("data-in-transit", Boolean(estimated && !element.dataset.groupedAway));
      if (estimated && !element.dataset.groupedAway) movingPins = true;
      const members = group && identity ? group.members.map(plowLabel).sort((a,b) => a.index - b.index) : null;
      if (identifiers && !element.dataset.groupedAway) {
        const bubble = element.querySelector(".plow-identifier");
        const codes = members ? members.map(p => p.code) : [identity.code];
        const rows = [];
        for (let i = 0; i < codes.length; i += 4) {
          rows.push(codes.slice(i, i + 4).join(codes.length > 2 ? "·" : " · "));
        }
        const letters = rows.join("\n");
        if (bubble.textContent !== letters) {
          bubble.textContent = letters;
          // Allow for monospace glyphs and padding without measuring DOM during movement.
          // Start opposing crews on opposite sides of the highway.
          const side = report.direction === "EB" ? 1 : -1;
          identifierSizes.set(element, {side, w: 8 + 4.5 * Math.max(...rows.map(row => row.length)), h: 4 + 9 * rows.length});
        }
      }
      const detail = identity ? [
        label || identity.name + " · " + identity.road,
        members ? members.map(p => p.name).join(", ") :
          report.speed === 0 ? "Stopped" : displaySpeed(report.speed),
        identity.marker != null ? "Last reported near MM " + markerNumber.format(identity.marker) : "",
        stale ? "Last known position" : estimated
          ? (leg.approaches.has(report.id) ? "Estimated approach" : "estimated movement between reports") : ""
      ].filter(Boolean).join(" · ") : name + routeName(report.route) + " " + report.direction + " " + displaySpeed(report.speed) +
        (report.speed === 0 ? " stopped" : "") + " simulated plow";
      if (identity) element.title = detail;
      else element.removeAttribute("title");
      element.setAttribute("aria-label", detail);
      markSelected(marker, report.id);
    }
    if (live) layoutIdentifiers();
    if (live) resumeAnimation();
    nameMapLayout = undefined;
    layoutNameTags(now);
  }
  let lastPaint = 0, lastLayout = 0;
  function frame(now) {
    animationFrame = 0;
    if (live) {
      if (!animateLeg() || !onScreen || document.hidden || !movingPins) return;
      const progress = legProgress();
      if (progress >= 1) {
        leg = null;
        render();
        syncMarkers();
        return;
      }
      if (now - lastPaint >= 32) {
        lastPaint = now;
        for (const report of reports) {
          const marker = markers.get(report.id);
          if (marker && movementPath(report.id)) {
            placeMarker(marker, report, progress, now);
            followPin(marker);
          }
        }
        if (now - lastLayout > 200) {
          lastLayout = now;
          layoutIdentifiers();
        }
      }
      resumeAnimation();
      return;
    }
    const progress = progressAt(now);
    paintPositions(now);
    if (progress === 1) transition = null;
    else animationFrame = requestAnimationFrame(frame);
  }
  function freezeAnimation() {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    if (!transition || transition.startedAt == null) return;
    transition.elapsed = progressAt(performance.now()) * transition.duration;
    transition.startedAt = null;
    paintPositions();
  }
  function resumeAnimation() {
    if (replay || animationFrame || document.hidden || reduceMotion.matches) return;
    if (live) {
      if (!animateLeg() || !onScreen || !movingPins) return;
    } else {
      if (!transition) return;
      transition.startedAt = performance.now();
    }
    animationFrame = requestAnimationFrame(frame);
  }
  function applyMap(fit=false) {
    if(!mapReady)return;
    const codes=activeRoutes();
    const roadFeatures=codes.map(code=>({type:"Feature",properties:{route:code},geometry:routes[code]}));
    map.getSource("corridor-route").setData({type:"FeatureCollection",features:roadFeatures});
    const traffic = layer === "plows" ? [] : codes.flatMap(code=>{
      const route=measuredRoutes[code], sections=[0,.28,.45,.69,1].map(t=>t*route.length);
      const ratios = overview?.trafficRatios(code) ?? [.9,.6,1.05,.9];
      return ratios.map((speedRatio,i)=>({
        type:"Feature",properties:{speedRatio},geometry:{type:"LineString",coordinates:mapData.routeSlice(route,sections[i],sections[i+1])}
      }));
    });
    map.getSource("corridor-traffic").setData(layer==="plows"?empty:{type:"FeatureCollection",features:traffic});
    if (fit) {
      corridorBounds = new renderer.LngLatBounds();
      for (const road of roadFeatures) {
        mapData.geometryBounds(road.geometry)?.forEach(point => corridorBounds.extend(point));
      }
      resetView();
    }
    if (overview && !live) {
      const route = measuredRoutes.I70;
      overview.mapRestriction(renderer, map, mapData.pointAtRouteDistance(route, route.length * .59), codes.includes("I70"));
    }
    syncMarkers();
  }
  function applyTheme(theme) {
    if(!mapReady)return;
    const {layers} = mapStyle(theme);
    for(const id of ["map-background","corridor-casing","base-map"]) {
      const paint=layers.find(entry=>entry.id===id)?.paint;
      if(paint)for(const [key,value] of Object.entries(paint))map.setPaintProperty(id,key,value);
    }
  }
  window.BrowserTheme.initialize({toggle:$("themeToggle"),icon:$("themeIcon"),onChange:applyTheme});
  function selectCorridor(code) {
    const next = code === "ALL" ? "both" : code;
    if (next === corridor) return;
    corridor = next;
    direction = "all";
    selected = null;
    located.clear();
    render();
    applyMap(true);
  }
  document.querySelectorAll("[data-corridor-focus]").forEach(button =>
    button.addEventListener("click", () => selectCorridor(button.dataset.corridorFocus)));
  $("direction-detail").addEventListener("click",event=>{
    const button=event.target.closest("[data-direction-filter]");if(!button)return;
    direction=button.dataset.directionFilter;render();applyMap();
  });
  for(const id of speedBoard ? [] : ["sightings","winter-roster"])$(id).addEventListener("click",event=>{
    const report=event.target.closest("[data-id]");if(report)select(report.dataset.id,true);
  });
  document.querySelectorAll("[data-layer]").forEach(b=>b.addEventListener("click",()=>{layer=b.dataset.layer;render();applyMap();}));
  function setPlowsVisible(show) {
    if (!show) located.clear();
    plowToggle.setAttribute("aria-pressed", String(show));
    document.querySelectorAll("[data-overview-plow-key]").forEach(item => {item.hidden = !show;});
    syncMarkers();
  }
  plowToggle?.addEventListener("click", () => setPlowsVisible(plowToggle.getAttribute("aria-pressed") !== "true"));
  function scheduleReplay(delay = reportInterval) {
    clearTimeout(reportTimer);
    if (mapReady && replayEnabled && !replayFinished && scenario === "fresh" && !document.hidden) {
      reportTimer = setTimeout(() => advanceObservation(reportInterval), delay);
    }
  }
  function advanceObservation(duration) {
    if (!mapReady || scenario !== "fresh" || replayFinished || document.hidden) return;
    freezeAnimation();
    const progress = progressAt(performance.now());
    const from = new Map(reports.map(report => [report.id, displayedDistance(report, progress)]));
    const simulatedSeconds = reportInterval / 1000 * replayRate;
    const next = model.nextObservation(reports, measuredRoutes, simulatedSeconds);
    const speedsChanged = next.some((report, index) => report.speed !== reports[index].speed);
    reports = next;
    step++;
    replayFinished = !reports.some(report => report.speed > 0);
    transition = reduceMotion.matches ? null : { from, duration, elapsed: 0, startedAt: null };
    if (speedsChanged) render();
    else renderReplayState();
    syncMarkers();
    resumeAnimation();
    scheduleReplay();
  }
  function resetReports() {
    reports = initialReports.map(report => ({ ...report, distance: report.fraction * measuredRoutes[report.route].length }));
    step = 0;
    replayFinished = false;
  }
  // Don't draw a line across a switchback or a median to explain a discontinuity.
  async function fadeDiscontinuities(snapshot, next, displayed, now) {
    const fading = [];
    for (const report of snapshot.reports) {
      const before = displayed.get(report.id);
      if (!before) continue;
      const path = next?.paths.get(report.id);
      const after = path ? mapData.pointAtRouteDistance(path, path.length * motion.progress(next, now))
        : [report.longitude, report.latitude];
      if (map.project(before).dist(map.project(after)) < 1) continue;
      const marker = markers.get(report.id);
      fading.push(marker.getElement());
      if (leaders.has(marker)) fading.push(leaders.get(marker));
    }
    if (!fading.length) return;
    const fade = fading.map(el => el.animate({opacity: [1, 0]}, {duration: 140, easing: "ease-in"}));
    await Promise.allSettled(fade.map(a => a.finished));
    if (!reduceMotion.matches) {
      for (const el of fading) el.animate({opacity: [0, 1]}, {duration: 220, easing: "ease-out"});
    }
  }
  async function refreshLive(forceRoadContext = false) {
    if (replay || liveBusy || document.hidden) return;
    void overview?.refreshRoadContext(forceRoadContext);
    weather?.refresh(forceRoadContext);
    clearTimeout(liveTimer);
    liveBusy = true;
    renderLiveState();
    try {
      const {motionStart, ...snapshot} = await liveClient.read();
      if (document.hidden) return;
      freezeAnimation();
      reportPanel?.record(snapshot);
      const previousCheck = groupSnapshot(snapshot, motionStart);
      const now = Date.now();
      const changed = liveSnapshot?.completedAt !== snapshot.completedAt;
      const displayed = new Map();
      if (changed && liveSnapshot && onScreen && !reduceMotion.matches) {
        for (const [id, marker] of markers) {
          const pose = markerPoses.get(marker);
          if (pose) displayed.set(id, pose.position);
        }
      }
      if (changed) {
        firstSeen = displayed.size && previousCheck?.completedAt === liveSnapshot?.completedAt ? now : undefined;
        located.clear();
      }
      const nextLeg = motion?.plan(previousCheck, snapshot, now, firstSeen,
        {last: liveSnapshot, active: leg, displayed}) ?? null;
      if (displayed.size) await fadeDiscontinuities(snapshot, nextLeg, displayed, now);
      leg = nextLeg;
      liveSnapshot = snapshot;
      if (reportNumbers.size > 1024) {
        const active = new Set(snapshot.reports.map(report => report.id));
        for (const id of reportNumbers.keys()) if (!active.has(id)) reportNumbers.delete(id);
      }
      for (const report of snapshot.reports) {
        if (!reportNumbers.has(report.id)) reportNumbers.set(report.id, nextReportNumber++);
      }
      reports = snapshot.reports;
      scenario = snapshot.status.toLowerCase();
    } catch {
      freezeAnimation();
      groupSnapshot(null);
      leg = null;
      reports = [];
      scenario = liveSnapshot?.completedAt ? "stale" : "unavailable";
    } finally {
      liveBusy = false;
      if (!document.hidden) {
        render();
        syncMarkers();
        resumeAnimation();
        liveTimer = setTimeout(refreshLive, 30_000);
      }
    }
  }
  function selectScenario(next) {
    if (next === scenario) return;
    scenario = next;
    direction = "all";
    selected = null;
    freezeAnimation();
    transition = null;
    if (overview && scenario === "fresh" && mapReady) revealNames();
    render();
    if (overview) syncMarkers();
    else applyMap();
    scheduleReplay();
  }
  $("scenario")?.addEventListener("change", event => selectScenario(event.target.value));
  $("replay-toggle")?.addEventListener("click", () => {
    if (replayFinished) {
      freezeAnimation();
      transition = null;
      resetReports();
      replayEnabled = true;
      render();
      syncMarkers();
    } else {
      replayEnabled = !replayEnabled;
      if (replayEnabled) resumeAnimation();
      else freezeAnimation();
      renderReplayState();
    }
    scheduleReplay(replayEnabled && !transition ? 1200 : reportInterval);
  });
  for (const id of ["advance", "refreshButton"]) {
    $(id)?.addEventListener("click", () => live ? refreshLive(true) : advanceObservation(manualTravelTime));
  }
  document.querySelectorAll("[data-replay-rate]").forEach(button => {
    button.addEventListener("click", () => {
      replayRate = Number(button.dataset.replayRate);
      renderReplayState();
    });
  });
  function rejoinLive() {
    located.clear();
    syncMarkers();
    refreshLive();
  }
  window.addEventListener("pageshow", event => {
    if (event.persisted && motion && !document.hidden) rejoinLive();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      resumeOnVisible = animationFrame !== 0;
      freezeAnimation();
      clearTimeout(liveTimer);
    } else if (motion) {
      rejoinLive();
    } else if (resumeOnVisible) {
      resumeOnVisible = false;
      resumeAnimation();
    }
    scheduleReplay();
    if (live && !motion && !document.hidden) refreshLive();
  });
  if (motion) new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (!onScreen) freezeAnimation();
    else syncMarkers();
  }).observe($("map"));
  reduceMotion.addEventListener("change", () => {
    if (live) {
      freezeAnimation();
      render();
      syncMarkers();
      return;
    }
    if (reduceMotion.matches) {
      replayEnabled = false;
      freezeAnimation();
      transition = null;
      paintPositions();
    }
    renderReplayState();
    scheduleReplay();
  });
  function revealNames() {
    clearTimeout(nameTagTimer);
    namesUntil = performance.now() + 30000;
    nameTagTimer = setTimeout(() => {
      namesUntil = 0;
      layoutNameTags();
    }, 30000);
  }
  function showPlowCheck({current, previous, next, history}, seek) {
    if (selected && (seek || !current.reports.some(p => p.id === selected))) {
      selected = null;
      if (mapReady) resetView();
    }
    located.clear();
    liveSnapshot = current;
    scenario = current.status.toLowerCase();
    reports = current.reports;
    for (const p of reports) reportNumbers.set(p.id, Number(p.id));
    groupSnapshot(null);
    groupSnapshot(current, previous);
    reportPanel.replayHistory(history);
    leg = next ? motion.plan(current, next, Date.parse(next.completedAt)) : null;
    render();
    syncMarkers();
  }
  function paintReplay(now) {
    if (!mapReady || !onScreen || !animateLeg() || !movingPins) return;
    paintPositions(now);
    if (now - lastLayout > 200) {
      lastLayout = now;
      layoutIdentifiers();
    }
  }
  render();
  if (replay?.plows) replay.bind(showPlowCheck, paintReplay);
  if (live && !replay) refreshLive();
  try {
    for(const code of ["I25","I70"]){
      measuredRoutes[code]=mapData.measuredRoute(mapData.lineCoordinates(routes[code]));
    }
    if(!renderer)throw new Error("renderer unavailable");
    map=new renderer.Map({container:"map",center:[-105.45,40],zoom:8,attributionControl:true,cooperativeGestures:true,
      refreshExpiredTiles:false,style:mapStyle(document.documentElement.dataset.theme)});
    map.addControl(new renderer.NavigationControl({showCompass:false}),"top-right");
    map.addControl({onAdd: () => resetControl, onRemove: () => resetControl.remove()}, "top-right");
    $("winter-reset-view").addEventListener("click", () => {
      if (motion && selected) return clearSelection();
      resetView();
      map.getCanvas().focus({preventScroll: true});
    });
    // MapLibre fires resize after measuring the container, including on corridor changes.
    map.on("resize", () => {
      if (!corridorBounds || !resetControl.hidden) return;
      const padding = 45;
      const {clientWidth, clientHeight} = map.getContainer();
      if (Math.min(clientWidth, clientHeight) <= padding * 2) return;
      map.fitBounds(corridorBounds, {padding, maxZoom: 11, duration: 0}, {corridorFit: true});
    });
    map.on("movestart", event => {
      if (event.originalEvent) resetControl.hidden = false;
    });
    // Box zoom and some wheel events can start without an original input event.
    map.on("zoomstart", event => {
      if (!event.corridorFit) resetControl.hidden = false;
    });
    map.once("style.load", () => {
      mapReady = true;
      replay?.attach(map);
      conditions?.attach(map);
      weather?.attach(map, renderer.Marker);
      revealNames();
      if (!live) resetReports();
      applyTheme(document.documentElement.dataset.theme);
      if (reportPanel) render();
      else renderReplayState();
      applyMap(true);
      scheduleReplay(1200);
      document.fonts.ready.then(() => {
        for (const tag of nameTags.values()) tag.size = { width: tag.element.offsetWidth, height: tag.element.offsetHeight };
        nameMapLayout = undefined;
        layoutNameTags();
      });
    });
    for (const event of ["move", "resize"]) map.on(event, () => {
      for (const pin of leaders.keys()) followPin(pin);
      nameMapLayout = undefined;
      layoutNameTags();
    });
    if (live) map.on("moveend", layoutIdentifiers);
    map.on("rotate", () => paintPositions());
  } catch {
    mapFailed = true;
    if (overview) render();
    else renderReplayState();
  }
}

async function checkAssets() {
  for (const [file] of assets.values()) await fs.access(path.join(root,file));
}

async function main() {
  await checkAssets();
  const page = await createPage();
  if(process.argv.includes("--check")) {
    console.log("Winter Watch preview: dashboard chrome, shared modules, and corridor geometry verified");
    return;
  }
  const port=Number(process.env.WINTER_WATCH_PREVIEW_PORT||8876);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error("Use a local preview port from 1024–65535");
  const server=http.createServer(async (req,res)=>{
    if(req.method!=="GET"){res.writeHead(405);res.end();return;}
    if(req.url==="/"){res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});res.end(page);return;}
    const entry=assets.get(req.url);
    if(!entry){res.writeHead(404);res.end();return;}
    try {
      const body=await fs.readFile(path.join(root,entry[0]));
      res.writeHead(200,{"Content-Type":entry[1],"Cache-Control":"no-store"});res.end(body);
    }catch{res.writeHead(404);res.end();}
  });
  server.on("error",error=>{console.error("Could not start the loopback preview: "+(error.code||"server error"));process.exitCode=1;});
  server.listen(port,"127.0.0.1",()=>console.log("Fixture-only Winter Watch preview: http://127.0.0.1:"+port));
}

module.exports = { createPage, createSidecarPage, checkAssets };
if (require.main === module) main().catch(error=>{console.error(error.message);process.exitCode=1;});
