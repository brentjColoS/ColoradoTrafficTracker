import {expect, test} from '../fixtures/dashboard';

test('holiday effects are available only on the opt-in experimental dashboard', async ({page, dashboard}) => {
  const effects = page.getByRole('button', {name: 'Open the snow globe'});
  await page.goto(`${dashboard.url}/dashboard/?holidays=1`);
  await expect(effects).toHaveCount(0);
  await page.goto(`${dashboard.url}/dashboard-experimental/`);
  await expect(effects).toHaveCount(0);

  await page.goto(`${dashboard.url}/dashboard-experimental/?holidays=1`);
  await expect(page.locator('html')).toHaveClass(/winter-postcards/);
  await expect(page.locator('.corridor-summary-grid > .ice-bottom')).toHaveCount(0);
  await expect(page.locator('.holiday-bulb')).not.toHaveCount(0);

  await effects.click();
  const globe = page.getByRole('dialog', {name: 'Colorado Snow Globe'});
  await expect(globe).toBeVisible();
  await expect(globe.locator('canvas')).toHaveCount(2);
  await expect(globe.locator('.globe-frost')).toHaveCount(0);
  await expect(page.locator('.snow-preview-viewport .snow-particle')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(globe).toBeHidden();
  await expect(effects).toBeFocused();
  await expect(page.locator('.snow-preview-viewport .snow-particle')).not.toHaveCount(0);
});

test('holiday mode follows the shared motion setting at phone width', async ({page, dashboard}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto(`${dashboard.url}/dashboard-experimental/?holidays=1`);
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
