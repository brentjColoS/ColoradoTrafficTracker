"use strict";

function createWinterWatchLiveClient(fetch) {
  const routeDirections = { I25: { NORTHBOUND: "NB", SOUTHBOUND: "SB" }, I70: { EASTBOUND: "EB", WESTBOUND: "WB" } };
  const reportTime = value => typeof value === "string" && Number.isFinite(Date.parse(value));
  const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

  function parse(payload) {
    if (!["FRESH", "STALE", "UNAVAILABLE"].includes(payload?.status) || !Array.isArray(payload.reports)
        || !Array.isArray(payload.staleCorridors) || payload.reports.length > 15000
        || !payload.staleCorridors.every(code => Object.hasOwn(routeDirections, code))
        || (payload.completedAt != null && !reportTime(payload.completedAt))
        || (payload.status !== "UNAVAILABLE" && !reportTime(payload.completedAt))
        || (payload.status === "UNAVAILABLE" && payload.reports.length)) throw new Error("Invalid snowplow snapshot");
    const ids = new Set();
    const reports = payload.reports.map(report => {
      if (!Object.hasOwn(routeDirections, report.route) || typeof report.id !== "string" || !/^[0-9a-f]{32}$/.test(report.id)
          || ids.has(report.id) || !reportTime(report.observedAt)
          || !inRange(report.longitude, -180, 180) || !inRange(report.latitude, -90, 90)) {
        throw new Error("Invalid snowplow position");
      }
      ids.add(report.id);
      const directions = routeDirections[report.route];
      return {id: report.id, route: report.route, observedAt: report.observedAt, longitude: report.longitude,
        latitude: report.latitude, direction: Object.hasOwn(directions, report.direction) ? directions[report.direction] : "Unknown",
        speed: inRange(report.speed, 0, Number.MAX_VALUE) ? report.speed : null,
        bearing: inRange(report.bearing, 0, 359.999999) ? report.bearing : null};
    });
    return {status: payload.status, completedAt: payload.completedAt, staleCorridors: payload.staleCorridors, reports};
  }

  async function read() {
    const response = await fetch("/dashboard-experimental-api/winter-watch/current", { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("Snowplow snapshot unavailable");
    const payload = await response.json();
    const current = parse(payload);
    if (current.status === "FRESH" && payload.motionStart?.status === "FRESH") {
      try {
        const previous = parse(payload.motionStart);
        if (Date.parse(previous.completedAt) < Date.parse(current.completedAt)) current.motionStart = previous;
      } catch {
        // An unusable starting position must not hide the current reports.
      }
    }
    return current;
  }

  return {read};
}

module.exports = {createWinterWatchLiveClient};
