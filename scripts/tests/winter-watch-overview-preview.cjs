"use strict";

const { createRoadContext, incidentLimit, roadPaths } = require("./winter-watch-road-context.cjs");
const { renderShortcut } = require("./winter-watch-shortcut-preview.cjs");
const { highwayScene } = require("./winter-watch-entry-scene.cjs");

const routes = {
  I25: {
    route: "I-25", region: "Front Range", lastQuiet: "7:12 a.m.", lastActive: "7:39 a.m."
  },
  I70: {
    route: "I-70", region: "Mountain–Denver", lastQuiet: "7:24 a.m.", lastActive: "7:41 a.m."
  }
};

const shield = code => '<img src="../interstate-' + code.slice(1) + '.svg" alt="">';
const icon = name => '<svg aria-hidden="true"><use href="#icon-' + name + '"/></svg>';

const overviewHeading = '<h1><span data-winter-symbol></span> Winter Watch</h1>';
const liveHeader = `<header class="winter-overview-page-header">
  ${overviewHeading}
  <nav class="winter-section-links" aria-label="Winter Watch sections">
    <a href="dec21.html" id="winter-plow-replay-link" data-winter-corridor-link><span aria-hidden="true">▶</span> Plow replay · Dec 21–22</a>
    <a href="dec5.html" id="winter-storm-link" data-winter-corridor-link>Storm replay</a>
    <a href="#winter-conditions-title" id="winter-conditions-link" hidden>Road conditions <span aria-hidden="true">↓</span></a>
    <a href="#winter-roadside" id="winter-weather-link">Weather <span aria-hidden="true">↓</span></a>
    <a href="#roster-title" id="winter-speeds-link" hidden>Plow speeds <span aria-hidden="true">↓</span></a>
    <a href="#winter-road-title">Road reports <span aria-hidden="true">↓</span></a>
  </nav>
</header>`;

function returnShortcut(href) {
  return renderShortcut({
    id: "winter-return",
    href,
    title: "Back to Dashboard",
    description: "Traffic, maps and incidents",
    icon: icon("speed"),
    scene: highwayScene,
    isReturn: true
  });
}

const header = `<header class="winter-overview-page-header">${overviewHeading}</header><section class="winter-overview-controls" aria-label="Winter Watch preview settings">
  <div class="winter-overview-preview-note">Sample data <a href="../?winter-entry=1">Preview dashboard shortcut</a></div>
  <div class="range-control" role="group" aria-label="Preview state">
    <button type="button" data-overview-scenario="empty" aria-pressed="true">Quiet</button>
    <button type="button" data-overview-scenario="fresh" aria-pressed="false">Plows reporting</button>
    <button type="button" data-overview-scenario="unavailable" aria-pressed="false">Feed unavailable</button>
  </div>
  <span id="winter-overview-weather" class="winter-overview-weather" hidden></span>
</section>`;

const metrics = `<dl class="corridor-metrics">
  <div class="corridor-metric">
    <svg class="metric-icon mini-plow" viewBox="0 0 50 50" aria-hidden="true"><use href="#snowplow"/></svg>
    <dt>Recent plows</dt><dd><span data-route-count>–</span><small class="metric-note" data-route-status>Checking plow reports</small></dd>
  </div>
  <div class="corridor-metric">
    <svg class="metric-icon" aria-hidden="true"><use href="#icon-arrow"/></svg>
    <dt>Moving plows</dt><dd><span data-route-moving>–</span><small class="metric-note" data-route-motion></small></dd>
  </div>
  <div class="corridor-metric">
    <span class="metric-icon" data-winter-symbol></span>
    <dt>Road incidents</dt><dd><span data-route-weather>—</span><small class="metric-note" data-route-road-note></small></dd>
  </div>
  <div class="corridor-metric">
    <svg class="metric-icon incident-icon" aria-hidden="true"><use href="#icon-alert"/></svg>
    <dt>Traction &amp; chain reports</dt><dd><span data-route-restriction>—</span></dd>
  </div>
</dl>`;

const summary = `<section class="winter-summary corridor-summary-grid" id="winter-summary" aria-label="Winter corridor summaries">
  ${Object.keys(routes).map(code => `<article class="corridor-summary" data-corridor="${code}">__${code}_SIGN__${metrics}</article>`).join("")}
</section>`;

