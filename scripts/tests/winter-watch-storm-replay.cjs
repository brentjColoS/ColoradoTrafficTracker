"use strict";

const dec9Radar = require("./fixtures/winter-watch-radar/manifest.json");
const dec5Radar = require("./fixtures/winter-watch-radar/dec5.json");
const dec5Road = require("./fixtures/winter-watch-radar/dec5-road.json");
const conditionCapturedAt = "2026-12-10T00:13:00Z";
const mountainRanges = [[203.72585, 212.51810], [212.51810, 226.92501], [226.92501, 238.72646],
  [238.72646, 252.37016], [252.37016, 259.77677]];
const dec9 = {...dec9Radar, id: "dec9", date: "December 9", moments: [
  {code: "I25", at: conditionCapturedAt, label: "High wind report"},
  {code: "I70", at: conditionCapturedAt, label: "Icy spots and traction law"}
], snapshots: [{at: conditionCapturedAt,
  reports: {
    I25: [{start: 269.59469, end: 298.879, direction: "shared", kind: "weather", tone: "wind",
      label: "High wind · Dry reported", at: "2026-12-09T23:00:37Z"}],
    I70: [...mountainRanges.map(([start, end]) => ({start, end, direction: "shared", kind: "surface", tone: "ice",
      label: "Wet in areas with icy spots", at: "2026-12-10T00:01:50Z"})),
    {start: 205.02288, end: 228.00034, direction: "BOTH", kind: "restriction", tone: "restriction",
      label: "Passenger vehicles: winter equipment required", requirement: "Traction law", at: conditionCapturedAt}]
  },
  stations: [{code: "I70", marker: 216.599, temperature: 21, at: "2026-12-10T00:01:20Z"},
    {code: "I70", marker: 238.05, temperature: 33, at: "2026-12-10T00:07:02Z"}]}]
};

function roadSnapshots(events) {
  const changes = [...new Set(events.flatMap(({at, until}) => [at, until]))].sort();
  return changes.map(at => {
    const reports = {I25: [], I70: []};
    for (const {code, until, ...report} of events) {
      if (report.at <= at && at < until) reports[code].push(report);
    }
    return {at, reports};
  });
}

const dec5 = {...dec5Radar, id: "dec5", date: "December 5", initialAt: "2026-12-05T23:30:00Z",
  roadLayerLabel: "Archived CDOT road reports", snapshots: roadSnapshots(dec5Road),
  moments: dec5Road.map(({code, at, direction, label, requirement}) =>
    ({code, at, label: requirement ? (direction === "E" ? "Eastbound " : "Westbound ") + requirement.toLowerCase() : label}))};
const storms = new Map([[dec5.id, dec5], [dec9.id, dec9]]);
const stormRadarFrames = new Set([...storms.values()].flatMap(storm => storm.frames.map(frame => frame.image)));

function stormReplayMarkup(archive, corridor) {
  const radarGradient = archive.bands.map(({color, opacity}) =>
    color + Math.round(opacity * 255).toString(16).padStart(2, "0")).join(", ");
  const scope = ["I25", "I70"].includes(corridor) ? "?corridor=" + corridor : "";
  const links = [...storms.values()].map(storm =>
    '<a data-winter-corridor-link href="' + storm.id + '.html' + scope + '"' +
    (archive.id === storm.id ? ' aria-current="page"' : "") + '>' + storm.date + '</a>').join("");

  return `<section class="winter-storm comparison-panel" id="winter-storm-replay" aria-labelledby="winter-storm-title">
  <div class="winter-storm-header">
    <div><p class="eyebrow">Winter Watch archive</p><h2 id="winter-storm-title">${archive.date} storm replay</h2></div>
    <nav class="winter-storm-dates" aria-label="Archived storms">${links}</nav>
    <a data-winter-corridor-link href="./${scope}">Back to live Winter Watch</a>
  </div>
  <div class="winter-storm-controls">
    <button type="button" id="winter-storm-play" class="refresh-button">Play radar</button>
    <div class="winter-storm-clock">
      <label for="winter-storm-time">Replay time</label>
      <time id="winter-storm-clock"></time>
      <input type="range" id="winter-storm-time" min="0" value="0">
    </div>
    <button type="button" id="winter-storm-toggle" class="refresh-button" aria-pressed="true">Radar overlay</button>
  </div>
  <div class="winter-storm-legend">
    <div class="winter-radar-key" role="group" aria-label="Radar intensity">
      <strong>Radar intensity</strong>
      <span>Weaker</span>
      <span class="winter-radar-scale" aria-hidden="true" style="background-image:linear-gradient(90deg, ${radarGradient})"></span>
      <span>Stronger</span>
    </div>
    <span class="winter-radar-source">${archive.attribution}</span>
    ${archive.roadLayerLabel ? '<span id="winter-storm-snapshot" hidden></span>' : '<time id="winter-storm-snapshot" hidden></time>'}
  </div>
  <section class="winter-storm-events" id="winter-storm-events" aria-labelledby="winter-storm-events-title" hidden>
    <h3 id="winter-storm-events-title">Road highlights</h3>
    <div id="winter-storm-event-list"></div>
  </section>
</section>`;
}

