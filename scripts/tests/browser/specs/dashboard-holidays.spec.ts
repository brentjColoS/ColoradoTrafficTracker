import type {Page} from '@playwright/test';
import {expect, test} from '../fixtures/dashboard';

async function waitForPausedFrame(element: Element) {
  // playState can report "paused" one frame before the browser commits the pause.
  await Promise.all(element.getAnimations().map(animation => animation.ready));
}

function watchHolidayRequests(page: Page) {
  const requested = new Set<string>();
  page.on('request', (request) => {
    const asset = new URL(request.url()).pathname.split('/').pop();
    if (asset === 'dashboard-holiday-globe.mjs' || asset === 'dashboard-holiday-ice.mjs' || asset === 'globe-mountain-pass.jpg') {
      requested.add(asset);
    }
  });
  return requested;
}

test('the tree switches the dashboard and slides between its two positions', async ({page, dashboard}) => {
  const tree = page.getByRole('button', {name: 'Holiday mode'});
  const openGlobe = page.getByRole('button', {name: 'Open the snow globe'});
  const root = page.locator('html');
  const lights = page.locator('.holiday-lights').first();
  const snowSurface = page.locator('.snow-preview-viewport[data-snow-active]');
  const headerControls = page.locator('.holiday-buttons');

  await page.goto(`${dashboard.url}/dashboard/why.html?snow=1`);
  await expect(tree).toHaveCount(0);
  await expect(openGlobe).toHaveCount(0);

  const holidayRequests = watchHolidayRequests(page);
  await page.goto(`${dashboard.url}/dashboard/`);
  await expect(tree).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.holiday-buttons')).toHaveCSS('transition-duration', '0s');
  await expect(root).toHaveClass(/winter-postcards/);
  await expect(page.locator('.corridor-summary-grid > .ice-bottom')).toHaveCount(0);
  await expect(lights).toBeVisible();
  await expect(snowSurface).toHaveCount(1);
  await expect(snowSurface).toBeVisible();
  await expect(snowSurface).toHaveCSS('z-index', '41');
  await expect(snowSurface).toHaveCSS('pointer-events', 'none');
  await expect(snowSurface.locator('.holiday-snow-sheet')).toHaveCount(2);
  await expect(snowSurface.locator('.holiday-snow-drift')).toHaveCSS('animation-timing-function', 'linear');
  await expect(snowSurface.locator('canvas')).toHaveCount(0);
  await expect(page.locator('.globe-glass canvas')).toHaveAttribute('width', '1');
  const globeModule = 'dashboard-holiday-globe.mjs';
  const globeScenery = 'globe-mountain-pass.jpg';
  expect(holidayRequests.has(globeModule)).toBe(false);
  expect(holidayRequests.has(globeScenery)).toBe(false);
  await openGlobe.click();
  const globe = page.getByRole('dialog', {name: 'Colorado Snow Globe'});
  await expect(globe).toBeVisible();
  await expect(globe.locator('canvas')).toHaveCount(1);
  await expect(globe.locator('.globe-scenery')).toBeVisible();
  await expect(globe.locator('canvas')).not.toHaveAttribute('width', '1');
  await expect.poll(() => holidayRequests.has(globeModule)).toBe(true);
  await expect.poll(() => holidayRequests.has(globeScenery)).toBe(true);
  await expect(globe.locator('.globe-frost')).toHaveCount(0);
  await expect(snowSurface).toHaveCount(0);
  await expect(root).not.toHaveAttribute('data-twinkles-active');
  await expect(page.locator('.holiday-light-spill')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(globe).toBeHidden();
  await expect(openGlobe).toBeFocused();
  await expect(openGlobe).toHaveCSS('opacity', '1');
  await expect(snowSurface).toHaveCount(1);
  await expect(root).toHaveAttribute('data-twinkles-active', '');
  const globeSlot = await openGlobe.boundingBox();
  expect(globeSlot).not.toBeNull();
  const headerWidth = (await headerControls.boundingBox())!.width;

  await tree.click();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(root).not.toHaveClass(/winter-postcards/);
  await expect(lights).toBeHidden();
  await expect(openGlobe).toHaveCount(0);
  await expect(snowSurface).toHaveCount(0);
  await expect.poll(async () => Math.abs((await tree.boundingBox())!.x - globeSlot!.x)).toBeLessThan(1);
  expect((await headerControls.boundingBox())!.width).toBe(headerWidth);
  await page.reload();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(tree.locator('.holiday-tree-light').first()).toHaveCSS('animation-name', 'holiday-tree-twinkle');

  await tree.click();
  await expect(tree).toHaveAttribute('aria-pressed', 'true');
  await expect(openGlobe).toBeVisible();
  await expect.poll(async () => (await tree.boundingBox())!.x + (await tree.boundingBox())!.width)
    .toBeLessThan((await openGlobe.boundingBox())!.x);

  await page.setViewportSize({width: 620, height: 800});
  const nav = await page.getByRole('navigation', {name: 'Primary navigation'}).boundingBox();
  const controls = await openGlobe.boundingBox();
  expect(nav!.y).toBeGreaterThanOrEqual(controls!.y + controls!.height);
});

test('holiday controls and the motion switch leave navigation links clear', async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto(`${dashboard.url}/dashboard/`);
  await expect(page.getByRole('button', {name: 'Holiday mode'})).toBeVisible();
  await expect(page.locator('[data-motion-toggle]')).toBeVisible();
  for (const width of [320, 390, 805, 851, 960, 1100, 1101, 1440]) {
    await page.setViewportSize({width, height: 900});
    const layout = await page.evaluate(async () => {
      // Read both rows in the same frame after the responsive rules take effect.
      await new Promise(requestAnimationFrame);
      const nav = document.querySelector('.site-nav')!;
      const links = nav.getBoundingClientRect();
      const controls = document.querySelector('.site-controls')!.getBoundingClientRect();
      return {width: innerWidth, clear: links.top >= controls.bottom || links.right <= controls.left,
        overflow: nav.scrollWidth - nav.clientWidth};
    });
    expect(layout.width).toBe(width);
    expect(layout.clear, `navigation clear of controls at ${width}px`).toBe(true);
    expect(layout.overflow, `links fit at ${width}px`).toBeLessThanOrEqual(1);
  }
});

