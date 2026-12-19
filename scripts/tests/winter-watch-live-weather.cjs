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
  </header>
  <div class="roadside-grid" id="roadside-grid"></div>
  <p>Measurements are local to each station. The dashed mark shows 32°F, not an ice warning.</p>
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
  let observationState = "loading", radarState = "loading";
  const cadence = 5 * 60_000;
  const labels = {I25: "I-25", I70: "I-70"};
  const number = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
  const reading = new Intl.NumberFormat("en-US", {maximumFractionDigits: 1});
  let ready = false, scope = "both", stations = [], stationTimer, frame, radarTimer;
  let observationsRead, radarRead, nextObservations = 0, nextRadar = 0, displayedFrame;
  let map, Marker, selectedStation;
  const stationMarkers = new Map();

  async function read(segment, timeout) {
    const response = await fetch(endpoint + "/" + segment, {signal: AbortSignal.timeout(timeout)});
    if (!response.ok) throw new Error("Weather source unavailable");
    return response.json();
  }

  const stationLabel = station => labels[station.code] + " · " + (station.name || "MM " + number.format(station.marker));
  const delayed = station => Date.now() - Date.parse(station.at) >= 30 * 60_000;
  const stationsInScope = () => stations.filter(station => scope === "both" || scope === station.code);
  function measurements(station) {
    const values = [];
    if (Number.isFinite(station.temperature)) values.push(reading.format(station.temperature) + "°F pavement");
    if (Number.isFinite(station.gust)) values.push(number.format(station.gust) + " mph gust");
    if (station.surface) values.push(station.surface);
    if (Number.isFinite(station.airF)) values.push(reading.format(station.airF) + "°F air");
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
    time.textContent = formatTime.format(new Date(station.at)) + (delayed(station) ? " · Delayed" : "");
    stationDetail.replaceChildren(label, reading, time);
  }

  function renderMarkers(inView) {
    const points = inView.filter(station => station.coordinates);
    const available = Boolean(map && points.length);
    stationToggle.disabled = !available;
    const visible = available && stationToggle.getAttribute("aria-pressed") === "true";
    stationLegend.hidden = !visible;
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
    if (!current.has(selectedStation)) selectedStation = null;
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
      button.setAttribute("aria-pressed", String(station.key === selectedStation));
      button.setAttribute("aria-label", "Weather station " + stationLabel(station) + " · " + measurements(station));
    }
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

  function renderRoadside(items) {
    const message = observationState === "loading" ? "Checking stations…" :
      observationState === "failed" ? (items.length ? "Last available readings · Refresh pending" : "Stations unavailable · Try Sync now") :
      items.length ? items.length + (items.length === 1 ? " station reporting" : " stations reporting") :
      "No readings in the last two hours";
    status.textContent = message;
    const active = grid.contains(document.activeElement) ? document.activeElement.dataset.stationKey : null;
    const unit = (value, suffix) => Number.isFinite(value) ? reading.format(value) + suffix : "—";
    const low = Math.min(0, ...items.map(s => s.temperature).filter(Number.isFinite));
    const high = Math.max(64, ...items.map(s => s.temperature).filter(Number.isFinite));
    const percent = value => ((value - low) / (high - low) * 100) + "%";
    grid.style.setProperty("--freeze", percent(32));
    const ordered = [...items].sort((a, b) => a.code.localeCompare(b.code) || a.marker - b.marker);
    const nodes = ordered.map(station => {
      const locate = map && station.coordinates;
      const card = document.createElement(locate ? "button" : "article");
      if (locate) {
        card.type = "button";
        card.dataset.stationKey = station.key;
        card.title = "Locate " + stationLabel(station) + " on the map";
      }
      function add(tag, text) {
        const el = document.createElement(tag);
        el.textContent = text;
        card.append(el);
        return el;
      }
      add("strong", stationLabel(station));
      const time = add("time", formatTime.format(new Date(station.at)) + (delayed(station) ? " · Delayed" : ""));
      time.dateTime = station.at;
      const value = add("span", "Pavement ");
      const temp = document.createElement("b");
      temp.textContent = unit(station.temperature, "°F");
      value.append(temp);
      if (station.surface) value.append(" · " + station.surface);
      const gauge = add("i", "");
      gauge.setAttribute("aria-hidden", "true");
      if (Number.isFinite(station.temperature)) gauge.style.setProperty("--temp", percent(station.temperature));
      else gauge.hidden = true;
      const wind = Number.isFinite(station.gust) ? "Gust " + unit(station.gust, " mph") :
        "Wind " + unit(station.windMph, " mph");
      add("small", "Air " + unit(station.airF, "°F") + " · " + wind);
      if (Number.isFinite(station.visibilityMiles)) add("small", "Visibility " + unit(station.visibilityMiles, " mi"));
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
    const temperature = inView.filter(station => Number.isFinite(station.temperature))
      .reduce((best, station) => !best || station.temperature < best.temperature ? station : best, null);
    const gust = inView.filter(station => Number.isFinite(station.gust))
      .reduce((best, station) => !best || station.gust > best.gust ? station : best, null);
    const stats = [["Coldest pavement", temperature, temperature && reading.format(temperature.temperature) + "°F"],
      ["Highest gust", gust, gust && number.format(gust.gust) + " mph"]];
    stationValues.replaceChildren(...stats.filter(([, station]) => station).map(([name, station, value]) => {
      const row = document.createElement("div");
      const title = document.createElement("dt");
      title.textContent = name;
      const measurement = document.createElement("dd");
      const location = document.createElement("small");
      location.textContent = stationLabel(station);
      measurement.title = "Roadside station · " + formatTime.format(new Date(station.at));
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
    if (document.hidden) return;
    const enabled = toggle.getAttribute("aria-pressed") === "true";
    if (frame && frame.expiresAt <= Date.now()) frame = undefined;
    const next = ready && enabled ? frame : undefined;
    if (displayedFrame !== next) {
      const changed = Boolean(displayedFrame) !== Boolean(next);
      if (next) radar.show(next.image, next.bounds, {strength: .78});
      else radar.hide();
      displayedFrame = next;
      if (changed) onRadarVisibility();
    }
    radarTime.hidden = !enabled;
    radarTime.dataset.state = frame ? "ready" : radarState === "loading" ? "loading" : "unavailable";
    const label = frame ? "Radar · " + formatTime.format(new Date(frame.at)) + " · IEM" :
      radarState === "loading" ? "Checking radar…" : "Radar unavailable · Try Sync now";
    if (radarTime.textContent !== label) radarTime.textContent = label;
    if (frame) {
      radarTimer = setTimeout(renderRadar, Math.max(0, frame.expiresAt - Date.now()));
    }
  }

  // Browsers can suspend the expiry timers while this tab is in the background.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      renderStations();
      renderRadar();
    }
  });

  function refresh(force = false) {
    if (document.hidden) return;
    const now = Date.now();
    if (!observationsRead && (force || now >= nextObservations)) {
      nextObservations = now + cadence;
      observationsRead = read("observations", 12_000).then(result => {
        if (Array.isArray(result.surface)) conditions.setSurfaceReports(result.surface);
        if (!Array.isArray(result.stations)) throw new Error("Missing stations");
        observationState = result.failed ? "failed" : "ready";
        const readings = result.stations.filter(s => Object.hasOwn(labels, s.code) && Date.parse(s.at) <= Date.now()
          && Number.isFinite(s.expiresAt) && s.expiresAt > Date.now()).map(station => ({
            ...station, marker: station.marker ?? conditions.milepostForStation(station)
          }));
        // A cold reader can fail with no cached readings while this tab still has valid ones.
        if (!result.failed || readings.length) stations = readings;
        renderStations();
      }).catch(() => {
        observationState = "failed";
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
        if (frame && (at <= frame.at || file === frame.file)) return;
        if (document.hidden || toggle.getAttribute("aria-pressed") !== "true") {
          nextRadar = 0;
          return;
        }
        const image = new Image();
        image.src = endpoint + "/radar/" + file;
        const timeout = setTimeout(() => image.removeAttribute("src"), 12_000);
        try {
          await image.decode();
        } finally {
          clearTimeout(timeout);
        }
        if (result.expiresAt <= Date.now()) throw new Error("Expired radar frame");
        frame = {at, file, bounds: result.bounds, expiresAt: result.expiresAt, image};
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
    visible: () => Boolean(displayedFrame),
    locateStation: key => selectStation(key, true),
    setScope(value) { if (value !== scope) {scope = value; renderStations();} },
    attach(mapper, MarkerClass) {
      map = mapper;
      Marker = MarkerClass;
      radar.attach(map);
      ready = true;
      renderStations();
      renderRadar();
      refresh();
    }
  };
}

module.exports = {liveLayerControls, liveStationPanel, roadsidePanel, createLiveWeather};
