"use strict";

const liveLayerControls = `<div class="winter-live-layers" role="group" aria-label="Winter map layers">
  <button type="button" class="refresh-button" id="winter-live-radar" aria-pressed="true">Radar</button>
  <button type="button" class="refresh-button" id="winter-live-roads" aria-pressed="true">Road conditions</button>
  <button type="button" class="refresh-button" id="winter-live-plows" aria-pressed="true">Plows</button>
  <button type="button" class="refresh-button" id="winter-live-station-toggle" aria-pressed="false" disabled>Stations</button>
</div>
<p class="winter-live-radar-time" id="winter-live-radar-time" aria-live="polite" hidden></p>`;

const liveStationPanel = `<section id="winter-live-stations" class="winter-live-stations" aria-labelledby="winter-live-station-title" hidden>
  <h3 id="winter-live-station-title">Weather stations</h3>
  <dl id="winter-live-station-values"></dl>
  <div class="winter-station-detail" id="winter-live-station-detail" aria-live="polite" hidden></div>
</section>`;

const roadsidePanel = `<section class="winter-roadside comparison-panel" id="winter-roadside" aria-labelledby="roadside-title">
  <header>
    <h2 id="roadside-title">Roadside weather</h2>
    <span id="roadside-status" role="status">Checking stations…</span>
    <button type="button" id="roadside-expand" class="refresh-button" aria-expanded="false" aria-controls="roadside-grid" hidden></button>
  </header>
  <div class="roadside-grid" id="roadside-grid"></div>
  <p hidden>Measurements are local to each station. The 32°F reference is not an ice warning.</p>
</section>`;

