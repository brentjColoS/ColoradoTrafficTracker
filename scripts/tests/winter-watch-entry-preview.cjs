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

module.exports = { addEntryPreview };