test('overlay snow keeps falling while heavier effects yield to map movement', async ({page, dashboard}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto(`${dashboard.url}/dashboard/?corridor=I70`);
  const map = page.locator('#corridorMap');
  const comparison = page.locator('#comparisonPanel');
  const snow = page.locator('.snow-preview-viewport');
  const drift = snow.locator('.holiday-snow-drift');
  const flurry = snow.locator('.holiday-snow-flurry');
  const root = page.locator('html');
  const expand = page.locator('#zoneMapExpand');
  const bitmap = map.locator('canvas.maplibregl-canvas');
  const mapLayer = map.locator('.maplibregl-canvas-container');
  const bitmapWidth = () => bitmap.evaluate((canvas: HTMLCanvasElement) => canvas.width);
  await expect(bitmap).toBeVisible();
  await expect(snow).toHaveAttribute('data-snow-active', '');

  for (const pressed of ['true', 'false']) {
    const before = await bitmapWidth();
    await expand.click();
    await expect(expand).toHaveAttribute('aria-pressed', pressed);
    const panel = page.locator('#corridorMapPanel.zone-layout-moving');
    await expect(panel).toHaveCount(1);
    await panel.evaluate((node) => node.getAnimations().forEach(animation => animation.pause()));
    try {
      const firstTransform = await drift.evaluate(node => getComputedStyle(node).transform);
      await page.waitForTimeout(750);
      await expect(comparison).toHaveAttribute('data-map-layout-moving', '');
      await expect(root).toHaveAttribute('data-holiday-paused', '');
      await expect(root).not.toHaveAttribute('data-twinkles-active');
      await expect(snow).toHaveAttribute('data-snow-active', '');
      await expect(snow).toHaveAttribute('data-snow-drift-only', '');
      await expect(flurry).toHaveCSS('animation-play-state', 'paused');
      await expect(flurry).toBeHidden();
      await expect(drift).not.toHaveCSS('transform', firstTransform);
      expect(await bitmapWidth()).toBe(before);
      await expect(mapLayer).not.toHaveCSS('transform', 'none');
      await expect(map).toHaveAttribute('inert', '');
    } finally {
      await panel.evaluate((node) => node.getAnimations().forEach(animation => animation.finish()));
    }
    await expect(comparison).not.toHaveAttribute('data-map-layout-moving');
    await expect.poll(bitmapWidth).not.toBe(before);
    await expect(mapLayer).toHaveCSS('transform', 'none');
    await expect(map).not.toHaveAttribute('inert');
    await expect(snow).not.toHaveAttribute('data-snow-drift-only');
    await expect(drift).toHaveCSS('animation-play-state', 'running');
  }

  await map.locator('.maplibregl-ctrl-zoom-in').click();
  await expect(map).toHaveAttribute('data-map-camera-moving', '');
  await expect(drift).toHaveCSS('animation-play-state', 'running');
  await expect(flurry).toHaveCSS('animation-play-state', 'paused');
  await expect(root).toHaveAttribute('data-holiday-paused', '');
  await expect(map).not.toHaveAttribute('data-map-camera-moving');
  await expect(drift).toHaveCSS('animation-play-state', 'running');
});

