"use strict";

const reportPanel = `<section class="selection winter-plow-report" id="selection" aria-labelledby="winter-plow-report-title">
  <header>
    <p id="winter-report-label" class="eyebrow">Plow report</p>
    <h2 id="winter-plow-report-title" aria-live="polite">Checking plow positions</h2>
  </header>
  <p class="winter-report-message" id="winter-report-message" role="status">Waiting for CDOT’s latest snapshot.</p>
  <div id="winter-report-telemetry" hidden>
    <div class="winter-report-instruments">
      <div class="winter-report-speed">
        <span class="winter-report-caption">Reported speed</span>
        <div><b id="winter-report-speed">—</b><small id="winter-report-speed-unit" hidden>mph</small></div>
        <div class="winter-speed-track" aria-hidden="true"><i id="winter-report-speed-fill"></i></div>
        <div class="winter-speed-scale" aria-hidden="true"><span>0</span><span id="winter-report-speed-max">80 mph</span></div>
      </div>
      <div class="winter-report-course">
        <span class="winter-report-caption">Along corridor</span>
        <strong id="winter-report-direction">—</strong>
        <div class="winter-compass" aria-hidden="true">
          <span>N</span><span>E</span><span>S</span><span>W</span>
          <svg class="plow-pin" id="winter-report-needle" viewBox="0 0 24 20"><use href="#winter-travel-arrow"/></svg>
        </div>
        <b id="winter-report-bearing">—</b>
      </div>
    </div>
    <dl class="winter-report-facts">
      <div><dt>Motion</dt><dd id="winter-report-motion">—</dd></div>
      <div><dt>Observed</dt><dd><time id="winter-report-time"></time><small id="winter-report-age"></small></dd></div>
      <div><dt>Coordinates</dt><dd id="winter-report-location">—</dd></div>
    </dl>
    <section id="winter-plow-group" aria-label="Plows traveling together" hidden>
      <strong></strong>
      <p></p>
      <div></div>
    </section>
    <section class="winter-plow-context" id="winter-plow-context" aria-labelledby="winter-plow-context-title" hidden>
      <h3 id="winter-plow-context-title">Near this plow</h3>
      <ul id="winter-plow-context-items"></ul>
    </section>
    <section class="winter-report-history" aria-labelledby="winter-report-history-title" hidden>
      <header>
        <h3 id="winter-report-history-title">Speed this visit</h3>
        <p id="winter-report-history-label"></p>
      </header>
      <ol id="winter-report-history"></ol>
    </section>
  </div>
  <div class="winter-report-actions">
    <button type="button" class="refresh-button" id="winter-report-locate" hidden>Locate on map</button>
    <button type="button" class="refresh-button" id="winter-report-clear" hidden>Clear selection</button>
  </div>
</section>`;

