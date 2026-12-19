"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");
const { plowScene } = require("./winter-watch-entry-scene.cjs");
const { renderShortcut, shortcutStyle } = require("./winter-watch-shortcut-preview.cjs");
const sceneStyle = ["winter-watch-entry-scene.css", "winter-watch-entry-town.css"]
  .map(file => readFileSync(path.join(__dirname, file), "utf8"))
  .join("\n");

const stateButtons = includeDirect => `<section class="winter-entry-preview" aria-label="Winter Watch shortcut preview">
  <span class="winter-entry-preview-label">Local preview · Sample conditions</span>
  <div class="range-control" role="group" aria-label="Conditions for the dashboard shortcut">
    <button type="button" data-entry-state="clear" aria-pressed="true">Clear</button>
    <button type="button" data-entry-state="snow" aria-pressed="false">Snow on I-70</button>
    <button type="button" data-entry-state="plow" aria-pressed="false">Plow on I-25</button>
  </div>
  <select class="winter-entry-examples" id="winter-entry-examples" aria-label="More Winter Watch examples">
    <option value="">More examples</option>
    <option value="snow25">Snow on I-25</option>
    <option value="snowBoth">Snow on both corridors</option>
    <option value="ice">Ice on I-70</option>
    <option value="plow70">Plows on I-70</option>
    <option value="plowBoth">Plows on both corridors</option>
    <option value="snowAndPlow">Snow and plows on I-70</option>
  </select>
  ${includeDirect ? '<a class="winter-entry-direct" href="./winter-watch/?overview=1">Open mockup directly</a>' : ""}
</section>`;

function shortcut({ mode, corridor, previewConditions }) {
  const query = new URLSearchParams({ overview: "1" });
  if (mode === "live") query.set("live", "1");
  if (mode && ["I25", "I70"].includes(corridor)) query.set("corridor", corridor);
  return renderShortcut({
    id: "winter-entry",
    href: "./winter-watch/?" + String(query).replaceAll("&", "&amp;"),
    title: "Winter Watch",
    description: mode === "live" ? "Plow reports and winter road conditions" : mode === "sample" ? "Preview plow reports" : "",
    scene: plowScene,
    expanded: !previewConditions
  });
}

const style = `<style>
.winter-entry-preview {
  display: flex; align-items: center; gap: 7px 12px; flex-wrap: wrap;
  border-bottom: 1px solid var(--line); padding: 0 0 9px; margin-bottom: 9px;
}
.winter-entry-preview-label, .winter-entry-direct {
  font: 500 11px/1.3 var(--font-mono); color: var(--muted);
}
.winter-entry-direct { margin-inline-start: auto; color: var(--control-link, var(--ink)); }
.winter-entry-preview button, .winter-entry-examples { min-height: 30px; padding: 0 10px; }
.winter-entry-examples {
  color: var(--ink); background: var(--panel); border: 1px solid var(--line-strong);
  border-radius: 7px; font: inherit; font-size: var(--read-small);
}
@media (max-width: 48rem) {
  .winter-entry-direct { margin-inline-start: 0; }
}
</style>`;

