"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {historyWindow} = require("./winter-watch-history.cjs");
const {parse} = require("./winter-watch-live-client.cjs").createWinterWatchLiveClient();

const time = minute => new Date(Date.UTC(2025, 1, 3, 16, minute)).toISOString();
function check(minute, changes = {}) {
  const report = {id:"1".repeat(32), route:"I70", direction:"WESTBOUND", speed:32,
    latitude:39.73, longitude:-105.55 - minute / 100, observedAt:time(minute), ...changes};
  return {completedAt:time(minute), reports:[report], staleCorridors:[]};
}
const replay = frames => historyWindow({status:"AVAILABLE", frames}, "both", parse);

test("runs use only prior recorded positions and stop at a turnaround", () => {
  const moving = [0, 5, 10, 15, 20, 25].map(t => check(t));
  const {frames, runs} = replay([...moving, check(30, {speed:0}), check(35, {direction:"EASTBOUND"})]);
  assert.deepEqual(runs.map(run => [run.start, run.points.length]), [[0,6]]);
  assert.deepEqual(frames[5].trail.map(dot => dot.point.observedAt), [20,15,10,5].map(time));
  assert.deepEqual(frames[0].trail, []);
  assert.deepEqual(frames[6].trail, []);
  assert.deepEqual(frames[7].trail, []);
});

test("a repeated observation and a long source gap are not continuous movement", () => {
  const repeated = check(10, {observedAt:time(5), longitude:check(5).reports[0].longitude});
  const {frames, runs} = replay([check(0), check(5), repeated, check(15)]);
  assert.deepEqual(frames.map(f => f.count), [1,1,1,1]);
  assert.deepEqual(frames.map(f => f.trail.length), [0,1,0,0]);
  assert.deepEqual(runs, []);
});

test("trails never bridge vehicles, directions, stale, missing or empty checks", () => {
  for (const middle of [
    check(5, {id:"2".repeat(32)}), check(5, {direction:"EASTBOUND"}),
    check(5, {speed:null}), check(5, {direction:"UNKNOWN"}),
    {...check(5), reports:[]}, {...check(5), staleCorridors:["I70"]}, null
  ]) {
    const {frames, runs} = replay([check(0), middle, check(10)].filter(Boolean));
    assert.equal(frames.length, 3);
    assert.deepEqual(frames.at(-1).trail, []);
    assert.deepEqual(runs, []);
  }
});
