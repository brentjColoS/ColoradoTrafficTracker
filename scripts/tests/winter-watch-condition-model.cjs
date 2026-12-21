"use strict";

function createConditionModel(mapData, corridors) {
  const displayName = {NORTHBOUND: "Northbound", SOUTHBOUND: "Southbound", EASTBOUND: "Eastbound", WESTBOUND: "Westbound"};
  const directions = {N: "NORTHBOUND", NB: "NORTHBOUND", S: "SOUTHBOUND", SB: "SOUTHBOUND",
    E: "EASTBOUND", EB: "EASTBOUND", W: "WESTBOUND", WB: "WESTBOUND"};
  const priority = {closure: 10, avalanche: 9, crash: 8, slide: 7, ice: 6, snow: 5,
    fog: 4, wind: 3, wet: 2, restriction: 1, disabled: 0};
  const isPavementReport = report => report.kind === "surface" && report.source === "CDOT road conditions";
  const alignments = new Map();

  for (const [code, {geometry, directional, anchors}] of Object.entries(corridors)) {
    for (const [direction, line] of Object.entries({shared: geometry, ...directional})) {
      const measured = mapData.measuredRoute(line.coordinates);
      const calibration = mapData.routeMarkerAnchors({properties: {mileMarkerAnchorsJson: anchors}}, measured);
      alignments.set(code + direction, {measured, calibration});
    }
  }

  function reportExtent(code, report) {
    const direction = directions[report.direction] ?? (Object.hasOwn(displayName, report.direction) ? report.direction : "shared");
    const line = alignments.get(code + direction);
    if (!line?.calibration.length) return null;
    const {calibration} = line;
    const minimum = calibration[0].marker, maximum = calibration.at(-1).marker;
    // A vehicle's reported location is a point, not a hazardous length of pavement.
    const ends = [report.start, report.end].filter(Number.isFinite);
    const endpoints = report.kind === "vehicle"
      ? [report.marker, ...ends].filter(Number.isFinite).slice(0, 1) : ends;
    if (!endpoints.length && Number.isFinite(report.marker)) endpoints.push(report.marker);
    if (!endpoints.length) return null;
    const low = Math.min(...endpoints), high = Math.max(...endpoints);
    if (high < minimum || low > maximum) return null;
    const start = Math.max(minimum, low), end = Math.min(maximum, high);
    if (start === end && low !== high) return null;
    // A directionless restriction can appear as a reported point without claiming both carriageways.
    if (report.kind === "restriction" && direction === "shared" && report.direction !== "BOTH" && start !== end) return null;
    return {...report, direction, start, end, bothWays: report.direction === "BOTH"};
  }

  function geometryAt(code, direction, start, end) {
    const {calibration, measured} = alignments.get(code + direction);
    const first = mapData.markerDistance(start, calibration);
    const last = mapData.markerDistance(end, calibration);
    return start === end
      ? {type: "Point", coordinates: mapData.pointAtRouteDistance(measured, first)}
      : {type: "LineString", coordinates: mapData.routeSlice(measured, first, last)};
  }

  function toFeature(code, direction, start, end, reports) {
    const geometry = geometryAt(code, direction, start, end);
    if (!geometry.coordinates.length) return null;
    const ordered = [...reports].sort(compareReports);
    const [primary] = ordered;
    return {type: "Feature", id: [code, direction, start, end].join("-"), geometry,
      properties: {code, direction, start, end, kind: primary.kind, tone: primary.tone, reports: ordered}};
  }

  function joinAdjacent(ranges) {
    const groups = new Map();
    for (const report of ranges) {
      const key = JSON.stringify([report.kind, report.tone, report.label, report.at, report.source, report.requirement, report.bothWays]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(report);
    }
    return [...groups.values()].flatMap(group => {
      const joined = [];
      for (const range of group.sort((a, b) => a.start - b.start)) {
        const last = joined.at(-1);
        if (last && last.end >= range.start) last.end = Math.max(last.end, range.end);
        else joined.push({...range});
      }
      return joined;
    });
  }

  function project(code, reports) {
    const byDirection = new Map();
    for (const report of reports) {
      const extent = reportExtent(code, report);
      if (!extent) continue;
      if (!byDirection.has(extent.direction)) byDirection.set(extent.direction, []);
      byDirection.get(extent.direction).push(extent);
    }
    const features = [];
    const rangesByDirection = new Map([...byDirection].map(([direction, extents]) =>
      [direction, joinAdjacent(extents.filter(report => report.start < report.end))]));
    const sharedPavement = (rangesByDirection.get("shared") ?? []).filter(isPavementReport);
    for (const [direction, extents] of byDirection) {
      const ranges = rangesByDirection.get(direction);
      const sharedContext = direction === "shared" ? [] : sharedPavement.filter(pavement =>
        ranges.some(report => report.kind === "surface" && !isPavementReport(report) &&
          report.start < pavement.end && report.end > pavement.start));
      const cuts = [...new Set([...ranges, ...sharedContext].flatMap(report => [report.start, report.end]))].sort((a, b) => a - b);
      const points = [...new Set(extents.filter(report => report.start === report.end).map(report => report.start))];
      for (const point of points) {
        const selected = extents.filter(report => report.start === point && report.end === point);
        features.push(toFeature(code, direction, point, point, selected));
      }
      for (let index = 1; index < cuts.length; index++) {
        const start = cuts[index - 1], end = cuts[index];
        const covers = report => report.start <= start && report.end >= end;
        const asserted = ranges.filter(covers);
        const surfaces = asserted.filter(report => report.kind === "surface");
        const pavementReports = surfaces.filter(isPavementReport);
        // A shared pavement report also applies to a directional incident on that milepost range.
        const direct = pavementReports.length ? pavementReports : sharedContext.filter(covers);
        const surfaceTones = new Set((direct.length ? direct : surfaces).map(report => report.tone));
        const supported = asserted.filter(report => report.kind !== "surface" ||
          (surfaceTones.size === 1 && surfaceTones.has(report.tone)));
        if (supported.length) features.push(toFeature(code, direction, start, end, supported));
      }
    }
    return features.filter(Boolean);
  }

  function compareReports(a, b) {
    return (priority[b.tone] ?? 0) - (priority[a.tone] ?? 0) ||
      (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0);
  }

  function primaryFeature(features) {
    return features.reduce((best, feature) => !best ||
      compareReports(feature.properties.reports[0], best.properties.reports[0]) < 0 ? feature : best, null);
  }

  function hazardSigns(features) {
    const signs = [];
    for (const {id, properties: {code, direction, start, end, reports}} of features) {
      const report = reports[0];
      const {tone} = report;
      function sign(marker, badge, rank) {
        signs.push({type: "Feature", geometry: geometryAt(code, "shared", marker, marker),
          properties: {role: "sign", conditionId: id, code, tone, badge, rank}});
      }
      if (report.kind === "vehicle") {
        sign(start, report.commercial ? tone + "-CMV" : tone, 1);
      } else if (tone === "closure") {
        // A law or pavement boundary can split a closure into several features.
        // Place a barrier only where each affected direction enters the closed stretch.
        if (report.bothWays && start === end) sign(start, "BOTH", 0);
        else if (report.bothWays) {
          if (start === report.start) sign(start, code === "I70" ? "EB" : "NB", 0);
          if (end === report.end) sign(end, code === "I70" ? "WB" : "SB", 0);
        } else if (direction === "WESTBOUND" || direction === "SOUTHBOUND") {
          if (end === report.end) sign(end, direction[0] + "B", 0);
        } else if (start === report.start) {
          sign(start, direction === "shared" ? "?" : direction[0] + "B", 0);
        }
      }
    }
    return signs;
  }

  function nearestMarker(code, position, direction, maximum) {
    const corridor = corridors[code];
    if (!Object.hasOwn(corridors, code) || !mapData.validPoint(position)) return null;
    const candidates = direction ? [direction] : ["shared", ...Object.keys(corridor.directional)];
    let best;
    for (const candidate of candidates) {
      const alignment = alignments.get(code + candidate);
      if (!alignment || alignment.calibration.length < 2) continue;
      const {measured, calibration} = alignment;
      const distance = mapData.nearestRouteDistance(measured, position);
      if (!Number.isFinite(distance)) continue;
      const snap = mapData.pointAtRouteDistance(measured, distance);
      const meters = mapData.distanceMiles(position, snap) * 1609.344;
      if (!Number.isFinite(meters) || meters > maximum || (best && meters >= best.meters)) continue;
      let marker = null;
      for (let i = 1; i < calibration.length; i++) {
        const [first, last] = [calibration[i - 1], calibration[i]];
        if (first.distance === last.distance || distance < Math.min(first.distance, last.distance) ||
            distance > Math.max(first.distance, last.distance)) continue;
        // Never use ambiguous calibration to extend the supported section.
        if (marker !== null && distance !== first.distance) {
          marker = null;
          break;
        }
        const fraction = (distance - first.distance) / (last.distance - first.distance);
        marker = first.marker + fraction * (last.marker - first.marker);
      }
      if (marker !== null) best = {code, direction, marker, meters};
    }
    return best ?? null;
  }

  function milepostForPlow({route, direction, longitude, latitude}) {
    const known = directions[direction] ?? (Object.hasOwn(displayName, direction) ? direction : null);
    return nearestMarker(route, [longitude, latitude], known, known ? 30 : 15);
  }

  function milepostForStation({code, coordinates}) {
    return nearestMarker(code, coordinates, null, .5 * 1609.344)?.marker ?? null;
  }

  // History supplies consecutive, same-direction sightings from a single run.
  function plowPath(from, to) {
    const line = alignments.get(from.route + directions[from.direction])?.measured;
    if (!line) return null;
    const start = [from.longitude, from.latitude], end = [to.longitude, to.latitude];
    const a = mapData.nearestRouteDistance(line, start);
    const b = mapData.nearestRouteDistance(line, end);
    const hours = (Date.parse(to.observedAt) - Date.parse(from.observedAt)) / 3_600_000;
    // The order of vertices in a directional file need not match travel.
    const axis = from.route === "I70" ? 0 : 1;
    const heading = from.direction === "EB" || from.direction === "NB" ? 1 : -1;
    const orientation = Math.sign(line.coordinates.at(-1)[axis] - line.coordinates[0][axis]);
    const miles = (b - a) * orientation * heading;
    // Keep uncertain fixes discrete: wrong way, implausible speed, or outside the collector's 30 m tolerance.
    if (!(miles > 0 && miles <= hours * 100)) return null;
    const road = mapData.routeSlice(line, a, b);
    if (!road.length || mapData.distanceMiles(start, road[0]) * 1609.344 > 30 ||
        mapData.distanceMiles(end, road.at(-1)) * 1609.344 > 30) return null;
    return mapData.measuredRoute([start, ...road, end]);
  }

  function compose(features) {
    const byCode = new Map();
    for (const {id, properties: {code, start, end, reports}} of features) {
      if (!byCode.has(code)) byCode.set(code, []);
      for (const report of reports) byCode.get(code).push({id, start, end, report});
    }
    return [...byCode].flatMap(([code, entries]) => {
      const byPriority = (a, b) => compareReports(a.report, b.report);
      const ranges = entries.filter(entry => entry.start < entry.end).sort(byPriority);
      const cuts = [...new Set(ranges.flatMap(({start, end}) => [start, end]))].sort((a, b) => a - b);
      const points = new Map();
      const roads = [], stripes = [];
      for (const point of entries.filter(entry => entry.start === entry.end).sort(byPriority)) {
        if (!points.has(point.start)) points.set(point.start, {...point, role: "point"});
      }

      function append(bands, entry, start, end, role) {
        if (!entry) return;
        const last = bands.at(-1);
        if (last?.id === entry.id && last.end === start && last.report.tone === entry.report.tone) last.end = end;
        else bands.push({...entry, start, end, role});
      }

      for (let i = 1; i < cuts.length; i++) {
        const start = cuts[i - 1], end = cuts[i];
        const covering = ({start: first, end: last}) => first <= start && last >= end;
        const main = ranges.find(entry => entry.report.tone !== "restriction" && covering(entry));
        const law = ranges.find(entry => entry.report.tone === "restriction" && covering(entry));
        append(roads, main, start, end, "road");
        if (main?.report.tone !== "closure") append(stripes, law, start, end, "stripe");
      }

      return [...roads, ...stripes, ...points.values()].map(({id, start, end, report, role}) => ({
        type: "Feature", geometry: geometryAt(code, "shared", start, end),
        properties: {conditionId: id, tone: report.tone, role, start, end, code}
      })).filter(feature => feature.geometry.coordinates.length);
    });
  }

  return {project, compose, hazardSigns, primaryFeature, milepostForPlow, milepostForStation, plowPath, displayName};
}

module.exports = {createConditionModel};