function createStormReplay(archive, conditions, formatTime, reduceMotion, radar) {
  const $ = id => document.getElementById(id);
  const timeline = $("winter-storm-time"), clock = $("winter-storm-clock"), snapshot = $("winter-storm-snapshot");
  const play = $("winter-storm-play"), toggle = $("winter-storm-toggle");
  const events = $("winter-storm-events"), eventList = $("winter-storm-event-list");
  const legend = document.querySelector(".winter-radar-key");
  const cache = new Map();
  const {frames, snapshots, bounds, revision} = archive;
  const imageUrl = index => "storm-radar/" + frames[index].image + "?v=" + revision;
  const frameFor = time => frames.findIndex(frame => Date.parse(frame.at) >= Date.parse(time));
  const moments = archive.moments.map(moment => ({...moment, frame: frameFor(moment.at)}))
    .filter(moment => moment.frame >= 0);
  let scope;
  let ready, timer, request = 0, shownSnapshot, displayedIndex;
  const initialAt = archive.initialAt ?? snapshots[0]?.at;
  const autoplay = new URLSearchParams(location.search).get("play") === "1" && !reduceMotion.matches;
  let selected = autoplay ? 0 : Math.max(0, frameFor(initialAt));
  timeline.max = String(frames.length - 1);

  function image(index) {
    const cached = cache.get(index);
    if (cached) return cached;
    const frame = new Image();
    frame.src = imageUrl(index);
    const result = frame.decode().then(() => frame).catch(() => null);
    cache.set(index, result);
    if (cache.size > 4) cache.delete(cache.keys().next().value);
    return result;
  }

  async function renderRadar(animate = false) {
    if (!ready) return;
    const currentRequest = ++request;
    const visible = toggle.getAttribute("aria-pressed") === "true";
    if (!visible) {
      radar.hide();
      return;
    }
    const frame = await image(selected);
    if (currentRequest !== request) return;
    if (!frame) {
      cache.delete(selected);
      clock.textContent = formatTime.format(new Date(frames[selected].at)) + " · Radar unavailable";
      radar.hide();
      return;
    }
    radar.show(frame, bounds, {animate: animate && selected === (displayedIndex + 1) % frames.length});
    displayedIndex = selected;
    if (selected + 1 < frames.length || timer) void image((selected + 1) % frames.length);
  }

  function updateSnapshotLabel() {
    const reports = shownSnapshot?.reports;
    const routes = scope === "both" ? ["I25", "I70"] : [scope];
    snapshot.hidden = !routes.some(code => reports?.[code]?.length);
    if (!snapshot.hidden) {
      if (!archive.roadLayerLabel) snapshot.dateTime = shownSnapshot.at;
      snapshot.textContent = archive.roadLayerLabel ?? "CDOT road snapshot · " + formatTime.format(new Date(shownSnapshot.at));
    }
  }

  function highlightMoment() {
    for (const button of eventList.querySelectorAll("button")) {
      if (Number(button.dataset.frame) === selected) button.setAttribute("aria-current", "time");
      else button.removeAttribute("aria-current");
    }
  }

  function setScope(code) {
    if (scope === code) return;
    scope = code;
    const inView = moments.filter(moment => code === "both" || code === moment.code);
    events.hidden = !inView.length;
    eventList.replaceChildren(...inView.map(moment => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.frame = String(moment.frame);
      const title = document.createElement("strong");
      title.textContent = moment.label;
      const time = document.createElement("time");
      time.dateTime = moment.at;
      time.textContent = (moment.code === "I70" ? "I-70" : "I-25") + " · " + formatTime.format(new Date(moment.at));
      button.append(title, time);
      return button;
    }));
    highlightMoment();
    updateSnapshotLabel();
  }

  function seek(index, animate = false) {
    selected = index;
    const {at} = frames[index];
    timeline.value = String(index);
    clock.dateTime = at;
    clock.textContent = formatTime.format(new Date(at));
    timeline.setAttribute("aria-valuetext", clock.textContent);
    const captured = snapshots.findLast(item => Date.parse(item.at) <= Date.parse(at));
    if (captured !== shownSnapshot) {
      shownSnapshot = captured;
      conditions.setArchive(captured);
      updateSnapshotLabel();
    }
    highlightMoment();
    void renderRadar(animate);
  }

  function pause() {
    clearTimeout(timer);
    timer = null;
    play.textContent = "Play radar";
  }

  function schedule() {
    timer = setTimeout(() => {
      if (document.hidden) return pause();
      seek((selected + 1) % frames.length, true);
      schedule();
    }, selected === frames.length - 1 ? 3600 : 1650);
  }

  function start() {
    if (document.hidden || timer) return;
    play.textContent = "Pause radar";
    schedule();
  }
  play.addEventListener("click", () => timer ? pause() : start());
  timeline.addEventListener("input", () => { pause(); seek(Number(timeline.value)); });
  eventList.addEventListener("click", event => {
    const button = event.target.closest("[data-frame]");
    if (!button) return;
    pause();
    seek(Number(button.dataset.frame));
  });
  toggle.addEventListener("click", () => {
    const visible = toggle.getAttribute("aria-pressed") !== "true";
    toggle.setAttribute("aria-pressed", String(visible));
    legend.hidden = !visible;
    void renderRadar();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  reduceMotion.addEventListener("change", () => { if (reduceMotion.matches) pause(); });
  seek(selected);

  function attach(rendererMap) {
    radar.attach(rendererMap);
    ready = true;
    void renderRadar();
    if (autoplay && !reduceMotion.matches) start();
  }

  return {attach, setScope};
}

module.exports = {storms, stormRadarFrames, stormReplayMarkup, createStormReplay};
