"use strict";

function plowMarkup(links, scope) {
  return `<section class="winter-storm comparison-panel" aria-labelledby="winter-storm-title">
  <div class="winter-storm-header">
    <div><p class="eyebrow">Winter Watch · 2026</p><h1 id="winter-storm-title">Dec 21–22 plow replay</h1></div>
    <nav class="winter-storm-dates" aria-label="Archived storms">${links}</nav>
    <a data-winter-corridor-link href="./${scope}" aria-label="Back to live Winter Watch">Back to live<span> Winter Watch</span></a>
  </div>
  <div class="plow-playback">
    <div class="plow-buttons">
      <button type="button" class="refresh-button" id="plow-play">Play</button>
      <select id="plow-rate" aria-label="Playback speed">
        <option value="15">15×</option><option value="60" selected>60×</option>
        <option value="300">300×</option><option value="900">900×</option>
      </select>
    </div>
    <div class="plow-scrub">
      <label for="plow-time">Plow activity</label><time id="plow-clock"></time>
      <div class="plow-scale">
        <svg viewBox="0 0 1000 30" preserveAspectRatio="none" aria-hidden="true"><path id="plow-curve"/></svg>
        <input type="range" id="plow-time" min="0" step="1" value="0">
      </div>
      <span id="plow-start"></span><span id="plow-end"></span>
    </div>
    <div class="plow-buttons" id="plow-jumps" role="group" aria-label="Jump to plow activity">
      <button type="button" class="refresh-button" data-peak>Peak activity</button>
      <button type="button" class="refresh-button" data-hour="04:35" data-road="I70">I-70 pair</button>
      <button type="button" class="refresh-button" data-hour="08:36" data-road="I25">I-25 trio</button>
    </div>
  </div>
  <p class="plow-caption">CDOT via COtrip · Positions rounded to 0.1 mile. Movement between reports is estimated.</p>
</section>`;
}

// One cursor controls both reports and animation. Never interpolate across a
// missing check or run the live single-fix approach in historical playback.
function plowTimeline(checks, position, pathBearing) {
  const start = checks[0].at, end = checks.at(-1).at;
  const frames = checks.map(({at, stale, reports}) => ({
    at, status: "FRESH", completedAt: new Date(at * 1000).toISOString(), staleCorridors: stale,
    reports: reports.map(([alias, route, direction, tenths, speed, observed]) => ({
      id: String(alias), route, direction, speed, observedAt: new Date(observed * 1000).toISOString(),
      ...position(route, direction, tenths, pathBearing)
    }))
  }));
  const missing = {status: "UNAVAILABLE", staleCorridors: [], reports: []};
  function at(t) {
    const index = frames.findLastIndex(check => check.at <= t);
    const current = frames[index], next = frames[index + 1];
    if (!current || (next && next.at - current.at > 450 && t >= current.at + 300)) {
      return {current: missing, history: []};
    }
    let first = index;
    while (first > 0 && index - first < 5 && frames[first].at - frames[first - 1].at <= 450) first--;
    return {current, next, previous: first < index ? frames[index - 1] : null, history: frames.slice(first, index + 1)};
  }
  return {frames, start, end, at};
}

function createPlowReplay(timeline, formatTime, reduceMotion) {
  const {frames, start, end} = timeline;
  const $ = id => document.getElementById(id);
  const slider = $("plow-time"), clock = $("plow-clock"), play = $("plow-play"), rate = $("plow-rate");
  const format = t => formatTime.format(new Date(t * 1000));
  const clockFormat = new Intl.DateTimeFormat("en-US", {timeZone: "America/Denver", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short"});
  slider.max = String(end - start);
  $("plow-start").textContent = format(start);
  $("plow-end").textContent = format(end);
  let cursor, scope, peak, update, prior, lastTick, lastSecond, animation, running = false;
  let paint, next;

  function setScope(code) {
    if (scope === code) return;
    scope = code;
    const counts = frames.map(frame => frame.reports.filter(p => code === "both" || p.route === code).length);
    const max = Math.max(...counts);
    peak = frames[counts.indexOf(max)].at;
    $("plow-jumps").querySelector("[data-peak]").textContent = "Peak · " + max;
    for (const button of $("plow-jumps").querySelectorAll("[data-road]")) {
      button.hidden = code !== "both" && code !== button.dataset.road;
    }
    const x = t => (t - start) * 1000 / (end - start);
    $("plow-curve").setAttribute("d", frames.map(({at}, i) => {
      const y = 30 - 29 * counts[i] / (max || 1);
      const until = frames[i+1]?.at ?? end;
      return "M" + x(at).toFixed(2) + " 30V" + y.toFixed(2) + "H" +
        x(until - at > 450 ? at + 300 : until).toFixed(2) + "V30Z";
    }).join(""));
  }

  function show(time, seek = false) {
    cursor = Math.max(start, Math.min(end, time));
    if (Math.floor(cursor) !== lastSecond || seek) {
      lastSecond = Math.floor(cursor);
      slider.value = String(lastSecond - start);
      clock.dateTime = new Date(cursor * 1000).toISOString();
      clock.textContent = clockFormat.format(new Date(cursor * 1000));
      slider.setAttribute("aria-valuetext", clock.textContent);
      const state = timeline.at(cursor);
      next = state.next;
      if (seek || prior !== state.current) {
        prior = state.current;
        update(state, seek);
      }
    }
  }

  function tick(now) {
    if (!running) return;
    if (now - lastTick >= 32) {
      const elapsed = Math.min(now - lastTick, 250);
      lastTick = now;
      show(cursor + elapsed * Number(rate.value) / 1000);
      paint(now);
      if (cursor === end) return run(false);
    }
    animation = requestAnimationFrame(tick);
  }

  function run(on) {
    cancelAnimationFrame(animation);
    running = on;
    if (running && cursor === end) show(start, true);
    play.textContent = on ? "Pause" : cursor === end ? "Restart" : "Play";
    if (on) {
      lastTick = performance.now();
      animation = requestAnimationFrame(tick);
    }
  }
  function bind(listener, draw) {
    update = listener;
    paint = draw;
    show(peak, true);
    play.addEventListener("click", () => run(!running));
    slider.addEventListener("input", () => {
      show(start + Number(slider.value), true);
      run(false);
    });
    $("plow-jumps").addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      const hour = button.dataset.hour;
      const target = hour ? Date.parse("2026-12-22T" + hour + ":59-07:00") / 1000 : peak;
      show(target, true);
      run(!reduceMotion.matches);
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) run(false); });
    reduceMotion.addEventListener("change", () => { if (reduceMotion.matches) run(false); });
  }
  return {plows: true, bind, setScope, attach: () => run(!reduceMotion.matches && !document.hidden),
    get progress() { return next ? (cursor - prior.at) / (next.at - prior.at) : 0; }};
}

module.exports = {plowMarkup, plowTimeline, createPlowReplay};
