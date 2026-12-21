(() => {
  const root = document.documentElement;
  const holidayScript = new URL(document.currentScript.src);
  function holidayAsset(filename) {
    const url = new URL(filename, holidayScript);
    url.search = holidayScript.search;
    return url.href;
  }
  const reduce = window.BrowserMotion.media();
  const header = document.querySelector('.site-header');
  const themeButton = header?.querySelector('#themeToggle');
  if (!themeButton) return;

  const holidayPreference = 'ctt-holiday-mode';
  const snowfallAllowed = new URLSearchParams(location.search).get('snow') !== '0';
  let holidayEnabled = false;
  let holidayStartsOn = true;
  try {
    holidayStartsOn = localStorage.getItem(holidayPreference) !== 'off';
  } catch {
    // A restricted browser can still toggle the effects for this page.
  }
  const random = (min, max) => min + Math.random() * (max - min);
  const snowDirection = Math.random() < 0.5 ? -1 : 1;
  let globeOpen = false;
  const snowLayer = document.createElement('div');
  snowLayer.className = 'snow-preview-layer snow-preview-viewport';
  snowLayer.setAttribute('aria-hidden', 'true');
  const snowDepths = [
    { name: 'drift', width: 877, height: 493, count: 33, duration: 14500 },
    { name: 'flurry', width: 1123, height: 617, count: 15, duration: 6500 },
  ];
  const lightSnowDepths = [{ name: 'drift', width: 400, height: 300, count: 9, duration: 8800 }];
  let snowTheme;
  let snowSettling;

  /* Snow Globe icon from with icons (https://withicons.com/icons/snow-globe.html).
     MIT License. Copyright (c) 2026 with icons contributors.
     Permission is hereby granted, free of charge, to any person obtaining a copy
     of this software and associated documentation files (the "Software"), to deal
     in the Software without restriction, including without limitation the rights
     to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
     copies of the Software, and to permit persons to whom the Software is
     furnished to do so, subject to the following conditions:
     The above copyright notice and this permission notice shall be included in all
     copies or substantial portions of the Software.
     THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
     IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
     FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
     AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
     LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
     OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
     SOFTWARE. */
  const globeIcon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><g stroke-width="1.75"><path d="M8.13 17a8 8 0 1 1 7.74 0M7.5 17h9l1.4 3.1a1 1 0 0 1-.9 1.4H7a1 1 0 0 1-.9-1.4Z"/><path d="M6 15.25a14 14 0 0 1 12 0"/><path d="M12 4.5L14.75 8H13.5l2 3h-7l2-3H9.25Zm0 6.5v3"/></g></svg>';
  const holidayButtons = document.createElement('div');
  holidayButtons.className = 'holiday-buttons';

  const treeButton = document.createElement('button');
  treeButton.type = 'button';
  treeButton.className = 'theme-toggle holiday-tree-toggle';
  treeButton.setAttribute('aria-label', 'Holiday mode');
  treeButton.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path class="holiday-tree-trunk" d="M10.75 18h2.5v3.25h-2.5z"/>
    <path class="holiday-tree-fir" d="M12 3.1 16.35 9h-2.05l4.05 4.8h-2.3L20 18.6H4l3.95-4.8h-2.3L9.7 9H7.65Z"/>
    <path class="holiday-tree-garland" d="M9.5 10.35c1.25.2 2.6-.05 3.83-.9M7.85 14.05c3.14.3 5.93-.38 7.6-1.62M6.8 17.02c3.12.4 6.65-.01 9.7-1.33"/>
    <path class="holiday-tree-star holiday-tree-light" d="M12 1.1 12.55 2.66 14.1 3.2 12.55 3.75 12 5.3 11.45 3.75 9.9 3.2 11.45 2.66Z"/>
    <circle class="holiday-tree-light" cx="10.06" cy="10.12" r=".98"/>
    <circle class="holiday-tree-light" cx="14.75" cy="12.85" r=".92"/>
    <circle class="holiday-tree-light" cx="8.55" cy="14.13" r=".96"/>
    <circle class="holiday-tree-light" cx="12.35" cy="16.85" r="1.02"/>
    <circle class="holiday-tree-light" cx="16.3" cy="15.65" r=".91"/>
  </svg>`;

  const globeButton = document.createElement('button');
  globeButton.type = 'button';
  globeButton.className = 'theme-toggle globe-toggle';
  globeButton.setAttribute('aria-label', 'Open the snow globe');
  globeButton.setAttribute('aria-haspopup', 'dialog');
  globeButton.title = 'Open the snow globe';
  globeButton.innerHTML = globeIcon;
  globeButton.inert = true;
  holidayButtons.append(treeButton, globeButton);
  themeButton.before(holidayButtons);

  {
    const dialog = document.createElement('dialog');
    dialog.className = 'snow-globe';
    dialog.setAttribute('aria-labelledby', 'snowGlobeTitle');
    dialog.innerHTML = `<section class="globe-exhibit">
      <button class="globe-close" type="button" aria-label="Close the snow globe" autofocus>×</button>
      <h2 id="snowGlobeTitle">Colorado Snow Globe</h2>
      <button type="button" class="globe-object" aria-label="Shake the snow globe" aria-describedby="globeHint">
        <span class="globe-glass" aria-hidden="true"><img class="globe-scenery" alt="" width="600" height="600" decoding="async" hidden><canvas width="1" height="1"></canvas></span>
        <span class="globe-pedestal"><span class="globe-plaque">Shake globe</span></span>
      </button>
      <p id="globeHint">Swipe the glass or press Shake globe</p>
      <label class="snow-light-option"><input id="lightSnowToggle" type="checkbox"> Lighter page snow (fewer animated layers)</label>
    </section>`;
    const lightSnowToggle = dialog.querySelector('#lightSnowToggle');
    const lightSnowPreference = 'ctt-light-snow';
    try { lightSnowToggle.checked = localStorage.getItem(lightSnowPreference) === 'on'; } catch {}
    const applyLightSnow = () => { snowLayer.toggleAttribute('data-snow-light', lightSnowToggle.checked); if (snowLayer.isConnected) { snowLayer.replaceChildren(); prepareSnow(); } };
    applyLightSnow();
    lightSnowToggle.addEventListener('change', () => {
      applyLightSnow();
      try { localStorage.setItem(lightSnowPreference, lightSnowToggle.checked ? 'on' : 'off'); } catch {}
    });
    document.body.append(dialog);
    const scenery = dialog.querySelector('.globe-scenery');
    let globeModule;
    let globeMotion;
    function prepareGlobe() {
      globeModule ??= import(holidayAsset('dashboard-holiday-globe.mjs')).catch(
        () => {
          globeModule = undefined;
          return null;
        },
      );
      return globeModule;
    }

    function primeGlobeScenery() {
      if (!scenery.hasAttribute('src'))
        scenery.src = holidayAsset('globe-mountain-pass.jpg');
    }
    function warmGlobe() {
      primeGlobeScenery();
      prepareGlobe();
    }
    scenery.addEventListener(
      'load',
      () => {
        scenery.hidden = false;
      },
      { once: true },
    );
    scenery.addEventListener(
      'error',
      async () => {
        const module = await prepareGlobe();
        if (!module) return;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 600;
        module.paintGlobeScenery(canvas);
        scenery.replaceWith(canvas);
      },
      { once: true },
    );
    for (const event of ['pointerenter', 'pointerdown', 'focus']) {
      globeButton.addEventListener(event, warmGlobe, { once: true });
    }

    globeButton.addEventListener('click', async () => {
      dialog.showModal();
      globeOpen = true;
      root.setAttribute('data-globe-open', '');
      refresh();
      primeGlobeScenery();
      if (!globeMotion) {
        const module = await prepareGlobe();
        if (!module || !dialog.open) return;
        globeMotion ??= module.attachGlobeMotion(dialog, reduce);
      }
      if (dialog.open) globeMotion.shake();
    });
    dialog
      .querySelector('.globe-close')
      .addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      globeOpen = false;
      root.removeAttribute('data-globe-open');
      refresh();
      scheduleReadability();
    });
  }

  function createPostcardTwinkle(panel) {
    const decoration = document.createElement('span');
    decoration.className = 'postcard-decoration';
    decoration.setAttribute('aria-hidden', 'true');
    const firstRepeat = Math.floor(random(0, 12));
    const stripes = [0, 3, 7, 10].map((repeat, index) => {
      const green = index % 2 === 1;
      return {
        green,
        start: ((firstRepeat + repeat) % 12) * 30 + (green ? 15 : 0),
        period: random(5.4, 9.2),
        phase: [0.12, 0.38, 0.58, 0.82][index] + random(-0.04, 0.04),
        double: index >= 2,
      };
    });
    const edges = ['top', 'right', 'bottom', 'left'].map((side) => {
      const strip = document.createElement('span');
      strip.className = 'postcard-strip postcard-edge-' + side;
      const canvas = document.createElement('canvas');
      canvas.className = 'postcard-edge';
      canvas.width = canvas.height = 1;
      strip.append(canvas);
      decoration.append(strip);
      return { canvas, visible: typeof IntersectionObserver !== 'function' };
    });
    panel.append(decoration);
    return { target: panel, decoration, stripes, edges };
  }

  const viewportDecorations = Array.from(
    document.querySelectorAll(
      '.corridor-summary-grid, .comparison-panel, .incident-panel, .system-panel, .architecture-panel',
    ),
    createPostcardTwinkle,
  );

  function sizeTwinkleCanvas(canvas, ctx, width, height, maxPixels) {
    const scale = Math.min(
      devicePixelRatio,
      1.25,
      Math.sqrt(maxPixels / (width * height)),
    );
    const pixelWidth = Math.max(1, Math.floor(width * scale));
    const pixelHeight = Math.max(1, Math.floor(height * scale));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  }

  // The static airmail stripes are at 135°. Clip the same diagonal highlights
  // into four narrow canvases so the panel interior never has to be repainted.
  function measurePostcard(card) {
    const b = card.decoration.getBoundingClientRect();
    if (!b.width || !b.height) return false;
    const style = getComputedStyle(card.decoration);
    const colors = {
      green: style.getPropertyValue('--postcard-green-light'),
      red: style.getPropertyValue('--postcard-red-light'),
    };
    const trim = Number.parseFloat(
      style.getPropertyValue('--postcard-trim-width'),
    );
    const vertical = Math.max(0, b.height - trim * 2);
    for (const [index, edge] of card.edges.entries()) {
      edge.ctx ??= edge.canvas.getContext('2d');
      if (!edge.ctx) continue;
      const horizontal = index % 2 === 0;
      const width = horizontal ? b.width : trim;
      const height = horizontal ? trim : vertical;
      if (!width || !height) continue;
      const offset = [0, b.width, b.height - trim, trim][index];
      const diagonal = Math.SQRT2;
      const repeat = 360 * diagonal;
      sizeTwinkleCanvas(edge.canvas, edge.ctx, width, height, 24_000);
      edge.levels = undefined;
      edge.width = width;
      edge.height = height;
      edge.stripes = card.stripes.map((stripe) => {
        const path = new Path2D();
        const first =
          (((stripe.start * diagonal - offset) % repeat) + repeat) % repeat;
        for (
          let start = first - repeat;
          start < width + height;
          start += repeat
        ) {
          const end = start + 9 * diagonal;
          path.moveTo(start, 0);
          path.lineTo(end, 0);
          path.lineTo(end - height, height);
          path.lineTo(start - height, height);
          path.closePath();
        }
        return { path, color: stripe.green ? colors.green : colors.red };
      });
    }
    return true;
  }

  function stripeOpacity(stripe, seconds) {
    const phase = (seconds / stripe.period + stripe.phase) % 1;
    const wave = (start, peak, end) =>
      Math.max(
        0,
        Math.min(
          (phase - start) / (peak - start),
          (end - phase) / (end - peak),
        ),
      );
    return stripe.double
      ? 0.9 * wave(0, 0.09, 0.18) + 0.66 * wave(0.17, 0.24, 0.36)
      : wave(0, 0.11, 0.27);
  }

  function paintPostcard(card, seconds) {
    const levels = card.stripes.map((stripe) => Math.round(stripeOpacity(stripe, seconds) * 24));
    for (const edge of card.edges) {
      const { ctx, width, height, stripes } = edge;
      if (!edge.visible || !stripes || edge.levels?.every((level, index) => level === levels[index])) continue;
      edge.levels = levels;
      ctx.clearRect(0, 0, width, height);
      for (const [index, stripe] of stripes.entries()) {
        if (!levels[index]) continue;
        ctx.globalAlpha = levels[index] / 24;
        ctx.fillStyle = stripe.color;
        ctx.fill(stripe.path);
      }
    }
  }

  function snowSprites() {
    const palette = getComputedStyle(snowLayer);
    const sprites = document.createElement('canvas');
    sprites.width = 72;
    sprites.height = 24;
    const ctx = sprites.getContext('2d');
    if (!ctx) return null;
    // Rasterize the tiny flake textures once per palette, outside the animation loop.
    const dot = ctx.createRadialGradient(12, 11, 1, 12, 12, 12);
    const core = palette.getPropertyValue('--snow-core');
    const edge = palette.getPropertyValue('--snow-edge');
    dot.addColorStop(0.18, core);
    dot.addColorStop(0.56, edge);
    dot.addColorStop(0.88, 'transparent');
    ctx.fillStyle = dot;
    ctx.fillRect(0, 0, 24, 24);
    ctx.strokeStyle = palette.getPropertyValue('--snow-crystal');
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.translate(24, 0);
    ctx.stroke(
      new Path2D(
        'M12 2v20M3.34 7l17.32 10M3.34 17L20.66 7M8.5 4.5L12 8l3.5-3.5m-7 15L12 16l3.5 3.5M3.8 11l4.8-1.3-1.3-4.8m9.4 14.2-1.3-4.8 4.8-1.3M7.3 19.1l1.3-4.8L3.8 13m16.4-2-4.8-1.3 1.3-4.8',
      ),
    );
    ctx.translate(24, 0);
    const tail = snowDirection > 0 ? 3 : 21;
    const head = 24 - tail;
    const streak = ctx.createLinearGradient(tail, 6, head, 18);
    streak.addColorStop(0, 'transparent');
    streak.addColorStop(0.52, edge);
    streak.addColorStop(0.82, core);
    streak.addColorStop(1, edge);
    ctx.strokeStyle = streak;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(tail, 6);
    ctx.lineTo(head, 18);
    ctx.stroke();
    return sprites;
  }

  function snowTile(sprites, depth) {
    const { width, height, count } = depth;
    const tile = document.createElement('canvas');
    tile.width = width;
    tile.height = height;
    const ctx = tile.getContext('2d');
    if (!ctx) return '';
    const near = depth.name === 'flurry';
    const flakes = depth.flakes ??= Array.from({ length: count }, (_, i) => {
      const sprite = near ? (Math.random() < 0.36 ? 1 : 2) : 0;
      return {
        x: random(0, width),
        y: ((i + Math.random()) * height) / count,
        sprite,
        size: sprite === 1 ? random(6.5, 10) : sprite === 2
          ? random(12, 20) : random(2.3, 6.2),
        opacity: near ? random(0.51, 0.81) : random(0.31, 0.66),
      };
    });
    // Spread a single raster across each layer and wrap flakes that touch a tile edge.
    for (const { x, y, sprite, size, opacity } of flakes) {
      ctx.globalAlpha = opacity;
      for (const row of [-height, 0, height]) {
        for (const column of [-width, 0, width]) {
          const left = x + column - size / 2;
          const top = y + row - size / 2;
          if (left >= width || left + size <= 0 || top >= height || top + size <= 0) continue;
          ctx.drawImage(sprites, sprite * 24, 0, 24, 24, left, top, size, size);
        }
      }
    }
    return tile.toDataURL();
  }

  function prepareSnow() {
    if (!snowLayer.isConnected) document.body.prepend(snowLayer);
    const sprites = snowSprites();
    if (!sprites) return;
    for (const depth of (snowLayer.hasAttribute('data-snow-light') ? lightSnowDepths : snowDepths)) {
      const surface = depth.surface ??= document.createElement('div');
      surface.className = `holiday-snow-sheet holiday-snow-${depth.name}`;
      surface.style.setProperty('--snow-tile-width', `${depth.width}px`);
      surface.style.setProperty('--snow-tile-height', `${depth.height}px`);
      surface.style.setProperty('--snow-duration', `${depth.duration}ms`);
      surface.style.setProperty('--snow-delay', `${depth.delay ??= -random(0, depth.duration)}ms`);
      surface.style.setProperty('--snow-from-x', snowDirection > 0 ? `${-depth.width}px` : '0px');
      surface.style.setProperty('--snow-to-x', snowDirection > 0 ? '0px' : `${-depth.width}px`);
      const image = snowTile(sprites, depth);
      if (image) surface.style.backgroundImage = `url("${image}")`;
      if (!surface.isConnected) snowLayer.append(surface);
    }
    snowTheme = root.dataset.theme;
  }

  function settleSnow() {
    snowSettling = undefined;
    snowLayer.setAttribute('data-snow-settled', '');
  }

  function refresh() {
    syncTwinkles();
    syncIceGrowth();
    const decorationsVisible = holidayEnabled && !snowPaused && !globeOpen &&
      !reduce.matches && !document.hidden;
    const active = snowfallAllowed && decorationsVisible;
    if (active && (!snowLayer.isConnected || snowTheme !== root.dataset.theme)) prepareSnow();
    snowLayer.toggleAttribute('data-snow-active', active);
    // Keep the normal light-twinkle settling cadence even when the flakes are disabled.
    if (decorationsVisible && snowSettling === undefined && !snowLayer.hasAttribute('data-snow-settled')) {
      snowSettling = setTimeout(settleSnow, 14000);
    }
  }

  if (typeof MutationObserver === 'function') {
    new MutationObserver(() => {
      invalidateTwinkles();
      if (snowLayer.hasAttribute('data-snow-active')) refresh();
    }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  }
  // Each ledge has its own generated silhouette and growth schedule.
  const icePatches = [];
  const iceDuration = 36_000;
  let iceEnabled = true;
  let iceInitialized = false;
  let iceElapsed = 0;
  let iceStarted;
  let iceWake;
  let iceWakeAt = Infinity;
  const number = (value) => value.toFixed(1);
  let iceRenderer;
  let iceRendererRequest;
  function loadIceRenderer() {
    iceRendererRequest ??= import(
      holidayAsset('dashboard-holiday-ice.mjs')
    ).then(
      (renderer) => {
        iceRenderer = renderer;
        renderIce();
      },
      () => {
        iceRendererRequest = undefined;
        iceEnabled = false;
        renderIce();
        syncIceGrowth();
      },
    );
  }
  function addIce(target, edge, height, fullWidth = false) {
    if (!target) return;
    target.classList.add('ice-target');
    const patch = document.createElement('span');
    patch.className = `ice-ledge ice-${edge}`;
    patch.setAttribute('aria-hidden', 'true');
    patch.style.setProperty('--ice-height', `${height}px`);
    target.append(patch);
    icePatches.push({
      patch,
      target,
      edge,
      fullWidth,
      coverage: fullWidth ? 'full' : undefined,
      nearby: true,
      serial: icePatches.length,
    });
  }
  addIce(header, 'overhang', 48);
  const dashboardToolbar = document.querySelector('.dashboard-toolbar');
  addIce(dashboardToolbar, 'toolbar', 48);
  // Classic light-rope style inspired by Toby's https://codepen.io/tobyj/pen/QjvEex.
  const lights = document.createElement('div');
  lights.className = 'holiday-lights';
  lights.setAttribute('aria-hidden', 'true');
  const bulbColors = ['#ff625b', '#ffd376', '#64e5aa', '#7bccff', '#ffae71'];
  let nextTwinkle = Math.floor(random(0, 3));
  const bulbs = Array.from({ length: 52 }, (_, i) => {
    const socket = document.createElement('span');
    socket.className = 'holiday-light';
    const bulb = document.createElement('span');
    bulb.className = 'holiday-bulb';
    const color = (i + Math.floor(i / 7)) % bulbColors.length;
    bulb.style.setProperty('--bulb-color', bulbColors[color]);
    bulb.style.setProperty('--bulb-lean', `${random(-12, 12)}deg`);
    const glint = i === nextTwinkle;
    if (glint) nextTwinkle += Math.floor(random(2, 5));
    socket.append(bulb);
    lights.append(socket);
    return { color, period: glint ? random(4.5, 9) : 0, phase: Math.random() };
  });

  const spill = document.createElement('canvas');
  spill.className = 'holiday-light-spill';
  spill.setAttribute('aria-hidden', 'true');
  header.append(spill, lights);
  const glowContext = spill.getContext('2d');
  const glowSprites = document.createElement('canvas');
  glowSprites.width = bulbColors.length * 32;
  glowSprites.height = 36;
  const glowAtlas = glowSprites.getContext('2d');
  if (glowAtlas) {
    for (const [index, color] of bulbColors.entries()) {
      const x = index * 32;
      const colorWash = glowAtlas.createRadialGradient(
        x + 16,
        15,
        0,
        x + 16,
        15,
        18,
      );
      colorWash.addColorStop(0, color);
      colorWash.addColorStop(1, 'transparent');
      glowAtlas.fillStyle = colorWash;
      glowAtlas.fillRect(x, 0, 32, 36);
    }
  }

  let visibleBulbs = [];
  let strandWidth;
  let strandHeight;
  let headerOnscreen = typeof IntersectionObserver !== 'function';
  let glowNeedsPaint = true;
  let twinkleTimer;
  let twinkleStarted;
  let twinkleElapsed = 0;
  let twinkleGeometryDirty = true;

  function measureGlows() {
    const { width, height } = spill.getBoundingClientRect();
    if (!width || !height || !glowContext || !glowAtlas) return;
    const slot = lights.firstElementChild.getBoundingClientRect();
    const offset = slot.left - lights.getBoundingClientRect().left;
    strandWidth = width;
    strandHeight = height;
    sizeTwinkleCanvas(spill, glowContext, width, height, 100_000);
    visibleBulbs = bulbs
      .map((bulb, index) => ({
        ...bulb,
        x: offset + (index + 0.5) * slot.width - 16,
      }))
      .filter(({ x }) => x + 32 > 0 && x < width);
    glowNeedsPaint = true;
  }

  function paintGlows(seconds, animate) {
    if (!strandWidth || !headerOnscreen || (!animate && !glowNeedsPaint))
      return;
    if (glowNeedsPaint) glowContext.clearRect(0, 0, strandWidth, strandHeight);
    for (const bulb of visibleBulbs) {
      if (!glowNeedsPaint && !bulb.period) continue;
      const wave =
        animate && bulb.period
          ? (1 - Math.cos(2 * Math.PI * (bulb.phase + seconds / bulb.period))) /
            2
          : 0.42;
      const level = Math.round(wave * 24);
      if (!glowNeedsPaint && bulb.level === level) continue;
      bulb.level = level;
      if (!glowNeedsPaint) glowContext.clearRect(bulb.x, 0, 32, 32);
      glowContext.globalAlpha = 0.24 + 0.49 * level / 24;
      glowContext.drawImage(
        glowSprites,
        bulb.color * 32,
        0,
        32,
        36,
        bulb.x,
        -4,
        32,
        36,
      );
    }
    glowNeedsPaint = false;
  }

  function paintTwinkles() {
    twinkleTimer = undefined;
    const canPaint =
      holidayEnabled && !decorationsPaused && !globeOpen && !document.hidden;
    const animate = canPaint && !reduce.matches;
    if (!canPaint) return;
    if (twinkleGeometryDirty) {
      measureGlows();
      for (const card of viewportDecorations) card.measured = false;
      twinkleGeometryDirty = false;
    }
    const running = animate ? performance.now() - twinkleStarted : 0;
    const seconds = (twinkleElapsed + running) / 1000;
    paintGlows(seconds, animate);
    if (!animate) return;
    let needsNextFrame = headerOnscreen && visibleBulbs.length > 0;
    for (const card of viewportDecorations) {
      if (!card.edges.some((edge) => edge.visible)) continue;
      if (!card.measured) card.measured = measurePostcard(card);
      if (!card.measured) continue;
      paintPostcard(card, seconds);
      needsNextFrame = true;
    }
    if (needsNextFrame) {
      const rate = snowLayer.hasAttribute('data-snow-settled') ? 8 : 15;
      twinkleTimer = setTimeout(paintTwinkles, 1000 / rate);
    }
  }

  function syncTwinkles() {
    const canPaint =
      holidayEnabled && !decorationsPaused && !globeOpen && !document.hidden;
    const animate = canPaint && !reduce.matches;
    if (animate && twinkleStarted == null) twinkleStarted = performance.now();
    else if (!animate && twinkleStarted != null) {
      twinkleElapsed += performance.now() - twinkleStarted;
      twinkleStarted = undefined;
    }
    root.toggleAttribute('data-twinkles-active', animate);
    if (!canPaint) {
      clearTimeout(twinkleTimer);
      twinkleTimer = undefined;
    } else if (twinkleTimer == null) {
      twinkleTimer = setTimeout(paintTwinkles, 0);
    }
  }

  function invalidateTwinkles() {
    twinkleGeometryDirty = true;
    syncTwinkles();
  }

  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(invalidateTwinkles);
    observer.observe(lights);
    for (const { target } of viewportDecorations) observer.observe(target);
  }
  const wordmark = header.querySelector('.brand span');
  if (wordmark) {
    const wordmarkRange = document.createRange();
    wordmarkRange.selectNodeContents(wordmark);
    const tuckLightsBehindWordmark = () => {
      const strand = lights.getBoundingClientRect();
      const cutouts = [];
      for (const line of wordmarkRange.getClientRects()) {
        if (
          !line.width ||
          !line.height ||
          line.right <= strand.left ||
          line.left >= strand.right ||
          line.bottom <= strand.top ||
          line.top >= strand.bottom
        )
          continue;
        cutouts.push(
          `<rect x="${number(line.left - strand.left - 2)}" y="${number(line.top - strand.top - 1)}" width="${number(line.width + 4)}" height="${number(line.height + 2)}" rx="3" fill="black"/>`,
        );
      }
      if (!cutouts.length) {
        lights.style.removeProperty('mask-image');
        return;
      }
      const width = number(strand.width),
        height = number(strand.height);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><mask id="wordmark" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><rect width="100%" height="100%" fill="white"/>${cutouts.join('')}</mask><rect width="100%" height="100%" fill="white" mask="url(#wordmark)"/></svg>`;
      lights.style.maskImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    };
    tuckLightsBehindWordmark();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(tuckLightsBehindWordmark);
      observer.observe(header);
      observer.observe(wordmark);
      observer.observe(lights);
    }
    document.fonts?.ready.then(tuckLightsBehindWordmark);
  }
  document.querySelectorAll('.route-sign-card').forEach((target) => {
    addIce(target, 'top', 32);
    addIce(target, 'bottom', 24);
  });
  const summaryGrid = document.querySelector('.corridor-summary-grid');
  addIce(summaryGrid, 'top', 46);
  for (const [selector, edge, height, fullWidth] of [
    ['#comparisonPanel', 'top', 54, true],
    ['#comparisonPanel', 'bottom', 38],
    ['#recent-incidents', 'top', 54],
    ['#recent-incidents', 'bottom', 39],
    ['#system-health', 'top', 45],
    ['#system-health', 'bottom', 31],
    ['#under-the-hood', 'top', 48],
    ['#under-the-hood', 'bottom', 32],
    ['.comparison-header', 'bottom', 24, true],
    ['.incident-key', 'bottom', 24],
  ])
    addIce(document.querySelector(selector), edge, height, fullWidth);

  function shuffleGrowthOrder(items) {
    const shuffled = [...items];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random(0, i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }
  function scheduleIceGrowth() {
    for (const edge of ['top', 'bottom']) {
      const candidates = shuffleGrowthOrder(
        icePatches.filter((ledge) => ledge.edge === edge && !ledge.fullWidth),
      );
      const coverage = ['full', 'drifts', 'clear', 'drifts'];
      candidates.forEach((ledge, index) => {
        ledge.coverage =
          index < 3
            ? coverage[index]
            : coverage[Math.floor(random(0, coverage.length))];
      });
    }
    for (const ledge of icePatches) ledge.patch.hidden = ledge.coverage === 'clear';
    // Several ledges begin in each wave, and their growth overlaps the next wave.
    const waveStarts = [0, 0.18, 0.36, 0.55];
    const active = shuffleGrowthOrder(
      icePatches.filter(({ patch }) => !patch.hidden),
    );
    active.forEach((ledge, index) => {
      const wave = Math.floor((index * waveStarts.length) / active.length);
      const start = ledge.edge === 'overhang' || ledge.edge === 'toolbar'
        ? 0 : waveStarts[wave] + random(0, 0.055);
      ledge.start = start * iceDuration;
      ledge.duration = Math.min(1 - start, random(0.29, 0.41)) * iceDuration;
    });
  }
  function prepareIceArtwork(ledge, width, elapsed) {
    const { patch, edge, serial, coverage, fullWidth } = ledge;
    patch.innerHTML = iceRenderer.iceArtwork(
      edge === 'bottom',
      serial,
      width,
      coverage ?? 'full',
      fullWidth,
    );
    ledge.animations = [];
    ledge.playing = true;
    const grow = (element, start, end, opacities = [0, 1]) => {
      const delay = ledge.start + ledge.duration * start;
      const duration = ledge.duration * (end - start);
      if (elapsed >= delay + duration || typeof element.animate !== 'function') return;
      // Fade fixed artwork while the surrounding readability mask stays in place.
      const motion = element.animate(opacities.map((opacity) => ({ opacity })), {
        delay, duration, fill: 'backwards', easing: `steps(${Math.ceil(duration / 40)}, end)`,
      });
      motion.id = 'ice-growth';
      motion.currentTime = elapsed;
      ledge.animations.push(motion);
    };
    for (const [name, start, end] of [
      ['glaze', 0, 0.37],
      ['crystals', 0.11, 0.83],
      ['ridge', 0.2, 0.82],
      ['cap', 0.26, 1],
    ]) grow(patch.querySelector(`.ice-${name}`), start, end);
    const shortIcicles = patch.querySelector('.ice-short-icicles');
    if (shortIcicles) grow(shortIcicles, 0.13, 0.77, [0, 0.58, 0]);
    const clusters = shuffleGrowthOrder(patch.querySelectorAll('.ice-icicles'));
    clusters.forEach((cluster, rank) => {
      const start = 0.27 + (0.43 * rank) / clusters.length + random(0, 0.07);
      grow(cluster, start, Math.min(1, start + random(0.25, 0.4)));
    });
  }
  // Sculpt the existing accumulation around the heading without modifying its typography.
  const comparisonTitle = document.getElementById('comparisonTitle');
  function comparisonTitleRects() {
    if (!comparisonTitle || !comparisonTitle.textContent) return [];
    const range = document.createRange();
    range.selectNodeContents(comparisonTitle);
    return Array.from(range.getClientRects()).filter(
      (r) => r.width && r.height,
    );
  }
  // The chart renderer draws the time ticks and labels in its bottom 30 CSS pixels.
  // Canvas labels have no DOM text rectangles, so protect the axis explicitly.
  function chartAxisRects(target) {
    const rects = [];
    for (const id of ['i25Chart', 'i70Chart']) {
      const canvas = document.getElementById(id);
      if (!canvas || (target && !target.contains(canvas))) continue;
      const r = canvas.getBoundingClientRect();
      if (r.width && r.height)
        rects.push({
          left: r.left,
          right: r.right,
          top: Math.max(r.top, r.bottom - 30),
          bottom: r.bottom,
        });
    }
    return rects;
  }

  // Dim only the portions of a patch that intersect actual labels or controls.
  // Masks are recalculated after layout changes, never in the snowfall animation loop.
  function protectedRects(target, carveTitle = false) {
    const rects = [];
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (
        !node.textContent.trim() ||
        node.parentElement?.closest(
          '.ice-ledge,.snow-preview-layer,script,style',
        ) ||
        (carveTitle && node.parentElement?.closest('#comparisonTitle'))
      )
        continue;
      range.selectNodeContents(node);
      for (const rect of range.getClientRects())
        if (rect.width && rect.height) rects.push(rect);
    }
    for (const element of target.querySelectorAll(
      'button,a,select,input,[role="button"],[role="tab"]',
    )) {
      if (element.textContent.trim() && !element.matches('input,select'))
        continue;
      const rect = element.getBoundingClientRect();
      if (rect.width && rect.height) rects.push(rect);
    }
    return rects;
  }
  let readabilityTimer;
  let updateAllMasks = false;
  const dirtyMasks = new Set();
  const canRenderIce = () => holidayEnabled && !decorationsPaused &&
    !globeOpen && !document.hidden && !reduce.matches && iceEnabled;
  function updateReadability() {
    readabilityTimer = null;
    if (!canRenderIce()) return;
    const targets = updateAllMasks ? null : new Set(dirtyMasks);
    updateAllMasks = false;
    dirtyMasks.clear();
    const cache = new Map();
    let titleRects;
    const masks = [];
    for (const { patch, target, edge, nearby, animations } of icePatches) {
      if (
        !nearby ||
        !animations ||
        patch.hidden ||
        target === header ||
        (targets && !targets.has(target))
      )
        continue;
      const carveTitle = Boolean(
        comparisonTitle && target.contains(comparisonTitle),
      );
      if (!cache.has(target)) {
        const toolbar = target === dashboardToolbar;
        const selectors = toolbar
          ? 'button,#corridorSelectorLabel,#statusText'
          : '.incident-key button,.travel-time-day-range,.route-sign-exit,.route-sign-card > strong';
        const controls = Array.from(target.querySelectorAll(selectors), (control) =>
          control.getBoundingClientRect(),
        ).filter(({ width, height }) => width && height);
        cache.set(target, {
          text: toolbar ? [] : protectedRects(target, carveTitle),
          headings: carveTitle ? (titleRects ??= comparisonTitleRects()) : [],
          controls: [...chartAxisRects(target), ...controls],
        });
      }
      masks.push({
        patch,
        edge,
        ...cache.get(target),
        bounds: patch.getBoundingClientRect(),
      });
    }
    for (const { patch, ...mask } of masks) {
      iceRenderer.readabilityMask(patch, mask);
      if (!patch.hasAttribute('data-ice-ready')) patch.setAttribute('data-ice-ready', '');
    }
  }
  function scheduleReadability(targets) {
    if (targets) {
      for (const target of targets) dirtyMasks.add(target);
    } else {
      updateAllMasks = true;
    }
    queueReadability();
  }
  function queueReadability() {
    if (readabilityTimer == null && (updateAllMasks || dirtyMasks.size) && canRenderIce())
      readabilityTimer = setTimeout(updateReadability, 100);
  }
  if (typeof IntersectionObserver === 'function') {
    const ledges = new Map(
      icePatches
        .filter(({ target }) => target !== header)
        .map((ledge) => [ledge.patch, ledge]),
    );
    const strips = new Map(viewportDecorations.flatMap(({ edges }) => edges.map((edge) => [edge.canvas, edge])));
    const twinkleObserver = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (target === header) {
          headerOnscreen = isIntersecting;
          renderIce();
        } else strips.get(target).visible = isIntersecting;
      }
      syncTwinkles();
    });
    for (const canvas of strips.keys()) twinkleObserver.observe(canvas);
    twinkleObserver.observe(header);
    const observer = new IntersectionObserver(
      (entries) => {
        const entered = new Set();
        for (const { target, isIntersecting } of entries) {
          const ledge = ledges.get(target);
          ledge.nearby = isIntersecting;
          if (isIntersecting) entered.add(ledge.target);
        }
        renderIce();
        if (entered.size && holidayEnabled && !globeOpen) scheduleReadability(entered);
      },
      { rootMargin: '240px 0px' },
    );
    for (const [patch, ledge] of ledges) {
      ledge.nearby = false;
      observer.observe(patch);
    }
  }
  const iceTargets = [...new Set(icePatches.map(({ target }) => target))]
    .filter((target) => target !== header);
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver((entries) =>
      scheduleReadability(entries.map(({ target }) => target)),
    );
    for (const target of iceTargets) observer.observe(target);
  }
  if (typeof MutationObserver === 'function') {
    const observer = new MutationObserver((records) => {
      if (
        !holidayEnabled ||
        globeOpen ||
        document.hidden ||
        reduce.matches ||
        !iceEnabled
      )
        return;
      const visibleTargets = new Set();
      for (const { patch, target, nearby, animations } of icePatches) {
        if (target !== header && nearby && animations && !patch.hidden)
          visibleTargets.add(target);
      }
      if (!visibleTargets.size) return;
      const affected = new Set();
      for (const { target, type, addedNodes, removedNodes } of records) {
        const element = target.nodeType === 1 ? target : target.parentElement;
        if (
          !element ||
          element.closest('.ice-ledge,.snow-preview-layer,.postcard-decoration')
        )
          continue;
        if (
          type === 'childList' &&
          [...addedNodes, ...removedNodes].every(
            (node) =>
              node.nodeType === 1 &&
              node.matches('.ice-ledge,.snow-preview-layer,.postcard-decoration'),
          )
        )
          continue;
        for (const panel of visibleTargets) {
          if (panel.contains(element)) affected.add(panel);
        }
      }
      if (affected.size) scheduleReadability(affected);
    });
    for (const target of iceTargets) {
      observer.observe(target, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
  }
  document.fonts?.ready.then(() => scheduleReadability());
  function iceTime() {
    return iceStarted === undefined ? iceElapsed
      : Math.min(iceDuration, iceElapsed + performance.now() - iceStarted);
  }
  function setIcePlayback(ledge, playing, elapsed) {
    if (!ledge.animations || ledge.playing === playing) return;
    ledge.playing = playing;
    for (const motion of ledge.animations) {
      if (motion.playState === 'finished') continue;
      if (!playing) motion.pause();
      else if (elapsed >= motion.effect.getComputedTiming().endTime) motion.finish();
      else {
        motion.currentTime = elapsed;
        motion.play();
      }
    }
  }
  function scheduleIceWake(nextStart, elapsed) {
    if (iceWakeAt === nextStart) return;
    clearTimeout(iceWake);
    iceWakeAt = nextStart;
    if (nextStart < Infinity) {
      iceWake = setTimeout(() => {
        iceWakeAt = Infinity;
        renderIce();
      }, Math.ceil(nextStart - elapsed));
    }
  }
  function renderIce() {
    const state = iceEnabled ? 'on' : 'off';
    if (root.dataset.ice !== state) root.dataset.ice = state;
    if (!canRenderIce() || iceStarted === undefined) return;

    if (!iceInitialized) {
      scheduleIceGrowth();
      iceInitialized = true;
    }
    const elapsed = iceTime();
    const newLedges = [];
    let nextStart = Infinity;
    for (const ledge of icePatches) {
      const { patch, start, nearby, target } = ledge;
      if (patch.hidden) continue;
      const visible = target === header ? headerOnscreen : nearby;
      if (ledge.animations) {
        setIcePlayback(ledge, visible, elapsed);
      } else if (visible && start > elapsed) {
        nextStart = Math.min(nextStart, start);
      } else if (visible && iceRenderer) {
        const width = target.getBoundingClientRect().width;
        if (width) newLedges.push({ ledge, width });
      } else if (visible) {
        loadIceRenderer();
      }
    }
    for (const { ledge, width } of newLedges) {
      prepareIceArtwork(ledge, width, elapsed);
      if (elapsed > ledge.start + ledge.duration * 0.12) ledge.patch.classList.add('ice-entering');
    }
    if (newLedges.length) scheduleReadability(newLedges.map(({ ledge }) => ledge.target));
    // Only wake for a new ledge. Native keyframes handle everything between starts.
    scheduleIceWake(nextStart, elapsed);
  }
  function syncIceGrowth() {
    if (canRenderIce()) {
      iceStarted ??= performance.now();
      renderIce();
    } else if (iceStarted !== undefined) {
      iceElapsed = iceTime();
      iceStarted = undefined;
      scheduleIceWake(Infinity, iceElapsed);
      for (const ledge of icePatches) setIcePlayback(ledge, false, iceElapsed);
    }
  }
  // Scrolling defers ice and twinkle work while the pre-rendered snow keeps moving.
  const dashboard = document.querySelector('.dashboard-shell');
  const foregroundPointers = new Set();
  const quietPeriod = 400;
  let quietUntil = performance.now() + quietPeriod;
  let snowQuietUntil = quietUntil;
  let dashboardBusy = false;
  let mapMoving = false;
  let decorationsPaused = true;
  let snowPaused = true;
  let resumeDecorations;

  function syncForeground() {
    clearTimeout(resumeDecorations);
    resumeDecorations = undefined;
    const now = performance.now();
    const remaining = quietUntil - now;
    const snowRemaining = snowQuietUntil - now;
    const activeInput = dashboardBusy || foregroundPointers.size > 0;
    const paused = activeInput || mapMoving || remaining > 0;
    const pauseSnow = dashboardBusy || snowRemaining > 0;
    const decorationsChanged = decorationsPaused !== paused;
    if (decorationsChanged || snowPaused !== pauseSnow) {
      decorationsPaused = paused;
      snowPaused = pauseSnow;
      root.toggleAttribute('data-holiday-paused', paused && holidayEnabled);
      refresh();
      if (decorationsChanged && !paused) queueReadability();
    }
    const nextResume = snowRemaining > 0 ? snowRemaining : remaining;
    if (!activeInput && nextResume > 0) {
      resumeDecorations = setTimeout(syncForeground, Math.ceil(nextResume));
    }
  }

  function holdDecorations(pauseSnow = false) {
    quietUntil = performance.now() + quietPeriod;
    if (pauseSnow) snowQuietUntil = quietUntil;
    if (!decorationsPaused || (pauseSnow && !snowPaused) || resumeDecorations == null)
      syncForeground();
  }

  function isDashboardInput(event) {
    return (
      event.target instanceof Element &&
      !event.target.closest('.holiday-buttons,.snow-globe') &&
      Boolean(event.target.closest('.dashboard-shell,.site-header'))
    );
  }

  function isMapInput(target) {
    return Boolean(target.closest('#corridorMap, #zoneMapExpand, #zoneFinderToggle, button[data-chart-view]'));
  }

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!isDashboardInput(event)) return;
      if (isMapInput(event.target)) {
        holdDecorations(false);
        return;
      }
      if (event.pointerType === 'touch') return;
      foregroundPointers.add(event.pointerId);
      holdDecorations();
    },
    { capture: true, passive: true },
  );

  function releaseDashboardPointer(event) {
    if (foregroundPointers.delete(event.pointerId)) {
      holdDecorations();
      syncForeground();
    }
  }
  document.addEventListener('pointerup', releaseDashboardPointer, {
    capture: true,
    passive: true,
  });
  document.addEventListener('pointercancel', releaseDashboardPointer, {
    capture: true,
    passive: true,
  });
  window.addEventListener('blur', () => {
    if (!foregroundPointers.size) return;
    foregroundPointers.clear();
    holdDecorations();
    syncForeground();
  });

  for (const event of ['click', 'input']) {
    document.addEventListener(
      event,
      (action) => {
        if (isDashboardInput(action)) holdDecorations();
      },
      { capture: true, passive: true },
    );
  }

  document.addEventListener('wheel', (event) => {
    if (!isDashboardInput(event)) return;
    holdDecorations();
  }, { passive: true });

  // Direct input yields heavier effects without stopping snow.
  document.addEventListener('keydown', (event) => {
    if (isDashboardInput(event))
      holdDecorations();
  }, { passive: true });

  dashboard?.addEventListener('dashboard-history-drag', (event) => {
    foregroundPointers.add(event.detail);
    holdDecorations();
  });

  dashboard?.addEventListener(
    'pointermove',
    (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest('.maplibregl-map')
      )
        holdDecorations(false);
    },
    { passive: true },
  );

  document.addEventListener(
    'scroll',
    (event) => {
      if (event.target !== document && !isDashboardInput(event)) return;
      holdDecorations(false);
    },
    { capture: true, passive: true },
  );

  if (dashboard && typeof MutationObserver === 'function') {
    const comparison = document.getElementById('comparisonPanel');
    const map = document.getElementById('corridorMap');
    const syncBusyState = () => {
      const moving = Boolean(comparison?.hasAttribute('data-map-layout-moving') ||
        map?.hasAttribute('data-map-camera-moving'));
      // The expand button is busy while scrolling into position, not while fetching traffic.
      const busy = Boolean(dashboard.querySelector('[aria-busy="true"]:not(#zoneMapExpand)'));
      if (busy === dashboardBusy && moving === mapMoving) return;
      const trafficChanged = busy !== dashboardBusy;
      dashboardBusy = busy;
      mapMoving = moving;
      snowLayer.toggleAttribute('data-snow-drift-only', moving);
      holdDecorations(trafficChanged);
      syncForeground();
    };
    const busyObserver = new MutationObserver(syncBusyState);
    busyObserver.observe(dashboard, {
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-busy'],
    });
    if (comparison) busyObserver.observe(comparison, {attributeFilter: ['data-map-layout-moving']});
    if (map) busyObserver.observe(map, {attributeFilter: ['data-map-camera-moving']});
    syncBusyState();
  }
  syncForeground();

  reduce.addEventListener('change', () => {
    glowNeedsPaint = true;
    refresh();
    scheduleReadability();
  });
  document.addEventListener('visibilitychange', () => {
    root.toggleAttribute('data-holiday-hidden', document.hidden);
    refresh();
    scheduleReadability();
  });
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      invalidateTwinkles();
      refresh();
      scheduleReadability();
    }, 150);
  });
  function setHolidayMode(enabled) {
    if (!enabled) {
      clearTimeout(snowSettling);
      snowSettling = undefined;
      snowLayer.removeAttribute('data-snow-settled');
    }
    holidayEnabled = enabled;
    root.dataset.holidayMode = enabled ? 'on' : 'off';
    root.classList.toggle('winter-postcards', enabled);
    treeButton.setAttribute('aria-pressed', String(enabled));
    treeButton.title = enabled
      ? 'Turn holiday mode off'
      : 'Turn holiday mode on';
    globeButton.inert = !enabled;
    root.toggleAttribute('data-holiday-paused', enabled && decorationsPaused);
  }

  treeButton.addEventListener('click', () => {
    // Let the control move before measuring or painting the dashboard decorations.
    holdDecorations();
    setHolidayMode(!holidayEnabled);
    try {
      localStorage.setItem(holidayPreference, holidayEnabled ? 'on' : 'off');
    } catch {
      // Keep the current page's choice.
    }
  });
  setHolidayMode(holidayStartsOn);
})();
