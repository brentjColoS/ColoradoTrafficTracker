"use strict";

const chart = id => `<div id="${id}" class="activity-chart" aria-hidden="true"></div>
  <div class="activity-axis"><span></span><span></span></div>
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
  <section id="history-frames" hidden>
    <div class="history-readout"><strong id="history-total"></strong><span id="history-time"></span></div>
    <p id="history-split"></p>
    ${chart("history-bars")}
    <input type="range" id="history-seek" min="0" aria-label="Recorded plow check">
    <div class="history-actions">
      <button class="refresh-button" id="history-play">Play</button>
      <button class="refresh-button" id="history-peak">Jump to peak</button>
      <span id="history-step"></span>
    </div>
    <div id="history-road"></div>
    <p class="history-note" id="history-source"></p>
  </section>
  <footer>Storm replays
    <a data-winter-corridor-link href="dec9.html">Dec 9 · Wind &amp; ice</a>
    <a data-winter-corridor-link href="dec5.html">Dec 5 · Closures</a>
  </footer>
</dialog>`;

function createActivity(fixture, historyWindow, {parse, mapData, routes}) {
  const $ = id => document.getElementById(id);
  const card = $("winter-activity"), dialog = $("winter-history"), seek = $("history-seek");
  const play = $("history-play");
  const cache = new Map(), labels = {I25: "I-25", I70: "I-70", both: "I-25 & I-70"};
  const format = options => new Intl.DateTimeFormat("en-US", {timeZone: "America/Denver", ...options});
  const clock = format({hour: "numeric", minute: "2-digit", timeZoneName: "short"});
  const date = format({month: "short", day: "numeric", year: "numeric"});
  const checkTime = format({month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short"});
  const stamp = value => clock.format(new Date(value));
  const dateRange = frames => date.formatRange(new Date(frames[0].completedAt), new Date(frames.at(-1).completedAt));
  const peak = frames => frames.reduce((best, item, i) => (item.count ?? -1) > (frames[best].count ?? -1) ? i : best, 0);
  const total = n => n + (n === 1 ? " plow" : " plows");
  let corridor, selected, timer, activeRequest, quiet;
  const distances = new WeakMap();

  function draw(id, frames) {
    const bars = $(id), top = frames[peak(frames)].count;
    const axis = bars.nextElementSibling, legend = axis.nextElementSibling;
    axis.firstElementChild.textContent = stamp(frames[0].completedAt);
    axis.lastElementChild.textContent = stamp(frames.at(-1).completedAt);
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

  // Reuse the live corridor geometry without creating another WebGL map.
  function roads(reports) {
    const road = $("history-road");
    road.replaceChildren();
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
    $("history-bars").querySelector(".current")?.classList.remove("current");
    $("history-bars").children[index].classList.add("current");
    roads(f.reports);
  }

  function pause() {
    clearInterval(timer);
    timer = null;
    play.textContent = "Play";
  }
  seek.addEventListener("input", () => { pause(); move(seek.valueAsNumber); });
  $("history-bars").addEventListener("click", event => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    pause();
    move(Math.min(selected.frames.length - 1, Math.floor(progress * selected.frames.length)));
  });
  $("history-peak").addEventListener("click", () => { pause(); move(peak(selected.frames)); });
  dialog.addEventListener("close", pause);
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  play.addEventListener("click", () => {
    if (timer) return pause();
    if (seek.value === seek.max) move(0);
    play.textContent = "Pause";
    timer = setInterval(() => {
      if (dialog.open && !document.hidden && seek.value !== seek.max) move(seek.valueAsNumber + 1);
      if (!dialog.open || document.hidden || seek.value === seek.max) pause();
    }, 750);
  });

  function describe(data) {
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
    $("history-source").textContent = data === fixture
      ? "CDOT fleet counts at each check. This recording didn’t save individual positions."
      : "Each step shows a CDOT check or a gap. Positions are approximate. A plow report doesn’t confirm that a lane was cleared.";
    draw("history-bars", frames);
    seek.max = frames.length - 1;
    play.disabled = seek.disabled = frames.length === 1;
    move(0);
  }

  function load(code) {
    const saved = cache.get(code);
    if (saved?.expires > Date.now()) return saved.read;
    const read = fetch("/dashboard-experimental-api/winter-watch/history?corridor=" + code, {
      signal: AbortSignal.timeout(8000), cache: "no-store"
    }).then(async response => response.ok ? historyWindow(await response.json(), code, parse) : null)
      .catch(() => null).then(window => window ?? (code === "I25" ? null : fixture));
    cache.set(code, {expires: Date.now() + 300_000, read});
    return read;
  }

  for (const button of document.querySelectorAll("[data-open-activity]")) {
    button.addEventListener("click", async () => {
      const code = corridor;
      $("history-frames").hidden = true;
      $("history-title").textContent = "Plow history";
      $("history-date").textContent = labels[code];
      $("history-description").textContent = "Checking recorded activity…";
      dialog.showModal();
      const data = await load(code);
      if (dialog.open && code === corridor) describe(data);
    });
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