const liveBrief = `<section class="winter-road-panel incident-panel" id="winter-road-reports" aria-labelledby="winter-road-title">
  <header class="winter-road-header">
    <h2 id="winter-road-title" tabindex="-1">Winter road reports</h2>
    <p>CDOT incident notices and driving restrictions.</p>
  </header>
  <div class="winter-road-grid">
    ${Object.entries(routes).map(([code, item]) => `<article data-road-corridor="${code}" data-state="loading">
      <header class="winter-road-route-header">
        <h3>${shield(code)} ${item.route} <small>${item.region}</small></h3>
        <span class="winter-road-state" data-road-state>Checking</span>
      </header>
      <p class="winter-road-checked" data-road-checked>Checking CDOT road reports</p>
      <p class="winter-road-message" data-road-message hidden></p>
      <ul class="winter-road-list" data-road-list></ul>
      <details class="winter-road-more" data-road-more hidden>
        <summary></summary>
        <ul class="winter-road-list"></ul>
      </details>
    </article>`).join("")}
  </div>
</section>`;

const rail = `<section class="winter-overview-feed" id="winter-overview-feed" aria-labelledby="winter-overview-feed-title">
  <h2 id="winter-overview-feed-title">${icon("clock")}<span>Plow feed</span></h2>
  <dl>
    <div><dt id="winter-overview-check-label">Last CDOT check</dt><dd id="winter-overview-check">7:42 a.m. MT</dd></div>
    ${Object.entries(routes).map(([code, item]) => `<div data-overview-time="${code}"><dt>${item.route} last plow position</dt><dd>${item.lastQuiet} MT</dd></div>`).join("")}
  </dl>
</section>`;

const liveRail = `<section class="winter-overview-feed" id="winter-overview-feed" aria-labelledby="winter-overview-feed-title">
  <div class="winter-overview-feed-header">
    <h2 id="winter-overview-feed-title">${icon("clock")}<span>Plow report timing</span></h2>
  </div>
  <dl>
    <div><dt>Last completed check</dt><dd id="winter-overview-check">—</dd></div>
    ${Object.entries(routes).map(([code, item]) => `<div data-overview-time="${code}"><dt>${item.route} latest position</dt><dd>—</dd></div>`).join("")}
  </dl>
  <p class="winter-overview-feed-note" id="winter-overview-feed-note"></p>
</section>`;

const brief = `<section class="winter-overview-brief incident-panel" id="winter-overview-brief" aria-labelledby="winter-overview-brief-title">
  <header><h2 id="winter-overview-brief-title">Winter road reports</h2></header>
  <div class="winter-overview-brief-items">
    <article data-overview-brief="I25">
      <span class="winter-overview-brief-icon" data-tone="steady">${shield("I25")}</span>
      <div><h3>No winter road reports on I-25</h3><p>Sample snow, ice and traction report status.</p></div>
    </article>
    <article data-overview-brief="I70">
      <span class="winter-overview-brief-icon" data-tone="slowing">${shield("I70")}</span>
      <div><h3>Snow reported on I-70</h3><p>Westbound near Floyd Hill · Mileposts 246–248</p></div>
    </article>
    <article data-overview-brief="I70">
      <span class="winter-overview-brief-icon" data-tone="slowing">${shield("I70")}</span>
      <div><h3>Traction restriction</h3><p>I-70 near Floyd Hill · Sample advisory</p></div>
    </article>
  </div>
</section>`;

