"use strict";

// Offline export: node scripts/geometry/build-winter-plow-recap.cjs observations.ndjson winter-weather.ndjson
// The output contains only I-70 fleet counts, never individual vehicle data.
const { readFileSync } = require("node:fs");

function time(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value)
      || !Number.isFinite(Date.parse(value))) throw new Error("Expected a UTC timestamp");
  return Date.parse(value);
}

function buildRecap(roadRows, weatherRows) {
  const byCompletion = new Map();
  function record(completedAt, capturedAt, count, moving, stopped) {
    const lag = time(capturedAt) - time(completedAt);
    if (lag < 0 || lag > 15 * 60_000) throw new Error("Plow snapshot outside the freshness window");
    if (![count, moving, stopped].every(n => Number.isSafeInteger(n) && n >= 0)
        || moving + stopped !== count) throw new Error("Incomplete plow counts");

    // The same completed snapshot can lose aging fixes when a recorder reads it later.
    const prior = byCompletion.get(completedAt);
    if (!prior || time(capturedAt) < time(prior.capturedAt)) {
      byCompletion.set(completedAt, { completedAt, capturedAt, count, moving, stopped });
    }
  }

  for (const { plows } of roadRows) {
    const data = plows?.data;
    if (plows?.state !== "ok" || data?.snapshotStatus !== "FRESH" || data.corridorStale !== false) continue;
    record(data.snapshotCompletedAt, plows.retrievedAt, data.reports, data.moving, data.stopped);
  }
  for (const { collectedAt, plows } of weatherRows) {
    if (plows?.status !== "FRESH") continue;
    const road = plows.corridors.find(row => row.route === "I70");
    // The weather pilot rechecks the age of each fix at collection, even for a cached response.
    if (road) record(plows.completedAt, collectedAt, road.active, road.moving, road.stopped);
  }

  const frames = [...byCompletion.values()].sort((a, b) => time(a.completedAt) - time(b.completedAt));
  return { corridor: "I70", frames };
}

function rows(path) {
  return readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
}

if (require.main === module) {
  const [road, weather] = process.argv.slice(2);
  if (!road || !weather) throw new Error("Provide the I-70 and roadside weather NDJSON recordings");
  const { frames } = buildRecap(rows(road), rows(weather));
  if (!frames.length) throw new Error("No eligible I-70 plow snapshots");
  console.log('{"corridor":"I70","frames":[\n  ' + frames.map(frame => JSON.stringify(frame)).join(",\n  ") + "\n]}");
}

module.exports = { buildRecap };
