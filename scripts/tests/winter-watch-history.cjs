"use strict";

// Only the archived count fixture lacks positions. A gap in either selected
// corridor must not appear as a dip in the total for both corridors.
function historyWindow(payload, scope, parseSnapshot) {
  if (payload?.status !== "AVAILABLE" || !Array.isArray(payload.frames)
      || !payload.frames.length || payload.frames.length > 96) return null;
  const frames = [];
  let previous;
  for (const raw of payload.frames) {
    const snapshot = parseSnapshot({...raw, status: "FRESH"});
    const completedAt = snapshot.completedAt;
    const time = Date.parse(completedAt);
    if (time <= previous || time > Date.now() || snapshot.reports.some(p =>
      (scope !== "both" && p.route !== scope) || Date.parse(p.observedAt) > time)) return null;
    if (time - previous > 7.5 * 60_000) {
      frames.push({after: new Date(previous).toISOString(), before: completedAt});
    }
    previous = time;
    if (snapshot.staleCorridors.some(code => scope === "both" || code === scope)) {
      frames.push({completedAt});
      continue;
    }
    const reports = snapshot.reports;
    const moving = reports.filter(p => p.speed > 0).length;
    const stopped = reports.filter(p => p.speed === 0).length;
    frames.push({completedAt, reports, count: reports.length, moving, stopped});
  }
  return frames.some(frame => frame.count > 0) ? {corridor: scope, frames} : null;
}

module.exports = {historyWindow};
