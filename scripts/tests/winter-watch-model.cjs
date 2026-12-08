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

  function view(reports, { corridor = "both", direction = "all", scenario = "fresh" } = {}) {
    const fresh = scenario === "fresh", known = fresh || scenario === "empty";
    const codes = corridor === "both" ? Object.keys(routes) : [corridor];
    const items = fresh ? reports.filter(report => codes.includes(report.route)) : [];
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

  return { routes, directionNames, motion, summarize, view, nextObservation, interpolateDistance, routeBearing, smoothBearing };
}

module.exports = { createWinterWatchModel };
