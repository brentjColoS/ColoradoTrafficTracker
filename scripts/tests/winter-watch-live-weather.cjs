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

function createLiveWeather(radar, conditions, formatTime, onRadarVisibility) {
  const endpoint = "/dashboard-experimental-api/winter-watch/weather";
  const toggle = document.getElementById("winter-live-radar");
  const radarTime = document.getElementById("winter-live-radar-time");
  const stationPanel = document.getElementById("winter-live-stations");
  const stationValues = document.getElementById("winter-live-station-values");
  const stationDetail = document.getElementById("winter-live-station-detail");
  const stationToggle = document.getElementById("winter-live-station-toggle");
  const stationLegend = document.getElementById("winter-live-station-legend");
  const cadence = 5 * 60_000;
  const labels = {I25: "I-25", I70: "I-70"};
  const number = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
  let ready = false, scope = "both", stations = [], stationTimer, frame, radarTimer;
  let observationsRead, radarRead, nextObservations = 0, nextRadar = 0, isVisible = false;
  let map, Marker, selectedStation;
  const stationMarkers = new Map();

  async function read(segment, timeout) {
    const response = await fetch(endpoint + "/" + segment, {signal: AbortSignal.timeout(timeout)});
    if (!response.ok) throw new Error("Weather source unavailable");
    return response.json();
  }

  const stationLabel = station => labels[station.code] + " · MM " + number.format(station.marker);
  const stationsInScope = () => stations.filter(station => scope === "both" || scope === station.code);
  function measurements(station) {
    const values = [];
    if (Number.isFinite(station.temperature)) values.push(number.format(station.temperature) + "°F pavement");
    if (Number.isFinite(station.gust)) values.push(number.format(station.gust) + " mph gust");
    return values.join(" · ");
  }

  function renderStationDetail(station) {
    stationDetail.hidden = !station;
    if (!station) return;
    const label = document.createElement("strong");
    label.textContent = stationLabel(station);
    const reading = document.createElement("span");
    reading.textContent = measurements(station);
    const time = document.createElement("time");
    time.dateTime = station.at;
    time.textContent = formatTime.format(new Date(station.at));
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

  function renderStations() {
    clearTimeout(stationTimer);
    stations = stations.filter(station => station.expiresAt > Date.now());
    conditions.setStations(stations);
    const inView = stationsInScope();
    const temperature = inView.filter(station => Number.isFinite(station.temperature))
      .reduce((best, station) => !best || station.temperature < best.temperature ? station : best, null);
    const gust = inView.filter(station => Number.isFinite(station.gust))
      .reduce((best, station) => !best || station.gust > best.gust ? station : best, null);
    const stats = [["Coldest pavement", temperature, temperature?.temperature + "°F"],
      ["Highest gust", gust, gust?.gust + " mph"]];
    stationPanel.hidden = !temperature && !gust;
    stationValues.replaceChildren(...stats.filter(([, station]) => station).map(([name, station, value]) => {
      const row = document.createElement("div");
      const title = document.createElement("dt");
      title.textContent = name;
      const measurement = document.createElement("dd");
      const location = document.createElement("small");
      location.textContent = stationLabel(station);
      measurement.title = "CDOT weather station · " + formatTime.format(new Date(station.at));
      if (station.coordinates) {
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
    if (stations.length) stationTimer = setTimeout(renderStations,
      Math.max(0, Math.min(...stations.map(station => station.expiresAt)) - Date.now()));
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
    radarTime.hidden = !enabled || !current;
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
        if (Array.isArray(result.surface)) conditions.setSurfaceReports(result.surface);
        if (Array.isArray(result.stations)) {
          stations = result.stations;
          renderStations();
        }
      }).catch(() => {}).finally(() => {observationsRead = undefined;});
    }
    const wantsRadar = toggle.getAttribute("aria-pressed") === "true";
    if (ready && wantsRadar && !radarRead && (force || now >= nextRadar)) {
      nextRadar = now + cadence;
      radarRead = read("radar", 27_000).then(async result => {
        const at = Date.parse(result?.at);
        if (!Number.isFinite(at) || at > Date.now() || result.expiresAt <= Date.now() ||
            !Array.isArray(result.bounds) || result.bounds.length !== 4 || !result.bounds.every(Number.isFinite) ||
            !/^\/dashboard-experimental-api\/winter-watch\/weather\/radar\/n0q_\d{12}\.png$/.test(result.image)) return;
        if (frame?.at === result.at) return;
        const image = new Image();
        image.src = result.image;
        await image.decode();
        frame = {...result, image};
        renderRadar();
      }).catch(() => {}).finally(() => {radarRead = undefined;});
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
    visible: () => isVisible,
    locateStation: key => selectStation(key, true),
    setScope(value) { if (value !== scope) {scope = value; renderStations();} },
    attach(mapper, MarkerClass) {
      map = mapper;
      Marker = MarkerClass;
      radar.attach(map);
      ready = true;
      renderMarkers(stationsInScope());
      refresh();
    }
  };
}

module.exports = {liveLayerControls, liveStationPanel, createLiveWeather};
