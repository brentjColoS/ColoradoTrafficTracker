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

  return { routes, directionNames, motion, summarize, view };
}

module.exports = { createWinterWatchModel };
