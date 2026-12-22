"use strict";

// Pure fixture view model. The browser renders this same model into every
// surface so the map, counts, direction controls and report list cannot drift.
function createWinterWatchModel() {
  const routes = {
    I25: { name: "I-25", subtitle: "Front Range", directions: ["NB", "SB"] },
    I70: { name: "I-70", subtitle: "Mountain–Denver", directions: ["EB", "WB"] }
  };
  const directionNames = { NB: "Northbound", SB: "Southbound", EB: "Eastbound", WB: "Westbound", Unknown: "Unknown direction" };
  const motion = report => report.speed == null ? "Unknown speed" : report.speed === 0 ? "Stationary" : "Moving";
  // I-25 is stored north to south and I-70 west to east in the route catalog.
  const routeSign = { NB: -1, SB: 1, EB: 1, WB: -1 };
  const plowNames = [
    "Aspen", "Birch", "Cedar", "Drift", "Echo", "Frost", "Grove", "Hawk", "Iris",
    "Juniper", "Kestrel", "Lynx", "Maple", "Nest", "Owl", "Pine", "Quartz", "Ridge",
    "Summit", "Timber", "Umber", "Vale", "Willow", "Xylem", "Yarrow", "Zebulon"
  ];

  function plowAlias(index) {
    const word = plowNames[(index - 1) % plowNames.length];
    const round = Math.ceil(index / plowNames.length);
    return {
      code: word[0] + (round > 1 ? round : ""),
      name: round > 1 ? word + " " + round : word
    };
  }

  function nextObservation(reports, routes, simulatedSeconds) {
    return reports.map(report => {
      const sign = routeSign[report.direction];
      if (!(report.speed > 0) || !sign) return report;
      const length = routes[report.route].length;
      const next = report.distance + sign * report.speed * simulatedSeconds / 3600;
      const min = length * .02, max = length * .98;
      const distance = Math.max(min, Math.min(max, next));
      return { ...report, distance, speed: next > min && next < max ? report.speed : 0 };
    });
  }

  function interpolateDistance(from, to, progress) {
    const t = Math.max(0, Math.min(1, progress));
    return from + (to - from) * t;
  }

  function routeBearing(pointAtDistance, route, distance, direction) {
    const sign = routeSign[direction];
    if (!sign) return null;
    return pathBearing(pointAtDistance, route, distance, sign);
  }

  function pathBearing(pointAtDistance, route, distance, sign = 1) {
    const before = pointAtDistance(route, distance - sign * .035);
    const after = pointAtDistance(route, distance + sign * .035);
    const east = (after[0] - before[0]) * Math.cos((before[1] + after[1]) * Math.PI / 360);
    const north = after[1] - before[1];
    return east || north ? Math.atan2(east, north) * 180 / Math.PI : null;
  }

  function smoothBearing(previous, target, elapsedMs) {
    if (previous == null || target == null) return target;
    const delta = ((target - previous + 180) % 360 + 360) % 360 - 180;
    const mix = Math.abs(delta) < .15 ? 1 : 1 - Math.exp(-Math.max(0, elapsedMs) / 100);
    return previous + delta * mix;
  }

  function segmentIntersects(rect, { a, b }) {
    let first = 0, last = 1;
    for (const [origin, delta, min, max] of [
      [a.x, b.x - a.x, rect.left, rect.right], [a.y, b.y - a.y, rect.top, rect.bottom]
    ]) {
      if (delta === 0) {
        if (origin < min || origin > max) return false;
        continue;
      }
      const near = (min - origin) / delta, far = (max - origin) / delta;
      first = Math.max(first, Math.min(near, far));
      last = Math.min(last, Math.max(near, far));
      if (first > last) return false;
    }
    return true;
  }

  function roadCollision(lines, { width, height }, clearance = 9) {
    const cellSize = 64, cells = new Map();
    const columns = Math.ceil(width / cellSize), rows = Math.ceil(height / cellSize);
    function* cellsFor(rect) {
      const [left, top, right, bottom] = [rect.left, rect.top, rect.right, rect.bottom].map(n => Math.floor(n / cellSize));
      for (let y = Math.max(0, top); y <= Math.min(rows - 1, bottom); y++) {
        for (let x = Math.max(0, left); x <= Math.min(columns - 1, right); x++) yield y * columns + x;
      }
    }
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) continue;
        const segment = { a, b };
        const rect = { left: Math.min(a.x, b.x) - clearance, right: Math.max(a.x, b.x) + clearance,
          top: Math.min(a.y, b.y) - clearance, bottom: Math.max(a.y, b.y) + clearance };
        for (const cell of cellsFor(rect)) {
          if (!cells.has(cell)) cells.set(cell, []);
          cells.get(cell).push(segment);
        }
      }
    }
    return rect => {
      const expanded = { left: rect.left - clearance, right: rect.right + clearance, top: rect.top - clearance, bottom: rect.bottom + clearance };
      for (const cell of cellsFor(expanded)) {
        if (cells.get(cell)?.some(segment => segmentIntersects(expanded, segment))) return true;
      }
      return false;
    };
  }

  function placeNameTag(anchor, size, viewport, obstacles, crossesRoad, previous) {
    const { x, y } = anchor, { width, height } = size;
    if (x < 0 || y < 0 || x > viewport.width || y > viewport.height) return null;
    const candidates = [];
    if (previous) candidates.push(previous);
    for (const gap of [31, 48, 66]) {
      for (const shift of [0, -22, 22, -42, 42]) {
        for (const side of ["above", "below", "right", "left"]) candidates.push({ side, gap, shift });
      }
    }
    for (const { side, gap, shift } of candidates) {
      const horizontal = side === "left" || side === "right";
      const left = horizontal ? x + (side === "right" ? gap : -gap - width) : x - width / 2 + shift;
      const top = horizontal ? y - height / 2 + shift : y + (side === "below" ? gap : -gap - height);
      const rect = { left, top, right: left + width, bottom: top + height };
      const pad = 5;
      if (left < pad || top < pad || rect.right > viewport.width - pad || rect.bottom > viewport.height - pad) continue;
      if (obstacles.some(obstacle => left < obstacle.right + pad && rect.right > obstacle.left - pad &&
          top < obstacle.bottom + pad && rect.bottom > obstacle.top - pad)) continue;
      if (!crossesRoad(rect)) return { ...rect, side, gap, shift };
    }
    return null;
  }

  function summarize(reports, known) {
    const speeds = reports.filter(report => report.speed != null).map(report => report.speed);
    return {
      count: known ? reports.length : null,
      moving: known ? speeds.filter(speed => speed > 0).length : null,
      stationary: known ? speeds.filter(speed => speed === 0).length : null,
      unknownSpeed: known ? reports.length - speeds.length : null,
      speedCount: known ? speeds.length : null,
      meanSpeed: known && speeds.length ? Math.round(speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length) : null
    };
  }

  function view(reports, { corridor = "both", direction = "all", scenario = "fresh", retainStale = false } = {}) {
    const fresh = scenario === "fresh", known = fresh || scenario === "empty";
    const codes = corridor === "both" ? Object.keys(routes) : [corridor];
    const items = fresh || (scenario === "stale" && retainStale) ? reports.filter(report => codes.includes(report.route)) : [];
    const byRoute = codes.map(code => {
      const list = items.filter(report => report.route === code);
      const directions = [...routes[code].directions];
      if (!known || list.some(report => report.direction === "Unknown")) directions.push("Unknown");
      return { code, ...routes[code], ...summarize(list, known), directions: directions.map(value => ({
        direction: value, name: directionNames[value], ...summarize(list.filter(report => report.direction === value), known)
      })) };
    });
    const focus = codes.length === 1 ? byRoute[0] : null;
    const filter = focus && focus.directions.some(group => group.direction === direction) ? direction : "all";
    return {
      fresh, known, codes, focus, byRoute, filter, items,
      shown: filter === "all" ? items : items.filter(report => report.direction === filter),
      totals: summarize(items, known)
    };
  }

  return { routes, directionNames, motion, plowAlias, summarize, view, nextObservation, interpolateDistance, routeBearing, pathBearing, smoothBearing, roadCollision, placeNameTag };
}

module.exports = { createWinterWatchModel };
