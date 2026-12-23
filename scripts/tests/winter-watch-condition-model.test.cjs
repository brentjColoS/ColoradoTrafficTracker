"use strict";

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const {createConditionModel} = require("./winter-watch-condition-model.cjs");
const {createRoadContext} = require("./winter-watch-road-context.cjs");

const filename = path.resolve(__dirname, "../../api-service/src/main/resources/static/dashboard/corridor-map-data.js");
const {window} = vm.runInNewContext(readFileSync(filename, "utf8") + "\n({ window })", {window: {}});
const mapData = window.CorridorMapData.create({emptyCollection: {type: "FeatureCollection", features: []}});
const line = (latitude, mirror = false) => ({
  type: "LineString", coordinates: (mirror ? [-104, -105] : [-105, -104]).map(lng => [lng, latitude])
});
const alignment = {
  geometry: line(40),
  directional: {EASTBOUND: line(39.999), WESTBOUND: line(40.001, true)},
  anchors: [{mileMarker: 206, longitude: -105, latitude: 40}, {mileMarker: 274, longitude: -104, latitude: 40}]
};
const model = createConditionModel(mapData, {I70: alignment});
const ice = {kind: "surface", tone: "ice", label: "Icy spots", direction: "WESTBOUND"};
const traction = {kind: "restriction", tone: "restriction", label: "Traction required", direction: "W"};

test("direct winter driving language informs the map without turning a temperature into ice", () => {
  for (const [label, tone] of [["Snow, Wet in areas with icy spots", "ice"], ["High wind, Dry", "wind"],
    ["Snow packed", "snow"], ["Wet in areas", "wet"], ["Dry", "dry"], ["No ice reported", "reported"],
    ["Unknown", "reported"]]) {
    const road = model.pavementReport({code: "I70", direction: "shared", start: 214, end: 218, label});
    assert.equal(road.label, label);
    assert.equal(road.tone, tone);
    assert.equal(road.source, "CDOT road conditions");
  }
});

test("direct pavement remains underneath a traction stripe and yields to a closure", () => {
  const road = model.pavementReport({direction: "shared", start: 214, end: 218, label: "Snow, Wet in areas with icy spots"});
  const features = model.project("I70", [road, {...traction, start: 214, end: 218},
    {...traction, start: 217, end: 218, tone: "closure", label: "Road closed"}]);
  const spans = model.compose(features).map(({properties: r}) => [r.tone, r.start, r.end]);
  assert.deepEqual(spans, [["ice", 214, 217], ["closure", 217, 218], ["restriction", 214, 217]]);
});

test("groups moving sets without chaining a line of vehicles or folding in stationary reports", () => {
  const at = "2026-12-21T12:00:00Z";
  const plow = (id, offset, overrides) => ({id, route:"I70", direction:"EB", longitude:-104.8 + offset,
    latitude:39.999, speed:28, observedAt:at, ...overrides});
  const set = [plow("a",0), plow("b",.001), plow("c",.002)];
  const others = [plow("d",.004), plow("e",.001,{speed:0}), plow("f",.001,{speed:null}),
    plow("g",0,{direction:"WB",latitude:40.001}), plow("h",0,{direction:"Unknown"}),
    plow("i",0,{speed:58}), plow("j",0,{observedAt:"2026-12-21T11:39:00Z"})];
  const [group] = model.plowGroups([...others,...set],at);
  assert.deepEqual(group.members,set);
  assert.equal(group.formation,false);
});

test("accounts for asynchronous fixes but never invents evidence across a stale or repeated check", () => {
  const at = "2026-12-21T12:05:00Z";
  const p = {route:"I70",direction:"EB",latitude:39.999,speed:30};
  const prior = {completedAt:"2026-12-21T12:00:00Z",reports:["a","b"].map((id,i) =>
    ({...p,id,longitude:-104.95 + i * .001,observedAt:"2026-12-21T12:00:00Z"}))};
  const pair = [{...p,id:"a",longitude:-104.91,observedAt:"2026-12-21T12:04:00Z"},
    {...p,id:"b",longitude:-104.90,observedAt:at}];
  assert.equal(model.plowGroups(pair,at,prior)[0].formation,true);
  assert.equal(model.plowGroups(pair,at,{reports:pair,completedAt:at})[0].formation,false);
  assert.equal(model.plowGroups(pair,at,{...prior,completedAt:"2026-12-21T11:50:00Z"})[0].formation,false);
  assert.equal(model.plowGroups(pair,at,null)[0].formation,false);
  assert.deepEqual(model.plowGroups([{...pair[0],observedAt:at},pair[1]],at),[]);
});

