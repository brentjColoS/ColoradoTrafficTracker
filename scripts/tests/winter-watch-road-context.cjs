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
  const winterTypes = new Set(["Snow", "Ice", "Avalanche"]);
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
    return Number.isFinite(time) && time <= now && now - time <= maxAge;
  }

  function activeReport(properties, code, now) {
    return properties?.corridor === code && properties.incidentProvider === "cdot"
      && properties.eventActive === true && properties.corridorActive === true
      && properties.isOffCorridor !== true
      && !(Date.parse(properties.sourceStartedAt) > now)
      && !(Date.parse(properties.sourceEndedAt) <= now)
      && !/\b(?:lifted|rescinded|cancelled)\b/i.test(properties.sourceType || "")
      && !/\b(?:lifted|rescinded|cancelled)\b/i.test(properties.incidentTypeLabel || "");
  }

  function relevantReports(features, code, now) {
    const unique = new Map();
    for (const feature of features) {
      const report = feature?.properties;
      if (!activeReport(report, code, now)) continue;
      const type = types.classify(report);
      const restriction = types.chainLaw(report);
      const closure = types.closureLabel(report.closedDirections);
      if (!closure && !restriction && !winterTypes.has(type)) continue;
      const priority = closure ? 0 : restriction ? 1 : 2;
      const key = report.referenceKey || feature.id;
      if (!key) continue;
      const matched = Date.parse(report.lastMatchedAt);
      const observed = Number.isFinite(matched) && matched <= now ? matched : 0;
      const previous = unique.get(key);
      if (previous && previous.observed >= observed) continue;
      const closed = closure && (Array.isArray(report.closedDirections) ? report.closedDirections : JSON.parse(report.closedDirections));
      const confirmed = closed ? (code === "I70" ? ["E", "W"] : ["N", "S"]).filter(value => closed.includes(value)) : [];
      const direction = closure ? (confirmed.length === 2 ? "BOTH" : confirmed[0]) : report.travelDirection;
      const tone = closure ? "closure" : restriction ? "restriction" : type.toLowerCase();
      unique.set(key, { key, priority, type: closure ? "Closure" : restriction ? "Snow" : type, observed,
        group: restriction ? "restriction" : "weather",
        condition: {direction, kind: closure || restriction ? "restriction" : type === "Avalanche" ? "hazard" : "surface",
          tone, source: "CDOT incident report",
          start: report.sourceStartMarker, end: report.sourceEndMarker, marker: report.closestMileMarker,
          at: observed ? new Date(observed).toISOString() : null},
        requirement: restriction?.rowLabel,
        label: [types.label(report, type), closure].filter(Boolean).join(" · "),
        location: report.referenceLabel || report.locationLabel,
        detail: report.incidentDescription || report.incidentNote });
    }
    return [...unique.values()].sort((a, b) => a.priority - b.priority || b.observed - a.observed);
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
    if (report.location) {
      const location = document.createElement("small");
      location.textContent = report.location;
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
    const reports = features ? relevantReports(features, target.code, now) : [];
    const checkedAt = latest?.incidentProvider === "cdot" ? latest.incidentFetchedAt : null;
    const freshIncidents = features && currentTime(checkedAt, now);
    const partial = features?.length >= limit;
    onConditions(target.code, freshIncidents && !partial
      ? reports.map(report => ({...report.condition, label: report.label, requirement: report.requirement})) : [],
      Date.parse(checkedAt) + maxAge);
    const reportCount = (count) => freshIncidents ? count + (partial ? "+" : "") : "—";
    for (const group of ["weather", "restriction"]) {
      setText(target.summary, "data-route-" + group, reportCount(reports.filter(report => report.group === group).length));
    }
    setText(target.summary, "data-route-road-note", !features ? "Winter road reports unavailable" :
      !freshIncidents ? "Winter road data check overdue or unknown" : partial ? "Partial CDOT road reports" : "");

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
    else if (partial) message.textContent = "The CDOT response reached the report limit. Additional reports may be available.";
    else if (!reports.length) message.textContent = "No active snow, ice, avalanche, or traction reports in the latest CDOT check.";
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
