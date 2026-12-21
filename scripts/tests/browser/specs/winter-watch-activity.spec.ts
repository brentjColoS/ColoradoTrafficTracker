import {test, expect} from '../fixtures/dashboard';

const watch = '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70';
const api = '/dashboard-experimental-api/winter-watch/';
const now = '2026-12-14T18:00:00Z';
const empty = {status: 'FRESH', completedAt: now, reports: [], staleCorridors: []};

test('shows a dated, count-only recap on a quiet phone without changing the live map', async ({page, dashboard}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.clock.setFixedTime(new Date(now));
  let reads = 0;
  await page.route(dashboard.url + api + 'current', route => route.fulfill({json: empty}));
  await page.route(dashboard.url + api + 'history?*', route => {
    reads++;
    return route.fulfill({json: {status: 'UNAVAILABLE', frames: []}});
  });
  await page.goto(dashboard.url + watch);
  const card = page.locator('#winter-activity');
  await expect(card).toContainText('15 plows at peak');
  await expect(card).toContainText('2026');
  await expect(page.locator('#winter-roster')).toBeHidden();
  await expect(page.locator('#winter-overview-check')).toContainText('Dec 14');
  await card.getByRole('button', {name: 'Review plow activity'}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('48 recorded checks');
  await expect(dialog.locator('.activity-axis span:visible')).toHaveCount(3);
  await expect(dialog.locator('#history-map')).toBeHidden();
  await expect(dialog).toContainText('6 plows reported');
  await expect(dialog.locator('#history-road')).toBeEmpty();
  await dialog.locator('#history-bars span').last().click();
  await expect(dialog.locator('#history-time')).toContainText('Dec 12');
  await expect(dialog.locator('#history-step')).toHaveText('48 / 48');
  await dialog.getByRole('button', {name: 'Jump to peak'}).click();
  await expect(dialog.locator('#history-total')).toHaveText('15 plows reported');
  const step = await dialog.locator('#history-step').textContent();
  await dialog.getByRole('button', {name: 'Play'}).click();
  await expect(dialog.getByRole('button', {name: 'Pause'})).toBeVisible();
  await expect(dialog.locator('#history-step')).not.toHaveText(step!);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('#history-play')).toHaveText('Play');
  await expect(page.locator('.plow-marker')).toHaveCount(0);
  await expect(page.locator('#statusText')).toHaveText('No recent plow reports');
  expect(reads).toBe(1);
  await page.getByRole('button', {name: /^I-25, north/}).click();
  await expect(card).toContainText('High winds on I-25');
  await expect(card.locator('a')).toHaveAttribute('href', 'dec9.html?corridor=I25');
  await expect(card.locator('#activity-mini')).toBeHidden();
  await expect(page.locator('#activity-title')).not.toContainText('15 plows');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('reads history on demand with active plows and never carries a position through missing or stale checks', async ({page, dashboard}) => {
  await page.clock.setFixedTime(new Date(now));
  const report = {route: 'I70', observedAt: now, id: '1'.repeat(32), direction: 'EASTBOUND',
    latitude: 39.73, longitude: -105.67, speed: 25, bearing: 90};
  const live = {...empty, reports: [report]};
  const start = '2026-12-14T17:30:00Z';
  const frames = [
    {...empty, completedAt: start, reports: [{...report, observedAt: start, speed: 0}]},
    {...empty, completedAt: '2026-12-14T17:50:00Z'},
    {...empty, completedAt: '2026-12-14T17:55:00Z', staleCorridors: ['I70']}, live
  ];
  let reads = 0;
  await page.route(dashboard.url + api + 'current', route => route.fulfill({json: live}));
  await page.route(dashboard.url + api + 'history?corridor=I70', route => {
    reads++;
    return route.fulfill({json: {status: 'AVAILABLE', frames}});
  });
  await page.goto(dashboard.url + watch);
  await expect(page.locator('.plow-marker')).toHaveCount(1);
  await expect(page.locator('#winter-activity')).toBeHidden();
  expect(reads).toBe(0);
  await page.getByRole('button', {name: 'Plow history'}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#history-map canvas')).toBeVisible();
  await expect(dialog.locator('.recorded-pin.stopped')).toHaveCount(1);
  const slider = dialog.getByRole('slider');
  for (const label of ['Missing check', '0 plows reported', 'Missing check', '1 plow reported']) {
    await slider.press('ArrowRight');
    await expect(dialog.locator('#history-total')).toHaveText(label);
    await expect(dialog.locator('.recorded-pin')).toHaveCount(label === '1 plow reported' ? 1 : 0);
  }
  await expect(dialog.locator('.recorded-pin.moving')).toHaveCount(1);
  await expect(page.locator('.plow-marker')).toHaveCount(1);
  await dialog.getByRole('button', {name: 'Close'}).click();
  await page.getByRole('button', {name: 'Plow history'}).click();
  await expect(dialog.locator('#history-step')).toHaveText('1 / 5');
  expect(reads).toBe(1);
});

test('only offers plow history once its controls can respond', async ({page, dashboard}) => {
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/maplibre-gl.mjs', async route => {
    await ready;
    await route.continue();
  });
  await page.route(dashboard.url + api + 'current', route => route.fulfill({json: empty}));
  const history = page.getByRole('button', {name: 'Plow history'});
  try {
    await page.goto(dashboard.url + watch, {waitUntil: 'commit'});
    await expect(history).toBeVisible();
    await expect(history).toBeDisabled();
  } finally {
    release();
  }
  await history.click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('jumps to recorded movement and clears the trail on stop and rewind', async ({page, dashboard}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.clock.setFixedTime(new Date(now));
  const frames = [null, 27, 26, 23, 0].map((speed, i) => {
    const completedAt = new Date(Date.parse(now) - (4 - i) * 300000).toISOString();
    const reports = speed == null ? [] : [{route: 'I70', observedAt: completedAt, id: '3'.repeat(32),
      direction: 'WESTBOUND', latitude: 39.73, longitude: -105.47 - i * .04, speed, bearing: 270}];
    return {...empty, completedAt, reports};
  });
  await page.route(dashboard.url + api + 'current', route => route.fulfill({json: empty}));
  await page.route(dashboard.url + api + 'history?*', route =>
    route.fulfill({json: {status: 'AVAILABLE', frames}}));
  await page.goto(dashboard.url + watch);
  await page.getByRole('button', {name: 'Plow history'}).click();
  const dialog = page.getByRole('dialog');
  const slider = dialog.getByRole('slider');
  await dialog.getByRole('combobox', {name: 'Jump to a plow run'}).selectOption({index: 1});
  await expect(dialog.locator('#history-split')).toContainText('I-70 WB · 27 mph');
  await slider.press('ArrowRight');
  await slider.press('ArrowRight');
  await expect(dialog.locator('.recorded-dot')).toHaveCount(2);
  await expect(dialog.locator('.recorded-pin')).toHaveCount(1);
  await slider.press('ArrowRight');
  await expect(dialog.locator('.recorded-pin.stopped')).toBeVisible();
  await expect(dialog.locator('.recorded-dot')).toHaveCount(0);
  await slider.press('Home');
  await expect(dialog.locator('.recorded-pin, .recorded-dot')).toHaveCount(0);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('plays between checks, pauses in place and keeps reduced motion on recorded positions', async ({page, dashboard}) => {
  await page.clock.setFixedTime(new Date(now));
  // Two points on the bundled westbound alignment near a bend in I-70.
  const frames = [[-105.6918074, 39.7322075], [-105.742872, 39.696316]].map(([longitude, latitude], i) => {
    const completedAt = new Date(Date.parse(now) - (1 - i) * 300000).toISOString();
    const report = {route: 'I70', id: '4'.repeat(32), observedAt: completedAt,
      direction: 'WESTBOUND', speed: 42, bearing: 270, longitude, latitude};
    return {...empty, completedAt, reports: [report]};
  });
  await page.route(dashboard.url + api + 'current', route => route.fulfill({json: empty}));
  await page.route(dashboard.url + api + 'history?*', route =>
    route.fulfill({json: {status: 'AVAILABLE', frames}}));
  await page.goto(dashboard.url + watch);
  await page.getByRole('button', {name: 'Plow history'}).click();
  const pin = page.locator('.recorded-pin');
  await expect(pin).toBeVisible();
  const play = page.locator('#history-play');
  const slider = page.locator('#history-seek');
  const x = () => pin.evaluate(el => el.getBoundingClientRect().left);
  const start = await x();
  await play.click();
  await expect.poll(x).toBeLessThan(start - 1);
  await play.click();
  await expect(slider).toHaveValue('0');
  const paused = await x();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await x()).toBeCloseTo(paused);
  await play.click();
  await expect(slider).toHaveValue('1');
  expect(await x()).toBeLessThan(paused);
  await slider.press('Home');
  await page.emulateMedia({reducedMotion: 'reduce'});
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await play.click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await x()).toBeCloseTo(start);
  await expect(slider).toHaveValue('1');
});

test('changes recorded corridors without shifting time or fetching another window', async ({page, dashboard}) => {
  await page.clock.setFixedTime(new Date(now));
  let reads = 0;
  const east = {route: 'I70', observedAt: now, id: '1'.repeat(32), direction: 'EASTBOUND',
    latitude: 39.73, longitude: -105.67, speed: 25, bearing: 90};
  const north = {...east, route: 'I25', id: '2'.repeat(32), direction: 'NORTHBOUND',
    latitude: 40.32, longitude: -104.98, speed: 0, bearing: 0};
  await page.route(dashboard.url + api + 'current', route => route.fulfill({json: empty}));
  await page.route(dashboard.url + api + 'history?corridor=both', route => {
    reads++;
    return route.fulfill({json: {status: 'AVAILABLE', frames: [
      {...empty, completedAt: '2026-12-14T17:55:00Z'}, {...empty, reports: [east, north]}
    ]}});
  });
  await page.goto(dashboard.url + watch.replace('corridor=I70', 'corridor=both'));
  await page.getByRole('button', {name: 'Plow history'}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', {name: 'Jump to peak'}).click();
  await expect(dialog.locator('.recorded-pin')).toHaveCount(2);
  for (const [name, state] of [['I-25', 'stopped'], ['I-70', 'moving']]) {
    await dialog.getByRole('button', {name, exact: true}).click();
    await expect(dialog.locator('#history-title')).toHaveText(name + ' plow activity');
    await expect(dialog.locator('#history-step')).toHaveText('2 / 2');
    await expect(dialog.locator('.recorded-pin')).toHaveCount(1);
    await expect(dialog.locator('.recorded-pin.' + state)).toBeVisible();
  }
  expect(reads).toBe(1);
});