test('a snow-off link keeps the other holiday effects and does not change the saved setting', async ({page, dashboard}) => {
  const overview = `${dashboard.url}/dashboard/`;
  const tree = page.getByRole('button', {name: 'Holiday mode'});
  const snow = page.locator('.snow-preview-viewport');
  await page.goto(`${overview}?snow=0&corridor=I70`);
  await expect(tree).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', {name: 'Open the snow globe'})).toBeVisible();
  await expect(page.locator('.ice-toolbar[data-ice-ready]')).toBeVisible();
  await expect(page.locator('.postcard-decoration').first()).toBeVisible();
  await expect(snow).toHaveCount(0);
  await page.reload();
  await expect(tree).toHaveAttribute('aria-pressed', 'true');
  await expect(snow).toHaveCount(0);

  await page.goto(`${overview}?snow=1&corridor=I70`);
  await expect(snow).toBeVisible();
  await tree.click();
  await page.reload();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(snow).toHaveCount(0);
});

test('an explicit snow-on link still follows the shared motion setting at phone width', async ({page, dashboard}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.emulateMedia({reducedMotion: 'reduce'});
  const holidayRequests = watchHolidayRequests(page);
  await page.goto(`${dashboard.url}/dashboard/?snow=1`);
  const tree = page.getByRole('button', {name: 'Holiday mode'});
  await expect(tree).toBeInViewport();
  await expect(tree).toHaveCSS('transition-property', 'none');
  await expect(tree.locator('.holiday-tree-light').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('html')).toHaveClass(/winter-postcards/);
  const snowSurface = page.locator('.snow-preview-viewport');
  await expect(snowSurface).toBeHidden();
  await expect(page.locator('.postcard-decoration').first()).toBeVisible();
  await expect(page.locator('.postcard-edge').first()).toBeHidden();
  const iceRequested = () => holidayRequests.has('dashboard-holiday-ice.mjs');
  expect(iceRequested()).toBe(false);

  await page.getByRole('button', {name: 'Open the snow globe'}).click();
  const globe = page.getByRole('dialog', {name: 'Colorado Snow Globe'});
  await expect(globe.getByRole('button', {name: 'Shake the snow globe'})).toBeInViewport();
  await expect(globe.getByText('Swipe the glass or press Shake globe')).toBeHidden();
  await globe.getByRole('button', {name: 'Close the snow globe'}).click();
  await page.getByRole('button', {name: /Enable motion despite browser/}).click();
  await expect(snowSurface).toBeVisible();
  const topEdge = page.locator('.postcard-edge-top canvas').first();
  await expect(topEdge).toBeVisible();
  const edgeHeight = () => topEdge.evaluate((el) => (el as HTMLCanvasElement).height);
  await expect.poll(edgeHeight).toBeGreaterThan(1);
  await expect.poll(edgeHeight).toBeLessThanOrEqual(5);
  await expect(page.locator('.ice-overhang svg')).toHaveCount(1);
  await expect.poll(iceRequested).toBe(true);
});

