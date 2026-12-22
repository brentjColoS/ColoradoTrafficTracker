"use strict";

// Play only a completed leg, one check behind. No prediction past a GPS fix.
function createPlowMotion(plowPath) {
  const maxGap = 450_000;
  function eligible(p, check) {
    const age = Date.parse(check.completedAt) - Date.parse(p.observedAt);
    return check.status === "FRESH" && !check.staleCorridors.includes(p.route) &&
      age >= 0 && age <= maxGap && p.speed > 0 && p.speed <= 100 && p.direction !== "Unknown";
  }

  function plan(previous, current, now, firstSeen) {
    if (!previous || !current) return null;
    const start = Date.parse(current.completedAt);
    const duration = start - Date.parse(previous.completedAt);
    if (!(duration > 0 && duration <= maxGap && now >= start && now < start + duration)) return null;
    // Absorb one poll's latency on a new check. Repeats retain the same deadline.
    const delay = firstSeen >= start && firstSeen - start <= Math.min(duration / 10, 30_000) ? firstSeen - start : 0;
    const prior = new Map(previous.reports.map(p => [p.id, p]));
    const paths = new Map();
    for (const p of current.reports) {
      const old = prior.get(p.id);
      if (!old || !eligible(old, previous) || !eligible(p, current) ||
          old.direction !== p.direction || old.route !== p.route) continue;
      const elapsed = Date.parse(p.observedAt) - Date.parse(old.observedAt);
      if (!(elapsed > 0 && elapsed <= maxGap)) continue;
      const path = plowPath(old, p);
      if (path) paths.set(p.id, path);
    }
    return paths.size ? {paths, start, duration, delay} : null;
  }

  function progress(leg, now) {
    return Math.max(0, Math.min(1, (now - leg.start - leg.delay) / (leg.duration - leg.delay)));
  }

  return {eligible, plan, progress};
}

module.exports = {createPlowMotion};
