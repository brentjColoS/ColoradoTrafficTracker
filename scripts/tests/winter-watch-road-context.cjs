"use strict";

const corridors = ["I25", "I70"];
const apiBase = "/dashboard-experimental-api/traffic";
const incidentLimit = 1000;
// The dashboard sample supplies the timestamp of the CDOT check. Road details come from active event records.
const roadPaths = Object.fromEntries(corridors.map(code => [code, {
  latest: `${apiBase}/latest?corridor=${code}&preferUsable=true`,
  incidents: `${apiBase}/map/incidents/recent?corridor=${code}&windowMinutes=180&limit=${incidentLimit}`
}]));

function createRoadContext(paths, limit, { observationTime, types, fetch, onConditions }) {
  const $ = id => document.getElementById(id);
  const targets = Object.keys(paths).map(code => ({
    code,
    summary: document.querySelector(`#winter-summary [data-corridor="${code}"]`),
    reports: document.querySelector(`[data-road-corridor="${code}"]`)
  }));
  const winterTypes = new Set(["Snow", "Ice", "Avalanche", "Wind", "Fog"]);
  const maxAge = 60 * 60_000;
  const refreshInterval = 120_000;
  let lastAttempt = -Infinity;
  let pending = null;

  function setText(root, attribute, text) {
    root.querySelector(`[${attribute}]`).textContent = text;
  }

  async function read(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("Stored road data unavailable");
    return response.json();
  }

  function currentTime(value, now) {
    const time = Date.parse(value);
    return Number.isFinite(time) && time <= now && now - time < maxAge;
  }

  function activeReport(properties, code, now) {
    return properties?.corridor === code && properties.incidentProvider === "cdot"
      && properties.eventActive === true && properties.corridorActive === true
      && properties.active !== false && (!properties.normalizedStatus || properties.normalizedStatus === "active")
      && properties.isOffCorridor !== true
      && !(Date.parse(properties.sourceStartedAt) > now)
      && !(Date.parse(properties.sourceEndedAt) <= now)
      && !/\b(?:lifted|rescinded|cancell?ed|cleared|reopened)\b/i.test(properties.sourceType || "")
      && !/\b(?:lifted|rescinded|cancell?ed|cleared|reopened)\b/i.test(properties.incidentTypeLabel || "");
  }

  function vehicleHazard(report, type) {
    const source = [report.sourceType, report.incidentTypeLabel].filter(Boolean).join(" ");
    const lossOfControl = /\b(?:spin|spun)[ -]?out\b/i.test(source) ? "Spin-out" :
      /\b(?:slide|slid)[ -]?out\b/i.test(source) ? "Slide-out" :
      /\bjack[ -]?knif(?:e|ed)\b/i.test(source) ? "Jackknife" : null;
    if (!lossOfControl && type !== "Crash" && type !== "Disabled Vehicle") return null;
    // CDOT's additionalImpacts field, not a generic reference to trucks or chains in a note.
    const commercial = String(report.incidentImpactLabel || "").split(" · ")
      .some(impact => /^(?:commercial vehicle|cmv) involved$/i.test(impact)) ||
      /^(?:cmv|commercial vehicle|semi(?:[ -]truck)?|tractor[ -]trailer) (?:crash|collision|rollover|spin[ -]?out|slide[ -]?out)\b/i.test(source);
    const tone = lossOfControl ? "slide" : type === "Crash" ? "crash" : "disabled";
    const label = lossOfControl ?? types.label(report, type);
    return {tone, commercial, label: commercial && !/\bcommercial vehicle\b/i.test(label)
      ? label + " · Commercial vehicle involved" : label};
  }

  function relevantReports(features, code, now) {
    const unique = new Map();
    const outdated = new Set();
    for (const feature of features) {
      const report = feature?.properties;
      if (!activeReport(report, code, now)) continue;
      const type = types.classify(report);
      const closure = types.closureLabel(report.closedDirections);
      const restriction = !closure && types.chainLaw(report);
      const vehicle = !restriction && vehicleHazard(report, type);
      if (!closure && !restriction && !vehicle && !winterTypes.has(type)) continue;
      const priority = closure ? 0 : restriction ? 1 : vehicle ? 3 : 2;
      const key = report.referenceKey || feature.id;
      if (!key || !currentTime(report.lastMatchedAt, now)) {
        outdated.add(key);
        continue;
      }
      const observed = Date.parse(report.lastMatchedAt);
      const previous = unique.get(key);
      if (previous && previous.observed >= observed) continue;
      const closed = closure && (Array.isArray(report.closedDirections) ? report.closedDirections : JSON.parse(report.closedDirections));
      const confirmed = closed ? (code === "I70" ? ["E", "W"] : ["N", "S"]).filter(value => closed.includes(value)) : [];
      const direction = closure ? (confirmed.length === 2 ? "BOTH" : confirmed[0]) : report.travelDirection;
      const tone = closure ? "closure" : restriction ? "restriction" : vehicle ? vehicle.tone : type.toLowerCase();
      const kind = closure || restriction ? "restriction" : vehicle ? "vehicle" :
        type === "Avalanche" ? "hazard" : type === "Wind" || type === "Fog" ? "weather" : "surface";
      const symbol = closure ? "Closure" : restriction ? "Snow" : vehicle?.tone === "slide" ? "Traffic" : type;
      const expiresAt = Math.min(observed + maxAge, Date.parse(report.sourceEndedAt) || Infinity);
      unique.set(key, { key, priority, type: symbol, observed, expiresAt,
        group: restriction ? "restriction" : "weather",
        condition: {direction, kind, tone, commercial: vehicle?.commercial, source: "CDOT incident report",
          start: report.sourceStartMarker, end: report.sourceEndMarker, marker: report.closestMileMarker,
          at: new Date(observed).toISOString()},
        requirement: restriction?.rowLabel,
        label: [vehicle?.label ?? types.label(report, type), closure].filter(Boolean).join(" · "),
        location: report.referenceLabel || report.locationLabel,
        detail: report.incidentDescription || report.incidentNote });
    }
    const reports = [...unique.values()].sort((a, b) => a.priority - b.priority || b.observed - a.observed);
    return {reports, delayed: [...outdated].some(key => !unique.has(key))};
  }

  const impacts = [
    ["Closures", "Closure", r => r.condition.tone === "closure"],
    ["Traction & chains", "Snow", r => r.group === "restriction"],
    ["Road & weather", "Wind", r => ["surface", "weather", "hazard"].includes(r.condition.kind)],
    ["Vehicle incidents", "Crash", r => r.condition.kind === "vehicle"]
  ];

  function breakdown(target, reports, reportCount) {
    const summary = target.reports.querySelector(".road-breakdown");
    summary.hidden = false;
    summary.replaceChildren(...impacts.map(([label, symbol, match]) => {
      const row = document.createElement("div");
      const title = document.createElement("dt");
      const count = document.createElement("dd");
      const n = reports.filter(match).length;
      row.classList.toggle("has-reports", n > 0);
      title.append(types.svg(document, symbol), label);
      count.textContent = reportCount(n);
      row.append(title, count);
      return row;
    }));
  }

  function reportRow(report) {
    const row = document.createElement("li");
    row.dataset.roadGroup = report.group;
    const content = document.createElement(report.detail ? "details" : "div");
    content.dataset.reportKey = report.key;
    const heading = document.createElement(report.detail ? "summary" : "span");
    heading.className = "winter-road-report-title";
    const leading = document.createElement("span");
    leading.className = "winter-road-report-name";
    leading.append(types.svg(document, report.type));
    const label = document.createElement("strong");
    label.textContent = report.label;
    leading.append(label);
    if (report.requirement) {
      const badge = document.createElement("span");
      badge.className = "winter-road-requirement";
      badge.textContent = report.requirement;
      leading.append(badge);
    }
    heading.append(leading);
    const {direction, start, end, marker} = report.condition;
    const headingText = {E: "Eastbound", W: "Westbound", N: "Northbound", S: "Southbound", BOTH: "Both directions"}[direction];
    const mm = Number.isFinite(start) ? start : marker;
    const mile = Number.isFinite(mm) ? "MM " + mm.toFixed(1) +
      (Number.isFinite(end) && end !== mm ? "–" + end.toFixed(1) : "") : null;
    const details = [headingText, mile, report.location].filter(Boolean);
    if (details.length) {
      const location = document.createElement("small");
      location.textContent = details.join(" · ");
      heading.append(location);
    }
    content.append(heading);
    if (report.observed) {
      const time = document.createElement("time");
      const date = new Date(report.observed);
      time.className = "winter-road-observed";
      time.dateTime = date.toISOString();
      time.textContent = "Seen in CDOT feed " + observationTime.format(date);
      heading.append(time);
    }
    if (report.detail) {
      const description = document.createElement("p");
      description.textContent = report.detail;
      content.append(description);
    }
    row.append(content);
    return row;
  }

  function setScope(code) {
    for (const target of targets) {
      target.reports.hidden = code !== "both" && target.code !== code;
    }
    $("winter-road-reports").dataset.scope = code;
  }

  function render(target, latest, incidents) {
    const now = Date.now();
    const features = incidents?.type === "FeatureCollection" && Array.isArray(incidents.features) ? incidents.features : null;
    const checkedAt = latest?.incidentProvider === "cdot" ? latest.incidentFetchedAt : null;
    const freshIncidents = features && currentTime(checkedAt, now);
    const {reports, delayed} = freshIncidents ? relevantReports(features, target.code, now) : {reports: []};
    const truncated = features?.length >= limit;
    const partial = truncated || delayed;
    clearTimeout(target.expiry);
    const expiresAt = Math.min(Date.parse(checkedAt) + maxAge, ...reports.map(report => report.expiresAt));
    if (freshIncidents) target.expiry = setTimeout(() => render(target, latest, incidents), expiresAt - now);
    onConditions(target.code, freshIncidents && !truncated
      ? reports.map(report => ({...report.condition, label: report.label, requirement: report.requirement})) : [],
      expiresAt);
    const reportCount = count => !freshIncidents || (!count && partial) ? "—" : count + (partial ? "+" : "");
    for (const group of ["weather", "restriction"]) {
      setText(target.summary, "data-route-" + group, reportCount(reports.filter(report => report.group === group).length));
    }
    setText(target.summary, "data-route-road-note", !features ? "Winter road reports unavailable" :
      !freshIncidents ? "Winter road data check overdue or unknown" : partial ? "Partial CDOT road reports" : "");

    breakdown(target, reports, reportCount);
    const state = !features ? "unavailable" : !freshIncidents ? "overdue" : partial ? "partial" : reports.length ? "current" : "quiet";
    target.reports.dataset.state = state;
    setText(target.reports, "data-road-state", {
      unavailable: "Unavailable", overdue: "Check overdue", partial: "Partial results", current: "Active reports", quiet: "No active reports"
    }[state]);
    setText(target.reports, "data-road-checked", Number.isFinite(Date.parse(checkedAt))
      ? "CDOT checked " + observationTime.format(new Date(checkedAt)) : "CDOT check time unavailable");
    const message = target.reports.querySelector("[data-road-message]");
    message.hidden = false;
    if (!features) message.textContent = "Road reports unavailable. Select Sync now to retry.";
    else if (!freshIncidents) message.textContent = "The last CDOT check is overdue or unknown. Select Sync now to retry.";
    else if (truncated) message.textContent = "The CDOT response reached the report limit. Additional reports may be available.";
    else if (delayed) message.textContent = "Some reports are too old to show. Select Sync now to check again.";
    else message.hidden = true;

    const list = target.reports.querySelector("[data-road-list]");
    const more = target.reports.querySelector("[data-road-more]");
    const open = new Set([...target.reports.querySelectorAll("details[data-report-key][open]")].map(item => item.dataset.reportKey));
    const focusedKey = target.reports.contains(document.activeElement)
      ? document.activeElement.closest("[data-report-key]")?.dataset.reportKey : null;
    let nextFocus;
    const rows = reports.map(report => {
      const row = reportRow(report);
      if (open.has(report.key)) row.querySelector("details")?.setAttribute("open", "");
      if (report.key === focusedKey) nextFocus = row.querySelector("summary");
      return row;
    });
    const visibleCount = 5;
    list.replaceChildren(...rows.slice(0, visibleCount));
    more.hidden = rows.length <= visibleCount;
    more.querySelector("summary").textContent = "Additional reports (" + Math.max(0, rows.length - visibleCount) + ")";
    more.querySelector("ul").replaceChildren(...rows.slice(visibleCount));
    if (nextFocus && more.contains(nextFocus)) more.open = true;
    nextFocus?.focus({ preventScroll: true });
  }

  async function refresh(force = false) {
    if (document.hidden || pending || (!force && performance.now() - lastAttempt < refreshInterval)) return;
    lastAttempt = performance.now();
    pending = Promise.all(targets.map(async target => {
      const source = paths[target.code];
      const [latest, incidents] = await Promise.allSettled([read(source.latest), read(source.incidents)]);
      render(target, latest.value?.corridor === target.code ? latest.value : null, incidents.value);
    }));
    try {
      await pending;
    } finally {
      pending = null;
    }
  }

  return { setScope, refresh };
}

module.exports = { createRoadContext, incidentLimit, roadPaths };