test('the globe fits at laptop and short landscape heights', async ({page, dashboard}) => {
  await page.goto(`${dashboard.url}/dashboard/`);
  const openGlobe = page.getByRole('button', {name: 'Open the snow globe'});
  const globe = page.getByRole('dialog', {name: 'Colorado Snow Globe'});
  for (const viewport of [{width: 1280, height: 720}, {width: 844, height: 390}]) {
    await page.setViewportSize(viewport);
    await openGlobe.click();
    await expect(globe.getByRole('button', {name: 'Shake the snow globe'})).toBeInViewport();
    await expect(globe.getByText('Swipe the glass or press Shake globe')).toBeInViewport();
    expect(await globe.evaluate((dialog) => dialog.scrollHeight)).toBe(
      await globe.evaluate((dialog) => dialog.clientHeight),
    );
    await page.keyboard.press('Escape');
    await expect(openGlobe).toBeFocused();
  }
});

test('ice grows between updates and holds its current layer while traffic is busy', async ({page, dashboard}) => {
  await page.goto(`${dashboard.url}/dashboard/`);
  const glaze = page.locator('.ice-toolbar[data-ice-ready] .ice-glaze');
  await expect(glaze).toBeVisible();
  const opacity = () => glaze.evaluate(element => Number(getComputedStyle(element).opacity));
  const growth = () => glaze.evaluate(element => element.getAnimations().find(motion => motion.id === 'ice-growth')?.playState);
  await expect.poll(growth).toBe('running');
  const first = await opacity();
  await expect.poll(opacity).toBeGreaterThan(first);

  const sync = page.getByRole('button', {name: 'Sync now', exact: true});
  await sync.evaluate(button => button.setAttribute('aria-busy', 'true'));
  try {
    await expect.poll(growth).toBe('paused');
    await glaze.evaluate(waitForPausedFrame);
    const held = await opacity();
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 180)));
    expect(await opacity()).toBe(held);
  } finally {
    await sync.evaluate(button => button.removeAttribute('aria-busy'));
  }
  await expect.poll(growth).toBe('running');
});

test('chart ledges ice across their full span while the title clearance sweeps', async ({page, dashboard}) => {
  // The last randomized ice wave can begin about 22 seconds after the page mounts.
  test.setTimeout(45_000);
  await page.goto(`${dashboard.url}/dashboard/`);
  const ledge = page.locator('#comparisonPanel > .ice-top');
  const mask = ledge.locator('mask');
  const headingCuts = mask.locator('.ice-mask-headings rect');
  await expect(headingCuts).toHaveCount(1, {timeout: 28_000});
  const originalMask = await mask.elementHandle();
  const selectAndMeasureSweep = async (button: string, title: string) => {
    // Start sampling before the click and read the short-lived animation in the
    // same browser frame that finds it, even on a busy CI runner.
    const [sample] = await Promise.all([
      page.waitForFunction((nextTitle) => {
        if (document.querySelector('#comparisonTitle')?.textContent !== nextTitle) return false;
        const cut = document.querySelector('#comparisonPanel > .ice-top mask .ice-mask-headings rect');
        const motion = cut?.getAnimations()[0];
        if (!motion?.effect || !cut) return false;
        const duration = Number(motion.effect.getTiming().duration);
        motion.pause();
        const widths = [0, 0.25, 0.5, 0.75, 1].map((phase) => {
          motion.currentTime = phase * duration;
          return Number(getComputedStyle(cut).clipPath.match(/H\s*([-\d.]+)/)?.[1]);
        });
        motion.finish();
        return widths;
      }, title, {timeout: 5_000}),
      page.getByRole('button', {name: button, exact: true}).click(),
    ]);
    const widths = await sample.jsonValue();
    if (!widths) throw new Error(`No ice sweep was sampled for ${title}`);
    return widths;
  };

  const widening = await selectAndMeasureSweep('I-70, east–west corridor', 'I-70 Mountain–Denver Speed vs 3-Month Baseline');
  expect(widening.every((width, i) => i === 0 || width > widening[i - 1])).toBe(true);
  expect(await mask.evaluate((current, previous) => current === previous, originalMask)).toBe(true);
  await expect(ledge).toBeVisible();

  const narrowing = await selectAndMeasureSweep('Both Corridors', 'Corridor Speed vs 3-Month Baseline');
  expect(narrowing.every((width, i) => i === 0 || width < narrowing[i - 1])).toBe(true);
  expect(narrowing.at(-1)).toBeCloseTo(widening[0], 0);
  expect(await mask.evaluate((current, previous) => current === previous, originalMask)).toBe(true);

  for (const bank of [ledge, page.locator('.comparison-header > .ice-bottom')]) {
    const cap = bank.locator('.ice-cap path');
    await expect(cap).toHaveCount(1, {timeout: 24_000});
    const {viewBoxWidth, ...coverage} = await cap.evaluate((path: SVGPathElement) => {
      const box = path.getBBox();
      const width = path.ownerSVGElement!.viewBox.baseVal.width;
      return {
        left: box.x,
        width: box.width,
        viewBoxWidth: width,
        sections: path.getAttribute('d')!.split('M').length - 1,
        rimWidth: Number(path.ownerSVGElement!.querySelector('.ice-mask-rim')?.getAttribute('width')),
      };
    });
    expect(coverage).toEqual({left: 0, width: viewBoxWidth, sections: 1, rimWidth: viewBoxWidth});
  }
});

