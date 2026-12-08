import {expect, test} from '../fixtures/dashboard';

test('the tree switches the experimental dashboard and slides between its two positions', async ({page, dashboard}) => {
  const tree = page.getByRole('button', {name: 'Holiday mode'});
  const openGlobe = page.getByRole('button', {name: 'Open the snow globe'});
  const root = page.locator('html');
  const lights = page.locator('.holiday-lights').first();

  await page.goto(`${dashboard.url}/dashboard/?holidays=1`);
  await expect(tree).toHaveCount(0);
  await expect(openGlobe).toHaveCount(0);

  await page.goto(`${dashboard.url}/dashboard-experimental/`);
  await expect(tree).toHaveAttribute('aria-pressed', 'true');
  await expect(root).toHaveClass(/winter-postcards/);
  await expect(page.locator('.corridor-summary-grid > .ice-bottom')).toHaveCount(0);
  await expect(lights).toBeVisible();
  await openGlobe.click();
  const globe = page.getByRole('dialog', {name: 'Colorado Snow Globe'});
  await expect(globe).toBeVisible();
  await expect(globe.locator('canvas')).toHaveCount(2);
  await expect(globe.locator('.globe-frost')).toHaveCount(0);
  await expect(page.locator('.snow-preview-viewport .snow-particle')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(globe).toBeHidden();
  await expect(openGlobe).toBeFocused();
  await expect(openGlobe).toHaveCSS('opacity', '1');
  await expect(page.locator('.snow-preview-viewport .snow-particle')).not.toHaveCount(0);
  const globeSlot = await openGlobe.boundingBox();
  expect(globeSlot).not.toBeNull();

  await tree.click();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(root).not.toHaveClass(/winter-postcards/);
  await expect(lights).toBeHidden();
  await expect(openGlobe).toHaveCount(0);
  await expect(page.locator('.snow-preview-viewport .snow-particle')).toHaveCount(0);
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
  await page.goto(`${dashboard.url}/dashboard-experimental/`);
  const tree = page.getByRole('button', {name: 'Holiday mode'});
  await expect(tree).toBeInViewport();
  await expect(tree).toHaveCSS('transition-property', 'none');
  await expect(tree.locator('.holiday-tree-light').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('html')).toHaveClass(/winter-postcards/);
  await expect(page.locator('.snow-preview-viewport')).toBeHidden();
  await expect(page.locator('.postcard-twinkles').first()).toBeHidden();

  await page.getByRole('button', {name: 'Open the snow globe'}).click();
  const globe = page.getByRole('dialog', {name: 'Colorado Snow Globe'});
  await expect(globe.getByRole('button', {name: 'Shake the snow globe'})).toBeInViewport();
  await expect(globe.getByText('Swipe the glass or press Shake globe')).toBeHidden();
  await globe.getByRole('button', {name: 'Close the snow globe'}).click();
  await page.getByRole('button', {name: /Enable motion despite browser/}).click();
  await expect(page.locator('.snow-preview-viewport')).toBeVisible();
  await expect(page.locator('.postcard-twinkles').first()).toBeVisible();
});