function createLiveWeather(radar, conditions, formatTime, onRadarVisibility) {
  const endpoint = "/dashboard-experimental-api/winter-watch/weather";
  const toggle = document.getElementById("winter-live-radar");
  const radarTime = document.getElementById("winter-live-radar-time");
  const stationPanel = document.getElementById("winter-live-stations");
  const stationValues = document.getElementById("winter-live-station-values");
  const stationDetail = document.getElementById("winter-live-station-detail");
  const stationToggle = document.getElementById("winter-live-station-toggle");
  const stationLegend = document.getElementById("winter-live-station-legend");
  const grid = document.getElementById("roadside-grid");
  const status = document.getElementById("roadside-status");
  const expand = document.getElementById("roadside-expand");
  let observationState = "loading", radarState = "loading";
  const cadence = 5 * 60_000;
  const labels = {I25: "I-25", I70: "I-70"};
  const number = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
  const reading = new Intl.NumberFormat("en-US", {maximumFractionDigits: 1});
  let ready = false, scope = "both", stations = [], stationTimer, frame, radarTimer;
  let observationsRead, radarRead, nextObservations = 0, nextRadar = 0, isVisible = false;
  let map, Marker, selectedStation;
  const stationMarkers = new Map();
  const stationColors = new Map();

  async function read(segment, timeout) {
    const response = await fetch(endpoint + "/" + segment, {signal: AbortSignal.timeout(timeout)});
    if (!response.ok) throw new Error("Weather source unavailable");
    return response.json();
  }

  const stationLabel = station => [labels[station.code], station.name, Number.isFinite(station.marker)
    ? (station.source !== "CDOT" && station.name ? "near MM\u00a0" : "MM\u00a0") + number.format(station.marker) : null]
    .filter(Boolean).join(" · ");
  const delayed = station => Date.now() - Date.parse(station.at) >= 30 * 60_000;
  const stationTime = station => (station.source === "CDOT" ? "CDOT updated " : "Observed via Iowa\u00a0State ") +
    formatTime.format(new Date(station.at)).replaceAll(" ", "\u00a0") + (delayed(station) ? " · Delayed" : "");
  const stationsInScope = () => stations.filter(station => scope === "both" || scope === station.code);
  function measurements(station) {
    const values = [];
    if (Number.isFinite(station.temperature)) values.push(reading.format(station.temperature) + "°F pavement");
    if (Number.isFinite(station.gust)) values.push(number.format(station.gust) + " mph gust");
    else if (Number.isFinite(station.windMph)) values.push(number.format(station.windMph) + " mph wind");
    if (station.surface) values.push(station.surface);
    if (Number.isFinite(station.airF)) values.push(reading.format(station.airF) + "°F air");
    if (Number.isFinite(station.visibilityMiles)) values.push(reading.format(station.visibilityMiles) + " mi visibility");
    return values.join(" · ");
  }

  function renderStationDetail(station) {
    stationPanel.hidden = !station && !stationValues.childElementCount;
    stationDetail.hidden = !station;
    if (!station) return;
    const label = document.createElement("strong");
    label.textContent = stationLabel(station);
    const reading = document.createElement("span");
    reading.textContent = measurements(station);
    const time = document.createElement("time");
    time.dateTime = station.at;
    time.textContent = stationTime(station);
    stationDetail.replaceChildren(label, reading, time);
  }

  let plows = new Map();
  function arrangeStations(current = plows) {
    plows = current;
    if (!map || !stationMarkers.size) return;
    const pins = [];
    for (const marker of plows.values()) {
      const element = marker.getElement();
      if (element.dataset.groupedAway) continue;
      const point = map.project(marker.getLngLat());
      const [x, y] = (element.dataset.offset ?? "0 0").split(" ").map(Number);
      pins.push({x: point.x + x, y: point.y + y, gap: element.dataset.heading === "true" ? 47 : 34});
    }
    const placed = [];
    const height = map.getContainer().clientHeight;
    for (const marker of stationMarkers.values()) {
      const point = map.project(marker.getLngLat());
      const offsets = point.y < 78 ? [0, 38, -38, 62, -62] : [0, -38, 38, -62, 62];
      const y = offsets.find(dy => (!dy || (point.y + dy >= 10 && point.y + dy <= height - 22))
        && !pins.some(p => Math.abs(p.x - point.x) < p.gap && Math.abs(p.y - point.y - dy) < p.gap)
        && !placed.some(p => Math.abs(p.x - point.x) < 22 && Math.abs(p.y - point.y - dy) < 22)) ?? 0;
      placed.push({x: point.x, y: point.y + y});
      if (marker.getOffset().y === y) continue;
      marker.setOffset([0, y]);
      const style = marker.getElement().style;
      style.setProperty("--leader", Math.abs(y) + "px");
      style.setProperty("--anchor", Math.min(0, -y) + "px");
    }
  }

  function renderMarkers(inView) {
    const points = inView.filter(station => station.coordinates);
    const available = Boolean(map && points.length);
    stationToggle.disabled = !available;
    const visible = available && stationToggle.getAttribute("aria-pressed") === "true";
    stationLegend.hidden = !visible;
    if (!visible || !points.some(station => station.key === selectedStation)) selectedStation = null;
    for (const card of grid.querySelectorAll("[data-station-key]")) {
      card.toggleAttribute("data-selected", card.dataset.stationKey === selectedStation);
    }
    const current = new Set(visible ? points.map(station => station.key) : []);
    for (const [key, marker] of stationMarkers) {
      if (current.has(key)) continue;
      marker.remove();
      stationMarkers.delete(key);
    }
    if (!visible) {
      renderStationDetail(null);
      return;
    }
    for (const station of points) {
      let marker = stationMarkers.get(station.key);
      if (!marker) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "winter-station-marker";
        button.addEventListener("click", () => selectStation(station.key));
        marker = new Marker({element: button, anchor: "center"}).setLngLat(station.coordinates).addTo(map);
        stationMarkers.set(station.key, marker);
      } else {
        const point = marker.getLngLat();
        if (point.lng !== station.coordinates[0] || point.lat !== station.coordinates[1]) marker.setLngLat(station.coordinates);
      }
      const button = marker.getElement();
      button.style.setProperty("--station-color", station.color);
      button.dataset.location = stationLabel(station);
      button.setAttribute("aria-pressed", String(station.key === selectedStation));
      button.setAttribute("aria-label", "Weather station " + stationLabel(station) + " · " + measurements(station) + " · " + stationTime(station));
    }
    arrangeStations();
    renderStationDetail(points.find(station => station.key === selectedStation));
  }

  function selectStation(key, locate = false) {
    const inView = stationsInScope();
    const station = inView.find(item => item.key === key);
    if (!map || !station?.coordinates) return;
    selectedStation = key;
    stationToggle.setAttribute("aria-pressed", "true");
    renderMarkers(inView);
    if (!locate) return;
    if (!map.getBounds().contains(station.coordinates)) map.jumpTo({center: station.coordinates});
    map.getContainer().scrollIntoView({block: "nearest"});
    stationMarkers.get(key)?.getElement().focus({preventScroll: true});
  }

  stationToggle.addEventListener("click", () => {
    const show = stationToggle.getAttribute("aria-pressed") !== "true";
    stationToggle.setAttribute("aria-pressed", String(show));
    renderMarkers(stationsInScope());
  });
  stationValues.addEventListener("click", event => {
    const button = event.target.closest("[data-station-key]");
    if (button) selectStation(button.dataset.stationKey, true);
  });
  grid.addEventListener("click", event => {
    const button = event.target.closest("button[data-station-key]");
    if (button) selectStation(button.dataset.stationKey, true);
  });
  expand.addEventListener("click", () => {
    expand.setAttribute("aria-expanded", String(expand.getAttribute("aria-expanded") !== "true"));
    renderRoadside(stationsInScope());
  });

  function extremes(items) {
    const coldest = items.filter(station => Number.isFinite(station.temperature))
      .reduce((best, station) => !best || station.temperature < best.temperature ? station : best, null);
    const windiest = items.filter(station => Number.isFinite(station.gust))
      .reduce((best, station) => !best || station.gust > best.gust ? station : best, null);
    return [["Coldest pavement", coldest, coldest && reading.format(coldest.temperature) + "°F"],
      ["Highest gust", windiest, windiest && number.format(windiest.gust) + " mph"]].filter(([, station]) => station);
  }

  function renderRoadside(items) {
    const backup = [...new Set(items.filter(item => item.source === "IEM").map(item => labels[item.code]))];
    const count = items.length + (items.length === 1 ? " station reporting" : " stations reporting");
    const failed = observationState === "failed" || observationState === "fallbackFailed" &&
      (scope === "both" || !items.some(item => item.source === "CDOT"));
    status.textContent = observationState === "loading" ? "Checking stations…" :
      failed ? (items.length ? "Last available readings · Refresh pending" : "Stations unavailable · Try Sync now") :
      !items.length ? "No recent readings in this view" :
      backup.length ? count + " · Iowa State backup for " + backup.join(" and ") : count;
    const active = grid.contains(document.activeElement) ? document.activeElement.dataset.stationKey : null;
    const unit = (value, suffix) => Number.isFinite(value) ? reading.format(value) + suffix : "—";
    const temperatures = items.flatMap(station => [station.temperature, station.airF]).filter(Number.isFinite);
    const low = Math.floor(Math.min(0, ...temperatures) / 10) * 10;
    const high = Math.ceil(Math.max(60, ...temperatures) / 10) * 10;
    const percent = value => ((value - low) / (high - low) * 100) + "%";
    grid.style.setProperty("--freeze", percent(32));
    const highlights = new Map();
    for (const code of Object.keys(labels)) {
      const group = items.filter(station => station.code === code);
      for (const [label, station] of extremes(group)) {
        const tags = highlights.get(station) ?? [];
        tags.push(label);
        highlights.set(station, tags);
      }
    }
    expand.hidden = items.length <= 6 || !highlights.size;
    const compact = !expand.hidden && expand.getAttribute("aria-expanded") !== "true";
    expand.textContent = compact ? "Show all " + items.length + " stations" : "Show highlights";
    const nodes = items.filter(station => !compact || highlights.has(station)).map(station => {
      const locate = map && station.coordinates;
      const card = document.createElement(locate ? "button" : "article");
      if (locate) {
        card.type = "button";
        card.dataset.stationKey = station.key;
        card.toggleAttribute("data-selected", station.key === selectedStation);
        card.title = "Locate " + stationLabel(station) + " on the map";
      }
      function add(tag, text, parent = card) {
        const el = document.createElement(tag);
        el.textContent = text;
        parent.append(el);
        return el;
      }
      card.style.setProperty("--station-color", station.color);
      const heading = add("strong", stationLabel(station));
      if (compact) {
        const badge = document.createElement("small");
        badge.className = "roadside-highlight";
        badge.textContent = highlights.get(station).join(" · ");
        heading.append(badge);
      }
      const readings = add("span", "");
      readings.className = "roadside-readings";
      const value = add("span", "Pavement ", readings);
      value.className = "roadside-pavement";
      const temp = document.createElement("b");
      temp.textContent = unit(station.temperature, "°F");
      value.append(temp);
      if (station.surface) value.append(" · " + station.surface);
      const air = add("span", "Air " + unit(station.airF, "°F"), readings);
      air.className = "roadside-air";
      const gauge = add("i", "");
      gauge.setAttribute("aria-hidden", "true");
      gauge.dataset.low = low + "°";
      gauge.dataset.high = high + "°";
      const freezing = document.createElement("em");
      freezing.textContent = "32°F";
      gauge.append(freezing);
      for (const [kind, temperature] of [["pavement", station.temperature], ["air", station.airF]]) {
        if (!Number.isFinite(temperature)) continue;
        const dot = document.createElement("i");
        dot.className = "roadside-" + kind;
        dot.style.left = percent(temperature);
        gauge.append(dot);
      }
      gauge.hidden = gauge.childElementCount === 1;
      const wind = Number.isFinite(station.gust) ? "Gust " + unit(station.gust, " mph") :
        "Wind " + unit(station.windMph, " mph");
      add("small", wind + (Number.isFinite(station.visibilityMiles) ? " · Visibility " + unit(station.visibilityMiles, " mi") : ""));
      add("time", stationTime(station)).dateTime = station.at;
      return card;
    });
    grid.replaceChildren(...nodes);
    if (active) nodes.find(node => node.dataset.stationKey === active)?.focus({preventScroll:true});
    grid.nextElementSibling.hidden = !nodes.length;
  }

  function renderStations() {
    clearTimeout(stationTimer);
    stations = stations.filter(station => station.expiresAt > Date.now());
    conditions.setStations(stations);
    const inView = stationsInScope();
    renderRoadside(inView);
    stationValues.replaceChildren(...extremes(inView).map(([name, station, value]) => {
      const row = document.createElement("div");
      const title = document.createElement("dt");
      title.textContent = name;
      const measurement = document.createElement("dd");
      const location = document.createElement("small");
      location.textContent = stationLabel(station);
      measurement.title = stationTime(station);
      if (delayed(station)) location.append(" · Delayed");
      if (map && station.coordinates) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.stationKey = station.key;
        button.setAttribute("aria-label", name + " · " + value + " · Locate station " + stationLabel(station));
        button.append(value, location);
        measurement.append(button);
      } else measurement.append(value, location);
      row.append(title, measurement);
      return row;
    }));
    renderMarkers(inView);
    const changes = stations.flatMap(station => [station.expiresAt, Date.parse(station.at) + 30 * 60_000]);
    const now = Date.now();
    const next = Math.min(...changes.filter(at => at > now));
    if (Number.isFinite(next)) stationTimer = setTimeout(renderStations, next - now);
  }

  function renderRadar() {
    clearTimeout(radarTimer);
    const enabled = toggle.getAttribute("aria-pressed") === "true";
    const current = frame && frame.expiresAt > Date.now();
    const visible = Boolean(ready && enabled && current);
    const changed = isVisible !== visible;
    isVisible = visible;
    if (visible) radar.show(frame.image, frame.bounds, {strength: .78});
    else radar.hide();
    radarTime.hidden = !enabled;
    radarTime.dataset.state = current ? "ready" : radarState === "loading" ? "loading" : "unavailable";
    radarTime.textContent = radarState === "loading" ? "Checking radar…" : "Radar unavailable · Try Sync now";
    if (current) {
      radarTime.textContent = "Radar · " + formatTime.format(new Date(frame.at)) + " · IEM";
      radarTimer = setTimeout(renderRadar, Math.max(0, frame.expiresAt - Date.now()));
    }
    if (changed) onRadarVisibility();
  }

  function refresh(force = false) {
    if (document.hidden) return;
    const now = Date.now();
    if (!observationsRead && (force || now >= nextObservations)) {
      nextObservations = now + cadence;
      observationsRead = read("observations", 12_000).then(result => {
        conditions.setSurfaceReports(result.surface ?? [], result.pavementCheckedAt);
        if (!Array.isArray(result.stations)) throw new Error("Missing stations");
        observationState = result.failed ? "fallbackFailed" : "ready";
        stations = result.stations.filter(s => Object.hasOwn(labels, s.code) && Date.parse(s.at) <= Date.now()
          && Number.isFinite(s.expiresAt) && s.expiresAt > Date.now()).map(station => ({
            ...station, marker: station.marker ?? conditions.milepostForStation(station)
          })).sort((a, b) => a.code.localeCompare(b.code) || a.marker - b.marker);
        stations.forEach(station => {
          if (!stationColors.has(station.key)) {
            stationColors.set(station.key, "hsl(" + (stationColors.size * 137.5 + 25) % 360 + " 82% 65%)");
          }
          station.color = stationColors.get(station.key);
        });
        renderStations();
      }).catch(() => {
        observationState = "failed";
        conditions.setSurfaceReports([], null);
        renderStations();
      }).finally(() => {observationsRead = undefined;});
    }
    const wantsRadar = toggle.getAttribute("aria-pressed") === "true";
    if (ready && wantsRadar && !radarRead && (force || now >= nextRadar)) {
      nextRadar = now + cadence;
      radarRead = read("radar", 16_000).then(async result => {
        const at = Date.parse(result?.at);
        const file = result?.image?.replace(endpoint + "/radar/", "");
        if (!Number.isFinite(at) || at > Date.now() || !Number.isFinite(result.expiresAt) || result.expiresAt <= Date.now() ||
            !Array.isArray(result.bounds) || result.bounds.length !== 4 || !result.bounds.every(Number.isFinite) ||
            !/^n0q_\d{12}\.png$/.test(file)) throw new Error("Invalid radar frame");
        // A release can change the crop while a five-minute PNG is still cached.
        const extent = result.bounds.join(",");
        if (frame?.at === result.at && frame.bounds.join(",") === extent) return;
        const image = new Image();
        image.src = endpoint + "/radar/" + file + "?bounds=" + extent;
        await image.decode();
        frame = {...result, image};
        radarState = "ready";
        renderRadar();
      }).catch(() => {
        radarState = "failed";
        renderRadar();
      }).finally(() => {radarRead = undefined;});
    }
  }

  toggle.addEventListener("click", () => {
    const show = toggle.getAttribute("aria-pressed") !== "true";
    toggle.setAttribute("aria-pressed", String(show));
    renderRadar();
    if (show) refresh();
  });

  return {
    refresh,
    arrangeStations,
    visible: () => isVisible,
    locateStation: key => selectStation(key, true),
    setScope(value) { if (value !== scope) {scope = value; renderStations();} },
    attach(mapper, MarkerClass) {
      map = mapper;
      Marker = MarkerClass;
      map.on("moveend", () => arrangeStations());
      radar.attach(map);
      ready = true;
      renderStations();
      renderRadar();
      refresh();
    }
  };
}

module.exports = {liveLayerControls, liveStationPanel, roadsidePanel, createLiveWeather};