test("plow motion follows bends on the correct carriageway, including reversed road coordinates", () => {
  const bend = [-105.04, 39.98];
  const west = {type: "LineString", coordinates: [[-105.08, 40], bend, [-105, 40]]};
  const corridor = {...alignment, directional: {WESTBOUND: west}};
  const roads = createConditionModel(mapData, {I70: corridor});
  const from = {route: "I70", direction: "WB", longitude: -105, latitude: 40, observedAt: "2026-01-01T12:00:00Z"};
  const to = {...from, longitude: -105.08, observedAt: "2026-01-01T12:05:00Z"};
  const path = roads.plowPath(from, to);
  const middle = mapData.pointAtRouteDistance(path, path.length / 2);
  assert.ok(mapData.distanceMiles(middle, bend) < .001);
  assert.equal(roads.plowPath(from, {...to, latitude: 40.01}), null);
  assert.equal(roads.plowPath(from, {...to, observedAt: "2026-01-01T12:01:00Z"}), null);
  assert.equal(roads.plowPath({...from, longitude: to.longitude}, {...to, longitude: from.longitude}), null);
});

test("a westbound approach and a display handoff both trace the bend, never its chord", () => {
  const bend = [-105.04, 39.98], entry = [-105, 40];
  const west = {type: "LineString", coordinates: [[-105.08, 40], bend, entry]};
  const roads = createConditionModel(mapData, {I70: {...alignment, directional: {WESTBOUND: west}}});
  const fix = {route: "I70", direction: "WB", longitude: -105.08, latitude: 40};
  for (const path of [roads.plowApproach(fix, 20), roads.plowJoin(fix, entry)]) {
    assert.deepEqual([...path.coordinates[0]], entry);
    assert.deepEqual(path.coordinates.at(-1), [fix.longitude, fix.latitude]);
    assert.ok(mapData.distanceMiles(mapData.pointAtRouteDistance(path, path.length / 2), bend) < .001);
  }
  assert.equal(roads.plowApproach({...fix, longitude: entry[0]}, 1), null);
});

test("approaches start behind the fix and clip at the travel entry for either I-25 direction", () => {
  const highway = {type: "LineString", coordinates: [[-105, 40.1], [-105, 40]]};
  const roads = createConditionModel(mapData, {I25: {geometry: highway,
    directional: {NORTHBOUND: highway, SOUTHBOUND: highway}, anchors: []}});
  for (const [direction, entry] of [["NB", 40], ["SB", 40.1]]) {
    const fix = {route: "I25", direction, longitude: -105, latitude: 40.05};
    const short = roads.plowApproach(fix, 1);
    assert.ok(Math.abs(short.length - 1) < .001);
    assert.ok(Math.abs(short.coordinates[0][1] - entry) < .05);
    assert.deepEqual([...roads.plowApproach(fix, 20).coordinates[0]], [-105, entry]);
    assert.ok(roads.plowJoin(fix, [-105, entry]));
    assert.equal(roads.plowJoin(fix, [-105, 40.05]), null);
  }
});

test("projection tolerance applies at both ends; a join cannot borrow a nearby carriageway", () => {
  const fix = {route: "I70", direction: "EB", longitude: -104.6, latitude: 39.999};
  const origin = [-104.7, 39.999];
  const close = {...fix, latitude: fix.latitude + .00026}; // About 29 metres north.
  const far = {...fix, latitude: fix.latitude + .00028};
  assert.ok(model.plowApproach(close, 1));
  assert.ok(model.plowJoin(close, [origin[0], close.latitude]));
  assert.equal(model.plowApproach(far, 1), null);
  assert.equal(model.plowJoin(far, origin), null);
  assert.equal(model.plowJoin(fix, [origin[0], far.latitude]), null);
  assert.equal(model.plowJoin(fix, [origin[0], 40.001]), null);
  assert.equal(model.plowJoin(fix, [NaN, 40]), null);
  assert.equal(model.plowApproach({...fix, direction: "Unknown"}, 1), null);
  for (const miles of [0, -1, NaN, Infinity]) assert.equal(model.plowApproach(fix, miles), null);
});

