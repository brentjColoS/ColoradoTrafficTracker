"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("./winter-watch-model.cjs").createWinterWatchModel();
const reports = [
  { route: "I25", direction: "NB", speed: 25 },
  { route: "I25", direction: "NB", speed: 0 },
  { route: "I25", direction: "SB", speed: 32 },
  { route: "I70", direction: "EB", speed: 31 },
  { route: "I70", direction: "WB", speed: 19 },
  { route: "I70", direction: "Unknown", speed: null }
];

test("Both is compact; each focus excludes the other route, including its totals", () => {
  const both = model.view(reports);
  assert.equal(both.focus, null);
  assert.equal(both.totals.count, 6);
  assert.deepEqual(both.byRoute.map(route => route.count), [3, 3]);
  const i25 = model.view(reports, { corridor: "I25" });
  assert.equal(i25.focus.name, "I-25");
  assert.deepEqual(i25.focus.directions.map(group => [group.name, group.count]), [["Northbound", 2], ["Southbound", 1]]);
  assert.equal(i25.totals.meanSpeed, 19);
  assert.equal(i25.totals.stationary, 1);
  const i70 = model.view(reports, { corridor: "I70" });
  assert.deepEqual(i70.focus.directions.map(group => group.count), [1, 1, 1]);
  assert.equal(i70.totals.meanSpeed, 25);
  assert.equal(i70.totals.unknownSpeed, 1);
});

test("Direction filters the map and report roster, not the corridor totals", () => {
  const view = model.view(reports, { corridor: "I70", direction: "Unknown" });
  assert.equal(view.shown.length, 1);
  assert.equal(view.shown[0].speed, null);
  assert.equal(view.totals.count, 3);
  assert.equal(view.focus.directions[2].meanSpeed, null);
  assert.equal(model.view(reports, { corridor: "I25", direction: "EB" }).filter, "all");
});

test("Complete empty is zero, while stale or unavailable is unknown", () => {
  const empty = model.view(reports, { corridor: "I25", scenario: "empty" });
  assert.equal(empty.totals.count, 0);
  assert.equal(empty.totals.meanSpeed, null);
  assert.deepEqual(empty.focus.directions.map(group => group.count), [0, 0]);
  for (const scenario of ["stale", "unavailable"]) {
    const view = model.view(reports, { corridor: "I70", scenario });
    assert.equal(view.totals.count, null);
    assert.equal(view.totals.meanSpeed, null);
    assert.equal(view.shown.length, 0);
    assert.ok(view.focus.directions.every(group => group.count === null));
  }
});
