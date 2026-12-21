"use strict";

// Only the archived count fixture lacks positions. A gap in either selected
// corridor must not appear as a dip in the total for both corridors.
function historyWindow(payload, scope, parseSnapshot) {
  if (payload?.status !== "AVAILABLE" || !Array.isArray(payload.frames)
      || !payload.frames.length || payload.frames.length > 96) return null;
  const frames = [];
  const runs = [];
  const maxInterval = 7.5 * 60_000;
  let movingPlows = new Map();
  let previous;
  for (const raw of payload.frames) {
    const snapshot = parseSnapshot({...raw, status: "FRESH"});
    const completedAt = snapshot.completedAt;
    const time = Date.parse(completedAt);
    if (time <= previous || time > Date.now() || snapshot.reports.some(p =>
      (scope !== "both" && p.route !== scope) || Date.parse(p.observedAt) > time)) return null;
    if (time - previous > maxInterval) {
      frames.push({after: new Date(previous).toISOString(), before: completedAt});
      movingPlows.clear();
    }
    previous = time;
    if (snapshot.staleCorridors.some(code => scope === "both" || code === scope)) {
      frames.push({completedAt});
      movingPlows.clear();
      continue;
    }
    const reports = snapshot.reports;
    const moving = reports.filter(p => p.speed > 0).length;
    const stopped = reports.filter(p => p.speed === 0).length;
    const current = new Map();
    const trail = [];
    for (const p of reports) {
      if (!(p.speed > 0) || p.direction === "Unknown") continue;
      let run = movingPlows.get(p.id);
      const last = run?.points.at(-1);
      const elapsed = Date.parse(p.observedAt) - Date.parse(last?.observedAt);
      if (!last || last.route !== p.route || last.direction !== p.direction ||
          !(elapsed > 0 && elapsed <= maxInterval) ||
          (p.longitude === last.longitude && p.latitude === last.latitude)) {
        run = {start: frames.length, points: []};
      }
      // Store only earlier observations, never an inferred path between them.
      run.points.slice(-4).reverse().forEach((point, age) => trail.push({point, age}));
      run.points.push(p);
      if (run.points.length === 3) runs.push(run);
      current.set(p.id, run);
    }
    movingPlows = current;
    frames.push({completedAt, reports, count: reports.length, moving, stopped, trail});
  }
  return frames.some(frame => frame.count > 0) ? {corridor: scope, frames, runs} : null;
}

module.exports = {historyWindow};