test('full-page snowfall keeps moving on clicks and yields to loading', async ({ page, dashboard }) => {
  await page.goto(`${dashboard.url}/dashboard/`);
  const root = page.locator('html');
  const surface = page.locator('.snow-preview-viewport[data-snow-active]');
  const snowLayer = page.locator('.snow-preview-viewport');
  const drift = snowLayer.locator('.holiday-snow-drift');
  const flurry = snowLayer.locator('.holiday-snow-flurry');
  const refresh = page.getByRole('button', {name: 'Sync now', exact: true});
  await expect(page.locator('#snowPreviewControls')).toHaveCount(0);
  await expect(surface).toBeVisible();
  await expect(surface.locator('canvas')).toHaveCount(0);
  await expect(drift).toHaveCSS('background-image', /^url\("data:image\/png/);
  const firstTransform = await drift.evaluate((el) => getComputedStyle(el).transform);
  await expect(drift).not.toHaveCSS('transform', firstTransform);
  await expect(flurry).toHaveCSS('animation-play-state', 'running');

  const chart = page.locator('#i25Chart');
  await chart.scrollIntoViewIfNeeded();
  await expect(surface).toBeVisible();
  const box = (await chart.boundingBox())!;
  const y = box.y + box.height * 0.35;
  await page.mouse.move(box.x + box.width * 0.25, y);
  await page.mouse.move(box.x + box.width * 0.75, y, {steps: 8});
  await expect(root).not.toHaveAttribute('data-holiday-paused');
  await expect(surface).toBeVisible();
  await page.mouse.down();
  try {
    await page.mouse.move(box.x + box.width * 0.5, y, {steps: 3});
    await expect(root).toHaveAttribute('data-holiday-paused', '');
    expect(await surface.count()).toBe(1);
    const heldTransform = await drift.evaluate((el) => getComputedStyle(el).transform);
    await expect(drift).not.toHaveCSS('transform', heldTransform);
  } finally {
    await page.mouse.up();
  }
  await expect(surface).toBeVisible();

  const corridor = page.getByRole('button', {name: 'I-70, east–west corridor'});
  await corridor.click();
  await expect(corridor).toHaveAttribute('aria-pressed', 'true');
  await expect(root).toHaveAttribute('data-holiday-paused', '');
  expect(await surface.count()).toBe(1);
  await expect(root).not.toHaveAttribute('data-twinkles-active');
  await expect(page.locator('.holiday-light-spill')).toBeVisible();
  await expect(surface).toBeVisible();

  await refresh.evaluate((button) => button.setAttribute('aria-busy', 'true'));
  try {
    await expect(root).toHaveAttribute('data-holiday-paused', '');
    await expect(surface).toHaveCount(0);
    await expect(snowLayer).toBeVisible();
    await drift.evaluate(waitForPausedFrame);
    const heldFrame = await drift.evaluate((el) => getComputedStyle(el).transform);
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 550)));
    await expect(surface).toHaveCount(0);
    expect(await drift.evaluate((el) => getComputedStyle(el).transform)).toBe(heldFrame);
  } finally {
    await refresh.evaluate((button) => button.removeAttribute('aria-busy'));
  }
  await expect(surface).toBeVisible();

  const rim = page.locator('.site-header > .ice-overhang');
  const toolbarIce = page.locator('.dashboard-toolbar > .ice-toolbar');
  await expect(rim.locator('svg')).toHaveCount(1);
  await expect(toolbarIce).toHaveAttribute('data-ice-ready', '');
  await page.evaluate(() => scrollTo({top: 0, behavior: 'instant'}));
  await expect(root).not.toHaveAttribute('data-holiday-paused');
  const rimClip = await rim.evaluate((element) => getComputedStyle(element).clipPath);
  const topAtRest = (await toolbarIce.boundingBox())!.y;
  const chartHeading = (await page.locator('#comparisonTitle').boundingBox())!;
  await page.mouse.move(chartHeading.x + 10, chartHeading.y + 3);
  const beforeScroll = await drift.evaluate((el) => getComputedStyle(el).transform);
  await page.mouse.wheel(0, 350);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
  await expect(root).toHaveAttribute('data-holiday-paused', '');
  await expect(surface).toBeVisible();
  await expect(drift).not.toHaveCSS('transform', beforeScroll);
  await expect(rim).toHaveCSS('clip-path', rimClip);
  expect((await toolbarIce.boundingBox())!.y).toBeLessThan(topAtRest - 300);
  await page.evaluate(() => scrollTo({top: 0, behavior: 'instant'}));
  await expect(rim).toHaveCSS('clip-path', rimClip);
  expect((await toolbarIce.boundingBox())!.y).toBeCloseTo(topAtRest, 0);
  await expect(surface).toBeVisible();
  await expect(snowLayer).toHaveAttribute('data-snow-settled', '', {timeout: 16_000});
  await expect(flurry).toHaveCSS('opacity', '0');
  await expect(flurry).toHaveCSS('animation-play-state', 'paused');
  await expect(drift).toHaveCSS('animation-play-state', 'running');
});
test('lighter page snow persists and can be restored', async ({ page, dashboard }) => {
  await page.goto(`${dashboard.url}/dashboard/`);
  const openGlobe = page.getByRole('button', { name: 'Open the snow globe' });
  const layer = page.locator('.snow-preview-viewport');
  await expect(layer.locator('.holiday-snow-sheet')).toHaveCount(2);
  await openGlobe.click();
  const lighter = page.getByLabel('Lighter page snow (fewer animated layers)');
  await expect(lighter).not.toBeChecked();
  await lighter.check();
  await expect(layer.locator('.holiday-snow-sheet')).toHaveCount(1);
  await expect(layer.locator('.holiday-snow-drift')).toHaveCSS('--snow-tile-width', '400px');
  await page.getByRole('button', { name: 'Close the snow globe' }).click();
  const surface = page.locator('.snow-preview-viewport[data-snow-active]');
  await expect(surface).toBeVisible();
  const chart = page.locator('#i25Chart');
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  expect(await surface.count()).toBe(1);
  const lightDrift = layer.locator('.holiday-snow-drift');
  const heldTransform = await lightDrift.evaluate((el) => getComputedStyle(el).transform);
  await expect(lightDrift).not.toHaveCSS('transform', heldTransform);
  await page.mouse.up();
  await page.keyboard.press('ArrowDown');
  const afterKey = await lightDrift.evaluate((el) => getComputedStyle(el).transform);
  await expect(lightDrift).not.toHaveCSS('transform', afterKey);
  await page.mouse.wheel(0, 50);
  const afterWheel = await lightDrift.evaluate((el) => getComputedStyle(el).transform);
  await expect(lightDrift).not.toHaveCSS('transform', afterWheel);
  await page.reload();
  await expect(layer.locator('.holiday-snow-sheet')).toHaveCount(1);
  await openGlobe.click();
  await expect(lighter).toBeChecked();
  await lighter.uncheck();
  await expect(layer.locator('.holiday-snow-sheet')).toHaveCount(2);
});
