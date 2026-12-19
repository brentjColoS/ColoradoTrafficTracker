"use strict";

function createRadarLayer(reduceMotion) {
  const ids = ["winter-radar-frame", "winter-radar-next"];
  let map, front, coordinates;

  function opacity(id, value, duration) {
    map.setPaintProperty(id, "raster-opacity-transition", {duration});
    map.setPaintProperty(id, "raster-opacity", value);
  }

  function attach(rendererMap) {
    map = rendererMap;
  }

  function show(image, [west, south, east, north], {animate = false, strength = 1} = {}) {
    if (!map) return;
    const bounds = [[west, north], [east, north], [east, south], [west, south]];
    if (!coordinates) {
      coordinates = bounds;
      for (const id of ids) {
        map.addSource(id, {type: "image", coordinates});
        map.addLayer({id, type: "raster", source: id, paint: {
          "raster-opacity": 0, "raster-resampling": "linear", "raster-fade-duration": 0,
          "raster-opacity-transition": {duration: 0}
        }}, "corridor-casing");
      }
    }

    const fade = animate && front && !reduceMotion.matches;
    const next = fade ? ids.find(id => id !== front) : front ?? ids[0];
    map.getSource(next).updateImage({image, coordinates: bounds});
    if (fade) map.moveLayer(next, "corridor-casing");
    for (const id of ids) opacity(id, id === next ? strength : 0, fade ? 280 : 0);
    front = next;
  }

  function hide() {
    if (coordinates) for (const id of ids) opacity(id, 0, 0);
    front = null;
  }

  return {attach, show, hide};
}

module.exports = {createRadarLayer};
