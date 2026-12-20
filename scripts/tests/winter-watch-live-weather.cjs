"use strict";

const liveLayerControls = `<div class="winter-live-layers" role="group" aria-label="Winter map layers">
  <button type="button" class="refresh-button" id="winter-live-radar" aria-pressed="true">Radar</button>
  <button type="button" class="refresh-button" id="winter-live-roads" aria-pressed="true">Road conditions</button>
  <button type="button" class="refresh-button" id="winter-live-plows" aria-pressed="true">Plows</button>
  <button type="button" class="refresh-button" id="winter-live-station-toggle" aria-pressed="true" disabled>Stations</button>
</div>
<div class="winter-radar-toolbar">
  <p class="winter-live-radar-time" id="winter-live-radar-time" hidden></p>
  <button type="button" class="refresh-button" id="winter-radar-motion" hidden>Pause loop</button>
  <a href="dec5.html?play=1" data-winter-corridor-link>Play Dec 5 storm ↗</a>
</div>`;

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
  <p>Select a station to locate it on the map. The 32°F line marks freezing, not a report of ice.</p>
</section>`;

function createLiveWeather(radar, conditions, formatTime, onRadarVisibility, reduceMotion) {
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
  const motion = document.getElementById("winter-radar-motion");
  let recent = [], loopAllowed = !reduceMotion.matches, inView = true;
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
  const colors = {CO010: "#f3a5ce", CO037: "#56d8ff", CO065: "#fb7767", CO071: "#4de4a6", CO158: "#ffc943", CO164: "#6599ff"};
  const tint = (el, station) => el.style.setProperty("--station-color", colors[station.key] ?? "#dec8ff");

  function placeTip(button) {
    const tip = button.firstElementChild;
    const bounds = map.getContainer().getBoundingClientRect();
    const dot = button.getBoundingClientRect();
    const left = (dot.left + dot.right - tip.offsetWidth) / 2;
    const offset = Math.max(bounds.left + 6 - left, Math.min(0, bounds.right - 6 - left - tip.offsetWidth));
    tip.style.marginLeft = offset + "px";
    tip.classList.toggle("below", dot.top - bounds.top < tip.offsetHeight + 10);
  }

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
    tint(label, station);
    const reading = document.createElement("span");
    reading.textContent = measurements(station);
    const time = document.createElement("time");
    time.dateTime = station.at;
    time.textContent = formatTime.format(new Date(station.at)) + (delayed(station) ? " · Delayed" : "");
    stationDetail.replaceChildren(label, reading, time);
  }

  let plows = [];
  function arrangeStations(current = plows) {
    plows = current;
    if (!map || !stationMarkers.size) return;
    const pins = plows.map(p => map.project([p.longitude, p.latitude]));
    const placed = [];
    for (const marker of stationMarkers.values()) {
      const point = map.project(marker.getLngLat());
      const offsets = point.y < 70 ? [0, 34, -34, 56] : [0, -34, 34, -56];
      const y = offsets.find(dy => !pins.some(p => Math.abs(p.x - point.x) < 30 && Math.abs(p.y - point.y - dy) < 30)
        && !placed.some(p => Math.abs(p.x - point.x) < 24 && Math.abs(p.y - point.y - dy) < 24)) ?? offsets[1];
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
        const tip = document.createElement("span");
        tip.setAttribute("aria-hidden", "true");
        button.append(tip);
        for (const event of ["mouseenter", "focus"]) button.addEventListener(event, () => placeTip(button));
        button.addEventListener("click", () => selectStation(station.key));
        marker = new Marker({element: button, anchor: "center"}).setLngLat(station.coordinates).addTo(map);
        stationMarkers.set(station.key, marker);
      } else {
        const point = marker.getLngLat();
        if (point.lng !== station.coordinates[0] || point.lat !== station.coordinates[1]) marker.setLngLat(station.coordinates);
      }
      const button = marker.getElement();
      button.setAttribute("aria-pressed", String(station.key === selectedStation));
      tint(button, station);
      const mile = !station.name ? "" : Number.isFinite(station.marker)
        ? " · Near MM " + reading.format(station.marker) : " · Milepost unavailable";
      button.firstElementChild.textContent = stationLabel(station) + mile;
      button.setAttribute("aria-label", "Weather station " + button.firstElementChild.textContent + " · " + measurements(station));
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

  function surfaceIcon(surface) {
    const paths = /dry/i.test(surface)
      ? "M15 10a5 5 0 1 1-10 0 5 5 0 1 1 10 0M10 1v2m0 14v2M1 10h2m14 0h2M4 4l1 1m10 10 1 1M4 16l1-1M15 5l1-1"
      : /ice|icy|snow|frost|frozen/i.test(surface) ? "M10 1v18M2 5l16 10M2 15 18 5M7 3l3 3 3-3M7 17l3-3 3 3"
      : /wet|water|rain|moist|damp/i.test(surface) ? "M10 2C8 6 4 9 4 12a6 6 0 0 0 12 0C16 9 12 6 10 2ZM7 12q0 2 2 3"
      : "M5 2 2 18M15 2l3 16M10 3v4m0 5v4";
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("viewBox", "0 0 20 20");
    const path = document.createElementNS(icon.namespaceURI, "path");
    path.setAttribute("d", paths);
    icon.append(path);
    return icon;
  }

  function renderRoadside(items) {
    const message = observationState === "loading" ? "Checking stations…" :
      observationState === "failed" ? (items.length ? "Last available readings · Refresh pending" : "Stations unavailable · Try Sync now") :
      items.length ? items.length + (items.length === 1 ? " station reporting" : " stations reporting") :
      "No readings in the last two hours";
    status.textContent = message;
    const active = grid.contains(document.activeElement) ? document.activeElement.dataset.stationKey : null;
    const unit = (value, suffix) => Number.isFinite(value) ? reading.format(value) + suffix : "—";
    const temperatures = items.flatMap(s => [s.temperature, s.airF]).filter(Number.isFinite);
    const span = Math.max(32, ...temperatures.map(t => 16 * Math.ceil(Math.abs(t - 32) / 16)));
    const percent = value => (50 + (value - 32) * 50 / span) + "%";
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
      tint(card, station);
      add("strong", stationLabel(station));
      const time = add("time", formatTime.format(new Date(station.at)) + (delayed(station) ? " · Delayed" : ""));
      time.dateTime = station.at;
      for (const [label, temp] of [["Pavement", station.temperature], ["Air", station.airF]]) {
        const value = add("span", label + " ");
        value.className = label === "Air" ? "air-reading" : "road-reading";
        const degrees = document.createElement("b");
        degrees.textContent = unit(temp, "°F");
        value.append(degrees);
        if (label === "Pavement" && station.surface) value.append(" · " + station.surface, surfaceIcon(station.surface));
      }
      const gauge = add("span", "");
      gauge.className = "thermal-scale";
      gauge.setAttribute("aria-hidden", "true");
      for (const t of [32 - span, 32, 32 + span]) {
        const tick = document.createElement("span");
        tick.textContent = t + "°" + (t === 32 ? "F" : "");
        gauge.append(tick);
      }
      for (const [kind, temp] of [["pavement", station.temperature], ["air", station.airF]]) {
        if (!Number.isFinite(temp)) continue;
        const marker = document.createElement("i");
        marker.className = kind;
        marker.style.left = percent(temp);
        gauge.append(marker);
      }
      const gust = Number.isFinite(station.gust);
      const speed = gust ? station.gust : station.windMph;
      const wind = add("span", (gust ? "Gust " : "Wind ") + unit(speed, " mph"));
      wind.className = "wind-reading";
      if (Number.isFinite(speed)) {
        const sock = document.createElement("i");
        sock.setAttribute("aria-hidden", "true");
        const load = Math.min(speed / 80, 1);
        sock.style.setProperty("--droop", (72 * (1 - Math.sqrt(load))) + "deg");
        sock.style.setProperty("--flutter", (2.4 - 2 * load) + "s");
        sock.classList.toggle("calm", speed === 0);
        wind.prepend(sock);
      }
      if (Number.isFinite(station.visibilityMiles)) {
        const sight = document.createElement("small");
        sight.textContent = "Visibility " + unit(station.visibilityMiles, " mi");
        wind.append(sight);
      }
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

  motion.addEventListener("click", () => {
    loopAllowed = !loopAllowed;
    renderRadar();
  });
  reduceMotion.addEventListener("change", () => {
    loopAllowed = !reduceMotion.matches;
    renderRadar();
  });

  function renderRadar(advance = false) {
    clearTimeout(radarTimer);
    if (document.hidden) return;
    const enabled = toggle.getAttribute("aria-pressed") === "true";
    const now = Date.now();
    recent = recent.filter(item => item.expiresAt > now);
    frame = recent.at(-1);
    const canLoop = ready && enabled && recent.length > 1;
    const looping = canLoop && inView && loopAllowed;
    motion.hidden = !canLoop;
    motion.textContent = loopAllowed ? "Show latest" : "Loop recent radar";
    const index = recent.indexOf(displayedFrame);
    const next = looping && advance && index !== -1 ? recent[(index + 1) % recent.length] :
      ready && enabled ? frame : undefined;
    if (displayedFrame !== next) {
      const changed = Boolean(displayedFrame) !== Boolean(next);
      if (next) radar.show(next.image, next.bounds, {strength: .78, animate: Boolean(displayedFrame)});
      else radar.hide();
      displayedFrame = next;
      if (changed) onRadarVisibility();
    }
    radarTime.hidden = !enabled;
    radarTime.dataset.state = frame ? "ready" : radarState === "loading" ? "loading" : "unavailable";
    const label = next ? (looping ? "Recent radar loop · " : "Radar · ") + formatTime.format(new Date(next.at)) + " · IEM" :
      radarState === "loading" ? "Checking radar…" : "Radar unavailable · Try Sync now";
    if (radarTime.textContent !== label) radarTime.textContent = label;
    if (frame) {
      const hold = looping ? (next === frame ? 3600 : 1850) : Infinity;
      radarTimer = setTimeout(() => renderRadar(true), Math.min(hold, recent[0].expiresAt - now));
    }
  }

  // Browsers can suspend the expiry timers while this tab is in the background.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearTimeout(radarTimer);
    else {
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
        // Never fill a missing interval with an older scan or fetch frames just for animation.
        if (recent.length && frame.at - recent.at(-1).at > cadence) recent = [];
        recent = [...recent.slice(-3), frame];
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
    visible: () => Boolean(displayedFrame),
    locateStation: key => selectStation(key, true),
    setScope(value) { if (value !== scope) {scope = value; renderStations();} },
    attach(mapper, MarkerClass) {
      map = mapper;
      Marker = MarkerClass;
      map.on("moveend", () => arrangeStations());
      new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        renderRadar();
      }).observe(map.getContainer());
      radar.attach(map);
      ready = true;
      renderStations();
      renderRadar();
      refresh();
    }
  };
}

module.exports = {liveLayerControls, liveStationPanel, roadsidePanel, createLiveWeather};
