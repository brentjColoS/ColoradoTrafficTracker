import type {Page} from '@playwright/test';
import {expect, test} from '../fixtures/dashboard';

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

test('the tree switches the experimental dashboard and slides between its two positions', async ({page, dashboard}) => {
  const tree = page.getByRole('button', {name: 'Holiday mode'});
  const openGlobe = page.getByRole('button', {name: 'Open the snow globe'});
  const root = page.locator('html');
  const lights = page.locator('.holiday-lights').first();
  const snowSurface = page.locator('[data-snow-active] > .holiday-snow-canvas');

  await page.goto(`${dashboard.url}/dashboard/?holidays=1`);
  await expect(tree).toHaveCount(0);
  await expect(openGlobe).toHaveCount(0);

  const holidayRequests = watchHolidayRequests(page);
  await page.goto(`${dashboard.url}/dashboard-experimental/`);
  await expect(tree).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.holiday-buttons')).toHaveCSS('transition-duration', '0s');
  await expect(root).toHaveClass(/winter-postcards/);
  await expect(page.locator('.corridor-summary-grid > .ice-bottom')).toHaveCount(0);
  await expect(lights).toBeVisible();
  await expect(snowSurface).toHaveCount(1);
  await expect(snowSurface).toBeVisible();
  await expect(page.locator('.snow-preview-layer .snow-particle')).toHaveCount(0);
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

  await tree.click();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(root).not.toHaveClass(/winter-postcards/);
  await expect(lights).toBeHidden();
  await expect(openGlobe).toHaveCount(0);
  await expect(snowSurface).toHaveCount(0);
  await expect.poll(async () => Math.abs((await tree.boundingBox())!.x - globeSlot!.x)).toBeLessThan(1);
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

test('holiday mode follows the shared motion setting at phone width', async ({page, dashboard}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.emulateMedia({reducedMotion: 'reduce'});
  const holidayRequests = watchHolidayRequests(page);
  await page.goto(`${dashboard.url}/dashboard-experimental/`);
  const tree = page.getByRole('button', {name: 'Holiday mode'});
  await expect(tree).toBeInViewport();
  await expect(tree).toHaveCSS('transition-property', 'none');
  await expect(tree.locator('.holiday-tree-light').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('html')).toHaveClass(/winter-postcards/);
  const snowSurface = page.locator('.snow-preview-viewport .holiday-snow-canvas');
  await expect(snowSurface).toBeHidden();
  await expect(page.locator('.postcard-twinkles').first()).toBeHidden();
  const iceRequested = () => holidayRequests.has('dashboard-holiday-ice.mjs');
  expect(iceRequested()).toBe(false);

  await page.getByRole('button', {name: 'Open the snow globe'}).click();
  const globe = page.getByRole('dialog', {name: 'Colorado Snow Globe'});
  await expect(globe.getByRole('button', {name: 'Shake the snow globe'})).toBeInViewport();
  await expect(globe.getByText('Swipe the glass or press Shake globe')).toBeHidden();
  await globe.getByRole('button', {name: 'Close the snow globe'}).click();
  await page.getByRole('button', {name: /Enable motion despite browser/}).click();
  await expect(snowSurface).toBeVisible();
  const topEdge = page.locator('.postcard-edge-top').first();
  await expect(topEdge).toBeVisible();
  const edgeHeight = () => topEdge.evaluate((el) => (el as HTMLCanvasElement).height);
  await expect.poll(edgeHeight).toBeGreaterThan(1);
  await expect.poll(edgeHeight).toBeLessThanOrEqual(5);
  await expect(page.locator('.ice-overhang svg')).toHaveCount(1);
  await expect.poll(iceRequested).toBe(true);
});

test('full-page snowfall yields to dashboard interactions and loading', async ({page, dashboard}) => {
  await page.goto(`${dashboard.url}/dashboard-experimental/`);
  const root = page.locator('html');
  const surface = page.locator('.snow-preview-viewport[data-snow-active] canvas');
  const refresh = page.getByRole('button', {name: 'Sync now', exact: true});
  await expect(page.locator('#snowPreviewControls')).toHaveCount(0);
  await expect(page.locator('.holiday-snow-canvas')).toHaveCount(1);
  await expect(surface).toBeVisible();
  const pixels = await surface.evaluate((el: HTMLCanvasElement) => el.width * el.height);
  expect(pixels).toBeGreaterThan(0);
  expect(pixels).toBeLessThan(1_204_000);

  const corridor = page.getByRole('button', {name: 'I-70, east–west corridor'});
  await corridor.click();
  await expect(corridor).toHaveAttribute('aria-pressed', 'true');
  await expect(root).toHaveAttribute('data-holiday-paused', '');
  await expect(surface).toHaveCount(0);
  await expect(root).not.toHaveAttribute('data-twinkles-active');
  await expect(page.locator('.holiday-light-spill')).toBeVisible();
  await expect(surface).toBeVisible();

  await refresh.evaluate((button) => button.setAttribute('aria-busy', 'true'));
  try {
    await expect(root).toHaveAttribute('data-holiday-paused', '');
    await expect(surface).toHaveCount(0);
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 550)));
    await expect(surface).toHaveCount(0);
  } finally {
    await refresh.evaluate((button) => button.removeAttribute('aria-busy'));
  }
  await expect(surface).toBeVisible();

  await page.evaluate(() => scrollTo({top: 350, behavior: 'instant'}));
  await expect(root).toHaveAttribute('data-holiday-paused', '');
  await expect(surface).toHaveCount(0);
  await expect(surface).toBeVisible();
});
