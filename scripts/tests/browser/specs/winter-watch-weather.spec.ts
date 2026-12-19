import {join} from 'node:path';
import {expect, test} from '../fixtures/dashboard';

const now = Date.parse('2026-12-10T00:15:00Z');
const weather = '/dashboard-experimental-api/winter-watch/weather/';
const current = {
  at: '2026-12-10T00:10:00Z', expiresAt: now + 15 * 60_000,
  image: 'n0q_202612100010.png', bounds: [-107.35, 38.95, -103.95, 41.05]
};
const station = {
  key: 'CO164', code: 'I70', name: 'Georgetown', coordinates: [-105.7041, 39.704],
  temperature: 23.5, at: '2026-12-09T22:30:00Z', expiresAt: current.expiresAt
};

test('keeps valid weather through retries, then expires it on tab return before the next response', async ({page, dashboard}) => {
  await page.clock.setFixedTime(new Date(now));
  let metadata = current;
  let failed = false;
  const downloads: string[] = [];
  const radarUrl = dashboard.url + weather + 'radar';
  await page.route(radarUrl + '/*', route => {
    const file = new URL(route.request().url()).pathname.split('/').pop()!;
    downloads.push(file);
    return file === current.image
      ? route.fulfill({path: join(__dirname, '../../fixtures/winter-watch-radar', current.image)})
      : route.fulfill({status: 404});
  });
  await page.route(radarUrl, route => route.fulfill({json: metadata}));
  await page.route(dashboard.url + weather + 'observations', route =>
    route.fulfill({json: {failed, stations: failed ? [] : [station]}}));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1');
  const radar = page.locator('#winter-live-radar-time');
  const grid = page.locator('#roadside-grid');
  await expect(radar).toContainText('5:10 PM MST');
  await expect(grid).toContainText('Georgetown');
  const sync = async () => {
    const response = page.waitForResponse(radarUrl);
    await page.locator('#refreshButton').click();
    await (await response).finished();
  };
  failed = true;
  metadata = {...current, at: '2026-12-10T00:10:00.000Z'};
  await sync();
  await expect(page.locator('#roadside-status')).toContainText('Last available readings');
  metadata = {...current, at: '2026-12-10T00:05:00Z', image: 'n0q_202612100005.png', expiresAt: now + 10 * 60_000};
  await sync();
  metadata = {...current, at: '2026-12-10T00:15:00Z', image: 'n0q_202612100015.png', expiresAt: now + 20 * 60_000};
  const missing = page.waitForResponse(radarUrl + '/' + metadata.image);
  await sync();
  expect((await missing).status()).toBe(404);
  await expect(radar).toContainText('5:10 PM MST');
  await expect(grid).toContainText('Georgetown');
  expect(downloads).toEqual([current.image, metadata.image]);
  const hidden = async (value: boolean) => page.evaluate(hidden => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: hidden});
    document.dispatchEvent(new Event('visibilitychange'));
    return {
      radar: document.getElementById('winter-live-radar-time')!.textContent,
      stations: document.getElementById('roadside-grid')!.childElementCount
    };
  }, value);
  await hidden(true);
  await page.clock.setFixedTime(new Date(current.expiresAt + 1));
  const resumed = await hidden(false);
  expect(resumed.radar).not.toContain('5:10 PM');
  expect(resumed.stations).toBe(0);
});
