"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");

const truckSvg = readFileSync(path.join(__dirname, "winter-watch-snowplow.svg"), "utf8").trim();

const plowScene = `<span class="winter-entry-scene" id="winter-entry-scene" aria-hidden="true">
  <span class="winter-entry-landscape">
    <span class="winter-entry-town">
      <span class="winter-entry-neighborhood winter-entry-neighborhood--homes">
        <span class="winter-entry-grove"></span>
        <span class="winter-entry-building winter-entry-lodge"></span>
        <span class="winter-entry-building winter-entry-house winter-entry-house--red"></span>
        <span class="winter-entry-fence winter-entry-street-detail"></span>
        <span class="winter-entry-building winter-entry-house"></span>
        <span class="winter-entry-grove winter-entry-street-detail"></span>
      </span>
      <span class="winter-entry-neighborhood winter-entry-neighborhood--main">
        <span class="winter-entry-building winter-entry-bakery winter-entry-street-detail"></span>
        <span class="winter-entry-lamppost winter-entry-street-detail"></span>
        <span class="winter-entry-building winter-entry-shop"></span>
        <span class="winter-entry-building winter-entry-clocktower"></span>
        <span class="winter-entry-lamppost"></span>
        <span class="winter-entry-building winter-entry-house"></span>
        <span class="winter-entry-building winter-entry-shop winter-entry-shop--green winter-entry-street-detail"></span>
      </span>
      <span class="winter-entry-crossing">
        <span class="winter-entry-bridge"></span>
      </span>
      <span class="winter-entry-neighborhood winter-entry-neighborhood--depot">
        <span class="winter-entry-building winter-entry-bakery winter-entry-bakery--blue"></span>
        <span class="winter-entry-building winter-entry-depot"></span>
        <span class="winter-entry-lamppost"></span>
        <span class="winter-entry-building winter-entry-garage"></span>
        <span class="winter-entry-building winter-entry-house winter-entry-house--red winter-entry-street-detail"></span>
        <span class="winter-entry-grove"></span>
      </span>
    </span>
    <span class="winter-entry-prop winter-entry-snowman" style="--at:24%">
      <span class="winter-entry-snowman-head"></span>
      <span class="winter-entry-scarf"></span>
      <span class="winter-entry-arm"></span>
    </span>
    <span class="winter-entry-bank"></span>
    <span class="winter-entry-truck-path">
      <span class="winter-entry-truck">
        ${truckSvg}
        <span class="winter-entry-spray"></span>
      </span>
    </span>
  </span>
</span>`;

const highwayLanes = [
  {
    depth: "far", duration: "17s",
    cars: [
      { delay: "-5s", parking: "65%", color: "#aacacb", length: "23px" },
      { delay: "-12s", parking: "30%", color: "#c2a0ce", length: "20px" }
    ]
  },
  {
    depth: "near", duration: "14s",
    cars: [
      { delay: "-2s", parking: "19%", color: "#d3b158", length: "22px" },
      { delay: "-6s", parking: "44%", color: "#4e9ba7", length: "21px" },
      { delay: "-11s", parking: "76%", color: "#c67471", length: "25px" }
    ]
  }
];

const highwayScene = `<span class="winter-highway-scene" aria-hidden="true">
  <span class="winter-highway-road"></span>
  <span class="winter-highway-region winter-highway-region--mountains" data-highway="I70">
    <span class="winter-highway-ridge"></span>
    <span class="winter-highway-foothill"></span>
    <span class="winter-highway-pines"></span>
    <span class="winter-highway-tunnel" data-landmark="Eisenhower–Johnson Memorial Tunnel">
      <span class="winter-highway-tunnel-portal">
        <span class="winter-highway-tunnel-vents"></span>
        <span class="winter-highway-tunnel-bore" data-bore="far"></span>
        <span class="winter-highway-tunnel-bore" data-bore="near"></span>
      </span>
    </span>
    <span class="winter-highway-loop" data-landmark="Georgetown Loop Railroad"><i></i></span>
    <span class="winter-highway-sign">I-70</span>
  </span>
  <span class="winter-highway-region winter-highway-region--front-range" data-highway="I25">
    <span class="winter-highway-range"></span>
    <span class="winter-highway-prairie"></span>
    <span class="winter-highway-skyline" data-landmark="Downtown Denver">
      <i></i><i></i><i class="winter-highway-cash-register"></i><i></i><i></i><i></i>
    </span>
    <span class="winter-highway-stadium" data-landmark="Empower Field at Mile High"><i></i></span>
    <span class="winter-highway-campus">
      <span class="winter-highway-aggie-a" data-landmark="Colorado State University Aggie A">A</span>
      <span class="winter-highway-moby-arena" data-landmark="Moby Arena">
        <svg class="winter-highway-ram-mark" viewBox="0 0 24 10" focusable="false">
          <rect width="24" height="10" rx="2" fill="#173e33"/>
          <text x="12" y="8" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="9" fill="#fffdf2">CSU</text>
        </svg>
      </span>
    </span>
    <span class="winter-highway-sign">I-25</span>
  </span>
  ${highwayLanes.map(({ depth, duration, cars }) => `<span class="winter-highway-lane" data-depth="${depth}" style="--duration:${duration}">
    ${cars.map(({ delay, parking, color, length }) => `
      <span class="winter-highway-car-track" style="--delay:${delay};--parking:${parking}">
        <span class="winter-highway-car" style="--body:${color};--length:${length}"></span>
      </span>`).join("")}
  </span>`).join("")}
</span>`;

module.exports = { plowScene, highwayScene };