test("only a display handoff allows a backwards correction, up to a tenth of a mile", () => {
  const fix = {route: "I70", direction: "EB", longitude: -104.6, latitude: 39.999, observedAt: "2026-12-21T12:05Z"};
  const road = mapData.measuredRoute(alignment.directional.EASTBOUND.coordinates);
  const at = mapData.nearestRouteDistance(road, [fix.longitude, fix.latitude]);
  const ahead = miles => mapData.pointAtRouteDistance(road, at + miles);
  assert.ok(model.plowJoin(fix, ahead(.1)));
  assert.equal(model.plowJoin(fix, ahead(.101)), null);
  assert.equal(model.plowPath({...fix, longitude: ahead(.05)[0], observedAt: "2026-12-21T12:00Z"}, fix), null);
});

test("nearby I-25 plows stay on their own side of the road and cannot group across a turnaround", () => {
  const highway = {type: "LineString", coordinates: [[-105, 40.1], [-105, 40]]};
  const roads = createConditionModel(mapData, {I25: {geometry: highway,
    directional: {NORTHBOUND: highway, SOUTHBOUND: highway}, anchors: []}});
  const start = "2026-12-21T12:00:00Z", end = "2026-12-21T12:05:00Z";
  const plow = (id, direction, latitude, observedAt) => ({
    id, route: "I25", direction, latitude, longitude: -105, observedAt, speed: 33
  });
  const previous = [plow("a", "NB", 40.01, start), plow("b", "NB", 40.011, start), plow("c", "SB", 40.09, start)];
  const current = [plow("a", "NB", 40.05, end), plow("b", "NB", 40.051, end), plow("c", "SB", 40.05, end)];
  const groups = roads.plowGroups(current, end, {reports: previous, completedAt: start});
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].members, current.slice(0, 2));
  assert.equal(groups[0].formation, true);
  assert.ok(roads.plowPath(previous[2], current[2]));
  assert.equal(roads.plowPath(previous[0], {...current[0], direction: "SB"}), null);
});

test("uses the affected carriageway and clips reversed endpoints to the calibrated range", () => {
  const [feature] = model.project("I70", [{...ice, start: 225, end: 200}]);
  assert.equal(feature.properties.direction, "WESTBOUND");
  assert.equal(feature.properties.start, 206);
  assert.equal(feature.properties.end, 225);
  assert.ok(feature.geometry.coordinates.every(point => point[1] === 40.001));
  assert.equal(model.project("I70", [{...ice, start: 191, end: 202}]).length, 0);
});

test("preserves point restrictions and omits directionless restriction extents", () => {
  const [point] = model.project("I70", [{...traction, marker: 217, direction: undefined},
    {...traction, start: 215, end: 230, direction: undefined}]);
  assert.equal(point.geometry.type, "Point");
  assert.equal(point.properties.start, point.properties.end);
  assert.equal(point.properties.start, 217);
  assert.equal(model.project("I70", [{...traction, start: 215, end: 230, direction: undefined}]).length, 0);
});

test("splits overlapping ranges and retains a current restriction through a surface conflict", () => {
  const result = model.project("I70", [
    {...ice, start: 206, end: 225},
    {...ice, start: 217, end: 220, tone: "wet", label: "Wet in areas"},
    {...traction, start: 217, end: 223}
  ]).map(feature => [feature.properties.start, feature.properties.end, ...feature.properties.reports.map(report => report.label)]);
  assert.deepEqual(result, [
    [206, 217, "Icy spots"], [217, 220, "Traction required"],
    [220, 223, "Icy spots", "Traction required"], [223, 225, "Icy spots"]
  ]);
});

test("highlights a closure where it overlaps a traction law and retains both reports", () => {
  const closure = {...traction, tone: "closure", label: "Westbound closed", start: 219, end: 222};
  const features = model.project("I70", [{...traction, start: 217, end: 225}, closure]);
  const overlap = features.find(feature => feature.properties.start === 219);
  assert.equal(overlap.properties.tone, "closure");
  assert.equal(overlap.properties.reports.length, 2);
});

test("uses the direct pavement report over a conflicting generic incident", () => {
  const wet = {...ice, start: 217, end: 225, tone: "wet", label: "Wet in areas", source: "CDOT road conditions"};
  const features = model.project("I70", [{...ice, start: 206, end: 225}, wet]);
  const overlap = features.find(feature => feature.properties.start === 217);
  assert.equal(overlap.properties.tone, "wet");
  assert.deepEqual(overlap.properties.reports.map(report => report.label), ["Wet in areas"]);
});

