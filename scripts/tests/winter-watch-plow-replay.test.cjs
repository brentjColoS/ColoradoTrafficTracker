"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const demo = require("./fixtures/winter-watch-dec21.json");
const {plowTimeline} = require("./winter-watch-plow-replay.cjs");

test("public replay contains only rounded road distances, event-local ordinals, speeds and times", () => {
  assert.deepEqual(Object.keys(demo).sort(), ["attribution", "checks", "version"]);
  assert.equal(demo.version, 1);
  assert.equal(demo.attribution, "CDOT via COtrip");
  const aliases = new Set();
  let prior = 0;
  for (const check of demo.checks) {
    assert.deepEqual(Object.keys(check).sort(), ["at", "reports", "stale"]);
    assert.ok(Number.isInteger(check.at) && check.at > prior);
    prior = check.at;
    assert.ok(check.stale.every(code => ["I25", "I70"].includes(code)));
    const seen = new Set();
    for (const row of check.reports) {
      assert.equal(row.length, 6);
      const [alias, route, direction, tenths, speed, observed] = row;
      assert.ok(!seen.has(alias) && (aliases.has(alias) || alias === aliases.size + 1));
      seen.add(alias);
      aliases.add(alias);
      assert.ok(["I25", "I70"].includes(route));
      assert.ok((route === "I25" ? ["Unknown", "NB", "SB"] : ["Unknown", "EB", "WB"]).includes(direction));
      assert.ok(Number.isInteger(tenths) && tenths >= 0 && tenths <= 700);
      assert.ok(Number.isInteger(speed) && speed >= 0 && speed <= 100);
      assert.ok(Number.isInteger(observed) && observed <= check.at && observed >= check.at - 900);
    }
  }
  assert.equal(aliases.size, 91);
});

test("peak, gap and first observation after a gap respect the archived check times", () => {
  const timeline = plowTimeline(demo.checks, () => ({}));
  const at = time => timeline.at(Date.parse("2026-12-22T" + time + "-07:00") / 1000);
  assert.equal(timeline.frames.length, 364);
  const peak = at("05:53:00");
  assert.equal(peak.current.reports.length, 34);
  assert.equal(peak.current.reports.filter(p => p.route === "I70").length, 22);
  assert.equal(peak.history.at(-1), peak.current);
  const gap = at("01:33:00");
  assert.equal(gap.current.status, "UNAVAILABLE");
  assert.equal(gap.current.reports.length, 0);
  assert.equal(gap.next, undefined);
  const resume = at("01:37:40");
  assert.equal(resume.previous, null);
  assert.deepEqual(resume.history, [resume.current]);
  assert.equal(timeline.at(timeline.end).next, undefined);
});