function initializeEntryPreview(mode) {
  const events = {
    clear: null,
    snow: { corridor: "I70", weather: "snow" },
    snow25: { corridor: "I25", weather: "snow" },
    snowBoth: { corridor: "both", weather: "snow" },
    ice: { corridor: "I70", weather: "ice" },
    plow: { corridor: "I25", plows: true },
    plow70: { corridor: "I70", plows: true },
    plowBoth: { corridor: "both", plows: true },
    snowAndPlow: { corridor: "I70", weather: "snow", plows: true }
  };
  const controls = [...document.querySelectorAll("[data-entry-state]")];
  const shortcut = document.getElementById("winter-entry-shortcut");
  const examples = document.getElementById("winter-entry-examples");
  const scene = document.getElementById("winter-entry-scene");
  const motion = window.BrowserMotion?.media() ?? matchMedia("(prefers-reduced-motion: reduce)");
  const link = document.getElementById("winter-entry-link");
  const reason = document.getElementById("winter-entry-reason");
  const icon = document.getElementById("winter-entry-icon");
  if (window.IncidentTypes?.svg) icon.appendChild(window.IncidentTypes.svg(document, "Snow"));

  function play() {
    if (shortcut.hasAttribute("data-expanded") && !document.hidden && !motion.matches) scene.setAttribute("data-clearing", "");
  }

  function settle() {
    scene.removeAttribute("data-clearing");
  }

  function show(state) {
    const selected = events[state];
    if (selected) {
      const { corridor, weather, plows } = selected;
      const area = corridor === "both" ? "both corridors" : "I-" + corridor.slice(1);
      if (!mode) {
        const query = new URLSearchParams({ overview: "1" });
        if (corridor !== "both") query.set("corridor", corridor);
        if (plows) query.set("state", "fresh");
        if (weather) query.set(weather, corridor);
        link.href = "./winter-watch/?" + query;
      }
      const condition = weather === "ice" ? "Ice" : "Snow";
      if (weather) reason.textContent = condition + (plows ? " and plows" : "") + " reported on " + area;
      else reason.textContent = "Track the snowplows on " + area + "!";
    }
    setAvailable(Boolean(selected));
    examples.value = Array.from(examples.options).some(option => option.value === state) ? state : "";
    for (const button of controls) {
      const active = button.dataset.entryState === state;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }
  function setAvailable(available) {
    shortcut.toggleAttribute("data-expanded", available);
    shortcut.inert = !available;
    if (available) {
      shortcut.removeAttribute("aria-hidden");
      play();
    } else {
      shortcut.setAttribute("aria-hidden", "true");
      if (motion.matches || document.hidden) settle();
    }
  }

  shortcut.addEventListener("transitionend", event => {
    if (event.target === shortcut && event.propertyName === "grid-template-rows" && shortcut.inert) settle();
  });
  link.addEventListener("pointerenter", play);
  link.addEventListener("focus", play);
  scene.addEventListener("animationend", event => {
    if (event.animationName === "winter-entry-drive") settle();
  });
  motion.addEventListener("change", () => { if (motion.matches) settle(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) settle(); });
  if (mode) {
    function updateCorridor() {
      const corridor = document.body.dataset.focus;
      if (corridor === undefined) return;
      const url = new URL(link.href);
      if (["I25", "I70"].includes(corridor)) url.searchParams.set("corridor", corridor);
      else url.searchParams.delete("corridor");
      if (link.href !== url.href) link.href = url.href;
    }

    new MutationObserver(updateCorridor).observe(document.body, { attributes: true, attributeFilter: ["data-focus"] });
    updateCorridor();
  }
  if (examples) {
    controls.forEach(button => button.addEventListener("click", () => show(button.dataset.entryState)));
    examples.addEventListener("change", () => { if (examples.value) show(examples.value); });
    const initial = new URLSearchParams(location.search).get("event");
    show(Object.hasOwn(events, initial) ? initial : "clear");
  } else play();
}

function addEntryPreview(html, { mode = null, corridor, previewConditions = !mode } = {}) {
  const page = previewConditions
    ? html.replace('<section class="dashboard-toolbar"', () => stateButtons(!mode) + '<section class="dashboard-toolbar"')
    : html;
  return page
    .replace("</head>", () => style + "<style>" + shortcutStyle + "\n" + sceneStyle + "</style></head>")
    .replace('<section class="corridor-summary-grid"', () => shortcut({ mode, corridor, previewConditions }) + '<section class="corridor-summary-grid"')
    .replace("</body>", () => '<script>document.addEventListener("DOMContentLoaded", () => (' +
      initializeEntryPreview.toString() + ')(' + JSON.stringify(mode) + '), {once:true});</script></body>');
}

// The live entry reads only the same current CDOT matches as the dashboard.
// A failed sync can leave previously rendered incidents in state.routeData.
function winterEntryReport(dashboard, corridor, types, now) {
  if (!types || dashboard.incidentSyncFailed) return null;
  const check = dashboard.health?.operational?.checks?.find(item => item?.component === "incidents:cdot");
  const checked = Date.parse(check?.observedAt);
  const hour = 60 * 60_000;
  if (check?.status !== "HEALTHY" || !(checked <= now && checked + hour > now)) return null;
  const routes = new Set();
  const labels = new Set();
  let expires = checked + hour;
  for (const code of corridor ? [corridor] : ["I25", "I70"]) {
    const route = dashboard.routeData.get(code);
    if (!route?.incidentFeedConfirmed || !route.incidentsAvailable || !route.syncAvailability?.incidents
        || route.incidentsTruncated || route.dataAnchor) continue;
    for (const feature of route.incidentFeatures || []) {
      const p = feature?.properties;
      if (p?.incidentProvider !== "cdot" || p.corridor !== code || p.isOffCorridor
          || !p.eventActive || !p.corridorActive || p.active === false || p.normalizedStatus !== "active") continue;
      const matched = Date.parse(p.lastMatchedAt);
      const end = p.sourceEndedAt == null ? Infinity : Date.parse(p.sourceEndedAt);
      if (!(matched <= now && matched + hour > now && end > now) || Date.parse(p.sourceStartedAt) > now
          || /\b(lifted|rescinded|cancelled|canceled|cleared)\b/i.test([p.sourceType, p.incidentTypeLabel].join(" "))) continue;
      const law = types.chainLaw(p);
      const type = law ? law.rowLabel : types.classify(p);
      if (!law && type !== "Snow" && type !== "Ice" && type !== "Avalanche") continue;
      labels.add(type);
      routes.add(code);
      expires = Math.min(expires, matched + hour, end);
    }
  }
  if (!routes.size) return null;
  const where = routes.size === 2 ? "both corridors" : routes.has("I25") ? "I-25" : "I-70";
  const label = labels.size === 1 ? [...labels][0] + " reported" : "Winter reports";
  return { reason: label + " on " + where, expires };
}

function initializeLiveEntry(report) {
  const quiet = document.getElementById("winter-entry-quiet");
  const drawer = document.getElementById("winter-entry-shortcut");
  const link = document.getElementById("winter-entry-link");
  const reason = document.getElementById("winter-entry-reason");
  const scene = document.getElementById("winter-entry-scene");
  const motion = window.BrowserMotion?.media() ?? matchMedia("(prefers-reduced-motion: reduce)");
  const current = document.getElementById("historyCurrent");
  let timer, visible = false;
  if (window.IncidentTypes?.svg) {
    const snow = window.IncidentTypes.svg(document, "Snow");
    quiet.prepend(snow);
    document.getElementById("winter-entry-icon").append(snow.cloneNode(true));
  }

  function stop() { scene.removeAttribute("data-clearing"); }
  function play() {
    if (visible && !drawer.inert && !document.hidden && !motion.matches) scene.setAttribute("data-clearing", "");
  }
  function update() {
    clearTimeout(timer);
    if (document.hidden) { stop(); return; }
    const code = document.body.dataset.focus;
    const corridor = code === "I25" || code === "I70" ? code : "";
    const href = "./winter-watch/" + (corridor ? "?corridor=" + corridor : "");
    if (quiet.getAttribute("href") !== href) {
      quiet.setAttribute("href", href);
      link.setAttribute("href", href);
    }
    const now = Date.now();
    const alert = current.disabled && typeof state !== "undefined"
      ? report(state, corridor, window.IncidentTypes, now) : null;
    if (alert) {
      timer = setTimeout(update, alert.expires - now);
      if (reason.textContent !== alert.reason) reason.textContent = alert.reason;
    }
    if (Boolean(alert) === quiet.hidden) return;
    const keepFocus = document.activeElement === (alert ? quiet : link);
    quiet.hidden = !!alert;
    drawer.inert = !alert;
    drawer.toggleAttribute("data-expanded", !!alert);
    drawer.setAttribute("aria-hidden", String(!alert));
    if (keepFocus) (alert ? link : quiet).focus({ preventScroll: true });
    if (alert) play();
    else stop();
  }

  // Only updates to the selected corridor, sync status or live/history mode matter.
  // The graph and holiday effects can change every frame without touching these.
  const changes = new MutationObserver(update);
  changes.observe(document.body, {attributeFilter: ["data-focus"]});
  changes.observe(document.getElementById("statusText"), {childList: true});
  changes.observe(current, {attributeFilter: ["disabled"]});
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= .1;
    if (visible) play();
    else stop();
  }, { threshold: .1 }).observe(link);
  motion.addEventListener("change", () => motion.matches ? stop() : play());
  scene.addEventListener("animationend", event => {
    if (event.animationName === "winter-entry-drive") stop();
  });
  link.addEventListener("pointerenter", play);
  link.addEventListener("focus", play);
  document.addEventListener("visibilitychange", update);
  window.addEventListener("pageshow", update);
  update();
}

