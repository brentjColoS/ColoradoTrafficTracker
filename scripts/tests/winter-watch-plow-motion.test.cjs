"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {createPlowMotion} = require("./winter-watch-plow-motion.cjs");
const {createWinterWatchLiveClient} = require("./winter-watch-live-client.cjs");
const {plan, progress} = createPlowMotion((a,b) => a.latitude < b.latitude ? [a.latitude,b.latitude] : null);
const start = Date.parse("2026-12-21T20:00Z");
const time = minute => new Date(start + minute * 60000).toISOString();
function frame(minute, changes = {}) {
  return {status: "FRESH", completedAt: time(minute), staleCorridors: [], reports: [{
    id: "a".repeat(32), route: "I25", direction: "NB", longitude: -105, latitude: 40 + minute / 100,
    speed: 35, bearing: 0, observedAt: time(minute), ...changes
  }]};
}
const old = frame(-5);
const current = frame(0);

test("the current response carries at most one usable starting check and survives a bad one", async () => {
  const latest = frame(0, {direction: "NORTHBOUND"});
  const previous = frame(-5, {direction: "NORTHBOUND"});
  const read = motionStart => createWinterWatchLiveClient(async () => ({
    ok: true, json: async () => ({...latest, motionStart})
  })).read();
  assert.deepEqual(await read({...previous, motionStart: frame(-10)}), {...current, motionStart: old});
  for (const start of [undefined, latest, frame(1), {...previous, status: "STALE"},
    {...previous, reports: [null]}, {...previous, reports: [...previous.reports, ...previous.reports]}]) {
    assert.deepEqual(await read(start), current);
  }
});

test("motion has a fixed deadline even on repeat polls and never predicts past the latest fix", () => {
  const first = plan(old, current, start);
  assert.deepEqual(first.paths.get(current.reports[0].id), [39.95,40]);
  assert.equal(first.start, start);
  assert.equal(first.duration, 300_000);
  assert.deepEqual(plan(old, current, start + 120_000), first);
  assert.equal(plan(old, current, start + 300_000), null);
  assert.equal(plan(old, current, start - 1), null);
});

test("a delayed poll starts at the last fix and resuming mid-leg follows the running clock", () => {
  const firstSeen = start + 20_000;
  const received = plan(old, current, firstSeen, firstSeen);
  assert.equal(progress(received, firstSeen), 0);
  assert.equal(progress(received, start + 160_000), .5);
  assert.equal(progress(received, start + 300_000), 1);
  const joined = plan(old, current, start + 150_000);
  assert.equal(progress(joined, start + 150_000), .5);
});

test("a lone fresh report gets one short approach, never a new trip on refresh", () => {
  const {plan} = createPlowMotion(() => null, (p, miles) => ({length: miles, end: p.latitude}));
  const d = frame(0, {speed: 29.2, observedAt: time(-.2)});
  const id = d.reports[0].id;
  const leg = plan({...old, reports: []}, d, start);
  assert.deepEqual(leg.paths.get(id), {length: 29.2 * 120000 / 3600000, end: 40});
  assert.ok(leg.approaches.has(id));
  assert.equal(plan(null, frame(0, {speed: 90}), start).paths.get(id).length, 1.5);
  assert.deepEqual(plan(null, d, start + 90000, undefined, {last: d, active: leg}), leg);
  assert.equal(plan(null, d, start + 300000, undefined, {last: d, active: leg}), null);
  assert.equal(plan(null, d, start + 1000, undefined, {last: d}), null);
  assert.equal(plan(null, {...d, staleCorridors: ["I25"]}, start), null);
  for (const changes of [{speed: 0}, {speed: 101}, {direction: "Unknown"}, {observedAt: time(-6)}]) {
    assert.equal(plan(null, frame(0, changes), start), null);
  }
  // A rejected pair is not a lone fix, even when other plows have valid starts.
  assert.equal(plan({...old, reports: []}, d, start, undefined, {last: old}), null);
  assert.equal(plan(old, d, start), null);
  assert.equal(plan(old, frame(0, {direction: "SB"}), start), null);
  assert.equal(plan(old, frame(0, {observedAt: time(-5)}), start), null);
});

test("do not bridge missing, late, stopped, reversed or unrouteable fixes", () => {
  for (const before of [null, current, frame(-10), {...old, reports: []},
    {...old, staleCorridors: ["I25"]}, {...old, status: "STALE"}, frame(-5, {speed: 0})]) {
    assert.equal(plan(before, current, start), null);
  }
  for (const change of [{speed: 0}, {speed: null}, {speed: 101}, {observedAt: time(-5)}, {observedAt: time(1)},
    {direction: "SB"}, {route: "I70"}, {latitude: 39.94}, {id: "b".repeat(32)}]) {
    assert.equal(plan(old, frame(0, change), start), null);
  }
  assert.equal(plan(frame(-5, {observedAt: time(-9)}), current, start), null);
});