test("uses shared pavement evidence within a directional incident without extending either report", () => {
  const wet = {...ice, direction: "shared", start: 217, end: 225, tone: "wet",
    label: "Wet in areas", source: "CDOT road conditions"};
  const features = model.project("I70", [
    {...ice, start: 210, end: 231, source: "CDOT incident report"},
    wet,
    {...wet, direction: "E", start: 221, end: 223, tone: "snow", label: "Snow packed"}
  ]);
  const road = model.compose(features).map(({properties: {tone, start, end}}) => [tone, start, end]);
  assert.deepEqual(road, [
    ["ice", 210, 217], ["wet", 217, 221], ["snow", 221, 223], ["wet", 223, 225], ["ice", 225, 231]
  ]);
});

test("keeps road descriptions that agree on the reported condition", () => {
  const [feature] = model.project("I70", [
    {...ice, start: 217, end: 225, label: "Wet in areas with icy spots", source: "CDOT road conditions"},
    {...ice, start: 217, end: 225, label: "Icy spots", source: "CDOT incident report"}
  ]);
  assert.deepEqual(feature.properties.reports.map(report => [report.label, report.source]), [
    ["Wet in areas with icy spots", "CDOT road conditions"], ["Icy spots", "CDOT incident report"]
  ]);
});

test("preserves an avalanche report as a hazard above snow", () => {
  const features = model.project("I70", [
    {...ice, start: 217, end: 225, tone: "snow"},
    {...ice, kind: "hazard", tone: "avalanche", label: "Avalanche", marker: 220}
  ]);
  assert.equal(model.primaryFeature(features).properties.tone, "avalanche");
  const point = model.compose(features).find(feature => feature.properties.role === "point");
  assert.equal(point.properties.tone, "avalanche");
  assert.equal(point.geometry.type, "Point");
});

test("composes overlapping directions on one centerline with an independent law stripe", () => {
  const features = model.project("I70", [
    {...ice, start: 210, end: 236},
    {...traction, direction: "E", start: 214, end: 242},
    {...ice, direction: "shared", tone: "snow", label: "Snow", start: 220, end: 245}
  ]);
  const painted = model.compose(features);
  assert.deepEqual(painted.map(({properties: {role, tone, start, end}}) => [role, tone, start, end]), [
    ["road", "ice", 210, 236], ["road", "snow", 236, 245], ["stripe", "restriction", 214, 242]
  ]);
  assert.ok(painted.every(feature => feature.geometry.coordinates.every(point => point[1] === 40)));
  assert.equal(painted[2].properties.conditionId, "I70-EASTBOUND-214-242");
});

test("a closure interrupts a law stripe, and a point report stays a point", () => {
  const closure = {...traction, tone: "closure", label: "Westbound closed"};
  const features = model.project("I70", [
    {...traction, start: 211, end: 230},
    {...closure, start: 219, end: 222},
    {...closure, marker: 215},
    {...traction, marker: 215}
  ]);
  const painted = model.compose(features);
  assert.deepEqual(painted.map(({properties: {role, tone, start, end}}) => [role, tone, start, end]), [
    ["road", "closure", 219, 222], ["stripe", "restriction", 211, 219],
    ["stripe", "restriction", 222, 230], ["point", "closure", 215, 215]
  ]);
});

test("locates a report on its directed calibration without assigning a stopped plow a direction", () => {
  const longitude = -105 + (220 - 206) / (274 - 206);
  const plow = {route: "I70", longitude, latitude: 40.001};
  const westbound = model.milepostForPlow({...plow, direction: "WB"});
  assert.equal(westbound.direction, "WESTBOUND");
  assert.ok(Math.abs(westbound.marker - 220) < .01);
  assert.equal(model.milepostForPlow({...plow, direction: "Unknown"}).direction, null);
  assert.equal(model.milepostForPlow({...plow, latitude: 40.01, direction: "WB"}), null);
  assert.equal(model.milepostForPlow({...plow, longitude: -105.02, direction: "WB"}), null);
});

test("allows a roadside station within half a mile without relaxing the limit for plows", () => {
  const coordinates = [-104.5, 40.005];
  assert.ok(Math.abs(model.milepostForStation({code: "I70", coordinates}) - 240) < .01);
  assert.equal(model.milepostForStation({code: "I70", coordinates: [-104.5, 40.01]}), null);
  assert.equal(model.milepostForStation({code: "I70", coordinates: null}), null);
  assert.equal(model.milepostForStation({code: "I25", coordinates}), null);
  assert.equal(model.milepostForPlow({route: "I70", longitude: -104.5, latitude: 40.005}), null);
});

