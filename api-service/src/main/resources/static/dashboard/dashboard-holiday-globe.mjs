const random = (min, max) => min + Math.random() * (max - min);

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
  ctx.rotate(Math.atan2(nextY - y, nextX - x) + (direction < 0 ? Math.PI : 0));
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
        ctx.lineTo(...snowboardPoint(from + ((to - from) * i) / segments, run));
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
      ctx.arc(trailX + slip, trailY - i * 0.78, 1.4 + i * 0.14, 0, Math.PI * 2);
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

export function paintGlobeScenery(canvas) {
  const ctx = canvas.getContext('2d');
  if (ctx) paintMountainPass(ctx);
}

export function attachGlobeMotion(dialog, reduce) {
  const motion = dialog.querySelector('canvas');
  let ctx;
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
        from + (to - from) * motionRatio * motionRatio * (3 - 2 * motionRatio);
      const progress = Math.min(1, Math.max(0, (time - 0.6) / 6.0));
      paintSnow(time, progress * progress * (3 - 2 * progress));
      if (time < 8 || (airborne && time < 11))
        frame = requestAnimationFrame(swirl);
    }
    frame = requestAnimationFrame(swirl);
  }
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
  dialog.addEventListener('close', () => {
    stopGlobeAnimation();
    drag = null;
    globeObject.style.removeProperty('transform');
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
  return { shake: shakeGlobe };
}
