"use strict";

const chart = id => `<div id="${id}" class="activity-chart" aria-hidden="true"></div>
  <div class="activity-axis"></div>
  ${id === "history-bars" ? '<input type="range" id="history-seek" min="0" aria-label="Recorded plow check">' : ""}
  <div class="activity-legend"><span>Moving</span><span>Stopped</span><span hidden>Speed unknown</span><span hidden>Missing</span></div>`;

const activityCard = `<section id="winter-activity" hidden aria-labelledby="activity-title">
  <p class="activity-kicker" id="activity-date"></p>
  <h2 id="activity-title"></h2>
  <p id="activity-summary"></p>
  <div id="activity-mini">${chart("activity-bars")}</div>
  <button class="refresh-button" data-open-activity aria-haspopup="dialog">Review plow activity</button>
  <a class="refresh-button" href="dec9.html?corridor=I25" id="activity-storm" hidden>Replay Dec 9 radar →</a>
</section>`;

const activityDialog = `<dialog id="winter-history" aria-labelledby="history-title">
  <header>
    <div><p class="activity-kicker" id="history-date"></p><h2 id="history-title">Plow history</h2></div>
    <form method="dialog"><button class="refresh-button" autofocus>Close</button></form>
  </header>
  <p id="history-description" role="status"></p>
  <div id="history-routes" role="group" aria-label="Recorded corridors" hidden></div>
  <section id="history-frames" hidden>
    <div class="history-readout"><strong id="history-total"></strong><span id="history-time"></span></div>
    <p id="history-split"></p>
    ${chart("history-bars")}

    <div class="history-actions">
      <button class="refresh-button" id="history-play">Play</button>
      <button class="refresh-button" id="history-peak">Jump to peak</button>
      <select id="history-run" class="refresh-button" aria-label="Jump to a plow run" hidden></select>
      <span id="history-step"></span>
    </div>
    <div id="history-map" role="region" aria-label="Recorded plow positions" hidden></div>
    <div id="history-road"></div>
    <p class="history-note" id="history-source"></p>
  </section>
  <footer>Storm replays
    <a data-winter-corridor-link href="dec9.html">Dec 9 · Wind &amp; ice</a>
    <a data-winter-corridor-link href="dec5.html">Dec 5 · Closures</a>
  </footer>
</dialog>`;