const liveEntryStyle = `
.winter-entry-quiet:not([hidden]) {
  display: inline-flex; flex: none; align-items: center; gap: 6px;
  min-height: 34px; padding: 0 10px; border: 1px solid var(--line-strong); border-radius: 8px;
  font: 700 var(--read-small)/1.15 var(--font-sans); color: var(--ink);
  background: color-mix(in srgb, var(--incident-weather) 9%, var(--panel)); text-decoration: none;
}
.winter-entry-quiet:hover { border-color: var(--incident-weather); }
.winter-entry-quiet svg { width: 17px; height: 17px; color: var(--incident-weather); }
#winter-entry-scene { min-height: 31px; }
#winter-entry-scene .winter-entry-landscape { --plow-duration: 4.8s; }
@media (max-width: 32rem) {
  .winter-entry-quiet:not([hidden]) { max-width: 62px; padding: 0 6px; text-align: center; }
  .winter-entry-quiet svg { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  :root[data-motion="full"] #winter-entry-shortcut { transition: grid-template-rows 340ms cubic-bezier(.24,.7,.32,1); }
  :root[data-motion="full"] #winter-entry-shortcut > .winter-shortcut-clip { transition: opacity 210ms ease; }
}`;

function addLiveEntry(html) {
  const status = '<div class="toolbar-status">';
  const summary = '<section class="corridor-summary-grid"';
  if (![status, summary, 'id="historyCurrent"', 'id="statusText"', "</head>", "</body>"].every(part => html.includes(part))
      || html.includes('id="winter-entry-shortcut"')) throw new Error("Unexpected Winter Watch dashboard entry layout");
  const quiet = '<a class="winter-entry-quiet" id="winter-entry-quiet" href="./winter-watch/">Winter Watch</a>';
  const shortcut = renderShortcut({ id: "winter-entry", href: "./winter-watch/", title: "Winter Watch",
    description: "", scene: plowScene, expanded: false });
  return html
    .replace("</head>", () => "<style>" + shortcutStyle + sceneStyle + liveEntryStyle + "</style></head>")
    .replace(status, () => status + quiet)
    .replace(summary, () => shortcut + summary)
    .replace("</body>", () => '<script>document.addEventListener("DOMContentLoaded", () => (' +
      initializeLiveEntry.toString() + ')(' + winterEntryReport.toString() + '), {once:true});</script></body>');
}

module.exports = { addEntryPreview, addLiveEntry, winterEntryReport };
