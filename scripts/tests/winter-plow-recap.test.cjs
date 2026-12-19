"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildRecap } = require("../geometry/build-winter-plow-recap.cjs");
const recap = require("./fixtures/winter-watch-radar/dec11-plows.json");

const completedAt = "2026-12-12T04:55:17.813620Z";
const road = { plows: {
  state: "ok", retrievedAt: "2026-12-12T04:57:22.508Z",
  data: { snapshotStatus: "FRESH", corridorStale: false, snapshotCompletedAt: completedAt,
    reports: 11, moving: 11, stopped: 0 }
} };
const weather = {
  collectedAt: "2026-12-12T05:04:05.031Z",
  plows: { status: "FRESH", completedAt, receivedAt: "2026-12-12T04:59:24.766Z",
    corridors: [{ route: "I25", active: 1, moving: 1, stopped: 0 },
      { route: "I70", active: 10, moving: 10, stopped: 0 }] }
};

test("I-70 recap uses earliest capture of each completed snapshot, not the highest count", () => {
  const { frames } = buildRecap([road], [weather]);
  assert.deepEqual(frames, [{ completedAt, capturedAt: road.plows.retrievedAt, count: 11, moving: 11, stopped: 0 }]);
  assert.deepEqual(frames[0], recap.frames[7]);

  const earlier = { collectedAt: "2026-12-12T04:56:00.000Z",
    plows: { ...weather.plows, receivedAt: "2026-12-12T04:55:59.000Z" } };
  assert.deepEqual(buildRecap([road], [weather, earlier]).frames,
    [{ completedAt, capturedAt: earlier.collectedAt, count: 10, moving: 10, stopped: 0 }]);
});

test("missing or stale plow data never becomes a zero or an extrapolated observation", () => {
  const stale = { plows: { ...road.plows, data: { ...road.plows.data, corridorStale: true } } };
  const absent = { plows: { ...weather.plows, corridors: [weather.plows.corridors[0]] } };
  assert.deepEqual(buildRecap([stale, { plows: { state: "error" } }],
    [absent, { plows: { status: "STALE" } }]).frames, []);
  assert.throws(() => buildRecap([], [{ ...weather, collectedAt: "2026-12-12T05:15:00Z" }]), /freshness/);
  const bad = { plows: { ...road.plows, data: { ...road.plows.data, moving: 10 } } };
  assert.throws(() => buildRecap([bad], []), /Incomplete plow counts/);
});

test("Dec 11–12 covers 48 consecutive I-70 snapshots and includes only observed fleet totals", () => {
  const { corridor, frames } = recap;
  assert.equal(corridor, "I70");
  assert.equal(frames.length, 48);
  assert.equal(frames[0].completedAt, "2026-12-12T04:19:31.458358Z");
  assert.equal(frames.at(-1).completedAt, "2026-12-12T08:19:26.707389Z");
  assert.equal(frames.at(-1).capturedAt, "2026-12-12T08:24:05.211Z");
  assert.equal(Math.max(...frames.map(f => f.count)), 15);
  assert.equal(Math.max(...frames.map(f => f.stopped)), 4);
  for (const [i, frame] of frames.entries()) {
    assert.deepEqual(Object.keys(frame).sort(), ["capturedAt", "completedAt", "count", "moving", "stopped"]);
    const { count, moving, stopped } = frame;
    assert.ok([count, moving, stopped].every(n => Number.isSafeInteger(n) && n >= 0));
    assert.equal(count, moving + stopped);
    const time = Date.parse(frame.completedAt);
    const lag = Date.parse(frame.capturedAt) - time;
    assert.ok(lag >= 0 && lag <= 15 * 60_000);
    if (i) {
      const interval = time - Date.parse(frames[i - 1].completedAt);
      assert.ok(interval >= 300_000 && interval < 310_000);
    }
  }
});
