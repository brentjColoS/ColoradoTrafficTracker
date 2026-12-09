(() => {
  const root = document.documentElement;
  const holidayScript = new URL(document.currentScript.src);
  const globeSceneryUrl = new URL('globe-mountain-pass.jpg', holidayScript);
  globeSceneryUrl.search = holidayScript.search;
  const reduce = window.BrowserMotion.media();
  const compact = matchMedia('(max-width: 48rem), (max-height: 44rem)');
  const header = document.querySelector('.site-header');
  const themeButton = header?.querySelector('#themeToggle');
  if (!themeButton) return;

  const holidayPreference = 'ctt-holiday-mode';
  let holidayEnabled = false;
  let holidayStartsOn = true;
  try {
    holidayStartsOn = localStorage.getItem(holidayPreference) !== 'off';
  } catch {
    // A restricted browser can still toggle the effects for this page.
  }
  const random = (min, max) => min + Math.random() * (max - min);
  const styles = {
    flurries: { density: 0.53, speed: 0.85, wind: 0.19 },
    snowfall: { density: 1, speed: 1, wind: 0.38 },
    squall: { density: 1.36, speed: 1.65, wind: 0.78 },
  };
  let currentMode = 'page',
    intensity = 'snowfall',
    globeOpen = false;
  function createScene(parent, kind) {
    const layer = document.createElement('div');
    layer.className = 'snow-preview-layer snow-preview-' + kind;
    layer.setAttribute('aria-hidden', 'true');
    const canvas = document.createElement('canvas');
    canvas.className = 'holiday-snow-canvas';
    layer.append(canvas);
    parent.prepend(layer);
    return {
      kind,
      layer,
      canvas,
      ctx: canvas.getContext('2d'),
      flakes: [],
      width: 0,
      height: 0,
    };
  }
  const scenes = [
    createScene(header, 'header'),
    createScene(document.body, 'viewport'),
  ];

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
  const globeRoad = [
    [357, 365],
    [26, 353],
    [96, 500],
    [486, 472],
  ];
  const liftRoute = [
    [330, 204],
    [429, 233],
    [533, 295],
  ];
  function paintMountainPass(ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, 465);
    sky.addColorStop(0, '#101c3b');
    sky.addColorStop(0.55, '#294468');
    sky.addColorStop(1, '#a2c7d1');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 600, 600);
    const moonlight = ctx.createRadialGradient(405, 139, 9, 405, 139, 112);
    moonlight.addColorStop(0, '#fff6d998');
    moonlight.addColorStop(1, '#ffddb500');
    ctx.fillStyle = moonlight;
    ctx.fillRect(290, 25, 230, 230);
    const disc = (x, y, r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    disc(405, 139, 29, '#ffedbd');
    disc(396, 130, 6, '#ecd9ad70');
    disc(419, 147, 4, '#e3cc9b72');
    const shape = (points, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const point of points.slice(1)) ctx.lineTo(...point);
      ctx.closePath();
      ctx.fill();
    };
    for (let index = 0; index < 65; index++) {
      const x = (index * 137.5) % 600,
        y = 17 + ((index * 81.3) % 238);
      disc(
        x,
        y,
        index % 9 === 0 ? 2 : 1,
        index % 3 === 0 ? '#d9f6ffab' : '#fff4d87b',
      );
    }
    shape(
      [
        [0, 369],
        [56, 257],
        [111, 283],
        [168, 204],
        [249, 293],
        [332, 190],
        [379, 227],
        [458, 205],
        [512, 278],
        [600, 226],
        [600, 430],
        [0, 430],
      ],
      '#59768d',
    );
    shape(
      [
        [0, 377],
        [73, 297],
        [114, 308],
        [219, 151],
        [306, 273],
        [348, 248],
        [437, 202],
        [493, 280],
        [537, 262],
        [600, 345],
        [600, 440],
        [0, 440],
      ],
      '#426278',
    );
    shape(
      [
        [114, 308],
        [219, 151],
        [306, 273],
        [262, 252],
        [250, 265],
        [221, 222],
        [189, 248],
        [175, 245],
      ],
      '#e0edf0',
    );
    shape(
      [
        [219, 151],
        [306, 273],
        [262, 252],
        [250, 265],
        [223, 219],
      ],
      '#a3c2d3',
    );
    shape(
      [
        [348, 248],
        [437, 202],
        [493, 280],
        [461, 260],
        [445, 265],
        [415, 238],
        [387, 253],
      ],
      '#d4e6ed',
    );
    shape(
      [
        [437, 202],
        [493, 280],
        [461, 260],
        [445, 265],
      ],
      '#9ab9c9',
    );
    // A broad snow face above the switchback leaves room for the rider's linked turns.
    const runSnow = ctx.createLinearGradient(204, 190, 330, 369);
    runSnow.addColorStop(0, '#f5fafb');
    runSnow.addColorStop(0.58, '#d0e5ec');
    runSnow.addColorStop(1, '#9bbed0');
    ctx.fillStyle = runSnow;
    ctx.beginPath();
    ctx.moveTo(218, 172);
    ctx.bezierCurveTo(268, 207, 268, 236, 308, 270);
    ctx.bezierCurveTo(337, 298, 334, 328, 374, 351);
    ctx.bezierCurveTo(331, 366, 252, 378, 218, 363);
    ctx.bezierCurveTo(221, 330, 200, 316, 189, 283);
    ctx.bezierCurveTo(188, 251, 193, 210, 218, 172);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(211, 206);
    ctx.bezierCurveTo(192, 250, 207, 307, 233, 330);
    ctx.moveTo(275, 250);
    ctx.bezierCurveTo(303, 264, 318, 291, 325, 316);
    ctx.strokeStyle = '#789fb480';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    const snowfield = ctx.createLinearGradient(0, 340, 0, 584);
    snowfield.addColorStop(0, '#aacdd9');
    snowfield.addColorStop(0.58, '#e1f0f4');
    snowfield.addColorStop(1, '#94bccc');
    ctx.fillStyle = snowfield;
    ctx.beginPath();
    ctx.moveTo(0, 377);
    ctx.bezierCurveTo(145, 339, 195, 397, 309, 359);
    ctx.bezierCurveTo(420, 323, 515, 344, 600, 372);
    ctx.lineTo(600, 600);
    ctx.lineTo(0, 600);
    ctx.fill();
    const tree = (x, y, height, festive = false) => {
      const width = height * 0.4;
      ctx.fillStyle = '#284858';
      ctx.fillRect(x - 2, y - 11, 4, 13);
      for (const [level, spread] of [
        [0.45, 0.73],
        [0.24, 0.89],
        [0, 1],
      ]) {
        const bottom = y - height * level;
        shape(
          [
            [x, bottom - height * 0.62],
            [x - width * spread, bottom],
            [x + width * spread, bottom],
          ],
          festive ? '#164b4c' : '#28515e',
        );
        shape(
          [
            [x, bottom - height * 0.62],
            [x - width * spread * 0.68, bottom - height * 0.13],
            [x - width * 0.12, bottom - height * 0.24],
            [x + width * spread * 0.58, bottom - height * 0.17],
          ],
          '#c8e3eb',
        );
      }
      if (festive) {
        for (const [ox, oy, color] of [
          [-0.14, 0.24, '#f8c866'],
          [0.14, 0.34, '#ff8480'],
          [-0.08, 0.46, '#8bf5dc'],
          [0.06, 0.61, '#ffce7d'],
        ]) {
          disc(x + ox * height, y - oy * height, 5, color + '35');
          disc(x + ox * height, y - oy * height, 2, color);
        }
      }
    };
    ctx.globalAlpha = 0.5;
    for (const [x, y, h] of [
      [47, 362, 30],
      [130, 337, 25],
      [168, 338, 34],
      [354, 338, 29],
      [377, 334, 27],
      [407, 329, 30],
      [435, 331, 36],
      [465, 338, 28],
      [494, 350, 37],
      [550, 363, 32],
    ])
      tree(x, y, h);
    ctx.globalAlpha = 1;
    for (const [x, y, h] of [
      [53, 393, 73],
      [88, 382, 49],
      [123, 360, 55],
      [153, 365, 37],
      [340, 359, 47],
      [378, 347, 48],
      [425, 370, 54],
      [507, 385, 65],
      [552, 408, 83],
    ])
      tree(x, y, h);
    const [entry, turnA, turnB, exit] = globeRoad;
    ctx.beginPath();
    ctx.moveTo(...entry);
    ctx.bezierCurveTo(...turnA, ...turnB, ...exit);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f7fdff';
    ctx.lineWidth = 44;
    ctx.stroke();
    ctx.strokeStyle = '#516975';
    ctx.lineWidth = 29;
    ctx.stroke();
    ctx.setLineDash([12, 13]);
    ctx.strokeStyle = '#ffdda9';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.setLineDash([]);
    const cabinGlow = ctx.createRadialGradient(395, 408, 1, 395, 408, 53);
    cabinGlow.addColorStop(0, '#ffd0788c');
    cabinGlow.addColorStop(1, '#ffd07800');
    ctx.fillStyle = cabinGlow;
    ctx.fillRect(342, 388, 106, 51);
    ctx.fillStyle = '#6a514a';
    ctx.fillRect(369, 377, 56, 36);
    ctx.fillStyle = '#735954';
    ctx.fillRect(411, 349, 9, 21);
    ctx.fillStyle = '#ebf4f6';
    ctx.fillRect(410, 347, 11, 3);
    shape(
      [
        [359, 383],
        [397, 353],
        [435, 383],
      ],
      '#503e40',
    );
    shape(
      [
        [355, 381],
        [397, 352],
        [440, 381],
        [430, 382],
        [397, 363],
        [364, 384],
      ],
      '#f2f8f8',
    );
    ctx.fillStyle = '#f8c67c';
    ctx.fillRect(379, 389, 11, 10);
    ctx.fillRect(403, 389, 11, 10);
    ctx.fillStyle = '#5b4b4b';
    ctx.fillRect(384, 389, 1, 10);
    ctx.fillRect(408, 389, 1, 10);
    tree(469, 427, 82, true);
    tree(99, 446, 90, true);
    tree(538, 444, 78);
    tree(57, 448, 71);
    shape(
      [
        [0, 483],
        [81, 497],
        [147, 531],
        [203, 532],
        [269, 546],
        [328, 531],
        [400, 528],
        [462, 501],
        [532, 501],
        [600, 474],
        [600, 600],
        [0, 600],
      ],
      '#d4e7ec',
    );
    tree(178, 532, 60);
    tree(427, 536, 57);
    paintLiftStructure(ctx);
  }
  function paintLiftStructure(ctx) {
    ctx.save();
    ctx.strokeStyle = '#203e55';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const [x, y] of liftRoute) {
      ctx.beginPath();
      ctx.moveTo(x, y + 37);
      ctx.lineTo(x, y);
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x + 7, y);
      ctx.stroke();
      ctx.fillStyle = '#c5deea';
      ctx.fillRect(x - 6, y - 3, 12, 2);
    }
    for (let section = 0; section < liftRoute.length - 1; section++) {
      const [left, top] = liftRoute[section],
        [right, bottom] = liftRoute[section + 1];
      ctx.beginPath();
      ctx.moveTo(left, top);
      ctx.quadraticCurveTo(
        (left + right) / 2,
        (top + bottom) / 2 + 13,
        right,
        bottom,
      );
      ctx.strokeStyle = '#253e57a8';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    ctx.restore();
  }
  function paintLift(ctx, time) {
    ctx.save();
    for (let chair = 0; chair < 4; chair++) {
      const position = (0.19 + chair * 0.25 - time * 0.039 + 1) % 1;
      const segment = Math.floor(position * 2),
        t = position * 2 - segment;
      const [left, top] = liftRoute[segment],
        [right, bottom] = liftRoute[segment + 1];
      const x = left + (right - left) * t,
        y = top + (bottom - top) * t + 26 * t * (1 - t);
      ctx.globalAlpha = Math.min(1, position * 24, (1 - position) * 24);
      ctx.strokeStyle = '#203e55';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 8);
      ctx.stroke();
      ctx.fillStyle = chair % 2 ? '#ae5864' : '#3a7b77';
      ctx.fillRect(x - 5, y + 8, 10, 6);
      ctx.fillStyle = '#ffda92';
      ctx.fillRect(x - 3, y + 9, 6, 2);
    }
    ctx.restore();
  }
  function paintChimneySmoke(ctx, time) {
    ctx.save();
    ctx.fillStyle = '#c6dce9';
    for (let i = 0; i < 5; i++) {
      const rise = (i / 5 + time * 0.27) % 1;
      ctx.globalAlpha = Math.sin(rise * Math.PI) * 0.24;
      ctx.beginPath();
      ctx.ellipse(
        415 + rise * 21,
        345 - rise * 35,
        2 + rise * 7,
        2 + rise * 3,
        -0.35,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();
  }
  function roadPoint(t) {
    const u = 1 - t;
    const weights = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [0, 1].map((axis) =>
      globeRoad.reduce(
        (sum, point, index) => sum + point[axis] * weights[index],
        0,
      ),
    );
  }
  function createGlobeSprite(width, height, paint, scale = 2) {
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(scale, scale);
    paint(ctx);
    return canvas;
  }

  function paintPlowBody(ctx) {
    const headlights = ctx.createLinearGradient(15, 0, 55, 0);
    headlights.addColorStop(0, '#fff5be69');
    headlights.addColorStop(1, '#fff5be00');
    ctx.fillStyle = headlights;
    ctx.beginPath();
    ctx.moveTo(15, -4);
    ctx.lineTo(55, -11);
    ctx.lineTo(55, 11);
    ctx.lineTo(15, 4);
    ctx.fill();
    ctx.fillStyle = '#17252e70';
    ctx.fillRect(-15, -8, 35, 18);
    ctx.fillStyle = '#1a292f';
    for (const wheel of [
      [-11, -9],
      [-11, 6],
      [7, -9],
      [7, 6],
    ])
      ctx.fillRect(...wheel, 6, 4);
    ctx.fillStyle = '#d97533';
    ctx.fillRect(-15, -6, 16, 12);
    ctx.fillStyle = '#f0a84b';
    ctx.fillRect(0, -7, 12, 14);
    ctx.fillStyle = '#57798b';
    ctx.fillRect(5, -5, 4, 10);
    ctx.fillStyle = '#f4d26e';
    ctx.fillRect(12, -5, 6, 10);
    ctx.fillStyle = '#e49739';
    ctx.fillRect(16, -10, 4, 20);
    ctx.fillStyle = '#fff5c9';
    ctx.fillRect(12, -5, 2, 2);
    ctx.fillRect(12, 3, 2, 2);
  }
  let plowSprite;
  function paintToyPlow(ctx, t, direction, blink) {
    const [x, y] = roadPoint(t),
      [nextX, nextY] = roadPoint(t + 0.005);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(
      Math.atan2(nextY - y, nextX - x) + (direction < 0 ? Math.PI : 0),
    );
    if (plowSprite === undefined) {
      plowSprite = createGlobeSprite(80, 28, (sprite) => {
        sprite.translate(20, 14);
        paintPlowBody(sprite);
      });
    }
    if (plowSprite) ctx.drawImage(plowSprite, -20, -14, 80, 28);
    else paintPlowBody(ctx);
    ctx.fillStyle = blink ? '#fff2b4' : '#d28727';
    ctx.beginPath();
    ctx.arc(1, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  function snowboardPoint(progress, run) {
    const amplitude = run.amplitude * Math.sin(Math.PI * progress);
    return [
      221 +
        73 * progress +
        amplitude * Math.sin(4 * Math.PI * progress + run.phase),
      209 + 134 * progress,
    ];
  }
  function paintSnowboarder(ctx, progress, run) {
    const [x, y] = snowboardPoint(progress, run);
    const [previousX, previousY] = snowboardPoint(
      Math.max(0, progress - 0.012),
      run,
    );
    const [nextX, nextY] = snowboardPoint(Math.min(1, progress + 0.012), run);
    const lean = Math.atan2(nextX - previousX, nextY - previousY);
    const jumpEnd = run.jump + 0.16;
    const jumpTime = Math.max(0, Math.min(1, (progress - run.jump) / 0.16));
    const air = 17 * Math.sin(jumpTime * Math.PI);
    ctx.save();
    if (progress > 0) {
      ctx.beginPath();
      for (const [from, to] of [
        [0, Math.min(progress, run.jump)],
        [jumpEnd, progress],
      ]) {
        if (to <= from) continue;
        ctx.moveTo(...snowboardPoint(from, run));
        const segments = Math.ceil((to - from) * 50);
        for (let i = 1; i <= segments; i++)
          ctx.lineTo(
            ...snowboardPoint(from + ((to - from) * i) / segments, run),
          );
      }
      ctx.strokeStyle = '#507c9699';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    if (
      progress > 0 &&
      progress < 1 &&
      (progress < run.jump || progress > jumpEnd)
    ) {
      const turn = Math.abs(Math.sin(progress * Math.PI * 4 + run.phase));
      const taper = Math.min(1, progress * 14, (1 - progress) * 12);
      for (let i = 0; i < 12; i++) {
        const trail = Math.max(0, progress - i * 0.006);
        if (trail > run.jump && trail < jumpEnd) continue;
        const [trailX, trailY] = snowboardPoint(trail, run);
        const slip = Math.sin(i * 2.4) * (5 + i * 1.7) * (0.45 + turn * 0.55);
        ctx.globalAlpha = taper * (0.8 - i * 0.048);
        ctx.fillStyle = '#f9fdff';
        ctx.beginPath();
        ctx.arc(
          trailX + slip,
          trailY - i * 0.78,
          1.4 + i * 0.14,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = air > 1 ? '#2b4a5333' : '#2b4a5366';
    ctx.beginPath();
    ctx.ellipse(x, y + 3, 17, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(x, y - air);
    ctx.rotate(lean * 0.25 + Math.sin(jumpTime * Math.PI * 2) * 0.24);
    if (snowboarderSprite === undefined) {
      snowboarderSprite = createGlobeSprite(40, 45, (sprite) => {
        sprite.translate(20, 42);
        paintSnowboarderBody(sprite);
      });
    }
    if (snowboarderSprite) ctx.drawImage(snowboarderSprite, -20, -42, 40, 45);
    else paintSnowboarderBody(ctx);
    ctx.restore();
  }

  let snowboarderSprite;
  function paintSnowboarderBody(ctx) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // One broad board, bent knees and a counterbalanced stance read clearly at globe scale.
    ctx.strokeStyle = '#1b414d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-15, -2);
    ctx.quadraticCurveTo(-13, 2, 12, 1);
    ctx.quadraticCurveTo(15, 0, 16, -3);
    ctx.stroke();
    ctx.strokeStyle = '#75c9bf';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, -1);
    ctx.quadraticCurveTo(1, 1, 13, 0);
    ctx.stroke();
    ctx.strokeStyle = '#23354c';
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.moveTo(-1, -13);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-8, -2);
    ctx.moveTo(0, -13);
    ctx.lineTo(8, -8);
    ctx.lineTo(7, -2);
    ctx.stroke();
    ctx.strokeStyle = '#8e2c45';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(-2, -14);
    ctx.lineTo(2, -27);
    ctx.stroke();
    ctx.strokeStyle = '#bf4961';
    ctx.lineWidth = 4.3;
    ctx.beginPath();
    ctx.moveTo(2, -25);
    ctx.lineTo(-6, -21);
    ctx.lineTo(-13, -24);
    ctx.moveTo(2, -25);
    ctx.lineTo(9, -21);
    ctx.lineTo(16, -25);
    ctx.stroke();
    ctx.fillStyle = '#f8bf63';
    ctx.fillRect(-1, -29, 8, 4);
    ctx.strokeStyle = '#f8bf63';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(1, -28);
    ctx.quadraticCurveTo(-5, -27, -10, -32);
    ctx.stroke();
    ctx.fillStyle = '#20364b';
    ctx.beginPath();
    ctx.arc(4, -33, 5.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c2f1ed';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(5, -33);
    ctx.lineTo(9, -33);
    ctx.stroke();
  }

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
    </section>`;
    document.body.append(dialog);
    const scenery = dialog.querySelector('.globe-scenery');
    const motion = dialog.querySelector('canvas');
    let ctx;
    function primeGlobeScenery() {
      if (!scenery.hasAttribute('src')) scenery.src = globeSceneryUrl.href;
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
      () => {
        const canvas = createGlobeSprite(600, 600, paintMountainPass, 1);
        if (canvas) scenery.replaceWith(canvas);
      },
      { once: true },
    );
    globeButton.addEventListener('pointerenter', primeGlobeScenery, {
      once: true,
    });
    globeButton.addEventListener('focus', primeGlobeScenery, { once: true });
    const globeObject = dialog.querySelector('.globe-object');
    const radius = 285;
    const snowFloor = (x) =>
      300 + Math.sqrt(Math.max(0, radius ** 2 - (x - 300) ** 2));
    let snowLayers;
    function createGlobeSnow() {
      const layers = [
        {
          count: 140,
          depth: 0.35,
          radius: 1.9,
          opacity: 0.55,
          suspended: 0.47,
        },
        { count: 150, depth: 0.65, radius: 3, opacity: 0.76, suspended: 0.38 },
        { count: 70, depth: 1, radius: 4.4, opacity: 0.9, suspended: 0.26 },
      ].map((layer) => ({
        ...layer,
        settledPath: new Path2D(),
        flakes: Array.from({ length: layer.count }, () => {
          const settled = Math.random() > layer.suspended,
            bank = random(3, 32);
          const x = settled ? random(113, 487) : random(96, 504);
          const y = settled ? snowFloor(x) - bank : random(139, 482);
          const phase = random(0, Math.PI * 2);
          return {
            x,
            y,
            bank,
            radius: random(0.8, layer.radius),
            phaseSin: Math.sin(phase),
            phaseCos: Math.cos(phase),
            vx: 0,
            vy: 0,
            settled,
          };
        }),
      }));
      for (const layer of layers) {
        for (const flake of layer.flakes) {
          if (flake.settled) addSettledFlake(layer, flake);
        }
      }
      return layers;
    }
    let frame,
      wobble,
      drag,
      ignoreClickUntil = 0,
      plow = 0.37,
      direction = 1,
      spin = 1;
    let run = { amplitude: 33, phase: 0, jump: 0.55 };
    function sizeGlobe() {
      ctx ??= motion.getContext('2d');
      if (!ctx) return;
      const side = motion.getBoundingClientRect().width;
      const resolution = Math.min(
        480,
        Math.max(240, Math.round(side * Math.min(devicePixelRatio, 1.25))),
      );
      if (motion.width === resolution) return;
      motion.width = motion.height = resolution;
      ctx.setTransform(resolution / 600, 0, 0, resolution / 600, 0, 0);
    }
    function stopGlobeAnimation() {
      cancelAnimationFrame(frame);
      wobble?.cancel();
    }
    function addSettledFlake(layer, flake) {
      const r = flake.radius * 0.75;
      const path = layer.settledPath;
      path.moveTo(flake.x + r, flake.y);
      path.arc(flake.x, flake.y, r, 0, Math.PI * 2);
    }

    function paintSnowLayer(layer) {
      ctx.fillStyle = '#f5fbff';
      ctx.globalAlpha = layer.opacity;
      ctx.beginPath();
      for (const flake of layer.flakes) {
        if (flake.settled) continue;
        ctx.moveTo(flake.x + flake.radius, flake.y);
        ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.globalAlpha = layer.opacity * 0.62;
      ctx.fill(layer.settledPath);
      ctx.globalAlpha = 1;
    }
    function paintBubble(time) {
      const sway = spin * 42 * Math.sin(time * 5.8) * Math.exp(-time * 1.25);
      const x = 300 + sway,
        y = 35 + sway * sway * 0.004;
      ctx.beginPath();
      ctx.ellipse(x, y, 12, 3.6, sway / 240, 0, Math.PI * 2);
      ctx.strokeStyle = '#b7dded66';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x - 2, y - 1.2, 6, 1.3, sway / 240, Math.PI, Math.PI * 2);
      ctx.strokeStyle = '#f5ffffc4';
      ctx.stroke();
    }
    function paintSnow(time, riderProgress = 0) {
      if (!ctx) return;
      ctx.clearRect(0, 0, 600, 600);
      paintSnowLayer(snowLayers[0]);
      paintLift(ctx, time);
      paintChimneySmoke(ctx, time);
      paintToyPlow(
        ctx,
        plow,
        direction,
        time === 0 || Math.floor(time * 3) % 2 === 0,
      );
      paintSnowboarder(ctx, riderProgress, run);
      paintSnowLayer(snowLayers[1]);
      paintSnowLayer(snowLayers[2]);
      paintBubble(time);
    }
    function updateSnow(time, step) {
      const whirl = spin * 1.65 * Math.exp(-time * 0.95);
      const gustSin = Math.sin(time * 2.2);
      const gustCos = Math.cos(time * 2.2);
      let airborne = false;
      for (const layer of snowLayers) {
        const gravity = 38 + layer.depth * 50;
        for (const flake of layer.flakes) {
          if (flake.settled) continue;
          const dx = flake.x - 300,
            dy = flake.y - 315;
          flake.vx +=
            (whirl * dy * 0.48 +
              (gustSin * flake.phaseCos + gustCos * flake.phaseSin) * 17 -
              flake.vx * 0.58) *
            step;
          flake.vy += (gravity - whirl * dx * 0.6 - flake.vy * 0.36) * step;
          flake.x += flake.vx * step;
          flake.y += flake.vy * step;
          const wallX = flake.x - 300,
            wallY = flake.y - 300;
          const distanceSquared = wallX * wallX + wallY * wallY;
          if (distanceSquared > radius * radius) {
            const distance = Math.sqrt(distanceSquared);
            const nx = wallX / distance,
              ny = wallY / distance;
            flake.x = 300 + nx * radius;
            flake.y = 300 + ny * radius;
            const outward = Math.max(0, flake.vx * nx + flake.vy * ny) * 1.22;
            flake.vx -= outward * nx;
            flake.vy -= outward * ny;
          }
          if (flake.y > 425 && flake.vy >= 0) {
            const floor = snowFloor(flake.x) - flake.bank;
            if (flake.y >= floor) {
              flake.y = floor;
              flake.settled = true;
              addSettledFlake(layer, flake);
              continue;
            }
          }
          airborne = true;
        }
      }
      return airborne;
    }
    function shakeGlobe(push = -spin, tilt = 0) {
      stopGlobeAnimation();
      frame = requestAnimationFrame(() => startGlobeMotion(push, tilt));
    }

    function startGlobeMotion(push, tilt) {
      if (!dialog.open || document.hidden) return;
      sizeGlobe();
      if (!ctx) return;
      snowLayers ??= createGlobeSnow();
      if (reduce.matches) {
        paintSnow(0, 0.78);
        return;
      }
      spin = Math.sign(push) || 1;
      wobble = globeObject.animate(
        [
          { transform: `rotate(${tilt}deg)` },
          {
            transform: `rotate(${spin * (2 + Math.abs(push) * 2)}deg)`,
            offset: 0.17,
          },
          { transform: `rotate(${-spin * 2.4}deg)`, offset: 0.43 },
          { transform: `rotate(${spin * 0.9}deg)`, offset: 0.7 },
          { transform: 'rotate(0deg)' },
        ],
        { duration: 730, easing: 'ease-out' },
      );
      run = {
        amplitude: random(29, 41),
        phase: random(-0.42, 0.42),
        jump: random(0.5, 0.58),
      };
      for (const layer of snowLayers) {
        const { flakes, depth } = layer;
        layer.settledPath = new Path2D();
        for (const flake of flakes) {
          const upward = flake.settled ? 1 : 0.57;
          flake.vx = flake.vx * 0.18 - spin * random(18, 104) + random(-32, 32);
          flake.vy =
            flake.vy * 0.16 - random(220, 390) * upward * (0.84 + depth * 0.16);
          flake.settled = false;
        }
      }
      const from = plow,
        to = from < 0.54 ? 0.74 : 0.34;
      direction = Math.sign(to - from);
      const interval = 1000 / 60;
      let firstFrame,
        lastFrame,
        nextPaint,
        airborne = true;
      function swirl(now) {
        firstFrame ??= now;
        nextPaint ??= now;
        if (now + 0.8 < nextPaint) {
          frame = requestAnimationFrame(swirl);
          return;
        }
        nextPaint = Math.max(nextPaint, now - interval) + interval;
        const time = (now - firstFrame) / 1000;
        const elapsed = (now - (lastFrame ?? now)) / 1000;
        lastFrame = now;
        for (
          let remaining = Math.min(0.066, elapsed);
          remaining > 0;
          remaining -= 1 / 30
        ) {
          airborne = updateSnow(time, Math.min(1 / 30, remaining));
        }
        const motionRatio = Math.min(1, time / 6.8);
        plow =
          from +
          (to - from) * motionRatio * motionRatio * (3 - 2 * motionRatio);
        const progress = Math.min(1, Math.max(0, (time - 0.6) / 6.0));
        paintSnow(time, progress * progress * (3 - 2 * progress));
        if (time < 8 || (airborne && time < 11))
          frame = requestAnimationFrame(swirl);
      }
      frame = requestAnimationFrame(swirl);
    }
    globeButton.addEventListener('click', () => {
      dialog.showModal();
      globeOpen = true;
      root.setAttribute('data-globe-open', '');
      refresh();
      primeGlobeScenery();
      shakeGlobe();
    });
    globeObject.addEventListener('click', (event) => {
      if (event.detail === 0 || performance.now() >= ignoreClickUntil)
        shakeGlobe();
    });
    globeObject.addEventListener('pointerdown', (event) => {
      if (reduce.matches || !event.isPrimary || event.button !== 0) return;
      ignoreClickUntil = 0;
      drag = { id: event.pointerId, start: event.clientX, tilt: 0 };
    });
    globeObject.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const distance = event.clientX - drag.start;
      if (!drag.tilt && Math.abs(distance) < 9) return;
      wobble?.cancel();
      globeObject.setPointerCapture(drag.id);
      drag.tilt = Math.max(-7, Math.min(7, distance * 0.095));
      globeObject.style.transform = `rotate(${drag.tilt}deg)`;
    });
    globeObject.addEventListener('pointerup', (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const { tilt } = drag;
      drag = null;
      globeObject.style.removeProperty('transform');
      if (!tilt) return;
      ignoreClickUntil = performance.now() + 250;
      shakeGlobe(Math.sign(tilt) * (1 + Math.abs(tilt) / 7), tilt);
    });
    globeObject.addEventListener('pointercancel', () => {
      drag = null;
      globeObject.style.removeProperty('transform');
    });
    dialog
      .querySelector('.globe-close')
      .addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      stopGlobeAnimation();
      drag = null;
      globeObject.style.removeProperty('transform');
      globeOpen = false;
      root.removeAttribute('data-globe-open');
      refresh();
      renderIce();
      scheduleReadability();
    });
    reduce.addEventListener('change', () => {
      if (dialog.open && !document.hidden) shakeGlobe();
    });
    document.addEventListener('visibilitychange', () => {
      if (!dialog.open) return;
      if (document.hidden) stopGlobeAnimation();
      else if (snowLayers) paintSnow(0, 0.78);
      else shakeGlobe();
    });
  }

  function createPostcardTwinkle(panel) {
    const decoration = document.createElement('span');
    decoration.className = 'postcard-twinkles';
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
      const canvas = document.createElement('canvas');
      canvas.className = 'postcard-edge postcard-edge-' + side;
      canvas.width = canvas.height = 1;
      decoration.append(canvas);
      return { canvas };
    });
    panel.append(decoration);
    return { target: panel, decoration, stripes, edges, nearby: true };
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
    const opacity = card.stripes.map((stripe) =>
      stripeOpacity(stripe, seconds),
    );
    for (const { ctx, width, height, stripes } of card.edges) {
      if (!stripes) continue;
      ctx.clearRect(0, 0, width, height);
      for (const [index, stripe] of stripes.entries()) {
        if (opacity[index] < 0.015) continue;
        ctx.globalAlpha = opacity[index];
        ctx.fillStyle = stripe.color;
        ctx.fill(stripe.path);
      }
    }
  }

  function createSnowflake(scene, initial = false) {
    const profile = styles[intensity];
    const headerOnly = scene.kind === 'header';
    const depth = Math.random();
    const near = depth > 0.88;
    const middle = depth > 0.36;
    const crystal = near && Math.random() < 0.45;
    const size = crystal
      ? random(5.5, 8.5)
      : near
        ? random(3.5, 5.5)
        : middle
          ? random(2.1, 3.8)
          : random(1.3, 2.4);
    const distance = scene.height + size * 5;
    const wind = random(-0.25, 1) * profile.wind * distance;
    return {
      size,
      crystal,
      distance,
      wind,
      x: random(-Math.max(0, wind), scene.width + Math.max(0, -wind)),
      opacity:
        random(0.62, 1) * (headerOnly ? 1 : near ? 0.63 : middle ? 0.5 : 0.36),
      rate:
        (random(17, 30) * (near ? 1.65 : middle ? 1.2 : 0.7) * profile.speed) /
        distance,
      progress: initial ? Math.random() : 0,
      sway: random(8, 32) * (near ? 1.4 : 0.7) * (headerOnly ? 0.45 : 1),
      phase: random(0, Math.PI * 2),
      turns: random(4, 8),
    };
  }

  function snowSprites(scene) {
    const palette = getComputedStyle(scene.layer);
    const sprites = document.createElement('canvas');
    sprites.width = 48;
    sprites.height = 24;
    const ctx = sprites.getContext('2d');
    // Rasterize the tiny flake textures once per palette, outside the animation loop.
    const dot = ctx.createRadialGradient(12, 11, 1, 12, 12, 12);
    dot.addColorStop(0.16, palette.getPropertyValue('--snow-core'));
    dot.addColorStop(0.48, palette.getPropertyValue('--snow-edge'));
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
    scene.sprites = sprites;
  }

  let activeSnow;
  let snowFrame;
  let lastSnowFrame;
  const snowPaintInterval = 1000 / 30;

  function drawSnow(now) {
    const scene = activeSnow;
    if (!scene) return;
    snowFrame = requestAnimationFrame(drawSnow);
    const elapsed = now - (lastSnowFrame ?? now - snowPaintInterval);
    if (elapsed < snowPaintInterval - 1) return;
    lastSnowFrame = now;
    const step = Math.min(elapsed, 70) / 1000;
    const { ctx, width, height, flakes, sprites } = scene;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < flakes.length; i++) {
      const flake = flakes[i];
      flake.progress += step * flake.rate;
      if (flake.progress >= 1) {
        flakes[i] = createSnowflake(scene);
        continue;
      }
      const p = flake.progress;
      const x =
        flake.x +
        flake.wind * p +
        Math.sin(flake.phase + p * flake.turns) * flake.sway;
      const y = -flake.size * 2 + flake.distance * p;
      if (
        x < -flake.size ||
        x > width + flake.size ||
        y < -flake.size ||
        y > height
      )
        continue;
      ctx.globalAlpha = flake.opacity * Math.min(1, p / 0.08, (1 - p) / 0.08);
      const size = flake.size;
      ctx.drawImage(
        sprites,
        flake.crystal ? 24 : 0,
        0,
        24,
        24,
        x,
        y,
        size,
        size,
      );
    }
  }

  function refresh() {
    syncTwinkles();
    const next =
      holidayEnabled &&
      !globeOpen &&
      !reduce.matches &&
      !document.hidden &&
      currentMode !== 'off'
        ? scenes[currentMode === 'page' ? 1 : 0]
        : null;
    if (activeSnow && activeSnow !== next) {
      cancelAnimationFrame(snowFrame);
      lastSnowFrame = undefined;
      activeSnow.layer.removeAttribute('data-snow-active');
    }
    if (!next?.ctx) {
      activeSnow = null;
      return;
    }
    const { width, height } = next.layer.getBoundingClientRect();
    if (!width || !height) return;
    const wasActive = activeSnow === next;
    activeSnow = next;
    const scale = Math.min(
      devicePixelRatio,
      1.4,
      Math.sqrt(1_200_000 / (width * height)),
    );
    const pixelWidth = Math.max(1, Math.round(width * scale));
    const pixelHeight = Math.max(1, Math.round(height * scale));
    if (
      next.width !== width ||
      next.height !== height ||
      next.intensity !== intensity ||
      next.canvas.width !== pixelWidth ||
      next.canvas.height !== pixelHeight
    ) {
      next.canvas.width = pixelWidth;
      next.canvas.height = pixelHeight;
      next.ctx.setTransform(
        pixelWidth / width,
        0,
        0,
        pixelHeight / height,
        0,
        0,
      );
      next.width = width;
      next.height = height;
      next.intensity = intensity;
      const density = styles[intensity].density;
      const count =
        next.kind === 'header'
          ? Math.min(26, Math.round((width / 75) * density))
          : Math.min(
              compact.matches ? 38 : 78,
              Math.max(12, Math.round(((width * height) / 17500) * density)),
            );
      next.flakes = Array.from({ length: count }, () =>
        createSnowflake(next, true),
      );
    }
    if (!next.sprites || next.theme !== root.dataset.theme) {
      snowSprites(next);
      next.theme = root.dataset.theme;
    }
    next.layer.setAttribute('data-snow-active', '');
    if (!wasActive) snowFrame = requestAnimationFrame(drawSnow);
  }

  if (typeof MutationObserver === 'function') {
    new MutationObserver(() => {
      invalidateTwinkles();
      if (activeSnow) refresh();
    }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  }
  // Each ledge has its own generated silhouette and growth schedule.
  const icePatches = [];
  let iceEnabled = true,
    iceInitialized = false,
    iceProgress = 0;
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const number = (value) => value.toFixed(1);
  function iceArtwork(bottom, serial, measuredWidth, coverage) {
    const width = Math.max(90, Math.min(2560, Math.round(measuredWidth))),
      height = 64;
    const count = width < 260 ? 1 : Math.floor(random(1, 4));
    const sections =
      coverage === 'full'
        ? [{ left: 0, right: width, taper: 0 }]
        : Array.from({ length: count }, (_, index) => {
            const space = width / count,
              length = space * random(0.42, 0.83);
            const left = index * space + random(0, space - length);
            return {
              left,
              right: left + length,
              taper: Math.min(55, length * 0.32),
            };
          });
    const coverageAt = (x) => {
      const section = sections.find(
        ({ left, right }) => x >= left && x <= right,
      );
      if (!section) return 0;
      if (!section.taper) return 1;
      const t = clamp(
        Math.min(x - section.left, section.right - x) / section.taper,
      );
      return t * t * (3 - 2 * t);
    };
    const knots = [{ x: 0, v: random(0.22, 0.92) }];
    for (let x = random(45, 135); x < width; x += random(55, 185))
      knots.push({ x, v: random(0.12, 1) });
    knots.push({ x: width, v: random(0.22, 0.94) });
    const volume = (x) => {
      const at = Math.max(0, Math.min(width, x));
      let i = 0;
      while (i < knots.length - 2 && knots[i + 1].x < at) i++;
      const a = knots[i],
        b = knots[i + 1],
        t = (at - a.x) / (b.x - a.x),
        ease = t * t * (3 - 2 * t);
      return a.v + (b.v - a.v) * ease;
    };
    const profile = (min, max, step, smooth = false) =>
      sections
        .map(({ left, right, taper }) => {
          const points = [];
          const spacing = taper ? Math.min(step, taper / 3) : step;
          for (let x = left; x < right; x += spacing)
            points.push({
              x,
              y:
                coverageAt(x) *
                (min + (max - min) * volume(x) * random(0.84, 1.16)),
            });
          points.push({
            x: right,
            y: coverageAt(right) * (min + (max - min) * volume(right)),
          });
          let path = `M${number(left)},0 H${number(right)} L${number(right)},${number(points.at(-1).y)}`;
          for (let i = points.length - 1; i > 0; i--) {
            const a = points[i],
              b = points[i - 1],
              d = (a.x - b.x) * 0.45;
            path += smooth
              ? ` C${number(a.x - d)},${number(a.y)} ${number(b.x + d)},${number(b.y)} ${number(b.x)},${number(b.y)}`
              : ` L${number(b.x)},${number(b.y)}`;
          }
          return path + ' Z';
        })
        .join(' ');
    const snowCap = () =>
      profile(3.5, 21, Math.max(9, Math.min(26, width / 15)), true);
    const clusters = Array.from({ length: Math.ceil(width / 210) }, () => []);
    let dendrites = '',
      specks = '',
      snowGrains = '';
    for (let x = 7; x < width - 5; x += random(9, 28)) {
      const covered = coverageAt(x),
        v = volume(x);
      if (covered < 0.5 || Math.random() > 0.42 + v * 0.57) continue;
      const top = 3 + v * random(4, 12),
        length =
          covered * random(12, 52) * (0.25 + v * 0.75) * (bottom ? 0.38 : 1),
        half = random(1.8, 5.6);
      const tip = x + random(-4, 4),
        end = top + length;
      const shape = `M${number(x - half)},${number(top)} Q${number(x)},${number(top - 3)} ${number(x + half)},${number(top)} Q${number(x + half * 0.65)},${number(top + length * 0.5)} ${number(tip)},${number(end)} Q${number(x - half * 0.48)},${number(top + length * 0.45)} ${number(x - half)},${number(top)}Z`;
      const cluster = clusters[Math.floor((x / width) * clusters.length)];
      cluster.push(
        `<path class="ice-glass" fill="url(#ice-glass-${serial})" d="${shape}"/><path class="ice-shine" d="M${number(x - half * 0.25)},${number(top + 1)} Q${number(x - half * 0.17)},${number(top + length * 0.38)} ${number(tip)},${number(top + length * 0.81)}"/>`,
      );
    }
    // Frost ferns branch outward from the edge in irregular, fine crystalline structures.
    for (let x = 10; x < width - 10; x += random(13, 32)) {
      const covered = coverageAt(x);
      if (covered < 0.35) continue;
      const length = covered * random(17, 43) * (0.3 + volume(x) * 0.7),
        drift = covered * random(-17, 17),
        tipX = x + drift;
      dendrites += `M${number(x)},1 L${number(tipX)},${number(length)}`;
      for (const t of [0.32, 0.56, 0.78]) {
        const bx = x + drift * t,
          by = 1 + (length - 1) * t,
          arm = random(4, 10) * (1 - t * 0.65);
        for (const sign of [-1, 1]) {
          const tx = bx + sign * arm,
            ty = by + arm * 0.78;
          dendrites += ` M${number(bx)},${number(by)} L${number(tx)},${number(ty)}`;
          dendrites += ` M${number((bx + tx) / 2)},${number((by + ty) / 2)} l${number(sign * arm * 0.45)},${number(-arm * 0.17)}`;
        }
      }
    }
    for (let i = 0; i < Math.min(180, Math.ceil(width / 5)); i++) {
      const x = random(0, width),
        covered = coverageAt(x);
      if (covered < 0.35) continue;
      const y = covered * random(1, 12) * (0.35 + volume(x) * 0.65);
      specks += `<circle class="ice-spark" cx="${number(x)}" cy="${number(y)}" r="${number(random(0.35, 1.35))}" opacity="${number(random(0.35, 0.9))}"/>`;
      snowGrains += `<circle class="ice-grain" cx="${number(x)}" cy="${number(y * 0.8)}" r="${number(random(0.4, 1.3))}" opacity="${number(random(0.12, 0.45))}"/>`;
    }
    const icicles = clusters
      .filter((cluster) => cluster.length)
      .map((cluster) => `<g class="ice-icicles">${cluster.join('')}</g>`)
      .join('');
    return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="ice-glass-${serial}"><stop offset="0" class="ice-glass-dark"/><stop offset=".28" class="ice-glass-light"/><stop offset=".54" class="ice-glass-mid"/><stop offset="1" class="ice-glass-dark"/></linearGradient><linearGradient id="ice-cap-${serial}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="ice-cap-light"/><stop offset=".65" class="ice-cap-light"/><stop offset="1" class="ice-cap-blue"/></linearGradient></defs><g class="ice-glaze"><path class="ice-under" d="${profile(2, 5, 6)}"/></g><g class="ice-crystals"><path class="ice-dendrite" d="${dendrites}"/></g>${icicles}<g class="ice-ridge"><path class="ice-under" d="${profile(8, 18, 7)}"/><path class="ice-surface" d="${profile(3, 12, 5)}"/>${specks}</g><g class="ice-cap"><path class="ice-snow-cap" fill="url(#ice-cap-${serial})" d="${snowCap()}"/>${snowGrains}</g></svg>`;
  }
  function addIce(target, edge, height) {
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
      nearby: true,
      serial: icePatches.length,
    });
    return patch;
  }
  const headerIce = addIce(header, 'overhang', 48);
  const dashboardToolbar = document.querySelector('.dashboard-toolbar');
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
  let headerOnscreen = true;
  let glowNeedsPaint = true;
  let twinkleTimer;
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
      if (!glowNeedsPaint) glowContext.clearRect(bulb.x, 0, 32, 32);
      const wave =
        animate && bulb.period
          ? (1 - Math.cos(2 * Math.PI * (bulb.phase + seconds / bulb.period))) /
            2
          : 0.42;
      glowContext.globalAlpha = 0.24 + 0.49 * wave;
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
    const canPaint = holidayEnabled && !globeOpen && !document.hidden;
    const animate = canPaint && !reduce.matches;
    if (!canPaint) return;
    if (twinkleGeometryDirty) {
      measureGlows();
      for (const card of viewportDecorations) card.measured = false;
      twinkleGeometryDirty = false;
    }
    const seconds = performance.now() / 1000;
    paintGlows(seconds, animate);
    if (!animate) return;
    let needsNextFrame = headerOnscreen && visibleBulbs.length > 0;
    for (const card of viewportDecorations) {
      if (!card.nearby) continue;
      if (!card.measured) card.measured = measurePostcard(card);
      if (!card.measured) continue;
      paintPostcard(card, seconds);
      needsNextFrame = true;
    }
    if (needsNextFrame) twinkleTimer = setTimeout(paintTwinkles, 1000 / 15);
  }

  function syncTwinkles() {
    const canPaint = holidayEnabled && !globeOpen && !document.hidden;
    root.toggleAttribute('data-twinkles-active', canPaint && !reduce.matches);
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
  for (const [selector, edge, height] of [
    ['#comparisonPanel', 'top', 54],
    ['#comparisonPanel', 'bottom', 38],
    ['#recent-incidents', 'top', 54],
    ['#recent-incidents', 'bottom', 39],
    ['#system-health', 'top', 45],
    ['#system-health', 'bottom', 31],
    ['#under-the-hood', 'top', 48],
    ['#under-the-hood', 'bottom', 32],
    ['.comparison-header', 'bottom', 24],
    ['.incident-key', 'bottom', 24],
  ])
    addIce(document.querySelector(selector), edge, height);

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
        icePatches.filter((ledge) => ledge.edge === edge),
      );
      const coverage = ['full', 'drifts', 'clear', 'drifts'];
      candidates.forEach((ledge, index) => {
        ledge.coverage =
          index < 3
            ? coverage[index]
            : coverage[Math.floor(random(0, coverage.length))];
      });
    }
    for (const ledge of icePatches) {
      const { patch } = ledge;
      for (const layer of ['--glaze', '--ridge', '--crystals', '--cap'])
        patch.style.removeProperty(layer);
      patch.hidden = ledge.coverage === 'clear';
      patch.replaceChildren();
      ledge.clusters = null;
    }
    // Several ledges begin in each wave, and their growth overlaps the next wave.
    const waveStarts = [0, 0.18, 0.36, 0.55];
    const active = shuffleGrowthOrder(
      icePatches.filter(({ patch }) => !patch.hidden),
    );
    active.forEach((ledge, index) => {
      const wave = Math.floor((index * waveStarts.length) / active.length);
      ledge.start =
        ledge.target === header ? 0 : waveStarts[wave] + random(0, 0.055);
      ledge.end = Math.min(1, ledge.start + random(0.29, 0.41));
    });
  }
  function prepareIceArtwork(ledge, width) {
    const { patch, edge, serial, coverage } = ledge;
    patch.innerHTML = iceArtwork(
      edge === 'bottom',
      serial,
      width,
      coverage ?? 'full',
    );
    ledge.clusters = [...patch.querySelectorAll('.ice-icicles')].map(
      (element) => ({ element }),
    );
    shuffleGrowthOrder(ledge.clusters).forEach((cluster, rank) => {
      cluster.start =
        0.17 + (0.5 * rank) / ledge.clusters.length + random(0, 0.07);
      cluster.end = Math.min(1, cluster.start + random(0.25, 0.4));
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
  const maskSignatures = new WeakMap();
  function readabilityMask(
    patch,
    edge,
    rects,
    carveRects = [],
    b = patch.getBoundingClientRect(),
  ) {
    if (!b.width || !b.height) return;
    const fades = [];
    for (const r of rects) {
      const left = r.left - 3,
        right = r.right + 3,
        top = r.top - 2.5,
        bottom = r.bottom + 2.5;
      if (
        right <= b.left - 7 ||
        left >= b.right + 7 ||
        bottom <= b.top - 7 ||
        top >= b.bottom + 7
      )
        continue;
      const y = edge === 'bottom' ? b.bottom - bottom : top - b.top;
      fades.push(
        `<rect x="${number(left - b.left)}" y="${number(y)}" width="${number(right - left)}" height="${number(bottom - top)}" rx="4"/>`,
      );
      if (fades.length >= 120) break;
    }
    const w = number(b.width),
      h = number(b.height);
    const recesses = [];
    for (const r of carveRects) {
      if (
        r.right <= b.left ||
        r.left >= b.right ||
        r.bottom <= b.top ||
        r.top >= b.bottom
      )
        continue;
      const left = r.left - b.left - 7,
        right = r.right - b.left + 7,
        far = b.height + 6,
        ramp = 28;
      const rim = Math.max(
        0,
        Math.min(
          b.height,
          edge === 'bottom' ? b.bottom - r.bottom - 3 : r.top - b.top - 3,
        ),
      );
      // The bank tapers to the thin ledge above (or below) the wording, with rounded shoulders.
      recesses.push(
        `<path fill="black" d="M${number(left - ramp)},${number(far)} C${number(left - ramp * 0.48)},${number(far)} ${number(left - ramp * 0.65)},${number(rim)} ${number(left)},${number(rim)} H${number(right)} C${number(right + ramp * 0.65)},${number(rim)} ${number(right + ramp * 0.48)},${number(far)} ${number(right + ramp)},${number(far)} Z"/>`,
      );
    }
    const signature =
      fades.length || recesses.length
        ? [w, h, ...fades, ...recesses].join('|')
        : '';
    if (maskSignatures.get(patch) === signature) return;
    maskSignatures.set(patch, signature);
    // A single feathered silhouette prevents overlapping labels from cutting holes in the ice.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><filter id="feather" filterUnits="userSpaceOnUse" x="-12" y="-12" width="${number(b.width + 24)}" height="${number(b.height + 24)}"><feGaussianBlur stdDeviation="2.8"/></filter></defs><mask id="m" maskUnits="userSpaceOnUse" mask-type="luminance" x="0" y="0" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="white"/><g fill="black" opacity=".64" filter="url(#feather)">${fades.join('')}</g>${recesses.join('')}</mask><rect width="${w}" height="${h}" fill="white" mask="url(#m)"/></svg>`;
    const value =
      fades.length || recesses.length
        ? `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
        : 'none';
    patch.style.maskImage = value;
  }
  let readabilityTimer;
  let headerIsSticky;
  let lastHeaderClip;
  function updateHeaderIce() {
    if (
      !holidayEnabled ||
      globeOpen ||
      document.hidden ||
      reduce.matches ||
      !iceEnabled ||
      currentMode === 'off'
    )
      return;
    const bounds = headerIce.getBoundingClientRect();
    if (!bounds.height || !headerIce.hasChildNodes()) return;
    const toolbarBounds = dashboardToolbar?.getBoundingClientRect();
    const available = toolbarBounds
      ? toolbarBounds.bottom - bounds.top
      : bounds.height - window.scrollY;
    const visibleHeight = Math.max(0, Math.min(bounds.height, available));
    const clip = number(bounds.height - visibleHeight);
    if (clip !== lastHeaderClip) {
      headerIce.style.clipPath = `inset(0 0 ${clip}px 0)`;
      lastHeaderClip = clip;
    }
    if (!visibleHeight || !dashboardToolbar) return;
    const controls = [
      ...dashboardToolbar.querySelectorAll(
        'button,#corridorSelectorLabel,#statusText',
      ),
    ];
    const clearance = controls
      .map((control) => control.getBoundingClientRect())
      .filter((r) => r.width && r.height);
    readabilityMask(headerIce, 'overhang', [], clearance, bounds);
  }
  function updateReadability() {
    readabilityTimer = null;
    if (
      !holidayEnabled ||
      globeOpen ||
      document.hidden ||
      reduce.matches ||
      !iceEnabled ||
      currentMode === 'off'
    )
      return;
    headerIsSticky = getComputedStyle(header).position === 'sticky';
    updateHeaderIce();
    const cache = new Map(),
      titleRects = comparisonTitleRects();
    const masks = [];
    for (const { patch, target, edge, nearby, clusters } of icePatches) {
      if (
        !nearby ||
        !clusters ||
        patch.hidden ||
        target === header ||
        currentMode !== 'page'
      )
        continue;
      const carveTitle = Boolean(
        comparisonTitle && target.contains(comparisonTitle),
      );
      if (!cache.has(target))
        cache.set(target, protectedRects(target, carveTitle));
      const recesses = [
        ...(carveTitle ? titleRects : []),
        ...chartAxisRects(target),
      ];
      masks.push([
        patch,
        edge,
        cache.get(target),
        recesses,
        patch.getBoundingClientRect(),
      ]);
    }
    for (const args of masks) readabilityMask(...args);
  }
  function scheduleReadability() {
    if (
      holidayEnabled &&
      !globeOpen &&
      !document.hidden &&
      readabilityTimer == null
    )
      readabilityTimer = setTimeout(updateReadability, 100);
  }
  let headerIceFrame;
  window.addEventListener(
    'scroll',
    () => {
      if (
        !headerIsSticky ||
        !holidayEnabled ||
        globeOpen ||
        headerIceFrame != null
      )
        return;
      headerIceFrame = requestAnimationFrame(() => {
        headerIceFrame = null;
        updateHeaderIce();
      });
    },
    { passive: true },
  );
  if (typeof IntersectionObserver === 'function') {
    const ledges = new Map(
      icePatches
        .filter(({ target }) => target !== header)
        .map((ledge) => [ledge.patch, ledge]),
    );
    const borders = new Map(
      viewportDecorations.map((card) => [card.target, card]),
    );
    const observer = new IntersectionObserver(
      (entries) => {
        let entered = false;
        for (const { target, isIntersecting } of entries) {
          if (target === header) {
            headerOnscreen = isIntersecting;
            continue;
          }
          const ledge = ledges.get(target);
          if (ledge) {
            ledge.nearby = isIntersecting;
            entered ||= isIntersecting;
          } else {
            borders.get(target).nearby = isIntersecting;
          }
        }
        syncTwinkles();
        if (entered && holidayEnabled && !globeOpen) {
          renderIce();
          scheduleReadability();
        }
      },
      { rootMargin: '120px 0px' },
    );
    for (const [patch, ledge] of ledges) {
      ledge.nearby = false;
      observer.observe(patch);
    }
    for (const [target, card] of borders) {
      card.nearby = false;
      observer.observe(target);
    }
    observer.observe(header);
  }
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(scheduleReadability);
    for (const target of new Set(icePatches.map((p) => p.target)))
      observer.observe(target);
    if (dashboardToolbar) observer.observe(dashboardToolbar);
  }
  if (typeof MutationObserver === 'function') {
    const observer = new MutationObserver((records) => {
      if (
        records.some(
          (r) =>
            !(
              r.target.nodeType === 1 ? r.target : r.target.parentElement
            )?.closest('.ice-ledge,.snow-preview-layer'),
        )
      )
        scheduleReadability();
    });
    const dashboard = document.querySelector('.dashboard-shell');
    if (dashboard)
      observer.observe(dashboard, {
        childList: true,
        subtree: true,
        characterData: true,
      });
  }
  document.fonts?.ready.then(scheduleReadability);
  const controls = document.createElement('aside');
  controls.id = 'snowPreviewControls';
  controls.innerHTML = `<details><summary class="snow-preview-title"><span class="snow-preview-icon" aria-hidden="true">❄</span><strong>Snow effects</strong></summary>
    <div class="snow-preview-controls-row"><span>Scope</span><button data-mode="off">Off</button><button data-mode="header">Header</button><button data-mode="page">Full page</button></div>
    <div class="snow-preview-controls-row"><span>Weather</span><button data-intensity="flurries">Flurries</button><button data-intensity="snowfall">Snowfall</button><button data-intensity="squall">Squall</button></div>
    <div class="snow-preview-controls-row"><span>Ice</span><button id="iceToggle" aria-pressed="true">Buildup on</button><button id="iceAdvance" title="Advance ice accumulation by 25%">+25%</button><button id="iceReset" title="Clear and start a new buildup pattern">Clear</button></div>
    <div class="ice-progress"><span>Accumulation</span><progress id="iceMeter" max="1" value="0" aria-label="Decorative ice accumulation"></progress><output id="icePercent">0%</output></div>
    <output id="snowResult" hidden></output>
  </details>`;
  document.body.append(controls);
  const result = controls.querySelector('#snowResult'),
    modeButtons = [...controls.querySelectorAll('[data-mode]')],
    intensityButtons = [...controls.querySelectorAll('[data-intensity]')];
  const iceMeter = controls.querySelector('#iceMeter'),
    icePercent = controls.querySelector('#icePercent'),
    iceToggle = controls.querySelector('#iceToggle');
  function updateIceLayer(element, property, value) {
    const rounded = String(Math.round(clamp(value) * 1000) / 1000);
    if (element.style.getPropertyValue(property) !== rounded)
      element.style.setProperty(property, rounded);
  }
  function renderIce() {
    const state = iceEnabled ? 'on' : 'off';
    if (root.dataset.ice !== state) root.dataset.ice = state;
    iceMeter.value = iceProgress;
    const percent = Math.round(iceProgress * 100) + '%';
    if (icePercent.textContent !== percent) icePercent.textContent = percent;
    if (
      !holidayEnabled ||
      globeOpen ||
      !iceEnabled ||
      reduce.matches ||
      currentMode === 'off'
    )
      return;

    // Measure new visible ledges before adding artwork or touching growth styles.
    const active = [];
    for (const ledge of icePatches) {
      const { patch, start, end, clusters, nearby, target } = ledge;
      if (
        !nearby ||
        patch.hidden ||
        (currentMode !== 'page' && target !== header)
      )
        continue;
      const p = clamp((iceProgress - start) / (end - start));
      if (!clusters && p === 0) continue;
      const width = clusters ? 0 : target.getBoundingClientRect().width;
      if (!clusters && !width) continue;
      active.push({ ledge, p, width });
    }
    for (const { ledge, p, width } of active) {
      if (width) prepareIceArtwork(ledge, width);
      const { patch, clusters } = ledge;
      updateIceLayer(patch, '--glaze', p * 3.5);
      updateIceLayer(patch, '--ridge', (p - 0.15) * 1.7);
      updateIceLayer(patch, '--crystals', (p - 0.12) * 1.35);
      updateIceLayer(patch, '--cap', (p - 0.18) * 1.7);
      for (const cluster of clusters) {
        updateIceLayer(
          cluster.element,
          '--icicles',
          (p - cluster.start) / (cluster.end - cluster.start),
        );
      }
    }
    if (active.some(({ width }) => width)) scheduleReadability();
  }
  iceToggle.onclick = () => {
    iceEnabled = !iceEnabled;
    iceToggle.setAttribute('aria-pressed', String(iceEnabled));
    iceToggle.textContent = iceEnabled ? 'Buildup on' : 'Buildup off';
    renderIce();
    scheduleReadability();
  };
  controls.querySelector('#iceAdvance').onclick = () => {
    iceProgress = clamp(iceProgress + 0.25);
    renderIce();
  };
  controls.querySelector('#iceReset').onclick = () => {
    iceProgress = 0;
    scheduleIceGrowth();
    renderIce();
    scheduleReadability();
  };
  let previousIceTick = performance.now();
  const iceDuration = { flurries: 180, snowfall: 90, squall: 36 };
  setInterval(() => {
    const now = performance.now(),
      seconds = Math.min(2, (now - previousIceTick) / 1000);
    previousIceTick = now;
    if (
      !holidayEnabled ||
      globeOpen ||
      !iceEnabled ||
      currentMode === 'off' ||
      document.hidden ||
      reduce.matches ||
      iceProgress >= 1
    )
      return;
    iceProgress = clamp(iceProgress + seconds / iceDuration[intensity]);
    renderIce();
  }, 1000);
  renderIce();
  function setMode(mode) {
    currentMode = mode;
    root.dataset.snow = holidayEnabled ? mode : 'off';
    modeButtons.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.mode === mode)),
    );
    refresh();
    if (holidayEnabled && mode !== 'off') renderIce();
    scheduleReadability();
  }
  function setIntensity(value) {
    intensity = value;
    intensityButtons.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.intensity === value)),
    );
    refresh();
  }
  function message() {
    result.hidden = !reduce.matches;
    result.textContent = reduce.matches
      ? 'Snow animation is paused by your motion setting.'
      : '';
  }
  modeButtons.forEach(
    (b) =>
      (b.onclick = () => {
        setMode(b.dataset.mode);
        message();
      }),
  );
  intensityButtons.forEach(
    (b) =>
      (b.onclick = () => {
        setIntensity(b.dataset.intensity);
        message();
      }),
  );
  reduce.addEventListener('change', () => {
    glowNeedsPaint = true;
    refresh();
    renderIce();
    message();
    scheduleReadability();
  });
  compact.addEventListener('change', () => {
    refresh();
    scheduleReadability();
  });
  document.addEventListener('visibilitychange', () => {
    root.toggleAttribute('data-holiday-hidden', document.hidden);
    refresh();
    if (!document.hidden) renderIce();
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
    twinkleGeometryDirty = true;
    holidayEnabled = enabled;
    root.dataset.holidayMode = enabled ? 'on' : 'off';
    root.classList.toggle('winter-postcards', enabled);
    treeButton.setAttribute('aria-pressed', String(enabled));
    treeButton.title = enabled
      ? 'Turn holiday mode off'
      : 'Turn holiday mode on';
    globeButton.inert = !enabled;
    controls.hidden = !enabled;
    if (enabled && !iceInitialized) {
      scheduleIceGrowth();
      iceInitialized = true;
    }
    previousIceTick = performance.now();
    setMode(currentMode);
  }

  treeButton.addEventListener('click', () => {
    setHolidayMode(!holidayEnabled);
    try {
      localStorage.setItem(holidayPreference, holidayEnabled ? 'on' : 'off');
    } catch {
      // Keep the current page's choice.
    }
  });
  setIntensity('snowfall');
  setHolidayMode(holidayStartsOn);
  message();
})();
