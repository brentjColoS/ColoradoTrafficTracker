import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect, test} from '../fixtures/dashboard';

const root = join(__dirname, '../../../..');
const base = '/dashboard-experimental/';
const api = '/dashboard-experimental-api/';
const checked = '2026-12-10T00:15:00Z';
const now = Date.parse(checked);
const station = {
  key: 'CO164', code: 'I70', name: 'Georgetown', coordinates: [-105.7041, 39.704],
  temperature: 23.5, gust: 21, airF: 19, windMph: 8, visibilityMiles: 1.2, surface: 'Ice',
  at: '2026-12-09T23:40:00Z', expiresAt: now + 85 * 60_000
};

test('packaged Winter Watch links live reports and isolated archives without preview flags', async ({page, dashboard}) => {
  const output = mkdtempSync(join(tmpdir(), 'ctt-winter-release-'));
  try {
    copyFileSync(join(root, 'api-service/src/main/resources/static/dashboard/index.html'), join(output, 'index.html'));
    execFileSync(process.execPath, [join(root, 'scripts/prepare-winter-watch-sidecar.cjs'),
      join(output, 'winter-watch/index.html')]);
    await page.route(url => url.origin === dashboard.url && url.pathname.startsWith(base), route => {
      const file = new URL(route.request().url()).pathname.slice(base.length);
      if (!/^(?:winter-watch\/(?:dec[59]\.html|storm-radar\/n0q_\d{12}\.png)?)?$/.test(file)) return route.fallback();
      return route.fulfill({path: join(output, !file || file.endsWith('/') ? file + 'index.html' : file)});
    });
    await page.clock.setFixedTime(new Date(now));
    await page.goto(dashboard.url + base);
    const entry = page.getByRole('link', {name: 'Winter Watch', exact: true});
    await expect(entry).toHaveAttribute('href', './winter-watch/');

    let failed = false;
    const image = 'n0q_202612100010.png';
    const weather = dashboard.url + api + 'winter-watch/weather/';
    await page.route(weather + 'observations', route => route.fulfill({json: {stations: [station], receivedAt: checked, failed}}));
    await page.route(weather + 'radar', route => failed ? route.fulfill({status: 503}) : route.fulfill({json: {
      at: '2026-12-10T00:10:00Z', bounds: [-107.35, 38.95, -103.95, 41.05], expiresAt: now + 900_000, image
    }}));
    await page.route(weather + 'radar/' + image, route =>
      route.fulfill({path: join(output, 'winter-watch/storm-radar', image)}));
    await page.route(dashboard.url + api + 'winter-watch/current', route => route.fulfill({json: {
      status: 'FRESH', completedAt: checked, staleCorridors: [], reports: [{id: 'f'.repeat(32), route: 'I70',
        direction: 'WESTBOUND', longitude: -105.72, latitude: 39.72, speed: 32, bearing: 270, observedAt: checked}]
    }}));
    await page.route(dashboard.url + api + 'traffic/latest?*', route => route.fulfill({json: {
      corridor: new URL(route.request().url()).searchParams.get('corridor'), incidentProvider: 'cdot', incidentFetchedAt: checked
    }}));
    await page.route(dashboard.url + api + 'traffic/map/incidents/recent?*', route =>
      route.fulfill({json: {type: 'FeatureCollection', features: []}}));
    await entry.click();
    await expect(page).toHaveURL(dashboard.url + base + 'winter-watch/');
    await expect(page.locator('.plow-marker')).toHaveCount(1);
    const radar = page.locator('#winter-live-radar-time');
    await expect(radar).toContainText('5:10 PM MST');
    const card = page.locator('#roadside-grid').getByRole('button', {name: /Georgetown/});
    await expect(card).toContainText('Delayed');
    await expect(card).toContainText('23.5°F · Ice');
    await expect(card.locator('.thermal-scale')).toContainText('32°F');
    await expect(card.locator('.thermal-scale .pavement')).toHaveCount(1);
    await expect(card.locator('.wind-reading i')).toHaveCount(1);
    const pin = page.locator('.winter-station-marker');
    await pin.hover();
    await expect(pin.locator('span')).toContainText(/Georgetown · Near MM 2\d\d/);
    const color = (node: Element) => getComputedStyle(node).getPropertyValue('--station-color');
    expect(await pin.evaluate(color)).toBe(await card.evaluate(color));
    await card.click();
    await expect(page.locator('.winter-station-marker')).toBeFocused();
    await expect(page.locator('#winter-live-station-detail')).toContainText('21 mph gust');
    // A point observation isn't a corridor-wide report.
    await expect(page.locator('#winter-condition-map-key')).toBeHidden();

    failed = true;
    const sync = page.locator('#refreshButton');
    await sync.click();
    await expect(page.locator('#roadside-status')).toContainText('Last available readings');
    await expect(card).toBeVisible();
    await page.clock.setFixedTime(new Date(station.expiresAt + 1));
    await sync.click();
    await expect(page.locator('#roadside-status')).toContainText('Stations unavailable');
    await expect(card).toHaveCount(0);
    await expect(page.locator('.winter-station-marker')).toHaveCount(0);
    await expect(radar).toContainText('Radar unavailable');

    const liveRequests: string[] = [];
    page.on('request', request => {
      if (/^\/dashboard(?:-experimental)?-api\//.test(new URL(request.url()).pathname)) liveRequests.push(request.url());
    });
    await page.setViewportSize({width: 390, height: 844});
    const archiveFrame = (time: string) => page.waitForResponse(response =>
      new URL(response.url()).pathname === base + 'winter-watch/storm-radar/n0q_' + time + '.png');
    const dec5 = archiveFrame('202612052330');
    await page.locator('#winter-storm-link').click();
    expect((await dec5).ok()).toBe(true);
    await expect(page.getByRole('heading', {name: 'December 5 storm replay'})).toBeVisible();
    const dec9 = archiveFrame('202612100015');
    await page.getByRole('navigation', {name: 'Archived storms'}).getByRole('link', {name: 'December 9'}).click();
    expect((await dec9).ok()).toBe(true);
    await expect(page.getByRole('heading', {name: 'December 9 storm replay'})).toBeVisible();
    expect(liveRequests).toEqual([]);
    await page.getByRole('link', {name: 'Back to live Winter Watch'}).click();
    await expect(page.locator('#roadside-status')).toContainText('Stations unavailable');
  } finally {
    rmSync(output, {recursive: true, force: true});
  }
});