function createWinterWatchOverview(routes, { selectScenario, live, observationTime, onConditions, replay }, createRoadContext) {
  const $ = id => document.getElementById(id);
  const scenarios = {
    empty: { title: "No recent plow reports", check: "Last CDOT check", time: "7:42 a.m. MT" },
    fresh: { title: "Recent plow positions available", check: "Last CDOT check", time: "7:42 a.m. MT" },
    unavailable: { title: "Plow feed temporarily unavailable", check: "Last successful CDOT check", time: "7:37 a.m. MT" }
  };
  const query = new URLSearchParams(location.search);
  const weather = ["snow", "ice"].find(key => query.has(key));
  const weatherArea = weather ? query.get(weather) : null;
  const weatherLabel = $("winter-overview-weather");
  const controls = [...document.querySelectorAll("[data-overview-scenario]")];
  const summaries = [...document.querySelectorAll("#winter-summary .corridor-summary")];
  const positionTimes = [...document.querySelectorAll("[data-overview-time]")];
  const roadEntries = [...document.querySelectorAll("[data-overview-brief]")];
  const backLinks = [...document.querySelectorAll("[data-winter-back]")];
  const corridorLinks = [...document.querySelectorAll("[data-winter-corridor-link]")];
  const roadContext = live && !replay ? createRoadContext({ observationTime, types: window.IncidentTypes, fetch: window.fetch.bind(window), onConditions }) : null;

  controls.forEach(button => button.addEventListener("click", () => selectScenario(button.dataset.overviewScenario)));

  function selectScope(corridor) {
    const dashboardQuery = new URLSearchParams({ "winter-watch": live ? "live" : "sample" });
    const page = new URL(location.href);
    if (corridor === "both") page.searchParams.delete("corridor");
    else {
      page.searchParams.set("corridor", corridor);
      dashboardQuery.set("corridor", corridor);
    }
    if (page.href !== location.href) history.replaceState(null, "", page);
    for (const link of backLinks) link.href = "../?" + dashboardQuery;
    for (const link of corridorLinks) {
      const destination = new URL(link.href);
      if (corridor === "both") destination.searchParams.delete("corridor");
      else destination.searchParams.set("corridor", corridor);
      if (link.href !== destination.href) link.href = destination.href;
    }
    roadContext?.setScope(corridor);
    const matches = code => corridor === "both" || code === corridor;
    for (const row of positionTimes) row.hidden = !matches(row.dataset.overviewTime);
    return matches;
  }

  function renderLive({ scenario, corridor, view, mapFailed, snapshot, reports }) {
    const staleCorridors = new Set(snapshot?.staleCorridors);
    const effectiveState = view.known ? "fresh" : scenario === "fresh" ? "stale" : scenario;
    const hasPositions = view.items.length > 0;
    const mixed = corridor === "both" && scenario === "fresh" && staleCorridors.size === 1;
    const state = mixed ? "mixed" : effectiveState === "fresh" ? (hasPositions ? "fresh" : "empty") : effectiveState;
    const status = {
      loading: {
        title: "Checking CDOT plow reports",
        note: "Waiting for a stored CDOT snapshot."
      },
      empty: {
        title: "No recent plow reports",
        note: "The completed check found no recent plow positions in this view."
      },
      fresh: {
        title: "Recent plow positions available",
        note: "A reported position does not indicate that a lane has been plowed."
      },
      mixed: {
        title: (routes[[...staleCorridors][0]]?.route ?? "CDOT") + " plow reports are stale",
        note: "Sync again after the next CDOT check for newer positions."
      },
      stale: {
        title: "CDOT plow reports are stale",
        note: "Current counts are unavailable for this view. Sync again after the next CDOT check."
      },
      unavailable: {
        title: "CDOT plow reports are unavailable",
        note: "No usable snapshot is available. Select Sync now to retry."
      }
    }[state];
    const formatTime = value => value ? observationTime.format(new Date(value)) : "—";
    document.body.dataset.winterOverviewState = state;
    document.body.dataset.winterOverviewReportDetail = String(hasPositions);
    $("winter-speeds-link").hidden = !hasPositions;
    document.body.dataset.winterOverviewMapFailed = String(mapFailed);
    $("statusText").textContent = status.title;
    $("winter-overview-feed-note").textContent = status.note;
    $("winter-overview-check").textContent = formatTime(snapshot?.completedAt);
    $("map-title").textContent = (corridor === "both" ? "I-25 & I-70" : routes[corridor].route) + " winter map";
    if (!hasPositions) $("map-subtitle").textContent = "Tracked corridor coverage";
    else if (mixed) {
      const lastKnown = view.shown.filter(report => staleCorridors.has(report.route)).length;
      $("map-subtitle").textContent = (view.shown.length - lastKnown) + " recent · " + lastKnown + " last known";
    } else if (state === "stale") $("map-subtitle").textContent = "Last usable positions · Current count unavailable";
    selectScope(corridor);

    const routeReports = renderPlowSummary(reports, scenario, staleCorridors);
    for (const row of positionTimes) {
      const { latest } = routeReports[row.dataset.overviewTime];
      row.querySelector("dd").textContent = formatTime(latest);
    }
  }

  function renderPlowSummary(reports, scenario, staleCorridors) {
    const routeReports = Object.fromEntries(Object.keys(routes).map(code => [code, { count: 0, moving: 0, stopped: 0, unknown: 0, latest: null }]));
    for (const report of reports) {
      const values = routeReports[report.route];
      values.count++;
      if (report.speed === null) values.unknown++;
      else if (report.speed > 0) values.moving++;
      else values.stopped++;
      if (report.observedAt && (!values.latest || Date.parse(report.observedAt) > Date.parse(values.latest))) values.latest = report.observedAt;
    }
    for (const panel of summaries) {
      const code = panel.dataset.corridor;
      const state = scenario === "fresh" && staleCorridors?.has(code) ? "stale" : scenario;
      const current = state === "fresh" || state === "empty";
      const { count, moving, stopped, unknown } = routeReports[code];
      panel.querySelector("[data-route-count]").textContent = current ? count : "–";
      panel.querySelector("[data-route-moving]").textContent = current ? moving : "–";
      panel.querySelector("[data-route-status]").textContent = {
        loading: "Checking plow reports",
        fresh: count ? "" : "No recent positions",
        empty: "No recent positions",
        stale: "Plow reports are stale",
        unavailable: "Plow reports unavailable"
      }[state];
      panel.querySelector("[data-route-motion]").textContent = current && count
        ? stopped + " stopped" + (unknown ? " · " + unknown + " unknown speed" : "") : "";
    }
    return routeReports;
  }

  function render(context) {
    if (replay) {
      selectScope(context.corridor);
      $("map-title").textContent = context.corridor === "both" ? "I-25 & I-70" : routes[context.corridor].route;
      if (replay.plows) {
        const count = context.view.shown.length;
        document.body.dataset.winterOverviewReportDetail = "true";
        document.body.dataset.winterOverviewMapFailed = String(context.mapFailed);
        const stale = context.snapshot?.staleCorridors.some(code => context.view.codes.includes(code));
        $("map-subtitle").textContent = context.mapFailed ? "Map unavailable · See the speed board below" :
          context.scenario === "unavailable" ? "No check recorded" : stale ? "No recent positions at this check" :
          count + (count === 1 ? " plow" : " plows") + " in view · Archived reports";
        return;
      }
      $("map-subtitle").textContent = "Archived radar and CDOT road conditions";
      return;
    }
    if (live) return renderLive(context);
    const { scenario, corridor, view, mapFailed, reports } = context;
    const state = scenarios[scenario];
    const active = scenario === "fresh";
    const both = corridor === "both";
    const matches = selectScope(corridor);
    document.body.dataset.winterOverviewState = scenario;
    document.body.dataset.winterOverviewReportDetail = String(active);
    document.body.dataset.winterOverviewMapFailed = String(mapFailed);
    $("statusText").textContent = state.title;
    const weatherVisible = weatherArea === "both" || (Object.hasOwn(routes, weatherArea) && matches(weatherArea));
    weatherLabel.hidden = !weatherVisible;
    if (weatherVisible) {
      const affected = weatherArea === "both" ? corridor : weatherArea;
      const area = affected === "both" ? "both corridors" : routes[affected].route;
      weatherLabel.textContent = (weather === "ice" ? "Ice" : "Snow") + " reported on " + area;
    }
    $("winter-overview-check-label").textContent = state.check;
    $("winter-overview-check").textContent = state.time;
    renderPlowSummary(active ? reports : [], scenario);
    for (const panel of summaries) {
      const mountain = panel.dataset.corridor === "I70";
      panel.querySelector("[data-route-weather]").textContent = Number(mountain);
      panel.querySelector("[data-route-restriction]").textContent = Number(mountain);
    }
    $("watch-subtitle").textContent = both ? "I-25 and I-70" : routes[corridor].route;
    $("map-title").textContent = both ? "I-25 & I-70" : routes[corridor].route;
    $("map-subtitle").textContent = active ? "Traffic, restrictions and plow positions" : "Traffic and road restrictions";
    $("map-note-title").textContent = mapFailed ? "Map unavailable" : "Sample conditions";
    $("map-note-detail").textContent = mapFailed ? "Corridor information is available alongside the map." : "Traffic and restrictions shown for illustration.";
    $("refreshButton").disabled = true;
    if (active && !both) {
      $("total").textContent = view.focus.count;
      $("total-label").textContent = "On " + routes[corridor].route;
      $("total-box").hidden = false;
    }
    for (const button of controls) {
      const selected = button.dataset.overviewScenario === scenario;
      button.setAttribute("aria-pressed", String(selected));
      button.classList.toggle("active", selected);
    }
    for (const row of positionTimes) {
      const code = row.dataset.overviewTime;
      row.querySelector("dd").textContent = routes[code][active ? "lastActive" : "lastQuiet"] + " MT";
    }
    for (const item of roadEntries) item.hidden = !matches(item.dataset.overviewBrief);
  }

  let closure = null;
  function mapRestriction(renderer, map, point, show) {
    if (!show) {
      closure?.remove();
      closure = null;
      return;
    }
    if (closure) return;
    const link = document.createElement("a");
    link.href = "#winter-overview-brief";
    link.className = "winter-overview-map-closure";
    link.textContent = "Snow report";
    link.setAttribute("aria-label", "I-70 westbound snow report details");
    closure = new renderer.Marker({ element: link, anchor: "bottom", offset: [0, -5] }).setLngLat(point).addTo(map);
  }

  return {
    render,
    mapRestriction,
    refreshRoadContext: force => roadContext?.refresh(force),
    positionLabel: code => routes[code].lastActive + " MT",
    trafficRatios: code => code === "I25" ? [.96, .92, 1.03, .96] : [.92, .88, .61, .88]
  };
}

module.exports = { routes, header, rail, brief, liveHeader, summary, liveRail, liveBrief, returnShortcut, createWinterWatchOverview,
  createRoadContext, incidentLimit, roadPaths };