function createActivity(fixture, historyWindow, {parse, mapData, routes, geometry, renderer, mapStyle, icon, reduceMotion, plowPath}) {
  const $ = id => document.getElementById(id);
  const card = $("winter-activity"), dialog = $("winter-history"), seek = $("history-seek");
  const play = $("history-play");
  const runs = $("history-run");
  const cache = new Map(), labels = {I25: "I-25", I70: "I-70", both: "I-25 & I-70"};
  const format = options => new Intl.DateTimeFormat("en-US", {timeZone: "America/Denver", ...options});
  const clock = format({hour: "numeric", minute: "2-digit", timeZoneName: "short"});
  const date = format({month: "short", day: "numeric", year: "numeric"});
  const checkTime = format({month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short"});
  const tickTime = format({hour: "numeric", minute: "2-digit"});
  const stamp = value => clock.format(new Date(value));
  const dateRange = frames => date.formatRange(new Date(frames[0].completedAt), new Date(frames.at(-1).completedAt));
  const peak = frames => frames.reduce((best, item, i) => (item.count ?? -1) > (frames[best].count ?? -1) ? i : best, 0);
  const total = n => n + (n === 1 ? " plow" : " plows");
  let corridor, selected, activeRequest, quiet;
  let animation = null, elapsed = 0;
  const distances = new WeakMap();

  function draw(id, frames) {
    const bars = $(id), top = frames[peak(frames)].count;
    const axis = bars.nextElementSibling, legend = bars.parentElement.querySelector(".activity-legend");
    const detail = id === "history-bars";
    const ticks = Math.min(detail ? 5 : 2, frames.length);
    bars.parentElement.style.setProperty("--half-bin", 50 / frames.length + "%");
    axis.replaceChildren();
    for (let i = 0; i < ticks; i++) {
      const index = Math.round((frames.length - 1) * i / Math.max(1, ticks - 1));
      const tick = document.createElement("span");
      const at = frames[index].completedAt;
      tick.textContent = !at ? "Gap" : detail ? tickTime.format(new Date(at)) : stamp(at);
      tick.style.left = (index + .5) / frames.length * 100 + "%";
      axis.append(tick);
    }
    legend.children[2].hidden = !frames.some(f => f.count > f.moving + f.stopped);
    legend.children[3].hidden = !frames.some(f => f.count == null);
    bars.replaceChildren(...frames.map(f => {
      const bar = document.createElement("span");
      if (f.count == null) bar.className = "missing";
      else if (!f.count) bar.className = "zero";
      else {
        bar.style.height = f.count / top * 100 + "%";
        bar.style.setProperty("--moving", f.moving / f.count * 100 + "%");
        bar.style.setProperty("--known", (f.moving + f.stopped) / f.count * 100 + "%");
      }
      return bar;
    }));
  }

  function showCard(data) {
    const wind = !data;
    const review = card.querySelector("button");
    review.hidden = wind;
    $("activity-storm").hidden = !wind;
    $("activity-mini").hidden = wind;
    if (wind) {
      $("activity-date").textContent = "Storm archive · Dec 9, 2026";
      $("activity-title").textContent = "High winds on I-25";
      $("activity-summary").textContent = "CDOT reported dry pavement and high winds near the north end of the corridor. See the report alongside that evening’s radar.";
    } else {
      const {frames, corridor: code} = data;
      const high = frames[peak(frames)];
      $("activity-date").textContent = (data === fixture ? "From the archive" : "Last plow activity") + " · " + labels[code];
      $("activity-title").textContent = total(high.count) + " at peak";
      $("activity-summary").textContent = dateRange(frames) + " · " + stamp(high.completedAt);
      draw("activity-bars", frames);
    }
    card.hidden = false;
  }

  const inset = $("history-map");
  let replayMap, replayBounds;
  const pins = new Map(), dots = new Map();
  function fitReplay() {
    const padding = inset.clientWidth < 640 ? {top: 20, right: 22, bottom: 64, left: 22} : 30;
    replayMap.fitBounds(replayBounds, {padding, maxZoom: 11, duration: 0});
  }
  function closeMap() {
    plotPositions([]);
    replayMap?.remove();
    replayMap = null;
    inset.hidden = true;
  }

  function prepareMap(code) {
    if (!renderer) return;
    const codes = code === "both" ? ["I25", "I70"] : [code];
    replayBounds = new renderer.LngLatBounds();
    const features = codes.map(route => {
      mapData.geometryBounds(geometry[route]).forEach(point => replayBounds.extend(point));
      return {type: "Feature", properties: {route}, geometry: geometry[route]};
    });
    const data = {type: "FeatureCollection", features};
    if (!replayMap) {
      inset.hidden = false;
      const style = mapStyle(document.documentElement.dataset.theme);
      style.sources["corridor-route"].data = data;
      try {
        replayMap = new renderer.Map({container: inset, style, interactive: false, refreshExpiredTiles: false});
        replayMap.on("resize", fitReplay);
      } catch {
        // The corridor strips below also work without a second WebGL context.
        inset.replaceChildren();
        inset.hidden = true;
        return;
      }
    } else replayMap.getSource("corridor-route").setData(data);
    replayMap.resize();
    fitReplay();
  }

  function reportLabel(p) {
    const road = labels[p.route] + (p.direction === "Unknown" ? "" : " " + p.direction);
    return road + " · " + (p.speed == null ? "Unknown speed" : Math.round(p.speed) + " mph");
  }

  function plotPositions(reports, trail = []) {
    const shown = new Set(reports.map(p => p.id));
    const earlier = new Set(trail.map(dot => dot.point));
    for (const [key, marker] of pins) {
      if (shown.has(key)) continue;
      marker.remove();
      pins.delete(key);
    }
    for (const [point, marker] of dots) {
      if (earlier.has(point)) continue;
      marker.remove();
      dots.delete(point);
    }
    for (const {point, age} of trail) {
      let dot = dots.get(point);
      if (!dot) {
        const element = document.createElement("div");
        element.className = "recorded-dot";
        element.setAttribute("aria-hidden", "true");
        dot = new renderer.Marker({element}).setLngLat([point.longitude, point.latitude]).addTo(replayMap);
        dots.set(point, dot);
      }
      dot.getElement().style.opacity = String(1 - age * .18);
    }
    for (const p of reports) {
      const position = [p.longitude, p.latitude];
      let pin = pins.get(p.id);
      if (!pin) {
        const element = document.createElement("div");
        element.innerHTML = icon;
        element.setAttribute("role", "img");
        pin = new renderer.Marker({element, subpixelPositioning: true}).setLngLat(position).addTo(replayMap);
        pins.set(p.id, pin);
      } else pin.setLngLat(position);
      const element = pin.getElement();
      element.classList.add("recorded-pin");
      element.classList.toggle("moving", p.speed > 0);
      element.classList.toggle("unknown", p.speed == null);
      element.classList.toggle("stopped", p.speed === 0);
      element.title = reportLabel(p) + " · " + stamp(p.observedAt);
      element.setAttribute("aria-label", element.title);
    }
  }

  function roads({reports, trail}) {
    const road = $("history-road");
    road.replaceChildren();
    if (replayMap) return plotPositions(reports ?? [], trail);
    if (!reports?.length) return;
    for (const code of Object.keys(routes)) {
      const group = reports.filter(p => p.route === code);
      if (!group.length) continue;
      const route = routes[code];
      const strip = document.createElement("div");
      strip.className = "history-strip";
      const ends = code === "I25" ? ["South", "North"] : ["West", "East"];
      const caption = document.createElement("strong");
      caption.textContent = labels[code] + " · " + total(group.length);
      const track = document.createElement("div");
      track.className = "history-track";
      track.setAttribute("aria-label", labels[code] + " approximate positions, " + ends.join(" to "));
      track.setAttribute("role", "img");
      for (const p of group) {
        if (!distances.has(p)) {
          distances.set(p, mapData.nearestRouteDistance(route, [p.longitude, p.latitude]) / route.length);
        }
        const at = distances.get(p);
        const dot = document.createElement("i");
        dot.style.left = (code === "I25" ? 1 - at : at) * 100 + "%";
        dot.className = p.speed == null ? "unknown" : p.speed ? "moving" : "stopped";
        dot.title = (p.direction === "Unknown" ? "" : p.direction + " · ") +
          (p.speed == null ? "Unknown speed" : Math.round(p.speed) + " mph") + " · " + stamp(p.observedAt);
        track.append(dot);
      }
      strip.append(caption, ends[0], track, ends[1]);
      road.append(strip);
    }
  }

  function move(index) {
    elapsed = 0;
    const {frames} = selected;
    seek.value = index;
    const f = frames[index];
    const when = f.completedAt ? checkTime.format(new Date(f.completedAt)) :
      checkTime.formatRange(new Date(f.after), new Date(f.before));
    const count = f.count == null ? "Missing check" : total(f.count) + " reported";
    $("history-time").textContent = when;
    $("history-total").textContent = count;
    $("history-step").textContent = (index + 1) + " / " + frames.length;
    seek.setAttribute("aria-valuetext", when + ", " + count);
    const unknown = f.count - f.moving - f.stopped;
    $("history-split").textContent = f.count == null ? "No complete reading for this interval." :
      f.moving + " moving · " + f.stopped + " stopped" + (unknown ? " · " + unknown + " unknown" : "");
    if (f.reports?.length === 1) $("history-split").append(" · " + reportLabel(f.reports[0]));
    $("history-bars").querySelector(".current")?.classList.remove("current");
    $("history-bars").children[index].classList.add("current");
    roads(f);
  }

  function pathsToNextCheck() {
    const next = selected.frames[seek.valueAsNumber + 1];
    if (!replayMap || reduceMotion.matches || !next?.trail?.length) return [];
    const destinations = new Map(next.reports.map(p => [p.id, p]));
    const paths = [];
    for (const {point, age} of next.trail) {
      if (age !== 0) continue;
      const pin = pins.get(point.id);
      const path = plowPath(point, destinations.get(point.id));
      if (pin && path) paths.push({pin, path});
    }
    return paths;
  }

  function pause() {
    cancelAnimationFrame(animation);
    animation = null;
    play.textContent = "Play";
  }
  seek.addEventListener("input", () => { pause(); move(seek.valueAsNumber); });
  runs.addEventListener("change", () => {
    if (!runs.value) return;
    pause();
    move(Number(runs.value));
    runs.selectedIndex = 0;
  });
  $("history-bars").addEventListener("click", event => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    pause();
    move(Math.min(selected.frames.length - 1, Math.floor(progress * selected.frames.length)));
  });
  $("history-peak").addEventListener("click", () => { pause(); move(peak(selected.frames)); });
  dialog.addEventListener("close", () => { pause(); closeMap(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  reduceMotion.addEventListener("change", () => {
    if (!reduceMotion.matches || !dialog.open || !selected) return;
    pause();
    move(seek.valueAsNumber);
  });
  play.addEventListener("click", () => {
    if (animation !== null) return pause();
    if (seek.value === seek.max) move(0);
    play.textContent = "Pause";
    let paths = pathsToNextCheck();
    let start = performance.now() - elapsed;
    function tick(now) {
      if (!dialog.open || document.hidden) return pause();
      // The first frame's timestamp can precede the click that resumed it.
      elapsed = Math.max(elapsed, now - start);
      const duration = paths.length ? 1000 : 750;
      if (elapsed >= duration) {
        move(seek.valueAsNumber + 1);
        if (seek.value === seek.max) return pause();
        paths = pathsToNextCheck();
        start = now;
      } else {
        for (const {pin, path} of paths) {
          pin.setLngLat(mapData.pointAtRouteDistance(path, path.length * elapsed / duration));
        }
      }
      animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
  });

  function describe(data, index = 0) {
    pause();
    selected = data;
    $("history-frames").hidden = !data;
    if (!data) {
      $("history-date").textContent = "I-25 · Plow history";
      $("history-title").textContent = "I-25 plow history unavailable";
      $("history-description").textContent = "Try the Dec 9 replay for high winds on I-25.";
      return;
    }
    const {frames, corridor: code} = data;
    const high = frames[peak(frames)];
    $("history-date").textContent = (data === fixture ? "From the archive" : "Last plow activity") + " · " + dateRange(frames);
    $("history-title").textContent = labels[code] + " plow activity";
    const checks = frames.filter(f => f.count != null).length;
    $("history-description").textContent = "Peak: " + total(high.count) + " at " + stamp(high.completedAt) +
      ". " + checks + (checks === 1 ? " recorded check." : " recorded checks.");
    if (corridor === "both" && code !== "both" && $("history-routes").hidden) {
      $("history-description").textContent += data === fixture ? " Only I-70 was recorded." :
        " Only " + labels[code] + " has recorded plow positions in this window.";
    }
    draw("history-bars", frames);
    runs.hidden = !data.runs?.length;
    runs.replaceChildren(new Option("Jump to run", ""));
    for (const {start, points} of data.runs ?? []) {
      const p = points[0];
      const range = tickTime.formatRange(new Date(frames[start].completedAt),
        new Date(frames[start + points.length - 1].completedAt));
      runs.add(new Option(labels[p.route] + " " + p.direction + " · " + range, String(start)));
    }
    seek.max = frames.length - 1;
    play.disabled = seek.disabled = frames.length === 1;
    if (data !== fixture) prepareMap(code);
    const key = replayMap ? "Movement between checks is estimated along the road. Dots mark earlier reports." :
      "Each step shows a CDOT check or a gap.";
    $("history-source").textContent = data === fixture
      ? "CDOT fleet counts at each check. This recording didn’t save individual positions."
      : key + " Plow locations are approximate and don’t confirm a lane was cleared.";
    move(index);
  }

  function recordings(payload, code) {
    if (code !== "both") return historyWindow(payload, code, parse);
    const combined = historyWindow(payload, code, parse);
    if (payload?.status !== "AVAILABLE" || !Array.isArray(payload.frames) || payload.frames.length > 96) return null;
    const streams = [];
    for (const route of ["I25", "I70"]) {
      const window = historyWindow(payload, route, raw => {
        const snapshot = parse(raw);
        return {...snapshot, reports: snapshot.reports.filter(p => p.route === route)};
      });
      if (window) streams.push(window);
    }
    if (streams.length < 2) return streams[0];
    const options = combined ? [combined, ...streams] : streams;
    return {...options[0], options};
  }

  function showDialog(data) {
    const choices = $("history-routes");
    choices.replaceChildren();
    choices.hidden = !data?.options;
    for (const stream of data?.options ?? []) {
      const button = document.createElement("button");
      button.className = "refresh-button";
      button.textContent = stream.corridor === "both" ? "Both corridors" : labels[stream.corridor];
      button.setAttribute("aria-pressed", String(stream.corridor === data.corridor));
      button.addEventListener("click", () => {
        for (const item of choices.children) item.setAttribute("aria-pressed", String(item === button));
        describe(stream, seek.valueAsNumber);
      });
      choices.append(button);
    }
    describe(data);
  }

  function load(code) {
    const saved = cache.get(code);
    if (saved?.expires > Date.now()) return saved.read;
    const read = fetch("/dashboard-experimental-api/winter-watch/history?corridor=" + code, {
      signal: AbortSignal.timeout(8000), cache: "no-store"
    }).then(async response => response.ok ? recordings(await response.json(), code) : null)
      .catch(() => null).then(window => window ?? (code === "I25" ? null : fixture));
    cache.set(code, {expires: Date.now() + 300_000, read});
    return read;
  }

  for (const button of document.querySelectorAll("[data-open-activity]")) {
    button.addEventListener("click", async () => {
      const code = corridor;
      $("history-frames").hidden = true;
      $("history-routes").hidden = true;
      $("history-title").textContent = "Plow history";
      $("history-date").textContent = labels[code];
      $("history-description").textContent = "Checking recorded activity…";
      dialog.showModal();
      const data = await load(code);
      if (dialog.open && code === corridor) showDialog(data);
    });
    button.disabled = false;
  }

  return function update(code, state) {
    if (corridor !== code) {
      dialog.close();
      card.hidden = true;
      corridor = code;
    }
    quiet = state === "empty";
    if (!quiet) {
      activeRequest = undefined;
      card.hidden = true;
      return;
    }
    const read = load(code);
    if (read === activeRequest) return;
    activeRequest = read;
    read.then(data => { if (activeRequest === read && quiet) showCard(data); });
  };
}

module.exports = {activityCard, activityDialog, createActivity};
