"use strict";

// Both observed legs and short estimated approaches end at the reported fix.
function createPlowMotion(plowPath, plowApproach, plowJoin) {
  const maxGap = 450_000;
  const interval = 300_000;
  function eligible(p, check) {
    const age = Date.parse(check.completedAt) - Date.parse(p.observedAt);
    return check.status === "FRESH" && !check.staleCorridors.includes(p.route) &&
      age >= 0 && age <= maxGap && p.speed > 0 && p.speed <= 100 && p.direction !== "Unknown";
  }

  function plan(previous, current, now, firstSeen, {last, active, displayed} = {}) {
    if (!current || current.status !== "FRESH") return null;
    const start = Date.parse(current.completedAt);
    const repeat = last?.completedAt === current.completedAt;
    const duration = repeat && active ? active.duration : previous ? start - Date.parse(previous.completedAt) : interval;
    if (!(duration > 0 && duration <= maxGap && now >= start && now < start + duration)) return null;
    // Absorb one poll's latency on a new check. Repeats retain the same deadline.
    const delay = firstSeen >= start && firstSeen - start <= Math.min(duration / 10, 30_000) ? firstSeen - start : 0;
    const prior = new Map(previous?.reports.map(p => [p.id, p]));
    const seen = new Map(last?.reports.map(p => [p.id, p]));
    const approaches = new Set();
    const paths = new Map();
    for (const p of current.reports) {
      if (!eligible(p, current)) continue;
      const old = prior.get(p.id);
      if (!old) {
        // Never reinterpret a dropped start, rejected pair or repeated fix as a new trip.
        if (!plowApproach || (seen.has(p.id) && !(repeat && active?.approaches.has(p.id))) ||
            start - Date.parse(p.observedAt) > interval) continue;
        const miles = Math.min(1.5, p.speed * Math.min(120_000, duration) / 3_600_000);
        const path = repeat ? active?.paths.get(p.id) : plowApproach(p, miles);
        if (path) {
          approaches.add(p.id);
          paths.set(p.id, path);
        }
        continue;
      }
      if (!eligible(old, previous) || old.direction !== p.direction || old.route !== p.route) continue;
      const elapsed = Date.parse(p.observedAt) - Date.parse(old.observedAt);
      if (!(elapsed > 0 && elapsed <= maxGap)) continue;
      let path = plowPath(old, p);
      if (path && repeat && active && !active.approaches.has(p.id)) {
        path = active.paths.get(p.id) ?? path;
      } else if (path && !repeat && displayed?.has(p.id) && last?.completedAt === previous.completedAt) {
        // An early poll can arrive before the previous animation reaches the shared fix.
        const position = displayed.get(p.id);
        if (position[0] !== old.longitude || position[1] !== old.latitude) {
          const joined = plowJoin(p, position);
          if (joined && joined.length <= duration * 100 / 3_600_000) path = joined;
        }
      }
      if (path) paths.set(p.id, path);
    }
    return paths.size ? {paths, approaches, start, duration, delay} : null;
  }

  function progress(leg, now) {
    return Math.max(0, Math.min(1, (now - leg.start - leg.delay) / (leg.duration - leg.delay)));
  }

  return {eligible, plan, progress};
}

module.exports = {createPlowMotion};