function createWinterWatchReport({ dateFormat, routeName, directionNames, motion, locate, clearSelection, openRoadReport, openStation, select, reportNumber, plowLabel, archived }) {
  const $ = id => document.getElementById(id);
  const root = $("selection");
  const telemetry = $("winter-report-telemetry");
  const history = $("winter-report-history");
  const historySection = history.closest("section");
  if (archived) {
    $("winter-report-history-title").textContent = "Recorded speeds";
    $("winter-report-location").parentElement.hidden = true;
  }
  const locationButton = $("winter-report-locate");
  const turnNames = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const shortTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit" });
  const ages = new Intl.RelativeTimeFormat("en-US", { numeric: "always", style: "short" });
  const fixes = new Map();
  const historySize = 6;
  let displayedId;
  let historyKey;
  let contextKey;
  let mapAvailable;

  locationButton.addEventListener("click", () => locate(displayedId));
  $("winter-report-clear").addEventListener("click", clearSelection);
  $("winter-plow-context-items").addEventListener("click", event => {
    const button = event.target.closest("[data-road-report]");
    if (button) openRoadReport(button.dataset.roadReport);
    const station = event.target.closest("[data-plow-station]");
    if (station) openStation(station.dataset.plowStation);
  });

  function text(id, value) {
    const element = $(id);
    const label = String(value);
    if (element.textContent !== label) element.textContent = label;
  }

  function record(snapshot) {
    if (snapshot.status !== "FRESH") return;
    const active = new Set(snapshot.reports.map(report => report.id));
    for (const id of fixes.keys()) if (!active.has(id)) fixes.delete(id);
    const stale = new Set(snapshot.staleCorridors);
    for (const report of snapshot.reports) {
      if (stale.has(report.route)) continue;
      const previous = fixes.get(report.id);
      const series = previous?.route === report.route ? previous.series : [];
      const time = Date.parse(report.observedAt);
      if (series.length && series.at(-1).time >= time) continue;
      fixes.set(report.id, { route: report.route, series: [...series, { time, speed: report.speed }].slice(-historySize) });
    }
  }

  function observationAge(value) {
    const minutes = Math.floor((Date.now() - Date.parse(value)) / 60_000);
    if (minutes < 0) return "";
    if (minutes === 0) return "Less than a minute ago";
    if (minutes < 60) return ages.format(-minutes, "minute");
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? ages.format(-hours, "hour") : ages.format(-Math.floor(hours / 24), "day");
  }

  function coordinate(value, positive, negative) {
    return Math.abs(value).toFixed(5) + "° " + (value < 0 ? negative : positive);
  }

  function renderHistory(report) {
    const cached = fixes.get(report.id);
    const series = cached?.route === report.route
      ? cached.series.filter(fix => fix.time <= Date.parse(report.observedAt)) : [];
    historySection.hidden = series.length < 2;
    if (historySection.hidden) return;
    const key = report.id + ":" + series.map(fix => fix.time).join(",");
    if (key === historyKey) return;
    historyKey = key;
    const maximum = Math.max(20, ...series.map(fix => fix.speed ?? 0));
    const [prior, last] = series.slice(-2);
    const difference = last.speed != null && prior.speed != null ? last.speed - prior.speed : null;
    const summary = difference == null ? series.length + " observations"
      : difference === 0 ? "Steady since prior observation"
      : (difference > 0 ? "Up " : "Down ") + number.format(Math.abs(difference)) + " mph since prior observation";
    text("winter-report-history-label", summary);

    history.replaceChildren(...series.map(fix => {
      const item = document.createElement("li");
      const graph = document.createElement("span");
      graph.className = "winter-report-history-track";
      graph.setAttribute("aria-hidden", "true");
      if (fix.speed != null) {
        const bar = document.createElement("i");
        bar.style.blockSize = (100 * fix.speed / maximum) + "%";
        graph.append(bar);
      }
      const speed = document.createElement("strong");
      speed.textContent = fix.speed == null ? "—" : number.format(fix.speed) + " mph";
      const time = document.createElement("time");
      time.dateTime = new Date(fix.time).toISOString();
      time.title = dateFormat.format(fix.time);
      time.textContent = shortTime.format(fix.time);
      item.append(graph, speed, time);
      return item;
    }));
  }

  function renderRoadContext(context) {
    const key = JSON.stringify([context, mapAvailable]);
    if (contextKey === key) return;
    contextKey = key;
    const entries = context?.entries ?? [];
    const station = context?.station;
    $("winter-plow-context").hidden = !entries.length && !station;
    const rows = entries.map(entry => {
      const row = document.createElement("li");
      const button = document.createElement("button");
      const detail = document.createElement("small");
      button.type = "button";
      button.dataset.roadReport = entry.id;
      button.textContent = entry.label;
      if (entry.tone) button.style.setProperty("--report-context-color", entry.tone);
      detail.textContent = [entry.direction, entry.at && dateFormat.format(new Date(entry.at))].filter(Boolean).join(" · ");
      row.append(button, detail);
      return row;
    });
    if (station) {
      const row = document.createElement("li");
      const canLocate = mapAvailable && openStation && station.coordinates;
      const label = document.createElement(canLocate ? "button" : "span");
      const detail = document.createElement("small");
      const measurements = [];
      if (Number.isFinite(station.temperature)) measurements.push(number.format(station.temperature) + "°F pavement");
      if (Number.isFinite(station.gust)) measurements.push(station.gust + " mph gust");
      const milepost = station.name ? station.name + " · near MM " + number.format(station.marker) : "MM " + number.format(station.marker);
      const miles = Math.abs(station.marker - context.marker);
      label.textContent = measurements.join(" · ");
      if (canLocate) {
        label.type = "button";
        label.dataset.plowStation = station.key;
        label.setAttribute("aria-label", label.textContent + " · Locate station near " + milepost);
      }
      const distance = miles < .05 ? "Near plow milepost" : number.format(miles) + " mi along " + routeName(station.code);
      const source = station.source === "CDOT" ? "CDOT updated " : station.source === "IEM" ? "Observed via Iowa State " : "";
      detail.textContent = [milepost, distance, source + shortTime.format(new Date(station.at)),
        Date.now() - Date.parse(station.at) >= 30 * 60_000 ? "Delayed" : ""].filter(Boolean).join(" · ");
      row.append(label, detail);
      rows.push(row);
    }
    $("winter-plow-context-items").replaceChildren(...rows);
  }

  function renderGroup(group, report) {
    const section = $("winter-plow-group");
    section.hidden = !group;
    if (!group) return;
    section.querySelector("strong").textContent = group.label + " · " + group.members.length + " plows " + report.direction;
    section.querySelector("p").textContent = group.formation
      ? "Close over consecutive checks. Lane coverage unknown."
      : "Reported nearby on the same side of the highway.";
    const buttons = section.querySelector("div");
    const focused = document.activeElement?.dataset.member;
    const members = [...group.members].sort((a, b) => reportNumber(a) - reportNumber(b));
    buttons.replaceChildren(...members.map(member => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "refresh-button";
      button.dataset.member = member.id;
      button.setAttribute("aria-pressed", String(report.id === member.id));
      const {badge, name, location} = plowLabel(member);
      const speed = number.format(member.speed) + " mph";
      button.setAttribute("aria-label", name + " · " + location + " · " + speed);
      button.innerHTML = badge + "<span><b>" + name + "</b>" + speed + "</span>";
      button.addEventListener("click", () => select(member.id));
      return button;
    }));
    if (focused) [...buttons.children].find(b => b.dataset.member === focused)?.focus({preventScroll: true});
  }

  function render({ report, selected, stale, state, canLocate, group, estimated }) {
    renderGroup(group, report);
    mapAvailable = canLocate;
    root.dataset.selected = String(selected);
    root.dataset.reportStale = String(stale);
    telemetry.hidden = !report;
    locationButton.hidden = !report || !canLocate;
    $("winter-report-clear").hidden = !selected;
    if (displayedId !== report?.id && !telemetry.contains(document.activeElement)) telemetry.scrollTop = 0;
    displayedId = report?.id;
    if (!report) {
      text("winter-report-label", "Plow report");
      const copy = {
        loading: ["Checking plow positions", "Waiting for CDOT’s latest snapshot."],
        fresh: ["No recent plow positions", "No recent positions in this corridor or direction."],
        stale: ["Plow reports are stale", "Sync now to check for a newer snapshot."],
        unavailable: ["Plow reports unavailable", "Sync now to retry the latest stored snapshot."]
      }[state];
      $("winter-plow-report-title").removeAttribute("aria-label");
      text("winter-plow-report-title", archived ? "No positions to show" : copy[0]);
      text("winter-report-message", archived ? "Try another time or corridor." : copy[1]);
      $("winter-report-message").hidden = false;
      return;
    }

    text("winter-report-label", selected ? "Selected plow" : stale ? "Last reported plow" : "Most recently observed plow");
    const {name, badge, road, location, motion: pinState} = plowLabel(report);
    const title = $("winter-plow-report-title");
    const label = name + " · " + road + " · " + location;
    if (title.getAttribute("aria-label") !== label || title.querySelector(".plow-tag")?.dataset.motion !== pinState) {
      title.setAttribute("aria-label", label);
      title.innerHTML = badge + name + '<span id="winter-report-road">' + road +
        ' · <span id="winter-report-milepost">' + location + '</span></span>';
    }
    text("winter-report-message", "Last known position. Current tracking is unavailable for this report.");
    $("winter-report-message").hidden = !stale;

    const speed = report.speed;
    const scale = Math.max(80, Math.ceil((speed ?? 0) / 20) * 20);
    text("winter-report-speed", speed == null ? "—" : number.format(speed));
    $("winter-report-speed-unit").hidden = speed == null;
    $("winter-report-speed-fill").style.inlineSize = (100 * ((speed ?? 0) / scale)) + "%";
    text("winter-report-speed-max", number.format(scale) + " mph");

    const bearing = speed > 0 ? report.bearing : null;
    const needle = $("winter-report-needle");
    needle.dataset.direction = report.direction;
    needle.style.transform = bearing == null ? "" : `rotate(${bearing}deg)`;
    needle.toggleAttribute("hidden", bearing == null);
    text("winter-report-bearing", bearing == null ? "Unavailable"
      : turnNames[Math.round(bearing / 45) % 8] + " · " + (Math.round(bearing) % 360) + "°");

    text("winter-report-motion", estimated ? "Moving · Estimated position" : motion(report));
    text("winter-report-direction", directionNames[report.direction]);
    $("winter-report-time").dateTime = report.observedAt;
    text("winter-report-time", dateFormat.format(new Date(report.observedAt)));
    if (!archived) {
      text("winter-report-age", observationAge(report.observedAt));
      text("winter-report-location", coordinate(report.latitude, "N", "S") + ", " + coordinate(report.longitude, "E", "W"));
    }
    renderHistory(report);
  }

  function replayHistory(checks) {
    fixes.clear();
    checks.forEach(record);
  }
  return { record, replayHistory, render, renderRoadContext };
}

module.exports = { reportPanel, createWinterWatchReport };
