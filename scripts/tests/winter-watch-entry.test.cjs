"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {resolve} = require("node:path");
const {runInNewContext} = require("node:vm");
const {addLiveEntry, winterEntryReport} = require("./winter-watch-entry-preview.cjs");

const readDashboard = name => readFileSync(resolve(__dirname,
  "../../api-service/src/main/resources/static/dashboard", name), "utf8");
const window = {};
runInNewContext(readDashboard("incident-types.js"), {window});
const now = Date.parse("2026-12-12T06:00:00Z");
const minute = 60_000;
const time = offset => new Date(now + offset * minute).toISOString();

function route(code, label, edits = {}) {
  const properties = {corridor: code, incidentProvider: "cdot", incidentTypeLabel: label, active: true,
    normalizedStatus: "active", eventActive: true, corridorActive: true, lastMatchedAt: time(-7), ...edits};
  return {incidentFeedConfirmed: true, incidentsAvailable: true, syncAvailability: {incidents: true},
    incidentFeatures: [{properties}]};
}

function dashboard(i70, i25 = route("I25", "Road work")) {
  const checks = [{component: "incidents:cdot", status: "HEALTHY", observedAt: time(-5)}];
  return {health: {operational: {checks}}, routeData: new Map([["I70", i70], ["I25", i25]])};
}

function report(data, code = "", at = now) {
  return winterEntryReport(data, code, window.IncidentTypes, at);
}

test("the dashboard entry only describes the affected corridor and respects focus", () => {
  const data = dashboard(route("I70", "Traction Law Code 15"));
  assert.equal(report(data).reason, "Traction law reported on I-70");
  assert.equal(report(data, "I25"), null);
  data.routeData.set("I25", route("I25", "Icy conditions"));
  assert.equal(report(data).reason, "Winter reports on both corridors");
  assert.equal(report(data, "I25").reason, "Ice reported on I-25");
  data.routeData.set("I70", route("I70", "Black ice"));
  assert.equal(report(data).reason, "Ice reported on both corridors");
});

test("the entry expires at the earliest road, feed or corridor match cutoff", () => {
  const snow = route("I70", "Snow", {sourceStartedAt: time(-700), sourceEndedAt: time(8)});
  const data = dashboard(snow);
  assert.deepEqual(report(data), {reason: "Snow reported on I-70", expires: now + 8 * minute});
  assert.equal(report(data, "", now + 8 * minute), null);
  data.routeData.set("I70", route("I70", "Chain Law Code 18"));
  assert.deepEqual(report(data), {reason: "Chain law reported on I-70", expires: now + 53 * minute});
  data.health.operational.checks[0].observedAt = time(-24);
  assert.equal(report(data).expires, now + 36 * minute);
  assert.equal(report(data, "", now + 36 * minute), null);
});

test("cached, failed, incomplete and historical reads cannot raise a live alert", () => {
  const item = route("I70", "Heavy snow");
  const data = dashboard(item);
  assert.equal(report({...data, incidentSyncFailed: true}), null);
  assert.equal(report({...data, health: null}), null);
  for (const edits of [{incidentFeedConfirmed: false}, {incidentsAvailable: false},
    {syncAvailability: {incidents: false}}, {incidentsTruncated: true}, {dataAnchor: time(-5)}]) {
    assert.equal(report(dashboard({...item, ...edits})), null);
  }
  for (const observedAt of [time(1), time(-60), null, "not a time"]) {
    data.health.operational.checks[0].observedAt = observedAt;
    assert.equal(report(data), null);
  }
});

test("a lifted, scheduled, stale, out-of-scope or unrelated report keeps the entry quiet", () => {
  for (const edits of [{incidentTypeLabel: "Chain Law Code 18 Lifted"}, {sourceType: "Traction Law Code 15 Lifted"},
    {sourceStartedAt: time(1)}, {sourceEndedAt: time(-1)}, {normalizedStatus: "planned"}, {active: false},
    {corridorActive: false}, {eventActive: false}, {lastMatchedAt: time(-60)}, {lastMatchedAt: time(1)},
    {lastMatchedAt: null}, {corridor: "I25"}, {incidentProvider: "other"}, {isOffCorridor: true},
    {incidentTypeLabel: "Disabled vehicle"}, {incidentTypeLabel: "Weather", incidentNote: "No snow reported."}]) {
    assert.equal(report(dashboard(route("I70", "Snow", edits))), null, JSON.stringify(edits));
  }
});

test("packaged dashboard offers a quiet direct link without preview switches or extra requests", () => {
  const index = readDashboard("index.html");
  const html = addLiveEntry(index);
  assert.match(html, /id="winter-entry-quiet" href="\.\/winter-watch\/">Winter Watch<\/a>/);
  assert.match(html, /id="winter-entry-shortcut"[^>]* inert aria-hidden="true"/);
  assert.doesNotMatch(html, /data-entry-state|winter-entry-examples|Sample conditions|winter-watch\/\?overview/);
  assert.deepEqual(html.match(/<script src="[^"]+"/g), index.match(/<script src="[^"]+"/g));
  assert.deepEqual(html.match(/\bfetch\(/g), index.match(/\bfetch\(/g));
  assert.throws(() => addLiveEntry(html), /Unexpected Winter Watch/);
});
