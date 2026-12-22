"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");
const model = require("./winter-watch-model.cjs").createWinterWatchModel();
const reports = [
  { route: "I25", direction: "NB", speed: 25 },
  { route: "I25", direction: "NB", speed: 0 },
  { route: "I25", direction: "SB", speed: 32 },
  { route: "I70", direction: "EB", speed: 31 },
  { route: "I70", direction: "WB", speed: 19 },
  { route: "I70", direction: "Unknown", speed: null }
];

test("Plow nicknames follow the alphabet and stay distinct after the first 26 reports", () => {
  const aliases = Array.from({length: 53}, (_, i) => model.plowAlias(i + 1));
  assert.equal(aliases.slice(0, 26).map(label => label.name[0]).join(""), "ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  assert.equal(new Set(aliases.map(label => label.name)).size, aliases.length);
  assert.equal(new Set(aliases.map(label => label.code)).size, aliases.length);
  assert.deepEqual(aliases[0], {code: "A", name: "Aspen"});
  assert.deepEqual(aliases[25], {code: "Z", name: "Zebulon"});
  assert.deepEqual(aliases[26], {code: "A2", name: "Aspen 2"});
  assert.deepEqual(aliases[52], {code: "A3", name: "Aspen 3"});
});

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

test("Replay reports advance in the signed corridor direction and stop at the extent", () => {
  const routes = { I25: { length: 60 }, I70: { length: 60 } };
  const initial = [
    { route: "I25", direction: "NB", speed: 30, distance: 10 },
    { route: "I70", direction: "EB", speed: 30, distance: 58 },
    { route: "I70", direction: "WB", speed: 0, distance: 30 },
    { route: "I70", direction: "Unknown", speed: null, distance: 20 }
  ];
  const next = model.nextObservation(initial, routes, 240);
  assert.equal(next[0].distance, 8);
  assert.equal(next[1].distance, 60 * .98);
  assert.equal(next[1].speed, 0);
  assert.deepEqual(next.slice(2), initial.slice(2));
  assert.deepEqual(model.nextObservation(next, routes, 240).slice(1), next.slice(1));
});

test("Playback distance scales with elapsed time at the reported speed", () => {
  const report = { route: "I70", direction: "EB", speed: 36, distance: 10 };
  const routes = { I70: { length: 60 } };
  const distance = seconds => model.nextObservation([report], routes, seconds)[0].distance;
  assert.ok(Math.abs(distance(5.2) - 10.052) < 1e-9);
  assert.ok(Math.abs(distance(5.2 * 4) - 10.208) < 1e-9);
  assert.ok(Math.abs(distance(5.2 * 16) - 10.832) < 1e-9);
});

test("A marker follows a bend, derives its arrow from the local road and stays within the observation pair", () => {
  const context = { window: {} };
  const mapDataPath = resolve(__dirname, "../../api-service/src/main/resources/static/dashboard/corridor-map-data.js");
  runInNewContext(readFileSync(mapDataPath, "utf8"), context);
  const { measuredRoute, pointAtRouteDistance } = context.window.CorridorMapData.create({});
  const route = measuredRoute([[0, 0], [1, 0], [1, 1]]);
  const halfway = model.interpolateDistance(0, route.length, .5);
  assert.deepEqual(Array.from(pointAtRouteDistance(route, halfway)), [1, 0]);
  assert.equal(model.interpolateDistance(0, route.length, 2), route.length);
  assert.equal(model.interpolateDistance(route.length, 0, 2), 0);
  assert.equal(model.routeBearing(pointAtRouteDistance, route, halfway / 2, "EB"), 90);
  assert.equal(model.routeBearing(pointAtRouteDistance, route, halfway / 2, "WB"), -90);
  assert.equal(model.routeBearing(pointAtRouteDistance, route, halfway * 1.5, "EB"), 0);
});

test("Adjacent reports keep a constant pace through the observation boundary", () => {
  const interval = (from, to) => [0, .25, .5, .75, 1].map(t => model.interpolateDistance(from, to, t));
  assert.deepEqual([...interval(10, 12), ...interval(12, 14).slice(1)],
    [10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14]);
});

test("The heading eases through north without turning the long way around", () => {
  const firstFrame = model.smoothBearing(179, -179, 16);
  assert.ok(firstFrame > 179 && firstFrame < 181);
  const settled = model.smoothBearing(firstFrame, -179, 1000);
  assert.ok(Math.abs(settled - 181) < .001);
  assert.equal(model.smoothBearing(90, null, 16), null);
});

test("Name tags find space off the road and outside nearby markers and labels", () => {
  const viewport = { width: 400, height: 240 };
  const crossesRoad = model.roadCollision([[{ x: 0, y: 120 }, { x: 400, y: 120 }]], viewport);
  const blocked = [
    { left: 174, top: 94, right: 226, bottom: 146 },
    { left: 120, top: 57, right: 280, bottom: 89 }
  ];
  const anchor = { x: 200, y: 120 }, size = { width: 110, height: 24 };
  const previous = { side: "right", gap: 31, shift: 0 };
  const tag = model.placeNameTag(anchor, size, viewport, blocked, crossesRoad, previous);
  assert.equal(tag.side, "below");
  assert.equal(crossesRoad(tag), false);
  assert.ok(tag.top >= blocked[0].bottom + 5);
  assert.equal(model.placeNameTag(anchor, size, viewport, [{ left: 0, top: 0, right: 400, bottom: 240 }], crossesRoad), null);
});

test("Road collision uses the segment rather than its diagonal bounding box", () => {
  const viewport = { width: 140, height: 140 };
  const crossesRoad = model.roadCollision([[{ x: 0, y: 0 }, { x: 140, y: 140 }]], viewport);
  assert.equal(crossesRoad({ left: 61, top: 59, right: 80, bottom: 88 }), true);
  assert.equal(crossesRoad({ left: 11, top: 100, right: 40, bottom: 130 }), false);
});
