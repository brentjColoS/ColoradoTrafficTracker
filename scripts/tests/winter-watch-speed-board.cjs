"use strict";

const speedBoard = `<section class="winter-speed-board incident-panel" id="winter-roster" aria-labelledby="roster-title">
  <header class="winter-board-header">
    <div><h2 id="roster-title" tabindex="-1">Plow speeds by direction</h2><p>Latest speeds and approximate mile markers in travel order. Nicknames identify plows for this visit only.</p></div>
    <button type="button" class="refresh-button" id="winter-board-locate" hidden>Locate selected plow</button>
  </header>
  <div class="winter-board-routes" id="winter-board-routes"></div>
</section>`;

function createWinterWatchSpeedBoard({ dateFormat, select, locate, directionBadge, plowLabel }) {
  const root = document.getElementById("winter-roster");
  const panels = document.getElementById("winter-board-routes");
  const locateButton = document.getElementById("winter-board-locate");
  const archived = document.body.hasAttribute("data-plow-replay");
  if (archived) root.querySelector("header p").textContent =
    "Recorded speeds and approximate mile markers. Names identify plows only within this replay.";
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, notation: "compact" });
  let displayedSelection;

  root.addEventListener("click", event => {
    const button = event.target.closest("[data-id]");
    if (button) select(button.dataset.id);
  });
  locateButton.addEventListener("click", () => locate(displayedSelection));

  function reportRow({report, label}, maximum, selected) {
    const speed = report.speed;
    const {name, road, location, badge} = label;
    const speedLabel = speed == null ? "Not reported" : number.format(speed) + " mph";
    const time = dateFormat.format(new Date(report.observedAt));
    return `<li><button type="button" class="winter-board-row" data-id="${report.id}" aria-pressed="${report.id === selected}"
        aria-label="${name} · ${road} · ${location} · ${speedLabel} · ${time}">
      <span class="winter-board-row-name">${badge}<b>${name}</b><span>${location}</span></span>
      <span class="winter-board-row-speed">${speedLabel}</span>
      <span class="winter-board-bar" aria-hidden="true">${speed == null ? "" : `<i style="inline-size:${100 * (speed / maximum)}%"></i>`}</span>
      <time datetime="${new Date(report.observedAt).toISOString()}">${time}</time>
    </button></li>`;
  }

  function render({ view, scenario, staleCorridors, selected, canLocate }) {
    displayedSelection = selected;
    locateButton.hidden = !(selected && canLocate);
    panels.dataset.columns = view.codes.length;
    const groups = new Map();
    let fastest = 80;
    for (const report of view.shown) {
      const key = report.route + report.direction;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({report, label: plowLabel(report)});
      fastest = Math.max(fastest, report.speed ?? 0);
    }
    const rounded = Math.ceil(fastest / 20) * 20;
    const maximum = Number.isFinite(rounded) ? rounded : fastest;
    const axis = `<div class="winter-board-axis" aria-label="Speed scale"><span>0</span><span>${number.format(maximum / 2)}</span><span>${number.format(maximum)} mph</span></div>`;
    panels.innerHTML = view.byRoute.map(route => {
      const state = scenario === "fresh" && staleCorridors?.includes(route.code) ? "stale" : scenario;
      const directions = route.directions.filter(group => (view.filter === "all" || group.direction === view.filter)
        && (group.direction !== "Unknown" || groups.has(route.code + "Unknown")));
      const hasReports = directions.some(group => groups.has(route.code + group.direction));
      const status = archived ? (hasReports ? "Archived reports" : "No positions shown") : {
        loading: "Checking reports", fresh: hasReports ? "Recent reports" : "No recent reports",
        stale: "Last known positions", unavailable: "Feed unavailable"
      }[state];
      const empty = archived ? "No positions available in this view at this time." : {
        loading: "Waiting for CDOT’s latest stored snapshot.",
        fresh: "No recent plow positions in this view.",
        stale: "No last known positions in this view. Use Sync now to check again.",
        unavailable: "Use Sync now to retry the stored snapshot."
      }[state];
      return `<section class="winter-board-route" data-board-route="${route.code}" data-state="${state}" aria-labelledby="winter-board-${route.code}">
        <header><h3 id="winter-board-${route.code}"><img src="../interstate-${route.code.slice(1)}.svg" alt="">${route.name}<small>${route.subtitle}</small></h3><span class="winter-board-status">${status}</span></header>
        ${hasReports ? axis + directions.map(group => {
          const items = groups.get(route.code + group.direction) ?? [];
          const sign = group.direction === "WB" || group.direction === "SB" ? -1 : 1;
          items.sort((a, b) => {
            const left = a.label.marker, right = b.label.marker;
            const byPosition = left == null || right == null
              ? Number(left == null) - Number(right == null) : (left - right) * sign;
            return byPosition || a.label.index - b.label.index;
          });
          const label = "winter-board-" + route.code + "-" + group.direction;
          return `<section class="winter-board-direction" aria-labelledby="${label}">
            <h4 id="${label}">${directionBadge(group.direction)}<span>${group.name}</span></h4>
            ${items.length ? `<ul>${items.map(item => reportRow(item, maximum, selected)).join("")}</ul>`
              : '<p class="winter-board-empty">No positions reported in this direction.</p>'}
          </section>`;
        }).join("") : `<p class="winter-board-empty winter-board-empty-route">${empty}</p>`}
      </section>`;
    }).join("");
  }

  return { render };
}

module.exports = { speedBoard, createWinterWatchSpeedBoard };
