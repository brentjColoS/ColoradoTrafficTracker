"use strict";

const conditionSummaryMarkup = `<a class="winter-condition-summary" id="winter-condition-summary" href="#winter-conditions-title" hidden>
  <span class="winter-condition-summary-copy"><span id="winter-condition-summary-extent"></span><strong id="winter-condition-summary-label"></strong></span>
  <span class="winter-condition-summary-action">Report details <span aria-hidden="true">↓</span></span>
</a>`;

const conditionsMarkup = `<section class="winter-conditions incident-panel" id="winter-conditions" aria-labelledby="winter-conditions-title" hidden>
  <header class="winter-conditions-header">
    <div><h2 id="winter-conditions-title" tabindex="-1">Winter road conditions</h2><p>CDOT reports by milepost · Surface conditions, traction and chain laws, closures and incidents</p></div>
    <button type="button" class="refresh-button" id="winter-conditions-visibility" aria-pressed="true">Show on map</button>
  </header>
  <div class="winter-condition-coverage" id="winter-condition-coverage"></div>
  <div class="winter-condition-tracks" id="winter-condition-tracks"></div>
  <div class="winter-condition-detail" id="winter-condition-detail" hidden></div>
</section>`;

function createConditionPanel(model, observationTime) {
  const root = document.getElementById("winter-conditions");
  const coverage = document.getElementById("winter-condition-coverage");
  const tracks = document.getElementById("winter-condition-tracks");
  const details = document.getElementById("winter-condition-detail");
  const visibility = document.getElementById("winter-conditions-visibility");
  const toggles = [visibility, document.getElementById("winter-live-roads")].filter(Boolean);
  const mapKey = document.getElementById("winter-condition-map-key");
  const stamp = document.getElementById("winter-pavement-status");
  const jump = document.getElementById("winter-conditions-link");
  const summary = document.getElementById("winter-condition-summary");
  const summaryExtent = document.getElementById("winter-condition-summary-extent");
  const summaryLabel = document.getElementById("winter-condition-summary-label");
  const byRoute = new Map();
  const scope = {corridor: "both", direction: null};
  const routeNames = {I25: "I-25", I70: "I-70"};
  const bounds = {I25: [208, 271], I70: [206, 274]};
  const number = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
  const extent = (start, end) => "MM " + number.format(start) + (start === end ? "" : "–" + number.format(end));
  const tones = {
    ice: {color: "#8af1ef", label: "Ice report"},
    snow: {color: "#bdcaff", label: "Snow report"},
    wet: {color: "#94b9e5", label: "Wet pavement report"},
    dry: {color: "#e0cdab", label: "Dry pavement report"},
    reported: {color: "#cbb6f4", label: "Pavement report"},
    restriction: {color: "#ffd064", label: "Traction or chain law"},
    closure: {color: "#ff9ea6", label: "Road closure"},
    avalanche: {color: "#ddb9ff", label: "Avalanche report"},
    wind: {color: "#9de7ae", label: "Wind report"},
    fog: {color: "#e8eaf6", label: "Low visibility"},
    crash: {color: "#ffa4a2", label: "Crash", icon: "Crash"},
    slide: {color: "#ffd064", label: "Loss of control", icon: "Traffic"},
    disabled: {color: "#93e2bc", label: "Disabled vehicle", icon: "Disabled Vehicle"}
  };
  const fallbackTone = {color: "#cbb6f4", label: "Road report"};
  const toneFor = name => tones[name] ?? fallbackTone;
  const sourceId = "winter-conditions-layer";
  const roadLayers = {
    casing: sourceId + "-casing", line: sourceId + "-line",
    stripeCasing: sourceId + "-stripe-casing", stripe: sourceId + "-stripe", point: sourceId + "-point",
    signs: sourceId + "-signs"
  };
  const edgeColor = "#222c42";
  const lineWidth = (selected, normal) => ["case", ["get", "selected"], selected, normal];
  let map, chosen, manualSelection, pendingExpiry, plowPosition, renderPlowContext;
  let stations = [], surfaces = [], rendered = [], ribbons = [];
  let pavementChecked, pavementExpiry;

  function reportsForRoute(code) {
    return model.project(code, [...(byRoute.get(code)?.reports ?? []), ...surfaces.filter(report => report.code === code)]);
  }

  function shown() {
    const routes = scope.corridor === "both" ? Object.keys(routeNames) : [scope.corridor];
    return routes.flatMap(reportsForRoute).filter(({properties: {direction}}) =>
      !scope.direction || direction === scope.direction || direction === "shared");
  }

  function updatePlowContext() {
    if (!renderPlowContext) return;
    if (!plowPosition) return renderPlowContext(null);
    const {code, direction, marker} = plowPosition;
    const matches = rendered.filter(({properties: report}) => report.code === code &&
      (report.direction === "shared" || report.direction === direction) && report.start < report.end &&
      report.start <= marker && report.end >= marker);
    const primary = model.primaryFeature(matches);
    const law = matches.find(feature => feature.properties.reports.some(report => report.tone === "restriction"));
    const mainReport = primary?.properties.reports[0];
    const lawReport = law?.properties.reports.find(report => report.tone === "restriction");
    const entries = [];
    for (const [feature, report] of [[primary, mainReport], [law, lawReport]]) {
      if (report && !entries.some(entry => entry.label === report.label)) entries.push({
        id: feature.id, label: report.label, at: report.at,
        direction: model.displayName[feature.properties.direction], tone: tones[report.tone]?.color
      });
    }
    const nearby = stations.filter(station => station.code === code && Number.isFinite(station.marker) &&
      Math.abs(station.marker - marker) <= 3 &&
      (Number.isFinite(station.temperature) || Number.isFinite(station.gust)));
    const station = nearby.reduce((best, current) => !best || Math.abs(current.marker - marker) < Math.abs(best.marker - marker)
      ? current : best, null);
    renderPlowContext({marker, entries, station});
  }

  // MapLibre handles collisions between signs. The leader keeps each badge beside
  // the highway and leaves the road itself free for the clickable plow markers.
  function signImage({code, tone, badge}) {
    const id = sourceId + "-" + code + "-" + badge;
    if (map.hasImage(id)) return id;
    const vertical = code === "I25";
    const commercial = badge.endsWith("-CMV");
    const width = tone === "closure" ? 32 : commercial ? 46 : 22;
    const canvas = document.createElement("canvas");
    canvas.width = (width + (vertical ? 22 : 0)) * 2;
    canvas.height = (vertical ? 22 : 44) * 2;
    const pen = canvas.getContext("2d");
    pen.scale(2, 2);
    pen.fillStyle = edgeColor;
    if (vertical) pen.fillRect(width, 10, 22, 2);
    else {
      pen.fillRect(width / 2 - 1, 0, 2, 22);
      pen.translate(0, 22);
    }
    pen.beginPath();
    pen.roundRect(0, 0, width, 22, tone === "closure" ? 4 : 11);
    pen.fill();
    if (tone === "closure") {
      pen.fillStyle = "#fff";
      pen.fillRect(2, 2, 28, 4);
      pen.fillRect(2, 16, 28, 4);
      pen.fillStyle = "#c52e43";
      for (const y of [2, 16]) {
        for (const x of [2, 12, 22]) {
          pen.beginPath();
          pen.moveTo(x, y + 4);
          pen.lineTo(x + 4, y);
          pen.lineTo(x + 8, y);
          pen.lineTo(x + 4, y + 4);
          pen.fill();
        }
      }
      pen.fillStyle = "#fff";
      pen.font = "bold 10px sans-serif";
      pen.textAlign = "center";
      pen.fillText(badge, 16, 14.5);
    } else {
      if (commercial) {
        pen.fillStyle = "#ffd064";
        pen.font = "bold 10px sans-serif";
        pen.fillText("CMV", 21, 14.5);
      }
      pen.translate(3, 3);
      pen.scale(2 / 3, 2 / 3);
      pen.strokeStyle = tones[tone].color;
      pen.lineWidth = 2.4;
      pen.lineCap = pen.lineJoin = "round";
      pen.stroke(new Path2D(window.IncidentTypes.icon(tones[tone].icon).path));
    }
    map.addImage(id, pen.getImageData(0, 0, canvas.width, canvas.height), {pixelRatio: 2});
    return id;
  }

  function updateMap() {
    const overlay = visibility.getAttribute("aria-pressed") === "true";
    const mapFeatures = ribbons.map(({type, geometry, properties}) => ({type, geometry, properties: {
      ...properties, color: toneFor(properties.tone).color, selected: properties.conditionId === chosen
    }}));
    const visibleTones = new Set(ribbons.map(feature => feature.properties.tone));
    const visibleLaws = new Set(ribbons.filter(feature => feature.properties.tone === "restriction")
      .map(feature => feature.properties.conditionId));
    const lawLabels = new Set(rendered.filter(feature => visibleLaws.has(feature.id))
      .flatMap(feature => feature.properties.reports.map(report => report.requirement)).filter(Boolean));
    mapKey.hidden = !overlay || !visibleTones.size;
    mapKey.replaceChildren(...(overlay ? [...visibleTones].map(tone => {
      const label = tone === "restriction" && lawLabels.size === 1 ? [...lawLabels][0] : toneFor(tone).label;
      const item = lineOf(label, "span");
      item.style.setProperty("--condition-tone", toneFor(tone).color);
      if (tone === "restriction") item.className = "winter-map-law-key";
      if (tone === "closure") item.className = "winter-map-closure-key";
      if (tones[tone]?.icon) {
        item.className = "winter-map-incident-key";
        item.prepend(window.IncidentTypes.svg(document, tones[tone].icon));
      }
      return item;
    }) : []));
    const signs = model.hazardSigns(rendered);
    if (overlay && signs.some(sign => sign.properties.badge.endsWith("-CMV"))) {
      const key = lineOf("CMV · Commercial vehicle", "span");
      key.className = "winter-map-incident-key";
      mapKey.append(key);
    }
    if (!map) return;
    for (const sign of signs) {
      sign.properties.image = signImage(sign.properties);
      mapFeatures.push(sign);
    }
    map.getSource(sourceId).setData({type: "FeatureCollection", features: mapFeatures});
    const mode = overlay ? "visible" : "none";
    for (const id of Object.values(roadLayers)) map.setLayoutProperty(id, "visibility", mode);
  }

  function lineOf(text, tag = "p") {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function renderDetail() {
    const feature = rendered.find(entry => entry.id === chosen);
    details.hidden = !feature;
    summary.hidden = !feature;
    if (!feature) {
      details.replaceChildren();
      return;
    }
    const {code, direction, start, end, reports, tone} = feature.properties;
    const location = [routeNames[code], model.displayName[direction], extent(start, end)].filter(Boolean).join(" · ");
    summary.style.setProperty("--condition-tone", toneFor(tone).color);
    summaryExtent.textContent = location;
    summaryLabel.textContent = [...new Set(reports.map(report => report.label))].join(" · ");
    const list = document.createElement("ul");
    for (const report of reports) {
      const row = lineOf(report.label, "li");
      if (report.at) row.append(lineOf((report.source ? report.source + " · " : "") +
        observationTime.format(new Date(report.at)), "small"));
      list.append(row);
    }
    for (const station of stations.filter(item => Number.isFinite(item.temperature) && Number.isFinite(item.marker) &&
      item.code === code && item.marker >= start && item.marker <= end)) {
      const place = station.name || "MM " + number.format(station.marker);
      const row = lineOf("Pavement " + Math.round(station.temperature * 10) / 10 + "°F at " + place, "li");
      const source = station.source === "CDOT" ? "CDOT station updated" :
        station.name ? "CDOT station via Iowa State" : "CDOT weather station";
      row.append(lineOf(source + " · " + observationTime.format(new Date(station.at)), "small"));
      list.append(row);
    }
    details.replaceChildren(lineOf(routeNames[code] + " · " + extent(start, end) +
      (model.displayName[direction] ? " · " + model.displayName[direction] : ""), "h3"), list);
  }

  function select(id) {
    chosen = id;
    manualSelection = true;
    for (const button of tracks.querySelectorAll("[data-condition-id]")) {
      button.setAttribute("aria-pressed", String(button.dataset.conditionId === id));
    }
    renderDetail();
    updateMap();
  }

  function renderCoverage() {
    const sections = Object.entries(routeNames).map(([code, name]) => {
      const segments = ribbons.map(feature => feature.properties).filter(feature => feature.code === code);
      if (!segments.length) return null;
      const [start, end] = bounds[code];
      const [lengths, points] = [new Map(), new Map()];
      const strip = document.createElement("div");
      strip.className = "winter-condition-strip";
      strip.setAttribute("aria-hidden", "true");
      for (const segment of segments) {
        const marker = document.createElement("span");
        marker.dataset.role = segment.role;
        marker.style.setProperty("--condition-tone", toneFor(segment.tone).color);
        marker.style.insetInlineStart = ((segment.start - start) / (end - start) * 100) + "%";
        marker.style.inlineSize = ((segment.end - segment.start) / (end - start) * 100) + "%";
        strip.append(marker);
        if (segment.role === "point") points.set(segment.tone, (points.get(segment.tone) ?? 0) + 1);
        else lengths.set(segment.tone, (lengths.get(segment.tone) ?? 0) + segment.end - segment.start);
      }
      const scale = document.createElement("div");
      scale.className = "winter-condition-scale";
      scale.append(lineOf("MM " + start, "span"), lineOf("MM " + end, "span"));
      const metrics = document.createElement("ul");
      for (const tone of new Set([...lengths.keys(), ...points.keys()])) {
        const miles = lengths.get(tone);
        const count = points.get(tone);
        const item = lineOf(toneFor(tone).label, "li");
        item.style.setProperty("--condition-tone", toneFor(tone).color);
        const quantities = [
          miles ? (miles < .1 ? "<0.1" : number.format(Math.round(miles * 10) / 10)) + " mi" : "",
          count ? count + (count === 1 ? " point" : " points") : ""
        ].filter(Boolean);
        item.append(lineOf(quantities.join(" + "), "strong"));
        metrics.append(item);
      }
      const section = document.createElement("section");
      const heading = lineOf(name + " · Mapped reports", "h3");
      heading.id = "winter-condition-coverage-" + code;
      section.setAttribute("aria-labelledby", heading.id);
      section.append(heading, strip, scale, metrics);
      return section;
    }).filter(Boolean);
    coverage.replaceChildren(...sections);
  }

  function render() {
    if (stamp && pavementChecked !== undefined) {
      const covered = surfaces.some(item => (scope.corridor === "both" || item.code === scope.corridor));
      stamp.hidden = false;
      stamp.textContent = pavementExpiry > Date.now() ?
        (covered ? "Pavement checked " : "No pavement reports · Checked ") + observationTime.format(pavementChecked) :
        "Pavement reports unavailable";
    }
    rendered = shown();
    ribbons = model.compose(rendered);
    root.hidden = !rendered.length;
    if (jump) jump.hidden = root.hidden;
    if (!rendered.some(feature => feature.id === chosen)) manualSelection = false;
    if (!manualSelection) chosen = model.primaryFeature(rendered)?.id;
    renderCoverage();
    const focus = tracks.contains(document.activeElement) ? document.activeElement.dataset.conditionId : null;
    const groups = new Map();
    for (const feature of rendered) {
      const {code, direction} = feature.properties;
      const key = code + direction;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(feature);
    }
    let nextFocus;
    tracks.replaceChildren(...[...groups.values()].map(features => {
      const {code, direction} = features[0].properties;
      const group = document.createElement("div");
      group.className = "winter-condition-track";
      const label = routeNames[code] + " · " + (model.displayName[direction] ?? "Reported extents");
      const list = document.createElement("div");
      list.className = "winter-condition-choices";
      for (const feature of features) {
        const properties = feature.properties;
        const button = lineOf(extent(properties.start, properties.end) + " · " +
          [...new Set(properties.reports.map(report => report.label))].join(" · "), "button");
        button.type = "button";
        button.dataset.conditionId = feature.id;
        button.style.setProperty("--condition-tone", toneFor(properties.tone).color);
        button.setAttribute("aria-pressed", String(feature.id === chosen));
        if (feature.id === focus) nextFocus = button;
        list.append(button);
      }
      group.append(lineOf(label, "h3"), list);
      return group;
    }));
    nextFocus?.focus({preventScroll: true});
    renderDetail();
    updateMap();
    updatePlowContext();
  }

  function scheduleExpiry() {
    clearTimeout(pendingExpiry);
    const pending = [...byRoute.values(), ...surfaces].map(value => value.expiresAt).filter(Number.isFinite);
    if (pavementExpiry > Date.now()) pending.push(pavementExpiry);
    if (!pending.length) return;
    pendingExpiry = setTimeout(() => {
      for (const [code, entry] of byRoute) {
        if (entry.expiresAt <= Date.now()) byRoute.delete(code);
      }
      surfaces = surfaces.filter(report => report.expiresAt > Date.now());
      render();
      scheduleExpiry();
    }, Math.max(0, Math.min(...pending) - Date.now()));
  }

  function setReports(code, reports, expiresAt) {
    if (reports.length && !(expiresAt <= Date.now())) byRoute.set(code, {reports, expiresAt});
    else byRoute.delete(code);
    render();
    scheduleExpiry();
  }

  function setScope(corridor, direction) {
    if (scope.corridor === corridor && scope.direction === direction) return;
    Object.assign(scope, {corridor, direction});
    render();
  }

  tracks.addEventListener("click", event => {
    const id = event.target.closest("[data-condition-id]")?.dataset.conditionId;
    if (id) select(id);
  });
  for (const toggle of toggles) toggle.addEventListener("click", () => {
    const visible = visibility.getAttribute("aria-pressed") === "true";
    for (const item of toggles) item.setAttribute("aria-pressed", String(!visible));
    updateMap();
  });

  function attach(rendererMap) {
    map = rendererMap;
    map.addSource(sourceId, {type: "geojson", data: {type: "FeatureCollection", features: []}});
    const line = {type: "line", source: sourceId, filter: ["==", ["get", "role"], "road"],
      layout: {"line-cap": "round", "line-join": "round"}};
    const stripe = {...line, filter: ["==", ["get", "role"], "stripe"],
      layout: {"line-cap": "butt", "line-join": "round"}};
    map.addLayer({...line, id: roadLayers.casing,
      paint: {"line-color": edgeColor, "line-width": lineWidth(14, 11)}});
    map.addLayer({...line, id: roadLayers.line,
      paint: {"line-color": ["get", "color"], "line-width": lineWidth(10, 7.5)}});
    map.addLayer({...stripe, id: roadLayers.stripeCasing,
      paint: {"line-color": edgeColor, "line-width": 3.8}});
    map.addLayer({...stripe, id: roadLayers.stripe,
      paint: {"line-color": ["get", "color"], "line-width": 2.5, "line-dasharray": [2.7, 1.8]}});
    map.addLayer({id: roadLayers.point, type: "circle", source: sourceId, filter: ["==", ["get", "role"], "point"],
      paint: {"circle-color": ["get", "color"], "circle-radius": lineWidth(8, 6), "circle-stroke-width": 2.5, "circle-stroke-color": edgeColor}});
    map.addLayer({id: roadLayers.signs, type: "symbol", source: sourceId, filter: ["==", ["get", "role"], "sign"],
      layout: {"icon-image": ["get", "image"], "symbol-sort-key": ["get", "rank"],
        "icon-anchor": ["match", ["get", "code"], "I25", "right", "top"], "icon-padding": 1}});
    map.on("click", event => {
      if (event.originalEvent?.target?.closest?.(".plow-marker, .winter-station-marker")) return;
      if (visibility.getAttribute("aria-pressed") !== "true") return;
      const match = map.queryRenderedFeatures(event.point, {layers: [
        roadLayers.signs, roadLayers.point, roadLayers.stripeCasing, roadLayers.line, roadLayers.casing
      ]})[0];
      if (match) select(match.properties.conditionId);
    });
    updateMap();
  }

  function setSurfaceReports(reports, checkedAt) {
    surfaces = reports.filter(report => report.expiresAt > Date.now()).map(model.pavementReport);
    pavementChecked = Date.parse(checkedAt);
    pavementExpiry = pavementChecked + 30 * 60_000;
    render();
    scheduleExpiry();
  }

  // The map, speed rows and detail card use the same reported fix, not its animated pin.
  const mileposts = new WeakMap();
  function milepostForPlow(report) {
    if (!mileposts.has(report)) mileposts.set(report, model.milepostForPlow(report));
    return mileposts.get(report);
  }

  function setPlowContext(report, renderContext) {
    plowPosition = report ? milepostForPlow(report) : null;
    renderPlowContext = renderContext;
    updatePlowContext();
  }

  function openReport(id) {
    if (!rendered.some(feature => feature.id === id)) return;
    for (const item of toggles) item.setAttribute("aria-pressed", "true");
    select(id);
    document.getElementById("winter-conditions-title").focus();
  }

  function setStations(values) {
    stations = values;
    renderDetail();
    updatePlowContext();
  }

  function setArchive(snapshot) {
    byRoute.clear();
    for (const [code, reports] of Object.entries(snapshot?.reports ?? {})) byRoute.set(code, {reports});
    stations = snapshot?.stations ?? [];
    render();
  }

  return {attach, setReports, setSurfaceReports, setScope, setStations, setPlowContext, openReport, setArchive,
    milepostForPlow, milepostForStation: model.milepostForStation, plowPath: model.plowPath,
    plowApproach: model.plowApproach, plowJoin: model.plowJoin, plowGroups: model.plowGroups,
    replayPosition: model.replayPosition};
}

module.exports = {conditionsMarkup, conditionSummaryMarkup, createConditionPanel};
