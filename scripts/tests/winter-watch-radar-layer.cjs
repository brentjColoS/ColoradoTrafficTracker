"use strict";

function createRadarLayer(reduceMotion) {
  const ids = ["winter-radar-frame", "winter-radar-next"];
  const buffers = new Map();
  let map, front, coordinates;

  // The regional crop ends inside the map. Fade only its outer margin, well
  // outside both routes. Keep one surface per layer so crossfades stay independent.
  function softenEdges(id, image) {
    const width = image.naturalWidth, height = image.naturalHeight;
    let buffer = buffers.get(id);
    if (buffer?.image === image) return buffer.canvas;
    if (!buffer || buffer.canvas.width !== width || buffer.canvas.height !== height) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return image;
      buffer = {canvas, context};
      buffers.set(id, buffer);
    }
    const {canvas, context} = buffer;
    context.globalCompositeOperation = "copy";
    context.drawImage(image, 0, 0);
    context.globalCompositeOperation = "destination-in";
    for (const [x, y, margin] of [[width, 0, .12], [0, height, .16]]) {
      const mask = context.createLinearGradient(0, 0, x, y);
      for (const [distance, alpha] of [[.004, 0], [margin / 4, .12], [margin * .75, .88], [margin, 1]]) {
        const color = "rgba(0,0,0," + alpha + ")";
        mask.addColorStop(distance, color);
        mask.addColorStop(1 - distance, color);
      }
      context.fillStyle = mask;
      context.fillRect(0, 0, width, height);
    }
    buffer.image = image;
    return canvas;
  }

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
    map.getSource(next).updateImage({image: softenEdges(next, image), coordinates: bounds});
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
