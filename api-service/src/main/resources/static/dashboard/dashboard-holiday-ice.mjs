const random = (min, max) => min + Math.random() * (max - min);
const clamp = (value) => Math.max(0, Math.min(1, value));
const number = (value) => value.toFixed(1);

export function iceArtwork(bottom, serial, measuredWidth, coverage, fullWidth) {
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
    snowGrains = '',
    shortIcicles = '';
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
    shortIcicles += `M${number(x - half)},${number(top)} Q${number(x)},${number(top - 2)} ${number(x + half)},${number(top)} L${number(x + (tip - x) * 0.5)},${number(top + length * 0.44)}Z`;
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
  const shortLayer = shortIcicles ? `<path class="ice-short-icicles ice-glass" opacity="0" fill="url(#ice-glass-${serial})" d="${shortIcicles}"/>` : '';
  const icicles = clusters
    .filter((cluster) => cluster.length)
    .map((cluster) => `<g class="ice-icicles">${cluster.join('')}</g>`)
    .join('');
  // Keep the thin attachment line when a clearance removes deeper ice.
  const rim = fullWidth ? `<rect class="ice-mask-rim" width="${width}" height="6" fill="white"/>` : '';
  const mask = `<filter id="ice-feather-${serial}" filterUnits="userSpaceOnUse" x="-12" y="-12"><feGaussianBlur stdDeviation="2.8"/></filter>
    <filter id="ice-heading-feather-${serial}" class="ice-heading-feather" filterUnits="userSpaceOnUse" x="-40" y="-12"><feGaussianBlur stdDeviation="2.8"/></filter>
    <mask id="ice-readability-${serial}" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">
      <rect width="${width}" height="${height}" fill="white"/>
      <g class="ice-mask-space" fill="black">
        <g class="ice-mask-fades" opacity=".64" filter="url(#ice-feather-${serial})"/>
        <g class="ice-mask-headings" filter="url(#ice-heading-feather-${serial})"/>
        <g class="ice-mask-controls"/>
      </g>${rim}
    </mask>`;
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="ice-glass-${serial}"><stop offset="0" class="ice-glass-dark"/><stop offset=".28" class="ice-glass-light"/><stop offset=".54" class="ice-glass-mid"/><stop offset="1" class="ice-glass-dark"/></linearGradient><linearGradient id="ice-cap-${serial}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="ice-cap-light"/><stop offset=".65" class="ice-cap-light"/><stop offset="1" class="ice-cap-blue"/></linearGradient>${mask}</defs><g class="ice-artwork"><g class="ice-glaze"><path class="ice-under" d="${profile(2, 5, 6)}"/></g><g class="ice-crystals"><path class="ice-dendrite" d="${dendrites}"/></g>${shortLayer}${icicles}<g class="ice-ridge"><path class="ice-under" d="${profile(8, 18, 7)}"/><path class="ice-surface" d="${profile(3, 12, 5)}"/>${specks}</g><g class="ice-cap"><path class="ice-snow-cap" fill="url(#ice-cap-${serial})" d="${snowCap()}"/>${snowGrains}</g></g></svg>`;
}

const cutoutStates = new WeakMap();
const cutoutDuration = 180;
// A new cutout clears first, so shared text space never fills in mid-transition.
const cutoutFrames = [{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }];

function updateCutouts(group, shapes, animate) {
  let cutouts = cutoutStates.get(group);
  if (!cutouts) {
    cutouts = new Map();
    cutoutStates.set(group, cutouts);
  }
  const wanted = new Set(shapes);
  for (const [shape, cutout] of cutouts) {
    if (wanted.has(shape) || cutout.leaving) continue;
    const remove = () => {
      cutout.node.remove();
      cutouts.delete(shape);
    };
    if (!animate) {
      remove();
      continue;
    }
    if (!cutout.motion) {
      cutout.motion = cutout.node.animate(cutoutFrames, { duration: cutoutDuration, fill: 'both' });
      cutout.motion.currentTime = cutoutDuration;
    }
    cutout.leaving = true;
    cutout.motion.reverse();
    cutout.motion.onfinish = remove;
  }
  for (const shape of wanted) {
    const cutout = cutouts.get(shape);
    if (cutout) {
      if (cutout.leaving) {
        cutout.leaving = false;
        cutout.motion.onfinish = null;
        cutout.motion.reverse();
      }
      continue;
    }
    group.insertAdjacentHTML('beforeend', shape);
    const node = group.lastElementChild;
    const motion = animate
      ? node.animate(cutoutFrames, { duration: cutoutDuration, fill: 'both' })
      : null;
    cutouts.set(shape, { node, motion, leaving: false });
  }
}

function labelCutouts(rects, edge, b) {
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
  return fades;
}

function banksAround(rects, edge, b) {
  const recesses = [];
  for (const r of rects) {
    if (
      r.right <= b.left ||
      r.left >= b.right ||
      r.bottom <= b.top ||
      r.top >= b.bottom
    )
      continue;
    const rim = Math.max(
      0,
      Math.min(
        b.height,
        edge === 'bottom' ? b.bottom - r.bottom - 5 : r.top - b.top - 5,
      ),
    );
    recesses.push({ left: r.left - b.left - 8, right: r.right - b.left + 8, far: b.height + 6, rim });
  }
  return recesses;
}

function bankPath({ left, right, far, rim }) {
  const ramp = Math.min(28, (right - left) / 2);
  return `M${number(left - ramp)},${number(far)} C${number(left - ramp * 0.48)},${number(far)} ${number(left - ramp * 0.65)},${number(rim)} ${number(left)},${number(rim)} H${number(right)} C${number(right + ramp * 0.65)},${number(rim)} ${number(right + ramp * 0.48)},${number(far)} ${number(right + ramp)},${number(far)} Z`;
}

const headingBanks = new WeakMap();
function sweepHeadingBanks(group, banks, { width, height }, animate) {
  const cutouts = Array.from(group.children);
  const filter = group.ownerSVGElement.querySelector('.ice-heading-feather');
  const right = Math.min(width, Math.max(0, ...banks.map((bank) => bank.right),
    ...cutouts.map((cutout) => headingBanks.get(cutout)?.bank.right ?? 0)) + 36);
  const filterWidth = number(right + 52);
  const filterHeight = number(height + 24);
  if (filter.getAttribute('width') !== filterWidth) filter.setAttribute('width', filterWidth);
  if (filter.getAttribute('height') !== filterHeight) filter.setAttribute('height', filterHeight);
  if (!CSS.supports('clip-path', 'path("M0 0")')) {
    updateCutouts(group, banks.map((bank) => `<path d="${bankPath(bank)}"/>`), false);
    return;
  }
  for (let i = 0; i < Math.max(cutouts.length, banks.length); i++) {
    const bank = banks[i];
    const cutout = cutouts[i] ?? group.appendChild(document.createElementNS(group.namespaceURI, 'rect'));
    const previous = headingBanks.get(cutout);
    if (previous?.width !== right || previous?.height !== height) {
      cutout.setAttribute('width', right);
      cutout.setAttribute('height', height);
    }
    if (!bank && previous?.leaving) continue;
    const openBank = bank ?? previous.bank;
    const folded = `path("${bankPath({ ...openBank, right: openBank.left })}")`;
    const target = bank ? `path("${bankPath(bank)}")` : folded;
    if (bank && previous?.target === target && previous.width === right && previous.height === height) continue;
    const current = previous?.motion?.playState === 'running'
      ? getComputedStyle(cutout).clipPath
      : cutout.style.clipPath || folded;
    previous?.motion?.cancel();
    cutout.style.clipPath = target;
    if (!animate) {
      if (bank) headingBanks.set(cutout, { bank, width: right, height, target });
      else cutout.remove();
      continue;
    }
    // Keep the rectangle fixed and pace the feathered edge at about 30 updates per second.
    const motion = cutout.animate([{ clipPath: current }, { clipPath: target }], {
      duration: 520,
      easing: 'steps(16, end)',
    });
    headingBanks.set(cutout, { bank: openBank, width: right, height, target, motion, leaving: !bank });
    motion.onfinish = () => {
      if (bank) headingBanks.set(cutout, { bank, width: right, height, target });
      else cutout.remove();
    };
  }
}

const maskGeometry = new WeakMap();
export function readabilityMask(patch, { edge, text, controls, headings, bounds }) {
  const { width, height } = bounds;
  if (!width || !height) return;
  const svg = patch.querySelector('svg');
  const fades = labelCutouts(text, edge, bounds);
  const headingCuts = banksAround(headings, edge, bounds);
  const controlCuts = banksAround(controls, edge, bounds).map((bank) => `<path d="${bankPath(bank)}"/>`);
  const previous = maskGeometry.get(svg);
  if (!previous && !fades.length && !headingCuts.length && !controlCuts.length) return;
  const space = svg.querySelector('.ice-mask-space');
  if (previous?.width !== width || previous?.height !== height) {
    const viewBox = svg.viewBox.baseVal;
    space.setAttribute('transform', `scale(${viewBox.width / width} ${viewBox.height / height})`);
    const filter = svg.querySelector('filter');
    filter.setAttribute('width', number(width + 24));
    filter.setAttribute('height', number(height + 24));
    maskGeometry.set(svg, { width, height });
  }
  if (!previous) svg.querySelector('.ice-artwork').setAttribute('mask', `url(#${space.parentElement.id})`);
  // Leave the mask attached while its individual cutouts change.
  const animate = Boolean(previous) && typeof space.animate === 'function';
  updateCutouts(space.querySelector('.ice-mask-fades'), fades, animate);
  sweepHeadingBanks(space.querySelector('.ice-mask-headings'), headingCuts, bounds, animate);
  updateCutouts(space.querySelector('.ice-mask-controls'), controlCuts, false);
}
