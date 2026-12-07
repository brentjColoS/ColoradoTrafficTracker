"use strict";

// Isolated, fixture-only visual exploration. Never connects to a provider or
// application API. The only network assets are the existing public USGS tiles.
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const staticRoot = "api-service/src/main/resources/static/dashboard/";
const routesRoot = "routes-service/src/main/resources/routes/";
const renderer = "vendor/maplibre-gl/6.10.0/";
const assets = new Map([
  ["/routes/I25", [routesRoot + "i25.geojson", "application/geo+json"]],
  ["/routes/I70", [routesRoot + "i70.geojson", "application/geo+json"]],
  ...["interstate-25.svg", "interstate-70.svg"].map(name =>
    ["/assets/" + name, [staticRoot + name, "image/svg+xml"]]),
  ...["road-sign-i25.png", "road-sign-i70.png"].map(name =>
    ["/assets/" + name, [staticRoot + name, "image/png"]]),
  ...["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs", "maplibre-gl.css"].map(name =>
    ["/maplibre/" + name, [staticRoot + renderer + name, name.endsWith(".css") ? "text/css" : "text/javascript"]])
]);

const page = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Winter Watch · Fixture preview</title>
<link rel="stylesheet" href="/maplibre/maplibre-gl.css">
<style>
:root{color-scheme:dark;--bg:#080e0a;--panel:#111814;--muted-panel:#17201a;--ink:#f4f1e4;--muted:#aebbb1;--line:#d3c1c32e;--gold:#e0ad35;--rose:#d9959e;--ice:#8ecce5;--green:#83c99a;--focus:#d5a021;--header:linear-gradient(105deg,#04270f,#061b0d);--mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,monospace}
:root[data-theme=light]{color-scheme:light;--bg:#fffded;--panel:#fffef7;--muted-panel:#faf5e9;--ink:#0b2413;--muted:#526056;--line:#7642483d;--gold:#ba8500;--rose:#764248;--ice:#277098;--green:#0f5a34;--focus:#764248;--header:linear-gradient(105deg,#003c00,#002500)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.4 Archivo,system-ui,-apple-system,sans-serif}
button,select{font:inherit;color:inherit}button{border:1px solid var(--line);background:var(--panel);cursor:pointer;padding:8px 12px;border-radius:7px;font-weight:650}button:focus-visible,select:focus-visible{outline:3px solid var(--focus);outline-offset:3px}button[aria-pressed=true]{background:var(--muted-panel);box-shadow:inset 0 0 0 1px var(--gold);color:var(--ink)}
.header{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:24px;padding:0 24px;min-height:60px;background:var(--header);color:#fffded;box-shadow:0 4px 18px #00250033}
.brand{display:flex;align-items:center;gap:10px;font-size:20px;font-weight:750;letter-spacing:-.65px;white-space:nowrap}.brand svg{width:50px;height:34px}
.nav{display:flex;gap:26px;font-weight:650;align-items:center;height:100%;font-size:13px}.nav span:first-child{color:#d5a021;align-self:stretch;display:grid;place-items:center;border-bottom:3px solid #d5a021}.theme{justify-self:end;border:1px solid #f4f1e46b;color:#fffded;background:transparent;border-radius:50%;font-size:20px;width:42px;height:42px;padding:0}
main{max-width:1800px;margin:auto;padding:13px 18px 24px}.toolbar{display:flex;align-items:center;gap:10px;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap}
.selectors,.layers,.demo-controls{display:flex;align-items:center;gap:4px;flex-wrap:wrap}.selectors label{font-weight:700;line-height:1.15;margin-right:7px}.selectors button{display:inline-flex;align-items:center;gap:5px}.shield{width:21px;height:22px;vertical-align:middle}.watch-toggle{border-color:var(--gold);margin-left:8px;border-radius:7px!important}.snow{color:var(--ice);font-size:20px;line-height:1}.demo-tag{padding:4px 8px;border:1px solid var(--ice);color:var(--ice);font:650 11px var(--mono);border-radius:5px;letter-spacing:.045em}.eyebrow{font:600 11px/1.4 var(--mono);text-transform:uppercase;color:var(--muted);letter-spacing:.07em}
.watch{display:grid;grid-template-columns:minmax(285px,330px) minmax(0,1fr);min-height:555px;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--panel);box-shadow:0 14px 36px #0002}.rail{padding:20px 18px;display:flex;flex-direction:column;gap:17px;border-right:1px solid var(--line)}h1,h2,h3,p{margin:0}h1{font-size:24px;letter-spacing:-.8px;display:flex;align-items:center;gap:9px}h2{font-size:15px;letter-spacing:-.15px}.rail p{color:var(--muted);font-size:12px}.rail-head{display:flex;align-items:center;gap:9px}.total-box{display:flex;align-items:end;justify-content:space-between;border-bottom:1px solid var(--line);padding:0 0 15px}.total{font-size:61px;line-height:.92;font-weight:750;letter-spacing:-4px}.total-label{display:block;font-size:12px;color:var(--muted);margin-top:7px}.big-plow{width:66px;color:var(--gold);margin-bottom:3px}.total-sub{font:12px var(--mono);color:var(--muted);margin-top:9px}
.by-corridor{display:grid;grid-template-columns:1fr 1fr;gap:12px}.corridor-stat{min-width:0}.corridor-stat+ .corridor-stat{border-left:1px solid var(--line);padding-left:12px}.stat-head{display:flex;gap:6px;align-items:center;justify-content:space-between;font-weight:750}.stat-head strong{font-size:23px}.direction{display:grid;grid-template-columns:41px 18px 1fr;align-items:center;gap:6px;margin:6px 0;font:11px var(--mono);color:var(--muted)}.bar{height:5px;border-radius:5px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;background:var(--gold);border-radius:5px}.status-strip{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:10px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}.status-strip strong{font-size:19px;display:block}.status-strip span{font-size:11px;color:var(--muted)}.source{display:flex;align-items:center;justify-content:space-between;gap:7px;font:11px var(--mono);color:var(--muted)}.source-dot{display:inline-block;width:7px;height:7px;margin-right:6px;border-radius:50%;background:var(--green)}.source-dot.degraded{background:var(--gold)}
.selection{padding:12px;border-radius:8px;background:var(--muted-panel);border:1px solid var(--line);min-height:89px}.selection strong{display:block;font-size:16px;margin:4px 0}.selection .eyebrow{color:var(--ice)}.details{font:12px var(--mono);color:var(--muted);line-height:1.6}
.map-wrap{display:grid;min-width:0;grid-template-rows:auto minmax(420px,1fr) auto}.map-title{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 15px;flex-wrap:wrap}.map-title p{font-size:12px;color:var(--muted)}.layers button{font-size:12px;padding:6px 10px}.map{min-height:0;position:relative;background:var(--muted-panel)}#map{position:absolute;inset:0}.map-note{position:absolute;left:12px;top:12px;max-width:min(285px,80%);pointer-events:none;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:9px 11px;color:var(--ink);box-shadow:0 4px 18px #0002;font-size:11px}.map-note b{display:block;color:var(--ice);margin-bottom:3px}.map-note[hidden]{display:none}.legend{display:flex;align-items:center;flex-wrap:wrap;gap:16px;font-size:11px;color:var(--muted);padding:11px 14px;border-top:1px solid var(--line)}.line-green,.line-gold,.line-blue{display:inline-block;width:16px;height:4px;border-radius:4px;margin-right:5px;vertical-align:middle;background:#2f7a55}.line-gold{background:#d8aa24}.line-blue{background:#2675b8}.legend .mini-plow{width:21px;height:15px;vertical-align:middle;color:var(--gold)}
.plow-marker{display:grid;place-items:center;padding:5px 6px;background:#15231b;color:#ffd36f;border:1.5px solid #ffd36f;border-radius:7px;box-shadow:0 2px 8px #0009;position:relative;width:38px;height:33px}.plow-marker svg{width:26px;height:20px;pointer-events:none}.plow-marker[data-selected=true]{border-color:#8ecce5;box-shadow:0 0 0 3px #8ecce55c,0 2px 8px #0009}.heading{position:absolute;width:9px;height:9px;left:13px;top:-5px;transform:rotate(var(--heading));transform-origin:5px 21px;color:#a7d8ec;font-size:11px;line-height:9px;pointer-events:none}.plow-marker:not([data-heading=true]) .heading{display:none}
.sightings{margin-top:12px;border:1px solid var(--line);border-radius:10px;display:grid;grid-template-columns:200px repeat(3,minmax(0,1fr));align-items:center;background:var(--panel);overflow:hidden}.sightings h2{padding:13px 15px}.sighting{border:0;border-radius:0;border-left:1px solid var(--line);text-align:left;background:transparent;padding:12px 14px;font-weight:500;min-height:62px;display:flex;align-items:center;gap:9px}.sighting strong{font-size:13px;display:block}.sighting small{font:11px var(--mono);color:var(--muted)}.sighting svg{width:27px;height:21px;color:var(--gold);flex-shrink:0}.sighting[data-selected=true]{background:var(--muted-panel)}
.chart-placement{border:1px solid var(--line);border-radius:10px;margin-top:12px;padding:14px;background:var(--panel)}.chart-placement header{display:flex;justify-content:space-between;gap:10px;align-items:center}.chart-placement svg{width:100%;height:88px;margin-top:5px}.demo-controls{margin-top:12px;font-size:12px;justify-content:space-between;color:var(--muted)}.demo-controls label{display:flex;align-items:center;gap:6px}.demo-controls select{background:var(--panel);border:1px solid var(--line);padding:7px;border-radius:6px}.demo-controls button{font-size:12px;padding:7px 10px}.hint{font-size:11px;color:var(--muted)}
@media(max-width:1000px){.nav{gap:12px}.brand{font-size:16px}.watch{grid-template-columns:275px 1fr}.sightings{grid-template-columns:155px repeat(3,minmax(0,1fr))}}
@media(max-width:750px){.header{padding:0 12px;grid-template-columns:1fr auto;gap:12px}.nav{display:none}main{padding:10px}.watch{grid-template-columns:1fr}.rail{border-right:0;border-bottom:1px solid var(--line);padding:16px;gap:13px}.map-wrap{grid-template-rows:auto 420px auto}.sightings{grid-template-columns:1fr}.sighting{border-left:0;border-top:1px solid var(--line)}.selectors label{display:none}.selectors button{padding:6px 7px;font-size:11px}.watch-toggle{margin-left:0}.chart-placement header{display:block}.demo-controls{gap:10px}.total{font-size:50px}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style>
</head>
<body>
<header class="header">
  <div class="brand"><svg viewBox="0 0 84 54" aria-hidden="true"><path d="M4 34 22 9l10 13L43 5l22 29Z" fill="#fffded"/><path d="m16 27 6-9 5 7 5-3 5 7 6-13 12 18H10Z" fill="#d5a021"/><path d="M10 42c13-8 28-9 47-4-14 0-24 3-31 8 8-1 17 0 26 4-18 1-32-1-42-8Z" fill="#fffded"/></svg>Colorado Traffic Tracker</div>
  <div class="nav" aria-hidden="true"><span>Dashboard</span><span>Why</span><span>System</span><span>About the Data</span><span>API</span><span>GitHub ↗</span></div>
  <button class="theme" id="theme" aria-label="Switch to light mode">☀</button>
</header>
<main>
  <div class="toolbar">
    <div class="selectors" role="group" aria-label="Corridor selector">
      <label>Corridor<br>Selector</label>
      <button data-corridor="both" aria-pressed="true">Both Corridors</button>
      <button data-corridor="I25" aria-pressed="false"><img class="shield" src="/assets/interstate-25.svg" alt="">I-25 (↑↓)</button>
      <button data-corridor="I70" aria-pressed="false"><img class="shield" src="/assets/interstate-70.svg" alt="">I-70 (↔)</button>
      <button class="watch-toggle" aria-pressed="true"><span class="snow">❄</span> Winter Watch</button>
    </div>
    <span class="demo-tag">WINTER SPECIAL · FIXTURE PREVIEW</span>
  </div>
  <section class="watch" aria-label="Winter Watch">
    <aside class="rail">
      <div><h1><span class="snow">❄</span> Winter Watch</h1><p>Reported plows on tracked corridors · Synthetic observations</p></div>
      <div class="total-box"><div><div class="eyebrow">Reported snowplows</div><div class="total" id="total">–</div><span class="total-label" id="total-label">Loading demo</span></div><svg class="big-plow" viewBox="0 0 44 30" aria-hidden="true"><use href="#snowplow"/></svg></div>
      <div><div class="eyebrow">By corridor and direction</div><div class="by-corridor" id="corridor-stats"></div></div>
      <div class="status-strip" id="motion-stats"></div>
      <div class="source"><span><i class="source-dot" id="source-dot"></i><span id="source-state">Fixture data</span></span><span id="age">—</span></div>
      <div class="selection" aria-live="polite" id="selection"><div class="eyebrow">Selected report</div><strong>Select a plow</strong><div class="details">Choose an icon on the map or a sighting below.</div></div>
      <p class="hint">A reported position does not establish that a lane has been plowed or is safe to travel.</p>
    </aside>
    <div class="map-wrap">
      <div class="map-title"><div><h2 id="map-title">I-25 &amp; I-70 · Winter operations</h2><p>Actual tracked route geometry · Illustrative traffic and snowplows</p></div><div class="layers" role="group" aria-label="Map layers"><button data-layer="traffic" aria-pressed="false">Traffic</button><button data-layer="plows" aria-pressed="false">Snowplows</button><button data-layer="both" aria-pressed="true">Both</button></div></div>
      <div class="map"><div id="map" aria-label="Interactive fixture map"></div><div class="map-note" id="map-note"><b>FIXTURE DATA</b>Positions and speeds are synthetic. No CDOT or application API requests.</div></div>
      <div class="legend"><span><i class="line-blue"></i>Above expected</span><span><i class="line-green"></i>Expected</span><span><i class="line-gold"></i>Slowing</span><span><svg class="mini-plow" viewBox="0 0 44 30" aria-hidden="true"><use href="#snowplow"/></svg> Reported plow</span><span>▴ Heading</span></div>
    </div>
  </section>
  <section class="sightings" id="sightings" aria-label="Recent sightings"><h2>Recent sightings<br><span class="eyebrow">Illustrative only</span></h2></section>
  <section class="chart-placement"><header><h2>Corridor Speed vs 3-Month Baseline</h2><span class="eyebrow">Illustrative placement · Existing graphs retained</span></header><svg viewBox="0 0 1000 85" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12H1000M0 40H1000M0 68H1000" stroke="currentColor" stroke-opacity=".12" stroke-dasharray="4 4"/><path d="M0 32L140 27 225 34 360 31 475 28 565 36 710 30 850 34 1000 29" fill="none" stroke="currentColor" stroke-opacity=".42" stroke-dasharray="5 6"/><path d="M0 30L60 33 120 29 180 39 240 24 300 28 360 35 420 29 480 29 540 35 600 30 660 30 720 39 780 28 840 24 900 35 1000 29" fill="none" stroke="var(--gold)" stroke-width="2.5"/><path d="M0 52L60 49 120 53 180 61 240 48 300 52 360 45 420 43 480 49 540 63 600 52 660 57 720 50 780 60 840 53 900 55 1000 51" fill="none" stroke="var(--rose)" stroke-width="2.5"/></svg></section>
  <div class="demo-controls"><label>Fixture scenario <select id="scenario"><option value="fresh">Recent reports</option><option value="empty">Complete empty</option><option value="stale">Stale observations</option><option value="unavailable">Unavailable</option></select><button id="advance">Next observation →</button></label><span>Local visual experiment · no provider calls or database</span></div>
</main>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><symbol id="snowplow" viewBox="0 0 44 30"><path d="M2 7h22v15H2zM24 12h10l5 6v4H24zM26 14h6l4 4H26zM39 20l5-4v10h-8l3-3z" fill="currentColor"/><path d="M3 23h34" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="24" r="4" fill="currentColor" stroke="#18231c" stroke-width="1.5"/><circle cx="31" cy="24" r="4" fill="currentColor" stroke="#18231c" stroke-width="1.5"/></symbol></svg>
<script type="module">const app = (${browserApp.toString()}); const module=await import("/maplibre/maplibre-gl.mjs").catch(()=>null); app(module?(module.default||module):null);</script>
</body></html>`;

async function browserApp(renderer) {
  const $ = id => document.getElementById(id);
  const fixtures = [
    {id:"demo-1",route:"I25",fraction:.20,direction:"SB",speed:32},
    {id:"demo-2",route:"I25",fraction:.46,direction:"NB",speed:25},
    {id:"demo-3",route:"I25",fraction:.78,direction:"NB",speed:0},
    {id:"demo-4",route:"I70",fraction:.12,direction:"EB",speed:31},
    {id:"demo-5",route:"I70",fraction:.27,direction:"WB",speed:22},
    {id:"demo-6",route:"I70",fraction:.45,direction:"EB",speed:27},
    {id:"demo-7",route:"I70",fraction:.68,direction:"WB",speed:19},
    {id:"demo-8",route:"I70",fraction:.83,direction:"Unknown",speed:null}
  ];
  const icon = '<svg viewBox="0 0 44 30" aria-hidden="true"><use href="#snowplow"/></svg>';
  let corridor = "both", layer = "both", scenario = "fresh", step = 0, selected = null;
  let map, routes = {}, markers = new Map(), animationFrame = 0, mapReady = false;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const empty = {type:"FeatureCollection",features:[]};
  const routeName = code => code === "I25" ? "I-25" : "I-70";
  const activeRoutes = () => corridor === "both" ? ["I25","I70"] : [corridor];
  const visible = () => scenario === "fresh" ? fixtures.filter(p => activeRoutes().includes(p.route)) : [];
  const displaySpeed = value => value == null ? "Speed unknown" : value + " mph";
  const fractions = new Map(fixtures.map(p => [p.id,p.fraction]));
  const routePosition = p => {
    const coords = routes[p.route]?.coordinates;
    if (!coords?.length) return null;
    const at = Math.min(coords.length-2, Math.max(0, fractions.get(p.id)*(coords.length-1)));
    const lo = Math.floor(at), t = at-lo;
    const a=coords[lo], b=coords[lo+1];
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  };
  const heading = p => ({NB:0,EB:90,SB:180,WB:270})[p.direction];
  const stat = (name, value) => '<div><strong>'+value+'</strong><span>'+name+'</span></div>';
  function render() {
    const items=visible(), fresh=scenario==="fresh", known=fresh||scenario==="empty";
    $("total").textContent=known?items.length:"–";
    $("total-label").textContent=known?(corridor==="both"?"Across both tracked corridors":routeName(corridor)+" · tracked extent"):"No current count";
    $("corridor-stats").innerHTML=["I25","I70"].map(code=>{
      const list=items.filter(p=>p.route===code),enabled=activeRoutes().includes(code);
      const count=known&&enabled?list.length:"–";
      const dirs=code==="I25"?["NB","SB"]:["EB","WB"];
      if(list.some(p=>p.direction==="Unknown"))dirs.push("Unknown");
      return '<div class="corridor-stat"><div class="stat-head"><span><img class="shield" src="/assets/interstate-'+(code==="I25"?25:70)+'.svg" alt=""> '+routeName(code)+'</span><strong>'+count+'</strong></div>'+dirs.map(d=>{
        const n=list.filter(p=>p.direction===d).length;
        return '<div class="direction"><span>'+(d==="Unknown"?"Unk.":d)+'</span><b>'+(known&&enabled?n:"–")+'</b><div class="bar"><i style="width:'+(list.length?100*n/list.length:0)+'%"></i></div></div>';
      }).join("")+'</div>';
    }).join("");
    $("motion-stats").innerHTML=stat("Moving",known?items.filter(p=>p.speed>0).length:"–")+stat("Stationary",known?items.filter(p=>p.speed===0).length:"–")+stat("Unknown",known?items.filter(p=>p.speed==null).length:"–");
    $("source-state").textContent=({fresh:"Recent demo",empty:"Complete demo",stale:"Stale demo",unavailable:"Unavailable"})[scenario];
    $("source-dot").classList.toggle("degraded",!known);
    $("age").textContent=known?"Demo step "+(step+1):scenario==="stale"?"Last report expired":"No usable response";
    $("map-title").textContent=(corridor==="both"?"I-25 & I-70":routeName(corridor))+" · Winter operations";
    $("advance").disabled=!fresh;
    if(!items.some(p=>p.id===selected))selected=null;
    const picked=items.find(p=>p.id===selected);
    $("selection").innerHTML=picked?'<div class="eyebrow">Selected report · Fixture only</div><strong>'+routeName(picked.route)+' '+picked.direction+'</strong><div class="details">'+displaySpeed(picked.speed)+' · Synthetic observation '+(step+1)+'</div>':'<div class="eyebrow">Selected report</div><strong>'+(known?(items.length?"Select a plow":"No reported plows"):"Current reports unavailable")+'</strong><div class="details">'+(known?(items.length?"Choose an icon on the map or a sighting below.":"Complete empty fixture."):"No expired or invented positions are shown.")+'</div>';
    $("sightings").innerHTML='<h2>Recent sightings<br><span class="eyebrow">Illustrative only</span></h2>'+items.slice(0,3).map(p=>'<button class="sighting" data-id="'+p.id+'" data-selected="'+(p.id===selected)+'">'+icon+'<span><strong>'+routeName(p.route)+' '+p.direction+'</strong><small>'+displaySpeed(p.speed)+' · Demo</small></span></button>').join("")+(items.length?"":'<div class="sighting">No recent usable fixture reports</div>');
    $("sightings").querySelectorAll("[data-id]").forEach(b=>b.addEventListener("click",()=>select(b.dataset.id)));
    document.querySelectorAll("[data-corridor]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.corridor===corridor)));
    document.querySelectorAll("[data-layer]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.layer===layer)));
  }
  function select(id) {
    selected=id; render();
    markers.forEach((m,key)=>m.getElement().dataset.selected=String(key===selected));
  }
  function syncMarkers(animate=false) {
    if (!mapReady) return;
    if(animationFrame){cancelAnimationFrame(animationFrame);animationFrame=0;}
    const items=layer==="traffic"?[]:visible(), now=new Set(items.map(p=>p.id));
    for(const [id,m] of markers)if(!now.has(id)){m.remove();markers.delete(id);}
    const changes=[];
    for(const p of items) {
      const target=routePosition(p); if(!target)continue;
      let m=markers.get(p.id);
      if(!m) {
        const el=document.createElement("button");el.className="plow-marker";el.type="button";
        el.innerHTML=icon+'<span class="heading" aria-hidden="true">▴</span>';
        el.dataset.heading=String(p.speed>0&&Number.isFinite(heading(p)));
        if(Number.isFinite(heading(p)))el.style.setProperty("--heading",heading(p)+"deg");
        el.setAttribute("aria-label",routeName(p.route)+" "+p.direction+" "+displaySpeed(p.speed)+" illustrative plow");
        el.addEventListener("click",()=>select(p.id));
        m=new renderer.Marker({element:el,anchor:"center"}).setLngLat(target).addTo(map);markers.set(p.id,m);
      } else {
        const from=m.getLngLat().toArray();changes.push({m,from,target});
      }
      m.getElement().dataset.selected=String(p.id===selected);
    }
    if(!animate||reduceMotion.matches||document.hidden){changes.forEach(c=>c.m.setLngLat(c.target));return;}
    const start=performance.now();
    function frame(t) {
      const u=document.hidden||reduceMotion.matches?1:Math.min(1,(t-start)/900),eased=u*u*(3-2*u);
      changes.forEach(({m,from,target})=>m.setLngLat([from[0]+(target[0]-from[0])*eased,from[1]+(target[1]-from[1])*eased]));
      animationFrame=u<1?requestAnimationFrame(frame):0;
    }
    if(changes.length)animationFrame=requestAnimationFrame(frame);
  }
  function applyMap(fit=false) {
    if(!mapReady)return;
    const codes=activeRoutes();
    const roadFeatures=codes.map(code=>({type:"Feature",properties:{route:code},geometry:routes[code]}));
    map.getSource("routes").setData({type:"FeatureCollection",features:roadFeatures});
    const traffic=roadFeatures.flatMap(f=>{
      const a=f.geometry.coordinates,sections=[0,.28,.45,.69,1].map(t=>Math.floor((a.length-1)*t));
      return ["#2f7a55","#d8aa24","#2675b8","#2f7a55"].map((color,i)=>({type:"Feature",properties:{color},geometry:{type:"LineString",coordinates:a.slice(sections[i],sections[i+1]+1)}}));
    });
    map.getSource("traffic").setData(layer==="plows"?empty:{type:"FeatureCollection",features:traffic});
    if(fit){const bounds=new renderer.LngLatBounds();roadFeatures.forEach(f=>f.geometry.coordinates.forEach(c=>bounds.extend(c)));map.fitBounds(bounds,{padding:55,maxZoom:11,duration:0});}
    syncMarkers();
  }
  $("theme").addEventListener("click",()=>{
    const dark=document.documentElement.dataset.theme==="dark";
    document.documentElement.dataset.theme=dark?"light":"dark";
    $("theme").textContent=dark?"☾":"☀";$("theme").setAttribute("aria-label",dark?"Switch to dark mode":"Switch to light mode");
    if(mapReady){map.setPaintProperty("terrain","raster-brightness-max",dark?1:.48);map.setPaintProperty("terrain","raster-saturation",dark?0:-.55);}
  });
  document.querySelectorAll("[data-corridor]").forEach(b=>b.addEventListener("click",()=>{corridor=b.dataset.corridor;selected=null;render();applyMap(true);}));
  document.querySelectorAll("[data-layer]").forEach(b=>b.addEventListener("click",()=>{layer=b.dataset.layer;render();applyMap();}));
  $("scenario").addEventListener("change",e=>{scenario=e.target.value;selected=null;render();applyMap();});
  $("advance").addEventListener("click",()=>{step++;fixtures.forEach(p=>{if(p.speed>0&&Number.isFinite(heading(p)))fractions.set(p.id,Math.max(.02,Math.min(.98,fractions.get(p.id)+(p.direction==="NB"||p.direction==="WB"?-.013:.013))));});render();syncMarkers(true);});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&mapReady)syncMarkers(false);});
  render();
  try {
    for(const code of ["I25","I70"])routes[code]=await fetch("/routes/"+code).then(r=>r.json());
    if(!renderer)throw new Error("renderer unavailable");
    map=new renderer.Map({container:"map",center:[-105.45,40],zoom:8,attributionControl:true,cooperativeGestures:true,style:{version:8,sources:{
      topo:{type:"raster",tiles:["https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}"],tileSize:256,maxzoom:16,attribution:"USGS The National Map"},
      routes:{type:"geojson",data:empty,attribution:"© OpenStreetMap contributors"},
      traffic:{type:"geojson",data:empty}
    },layers:[
      {id:"background",type:"background",paint:{"background-color":"#17221c"}},
      {id:"terrain",type:"raster",source:"topo",paint:{"raster-brightness-max":.48,"raster-saturation":-.55}},
      {id:"route-casing",type:"line",source:"routes",paint:{"line-color":"#18251d","line-width":7}},
      {id:"route",type:"line",source:"routes",paint:{"line-color":"#a9b8a7","line-width":3}},
      {id:"traffic",type:"line",source:"traffic",paint:{"line-color":["get","color"],"line-width":4}}
    ]}});
    map.addControl(new renderer.NavigationControl({showCompass:true}),"top-right");
    map.once("load",()=>{mapReady=true;applyMap(true);});
  } catch {
    $("map-note").innerHTML="<b>MAP UNAVAILABLE</b>The fixture statistics and sightings remain usable.";
  }
}

async function checkAssets() {
  for (const [file] of assets.values()) await fs.access(path.join(root,file));
  for (const [route] of [assets.get("/routes/I25"),assets.get("/routes/I70")]) {
    const geometry=JSON.parse(await fs.readFile(path.join(root,route),"utf8"));
    if(geometry.type!=="LineString" || geometry.coordinates.length<2)throw new Error("Expected corridor LineString");
  }
}

async function main() {
  await checkAssets();
  if(process.argv.includes("--check")) {
    console.log("Winter Watch preview: required local assets and corridor geometry verified");
    return;
  }
  const port=Number(process.env.WINTER_WATCH_PREVIEW_PORT||8876);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error("Use a local preview port from 1024–65535");
  const server=http.createServer(async (req,res)=>{
    if(req.method!=="GET"){res.writeHead(405);res.end();return;}
    if(req.url==="/"){res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});res.end(page);return;}
    const entry=assets.get(req.url);
    if(!entry){res.writeHead(404);res.end();return;}
    try {
      const body=await fs.readFile(path.join(root,entry[0]));
      res.writeHead(200,{"Content-Type":entry[1],"Cache-Control":"no-store"});res.end(body);
    }catch{res.writeHead(404);res.end();}
  });
  server.on("error",error=>{console.error("Could not start the loopback preview: "+(error.code||"server error"));process.exitCode=1;});
  server.listen(port,"127.0.0.1",()=>console.log("Fixture-only Winter Watch preview: http://127.0.0.1:"+port));
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