test("closure barriers follow traffic into a closure, not intermediate road or law boundaries", () => {
  const closure = {...traction, tone: "closure", start: 230, end: 210};
  for (const [direction, badge, marker] of [["W", "WB", 230], ["E", "EB", 210]]) {
    const features = model.project("I70", [{...closure, direction}, {...traction, direction, start: 215, end: 220}]);
    const signs = model.hazardSigns(features);
    assert.equal(signs.length, 1);
    assert.equal(signs[0].properties.badge, badge);
    assert.ok(Math.abs(signs[0].geometry.coordinates[0] - (-105 + (marker - 206) / 68)) < .0001);
  }
  const north = createConditionModel(mapData, {I25: alignment});
  const both = north.project("I25", [{...closure, direction: "BOTH"}]);
  assert.deepEqual(north.hazardSigns(both).map(sign => sign.properties.badge), ["NB", "SB"]);
  const point = model.project("I70", [{...closure, direction: undefined, end: 230}]);
  assert.equal(model.hazardSigns(point)[0].properties.badge, "?");
});

test("a vehicle incident is a point and does not change surface mileage", () => {
  const features = model.project("I70", [
    {...ice, start: 214, end: 230},
    {kind: "vehicle", direction: "W", tone: "slide", start: 218, end: 219, marker: 218.4}
  ]);
  const [sign] = model.hazardSigns(features);
  assert.equal(sign.properties.badge, "slide");
  assert.deepEqual(model.compose(features).map(({properties: {start, end, role}}) => [start, end, role]),
    [[214, 230, "road"], [218.4, 218.4, "point"]]);
});

test("live reports require recent active CDOT evidence and expire without another poll", async () => {
  const at = "2026-12-09T23:30:00Z";
  let now = Date.parse(at);
  const element = () => ({dataset: {}, contains: () => false, querySelector: element, querySelectorAll: () => [],
    setAttribute() {}, append() {}, appendChild() {}, replaceChildren() {}});
  const panel = element();
  const document = {createElement: element, createElementNS: element, querySelector: () => panel};
  const context = {document, window: {}, Date: class extends Date { static now() { return now; } },
    performance, AbortSignal, clearTimeout() {}, setTimeout(fn, ms) { context.next = {fn, ms}; }};
  vm.runInNewContext(readFileSync(path.join(path.dirname(filename), "incident-types.js"), "utf8"), context);
  const create = vm.runInNewContext("(" + createRoadContext.toString() + ")", context);
  const event = (id, sourceType, props) => ({id, properties: {sourceType, corridor: "I70", eventActive: true,
    corridorActive: true, lastMatchedAt: at, incidentProvider: "cdot", ...props}});
  const data = {latest: {corridor: "I70", incidentFetchedAt: at, incidentProvider: "cdot"},
    incidents: {type: "FeatureCollection", features: [
      event("spin", "Spin Out", {incidentImpactLabel: "Left lane closed · Commercial vehicle involved",
        sourceEndedAt: "2026-12-09T23:31:00Z"}),
      event("crash", "Crash", {incidentDescription: "No CMV involved."}),
      event("parked", "Disabled Vehicle"),
      event("future", "Crash", {sourceStartedAt: "2026-12-10T01:00:00Z"}),
      event("stale", "Crash", {lastMatchedAt: "2026-12-09T21:30:00Z"}),
      event("closure", "Safety Closure", {closedDirections: ["W", "UNKNOWN"]}),
      event("lifted", "Chain Law Code 18 Lifted"),
      event("inactive", "Ice", {normalizedStatus: "planned"}),
      event("wrong", "Snow", {corridor: "I25"})
    ]}};
  let reports;
  const client = create({I70: {latest: "latest", incidents: "incidents"}}, 1000, {
    observationTime: new Intl.DateTimeFormat(), types: context.window.IncidentTypes,
    fetch: async path => ({ok: true, json: () => data[path]}),
    onConditions(code, values) { reports = Array.from(values); }
  });
  await client.refresh();
  assert.deepEqual(reports.map(report => report.tone), ["closure", "slide", "crash", "disabled"]);
  assert.equal(reports[0].direction, "W");
  assert.equal(reports[1].label, "Spin-out · Commercial vehicle involved");
  assert.equal(reports[1].commercial, true);
  assert.equal(reports[2].label, "Crash");
  assert.equal(reports[2].commercial, false);
  assert.equal(panel.dataset.state, "partial");
  assert.equal(context.next.ms, 60_000);
  now += context.next.ms;
  context.next.fn();
  assert.deepEqual(reports.map(report => report.tone), ["closure", "crash", "disabled"]);
  now += context.next.ms;
  context.next.fn();
  assert.equal(reports.length, 0);
  assert.equal(panel.dataset.state, "overdue");
});
