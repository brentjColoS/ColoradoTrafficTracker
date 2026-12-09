const random = (min, max) => min + Math.random() * (max - min);
const clamp = (value) => Math.max(0, Math.min(1, value));
const number = (value) => value.toFixed(1);

export function iceArtwork(bottom, serial, measuredWidth, coverage) {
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
    const section = sections.find(({ left, right }) => x >= left && x <= right);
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

const maskSignatures = new WeakMap();
export function readabilityMask(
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
