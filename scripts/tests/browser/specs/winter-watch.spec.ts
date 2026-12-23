import {test, expect, OBSERVED_AT} from '../fixtures/dashboard';

test('Winter Watch connects names to plows and highlights the selected report', async ({page, dashboard}) => {
  const applicationReads: string[] = [];
  page.on('request', request => {
    if (/\/(dashboard(?:-experimental)?-api|actuator)\//.test(new URL(request.url()).pathname)) {
      applicationReads.push(request.url());
    }
  });
  await page.goto(`${dashboard.url}/dashboard-experimental/winter-watch/?overview=0`);
  await expect(page.getByRole('heading', {name: 'Winter Watch', exact: true})).toBeVisible();
  await expect(page.getByRole('link', {name: 'Colorado Traffic Tracker dashboard', exact: true}))
    .toHaveAttribute('href', '../');
  await expect(page.locator('.plow-marker')).toHaveCount(8);
  await page.getByRole('button', {name: 'Pause replay', exact: true}).click();

  const tag = page.locator('.plow-name-tag').filter({hasText: 'Darth Blader'});
  const line = page.locator('.plow-name-tag').filter({hasText: 'Darth Blader'}).locator('+ .plow-name-leader');
  await expect(tag).toHaveAttribute('data-open', 'true');
  await expect(line).toHaveCSS('opacity', '1');
  await expect(line).not.toHaveCSS('width', '0px');
  await page.locator('#map').getByRole('button', {name: /^Darth Blader,/}).click();
  await expect(page.locator('#selection .plow-report-name')).toHaveText('Darth Blader');
  await expect(page.getByRole('button', {name: /^Darth Blader .*Demo/})).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', {name: /^I-70, east/}).click();
  await expect(page.locator('.plow-marker')).toHaveCount(5);
  await page.getByRole('button', {name: 'Eisenplower · Locate on map', exact: true}).click();
  await expect(page.locator('#selection .plow-report-name')).toHaveText('Eisenplower');
  await expect(page.getByRole('row', {name: /^Eisenplower/})).toHaveAttribute('data-selected', 'true');
  await page.getByRole('button', {name: 'Traffic', exact: true}).click();
  await expect(page.locator('.plow-name-leader')).toHaveCount(0);
  expect(applicationReads).toEqual([]);
});

test('name tags and leaders expire and return when a plow receives focus', async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.clock.install({time: new Date(OBSERVED_AT)});
  await page.goto(`${dashboard.url}/dashboard-experimental/winter-watch.html`);
  await expect(page.locator('.plow-name-tag[data-open="true"]')).toHaveCount(4);
  await page.clock.fastForward(31_000);
  await expect(page.locator('.plow-name-tag[data-placed="true"]')).toHaveCount(0);

  const marker = page.locator('#map').getByRole('button', {name: /^Darth Blader,/});
  await marker.focus();
  await expect(page.locator('.plow-name-tag[data-open="true"]')).toHaveText('Darth Blader');
  await expect(page.locator('.plow-name-tag[data-open="true"] + .plow-name-leader')).toHaveCSS('opacity', '1');
  await page.getByRole('button', {name: 'Play replay', exact: true}).focus();
  await expect(page.locator('.plow-name-tag[data-placed="true"]')).toHaveCount(0);
});

test('pilot shows timestamped CDOT positions and distinguishes stale, unavailable and zero', async ({page, dashboard}) => {
  let snapshot = {status: 'FRESH', completedAt: OBSERVED_AT as string | null, staleCorridors: [] as string[], reports: [{
    id: '0123456789abcdef0123456789abcdef', route: 'I70', direction: 'WESTBOUND', longitude: -105.72,
    latitude: 39.72, speed: 32, bearing: 270, observedAt: OBSERVED_AT,
  }]};
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({json: snapshot}));
  await page.goto(`${dashboard.url}/dashboard-experimental/winter-watch/?live=1`);
  await expect(page.getByText('CDOT reports current', {exact: true}).first()).toBeVisible();
  await expect(page.locator('#total')).toHaveText('1');
  await expect(page.getByRole('button', {name: 'Pause replay', exact: true})).toBeHidden();
  await page.getByRole('button', {name: /^I-70, east/}).click();
  await expect(page.locator('.plow-marker')).toHaveCount(1);
  await page.getByRole('button', {name: 'Aspen · Locate on map', exact: true}).click();
  await expect(page.locator('#selection')).toContainText(/Westbound.*32 mph.*Oct 14/s);

  snapshot = {...snapshot, status: 'STALE'};
  await page.locator('#refreshButton').click();
  await expect(page.locator('#source-state')).toHaveText('CDOT reports stale');
  await expect(page.locator('.plow-marker')).toHaveCount(1);
  snapshot = {...snapshot, status: 'UNAVAILABLE', completedAt: null, reports: []};
  await page.locator('#refreshButton').click();
  await expect(page.locator('#source-state')).toHaveText('CDOT reports unavailable');
  await expect(page.locator('.plow-marker')).toHaveCount(0);

  snapshot = {...snapshot, status: 'FRESH', completedAt: OBSERVED_AT};
  await page.getByRole('button', {name: 'Both Corridors', exact: true}).click();
  await page.locator('#refreshButton').click();
  await expect(page.locator('#total')).toHaveText('0');
});

test('live overview distinguishes zero, stale and unavailable by corridor', async ({page, dashboard}) => {
  const observedAt = '2026-12-09T22:19:00Z';
  const completedAt = '2026-12-09T22:24:00Z';
  const report = {
    id: '0123456789abcdef0123456789abcdef', route: 'I70', direction: 'WESTBOUND', longitude: -105.72,
    latitude: 39.72, speed: 32, bearing: 270, observedAt,
  };
  let snapshot = {
    status: 'FRESH', completedAt: completedAt as string | null, staleCorridors: [] as string[], reports: [report],
  };
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({json: snapshot}));

  await page.goto(`${dashboard.url}/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70`);
  const state = page.locator('.dashboard-toolbar #statusText');
  const i25 = page.locator('#winter-summary [data-corridor="I25"]');
  const i70 = page.locator('#winter-summary [data-corridor="I70"]');
  const sync = page.locator('.dashboard-toolbar #refreshButton');
  await expect(state).toHaveText('Recent plow positions available');
  await expect(i70).toBeVisible();
  await expect(i70.locator('[data-route-count]')).toHaveText('1');
  await expect(i70.locator('[data-route-moving]')).toHaveText('1');
  await expect(i70.locator('.route-sign-card')).toContainText('Exit 206–274');
  await expect(i25).toBeHidden();
  await expect(page.locator('[data-overview-time="I70"] dd')).toContainText('3:19 PM MST');
  await expect(page.locator('#winter-overview-check')).toContainText('3:24 PM MST');
  await expect(page.locator('.plow-marker')).toHaveCount(1);
  await expect(page.getByText('Sample advisory', {exact: false})).toHaveCount(0);

  await page.getByRole('button', {name: /^I-25, north/}).click();
  await expect(state).toHaveText('No recent plow reports');
  await expect(i25.locator('[data-route-count]')).toHaveText('0');
  await expect(page.locator('.plow-marker')).toHaveCount(0);
  await expect(page.locator('#map')).toBeVisible();

  const lastKnown = {...report, id: 'f'.repeat(32), route: 'I25', direction: 'SOUTHBOUND',
    observedAt: '2026-12-09T22:20:00Z'};
  snapshot = {...snapshot, staleCorridors: ['I25'], reports: [report, lastKnown]};
  await sync.click();
  await expect(state).toHaveText('CDOT plow reports are stale');
  await expect(i25.locator('[data-route-count]')).toHaveText('–');
  await page.getByRole('button', {name: 'Both Corridors', exact: true}).click();
  await expect(state).toHaveText('I-25 plow reports are stale');
  await expect(page.locator('#map-subtitle')).toHaveText('1 recent · 1 last known');
  await expect(page.locator('.plow-marker[data-route="I25"]')).toHaveAttribute('data-position-stale', 'true');
  await expect(page.locator('#winter-plow-report-title')).toHaveAccessibleName(/^Aspen · I-70 WB · /);
  await expect(i25.locator('.route-sign-card')).toBeVisible();
  await expect(i70.locator('[data-route-count]')).toHaveText('1');
  await page.getByRole('button', {name: /^I-70, east/}).click();
  await expect(state).toHaveText('Recent plow positions available');

  snapshot = {...snapshot, status: 'STALE', staleCorridors: []};
  await sync.click();
  await expect(state).toHaveText('CDOT plow reports are stale');
  await expect(page.locator('.plow-marker')).toHaveCount(1);
  await expect(page.locator('[data-board-route="I70"]')).toContainText('Last known positions');

  snapshot = {...snapshot, status: 'UNAVAILABLE', completedAt: null, reports: []};
  await sync.click();
  await expect(state).toHaveText('CDOT plow reports are unavailable');
  await expect(i70.locator('[data-route-count]')).toHaveText('–');
  await expect(page.locator('.plow-marker')).toHaveCount(0);
  await expect(sync).toBeEnabled();
});

test('Winter Watch keeps winter road reports available on quiet days and returns to the selected dashboard corridor', async ({page, dashboard, request}) => {
  const now = new Date('2026-12-09T23:30:00Z');
  const recent = '2026-12-09T23:26:00Z';
  const overdue = '2026-12-09T21:26:00Z';
  let i25CheckedAt = overdue;
  let extraReports = false;
  const i70Path = '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70';
  await page.clock.setFixedTime(now);
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({
    json: {status: 'FRESH', completedAt: recent, staleCorridors: [], reports: []}
  }));
  await page.route('**/dashboard-experimental-api/traffic/latest?*', route => {
    const corridor = new URL(route.request().url()).searchParams.get('corridor');
    return route.fulfill({json: {corridor, incidentProvider: 'cdot', incidentFetchedAt: corridor === 'I25' ? i25CheckedAt : recent,
      avgCurrentSpeed: 72, polledAt: recent}});
  });
  await page.route('**/dashboard-experimental-api/traffic/map/incidents/recent?*', route => {
    const corridor = new URL(route.request().url()).searchParams.get('corridor');
    const report = (id: string, sourceType: string, properties = {}) => ({
      id, properties: {corridor, referenceKey: id, incidentProvider: 'cdot', corridorActive: true,
        eventActive: true, sourceType, lastMatchedAt: recent, referenceLabel: 'Westbound near Floyd Hill',
        incidentDescription: 'CDOT reported conditions near Floyd Hill.', ...properties}
    });
    return route.fulfill({json: {type: 'FeatureCollection', features: corridor === 'I25' ? [] : [
      report('snow', 'Snow'),
      report('snow', 'Snow', {lastMatchedAt: overdue}),
      report('traction', 'Traction Law Code 15'),
      report('lifted', 'Chain Law Code 18 Lifted'),
      report('planned', 'Ice', {sourceStartedAt: '2026-12-10T23:30:00Z'}),
      report('cleared', 'Ice', {eventActive: false}),
      report('work', 'Road Construction'),
      ...(extraReports ? Array.from({length: 4}, (_, i) => report('cold-' + i, 'Ice')) : [])
    ]}});
  });
  const initialDocument = await request.get(dashboard.url + i70Path);
  expect(await initialDocument.text()).toContain('href="../?winter-watch=live&amp;corridor=I70" data-winter-back');
  await page.setViewportSize({width: 390, height: 844});
  await page.goto(dashboard.url + i70Path);
  const i25 = page.locator('#winter-summary [data-corridor="I25"]');
  const i70 = page.locator('#winter-summary [data-corridor="I70"]');
  const roads = page.getByRole('region', {name: 'Winter road reports'});
  await expect(i70.locator('[data-route-count]')).toHaveText('0');
  await expect(i70.locator('[data-route-weather]')).toHaveText('1');
  await expect(i70.locator('[data-route-restriction]')).toHaveText('1');
  await expect(roads.locator('li')).toHaveCount(2);
  await expect(roads.getByText('Passenger vehicles: winter equipment required')).toBeVisible();
  await expect(roads.getByText('Traction law', {exact: true})).toBeVisible();
  await expect(roads.locator('time').first()).toHaveAttribute('datetime', '2026-12-09T23:26:00.000Z');
  await expect(page.getByText('72 mph', {exact: true})).toHaveCount(0);
  await expect(page.locator('a[href*="cotrip.org"]')).toHaveCount(0);
  await expect(roads.locator('[data-road-corridor="I25"]')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  extraReports = true;
  await page.getByRole('button', {name: 'Sync now'}).click();
  const additional = roads.locator('[data-road-corridor="I70"] [data-road-more]');
  await additional.getByText('Additional reports (1)').click();
  await expect(additional.locator('li')).toBeVisible();
  await page.getByRole('button', {name: 'Sync now'}).click();
  await expect(additional.locator('li')).toBeVisible();

  await page.getByRole('button', {name: /^I-25, north/}).click();
  await expect(i25.locator('[data-route-weather]')).toHaveText('—');
  await expect(roads.getByText('The last CDOT check is overdue or unknown. Select Sync now to retry.')).toBeVisible();
  await expect(roads.locator('[data-road-corridor="I70"]')).toBeHidden();
  i25CheckedAt = recent;
  await page.getByRole('button', {name: 'Sync now'}).click();
  await expect(i25.locator('[data-route-weather]')).toHaveText('0');

  await page.getByRole('button', {name: /^I-70, east/}).click();
  await page.getByRole('link', {name: 'Back to Dashboard'}).click();
  await expect(page).toHaveURL(/dashboard-experimental\/\?winter-watch=live&corridor=I70$/);
  await expect(page.getByRole('button', {name: /^I-70, east/})).toHaveAttribute('aria-pressed', 'true');
  const banner = page.getByRole('link', {name: 'Winter Watch', exact: true});
  await expect(banner.locator('#winter-entry-scene')).toBeVisible();
  await expect(page.getByRole('group', {name: 'Conditions for the dashboard shortcut'})).toHaveCount(0);
  await expect(banner).toHaveAttribute('href', /overview=1&live=1&corridor=I70$/);
  await page.getByRole('button', {name: 'Both Corridors', exact: true}).click();
  await expect(banner).toHaveAttribute('href', /overview=1&live=1$/);
  await page.getByRole('button', {name: /^I-70, east/}).click();
  await expect(banner).toHaveAttribute('href', /overview=1&live=1&corridor=I70$/);
  await banner.click();
  await expect(page).toHaveURL(dashboard.url + i70Path);
  await expect(i70).toBeVisible();
});

test('Winter Watch keeps the dashboard header order and graphs distinct observations for the selected plow', async ({page, dashboard}) => {
  const first = '2026-12-09T23:58:00Z';
  const second = '2026-12-10T00:03:00Z';
  const now = '2026-12-10T00:05:00Z';
  await page.clock.setFixedTime(new Date(now));
  const leading = {id: '0123456789abcdef0123456789abcdef', route: 'I70', direction: 'WESTBOUND',
    longitude: -105.72, latitude: 39.72, speed: 32, bearing: 278, observedAt: first};
  const parked = {id: 'abcdef0123456789abcdef0123456789', route: 'I70', direction: 'UNKNOWN',
    longitude: -105.67, latitude: 39.73, speed: 0, bearing: null, observedAt: first};
  let snapshot = {status: 'FRESH', completedAt: now, staleCorridors: [], reports: [leading, parked]};
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({json: snapshot}));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const title = page.locator('main > .dashboard-toolbar + .winter-summary + header');
  await expect(title.getByRole('heading', {name: 'Winter Watch', exact: true})).toBeVisible();
  await expect(page.locator('main > header + #winter-return-shortcut').getByRole('link', {name: 'Back to Dashboard'})).toBeVisible();

  const report = page.getByRole('region', {name: /^Aspen · I-70 WB · /});
  await expect(report.getByText('Most recently observed plow')).toBeVisible();
  await expect(report.locator('#winter-report-speed')).toHaveText('32');
  await expect(report.locator('#winter-report-bearing')).toHaveText('W · 278°');
  await expect(report.locator('#winter-report-location')).toHaveText('39.72000° N, 105.72000° W');
  await expect(report.locator('#winter-report-time')).toHaveAttribute('datetime', first);
  await expect(report.getByRole('region', {name: 'Speed this visit'})).toBeHidden();

  await report.getByRole('button', {name: 'Locate on map'}).click();
  await expect(report.getByText('Selected plow', {exact: true})).toBeVisible();
  await expect(page.locator('#winter-roster').getByRole('button', {name: /^Aspen · /})).toHaveAttribute('aria-pressed', 'true');

  snapshot = {...snapshot, reports: [parked, {...leading, speed: 20, observedAt: second}]};
  const sync = page.getByRole('button', {name: 'Sync now'});
  await sync.click();
  const history = report.getByRole('region', {name: 'Speed this visit'});
  await expect(history.getByRole('listitem')).toHaveCount(2);
  await expect(history).toContainText('Down 12 mph since prior observation');
  await expect(report.locator('#winter-report-time')).toHaveAttribute('datetime', second);
  await expect(page.locator('#winter-roster').getByRole('button', {name: /^Aspen · /})).toHaveAttribute('aria-pressed', 'true');
  await sync.click();
  await expect(history.getByRole('listitem')).toHaveCount(2);

  await page.locator('#winter-roster').getByRole('button', {name: /^Birch · /}).click();
  await expect(page.locator('#winter-report-speed')).toHaveText('0');
  await expect(page.locator('#winter-report-bearing')).toHaveText('Unavailable');
  await expect(page.locator('#winter-report-motion')).toHaveText('Stationary');
  await expect(history).toBeHidden();
});

test('estimates a completed road leg once, preserving the latest fix and respecting motion controls', async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  const start = Date.parse('2026-12-10T00:05:00Z');
  const setTime = (ms: number) => page.clock.setFixedTime(new Date(start + ms));
  await setTime(-300_000);
  function frame(id: string, previous = false) {
    const completedAt = new Date(start - (previous ? 300_000 : 0)).toISOString();
    return {status: 'FRESH', completedAt, staleCorridors: [], reports: [{
      id: id.repeat(32), observedAt: completedAt, route: 'I70', direction: 'WESTBOUND', speed: 12, bearing: 290,
      longitude: previous ? -105.5348102 : -105.5514417, latitude: previous ? 39.7443275 : 39.7514765
    }]};
  }
  let snapshot = frame('a', true);
  await page.route('**/dashboard-experimental-api/winter-watch/current', r => r.fulfill({json: snapshot}));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const pin = page.locator('.plow-marker');
  const x = () => pin.evaluate(el => el.getBoundingClientRect().x);
  await expect(pin).toBeVisible();
  await expect(pin).not.toHaveAccessibleName(/estimated movement/);
  const enableMotion = page.getByRole('button', {name: /Enable motion despite browser/});
  await enableMotion.click();
  snapshot = frame('a');
  await setTime(30_000);
  await page.locator('#refreshButton').click();
  await expect(pin).toHaveAccessibleName(/estimated movement/);
  await expect(page.getByText(/one check behind/i)).toHaveCount(0);
  await expect(page.locator('#winter-report-location')).toContainText('105.55144° W');
  const reportedMarker = await page.locator('#winter-report-milepost').innerText();
  expect(reportedMarker).toMatch(/^Near MM \d/);
  await expect(page.locator('.winter-board-row-name')).toContainText(reportedMarker);
  const early = await x();
  const arrowMotion = () => pin.locator('.travel-tip').evaluate(el => el.getAnimations().length);
  await expect.poll(arrowMotion).toBe(1);
  await setTime(150_000);
  await expect.poll(x).toBeLessThan(early - 1);
  await expect(page.locator('.winter-board-row-name')).toContainText(reportedMarker);
  const middle = await x();
  await page.locator('#refreshButton').click();
  await expect(page.locator('#refreshButton')).toBeEnabled();
  expect(await x()).toBeCloseTo(middle, 1);
  await page.getByRole('button', {name: /Disable motion and follow browser/}).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await expect(pin).not.toHaveAccessibleName(/estimated movement/);
  await expect.poll(arrowMotion).toBe(0);
  const latest = await x();
  expect(latest).toBeLessThan(middle - 1);
  await enableMotion.click();
  await expect(pin).toHaveAccessibleName(/estimated movement/);
  await expect.poll(x).toBeCloseTo(middle, 1);
  await page.locator('#winter-report-locate').click();
  await expect(pin).toBeFocused();
  await expect(pin).not.toHaveAccessibleName(/estimated movement/);
  const center = () => pin.evaluate(el => {
    const map = document.querySelector('#map')!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return Math.hypot(box.x + box.width / 2 - map.x - map.width / 2, box.y + box.height / 2 - map.y - map.height / 2);
  });
  await expect.poll(center).toBeLessThan(1);
  await setTime(180_000);
  await page.locator('#refreshButton').click();
  await expect(page.locator('#refreshButton')).toBeEnabled();
  await expect(pin).not.toHaveAccessibleName(/estimated movement/);
  expect(await center()).toBeLessThan(1);
  await setTime(301_000);
  await expect.poll(center).toBeLessThan(1);
});

test('joins a moving plow on first visit and resumes its progress after returning or clearing focus', async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'no-preference'});
  const completedAt = '2026-12-10T00:05:00Z';
  const setTime = (seconds: number) => page.clock.setFixedTime(new Date(Date.parse(completedAt) + seconds * 1000));
  const prior = {id: 'a'.repeat(32), observedAt: '2026-12-10T00:00:00Z', route: 'I70', direction: 'WESTBOUND',
    speed: 12, bearing: 290, longitude: -105.5348102, latitude: 39.7443275};
  const current = {...prior, observedAt: completedAt, longitude: -105.5514417, latitude: 39.7514765};
  // A second plow stays at the starting fix. Their separation tracks progress independently of panning.
  const parked = {...prior, id: 'b'.repeat(32), observedAt: completedAt, speed: 0};
  const snapshot = {status: 'FRESH', completedAt, staleCorridors: [], reports: [parked, current],
    motionStart: {status: 'FRESH', completedAt: prior.observedAt, staleCorridors: [], reports: [prior]}};
  await page.route('**/dashboard-experimental-api/winter-watch/current', r => r.fulfill({json: snapshot}));
  await setTime(60);
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?corridor=I70');
  const pin = page.locator('#map .plow-marker[data-motion="moving"]');
  const gap = () => pin.evaluate(el => {
    const other = document.querySelector('#map .plow-marker[data-motion="stopped"]')!;
    return other.getBoundingClientRect().left - el.getBoundingClientRect().left;
  });
  await expect(pin).toHaveAccessibleName(/estimated movement/);
  await expect.poll(gap).toBeGreaterThan(1);
  await expect(page.locator('#selection').getByRole('region', {name: 'Speed this visit'})).toBeHidden();
  const first = await gap();
  await setTime(110);
  await expect.poll(gap).toBeGreaterThan(first + 1);
  const beforeReload = await gap();
  await page.reload();
  await expect(pin).toHaveAccessibleName(/estimated movement/);
  await expect.poll(gap).toBeCloseTo(beforeReload, 1);

  await page.goto('about:blank');
  await setTime(160);
  await page.goBack();
  await expect(pin).toHaveAccessibleName(/estimated movement/);
  await expect.poll(gap).toBeGreaterThan(beforeReload + 1);
  const beforeSwitch = await gap();
  await page.getByRole('button', {name: /^I-25, north/}).click();
  await expect(pin).toHaveCount(0);
  await setTime(210);
  await page.getByRole('button', {name: /^I-70, east/}).click();
  await expect(pin).toHaveAccessibleName(/estimated movement/);
  await expect.poll(gap).toBeGreaterThan(beforeSwitch + 1);

  const fullView = await gap();
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(gap).toBeGreaterThan(fullView * 1.5);
  await page.locator('#winter-report-clear').click();
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(gap).toBeCloseTo(fullView, 1);
  await setTime(285);
  await expect.poll(gap).toBeGreaterThan(fullView + 1);
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#winter-report-locate').click();
  await expect(pin).not.toHaveAccessibleName(/estimated movement/);
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}));
  });
  await expect(pin).toHaveAccessibleName(/estimated movement/);
  await setTime(301);
  await expect(pin).not.toHaveAccessibleName(/estimated movement/);
});

test('a single moving fix joins the next confirmed stretch without a jump at close zoom', async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'no-preference'});
  const at = (seconds: number) => new Date(Date.parse('2026-12-10T00:05:00Z') + seconds * 1000);
  const frame = (seconds: number, longitude: number, latitude: number) => {
    const completedAt = at(seconds).toISOString();
    return {status: 'FRESH', completedAt, staleCorridors: [], reports: [{
      id: 'd'.repeat(32), observedAt: completedAt, route: 'I70', direction: 'WESTBOUND',
      speed: 29.2, bearing: 290, longitude, latitude
    }]};
  };
  const first = frame(0, -105.5348102, 39.7443275);
  const second = {...frame(120, -105.5514417, 39.7514765), motionStart: first};
  let paired = false;
  await page.route('**/dashboard-experimental-api/winter-watch/current', r => r.fulfill({json: paired ? second : first}));
  await page.clock.setFixedTime(at(0));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?corridor=I70');
  const pin = page.locator('#map .plow-marker');
  const x = () => pin.evaluate(el => el.getBoundingClientRect().x);
  await expect(pin).toHaveAccessibleName(/29.2 mph.*Estimated approach/);
  await pin.click();
  await expect(page.locator('#winter-report-motion')).toContainText('Estimated position');
  const reported = await page.locator('#winter-report-location').innerText();
  await expect.poll(() => pin.evaluate(el => {
    const map = document.querySelector('#map')!.getBoundingClientRect();
    const truck = el.getBoundingClientRect();
    return Math.abs(truck.x + truck.width / 2 - map.x - map.width / 2);
  })).toBeLessThan(1);
  const entry = await x();
  await page.clock.setFixedTime(at(120));
  await expect.poll(x).toBeLessThan(entry - 2);
  const sync = async () => {
    await page.locator('#refreshButton').click();
    await expect(page.locator('#refreshButton')).toBeEnabled();
  };
  const before = await x();
  await sync();
  await expect(pin).toHaveAccessibleName(/Estimated approach/);
  await expect(page.locator('#winter-report-location')).toHaveText(reported);
  expect(await x()).toBeCloseTo(before, 1);
  paired = true;
  await sync();
  await expect(pin).toHaveAccessibleName(/estimated movement between reports/);
  await expect(page.locator('#winter-report-time')).toHaveAttribute('datetime', second.completedAt);
  expect(await x()).toBeCloseTo(before, 1);
  await page.clock.setFixedTime(at(180));
  await expect.poll(x).toBeLessThan(before - 2);
  const halfway = await x();
  await sync();
  expect(await x()).toBeCloseTo(halfway, 1);
  await page.clock.setFixedTime(at(240));
  await expect(pin).not.toHaveAttribute('data-in-transit', '');
  await expect(page.locator('#winter-report-motion')).toHaveText('Moving');
  expect(await x()).toBeLessThan(halfway - 2);
});

test('a background tab rejoins the latest pair after missing multiple checks', async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'no-preference'});
  const time = (minute: number) => new Date(Date.parse('2026-12-10T00:00:00Z') + minute * 60_000);
  function frame(minute: number, longitude: number, latitude: number) {
    const completedAt = time(minute).toISOString();
    return {status: 'FRESH', completedAt, staleCorridors: [], reports: [{
      id: 'a'.repeat(32), observedAt: completedAt, route: 'I70', direction: 'WESTBOUND',
      speed: 12, bearing: 290, longitude, latitude
    }]};
  }
  let away = false, expired = false;
  await page.route('**/dashboard-experimental-api/winter-watch/current', r => r.fulfill({json: away
    ? {...frame(15, -105.5514417, 39.7514765), motionStart: expired ? undefined : frame(10, -105.5348102, 39.7443275)}
    : frame(0, -105.249971, 39.7036407)}));
  const hide = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', {configurable: true, value});
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await page.clock.setFixedTime(time(0));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?corridor=I70');
  const pin = page.locator('#map .plow-marker');
  await expect(pin).toBeVisible();
  await expect(pin).not.toHaveAccessibleName(/estimated movement/);
  await hide(true);
  away = true;
  await page.clock.setFixedTime(time(17));
  await hide(false);
  await expect(pin).toHaveAccessibleName(/estimated movement/);
  await expect(page.locator('#winter-report-time')).toHaveAttribute('datetime', time(15).toISOString());
  const x = () => pin.evaluate(el => el.getBoundingClientRect().x);
  const resumed = await x();
  await page.clock.setFixedTime(time(19));
  await expect.poll(x).toBeLessThan(resumed - 1);
  expired = true;
  await page.locator('#refreshButton').click();
  await expect(pin).not.toHaveAccessibleName(/estimated movement/);
  await expect(pin).toBeVisible();
});

test('does not collapse converging plows before they meet', async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'no-preference'});
  const start = Date.parse('2026-12-10T00:05:00Z');
  await page.clock.setFixedTime(new Date(start - 300_000));
  let arriving = false;
  await page.route('**/dashboard-experimental-api/winter-watch/current', r => {
    const completedAt = new Date(arriving ? start : start - 300_000).toISOString();
    const west = {observedAt: completedAt, route: 'I70', direction: 'WESTBOUND', speed: 12, bearing: 290};
    return r.fulfill({json: {status: 'FRESH', completedAt, staleCorridors: [], reports: [
      {...west, id: '1'.repeat(32), longitude: arriving ? -105.5514417 : -105.5348102,
        latitude: arriving ? 39.7514765 : 39.7443275},
      {...west, id: '2'.repeat(32), longitude: -105.5522394, latitude: 39.7517113}
    ]}});
  });
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const pins = page.locator('.plow-marker:visible');
  await expect(pins).toHaveCount(2);
  arriving = true;
  await page.clock.setFixedTime(new Date(start));
  await page.locator('#refreshButton').click();
  await expect(page.getByRole('button', {name: /estimated movement/})).toBeVisible();
  await expect(pins).toHaveCount(2);
  await page.clock.setFixedTime(new Date(start + 300_000));
  await expect(pins).toHaveCount(1);
  await expect(pins).toHaveAccessibleName(/Moving close together/);
});

for (const gesture of ['pan', 'zoom']) test(`Winter Watch refits on resize but preserves a manual ${gesture}`, async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  const report = {id: '1'.repeat(32), route: 'I70', direction: 'WESTBOUND', longitude: -105.85,
    latitude: 39.72, speed: 24, bearing: 270, observedAt: OBSERVED_AT};
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({
    json: {status: 'FRESH', completedAt: OBSERVED_AT, staleCorridors: [], reports: [report]}
  }));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const map = page.locator('#map');
  const marker = map.locator('.plow-marker');
  const reset = map.getByRole('button', {name: 'Reset view'});
  // At constant zoom and center the same road point keeps its offset from the map center.
  const offset = () => marker.evaluate(pin => {
    const view = document.getElementById('map')!.getBoundingClientRect();
    const rect = pin.getBoundingClientRect();
    return rect.left + rect.width / 2 - view.left - view.width / 2;
  });
  const expectOffset = (expected: number) => expect.poll(async () => Math.abs(await offset() - expected)).toBeLessThan(2);
  await expect.poll(offset).toBeLessThan(-200);
  const initial = await offset();
  await page.setViewportSize({width: 390, height: 844});
  const expectPhoneFit = () => expect.poll(async () => {
    const x = await offset();
    return x > initial / 2 && x < 0;
  }).toBe(true);
  await expectPhoneFit();
  await page.setViewportSize({width: 1440, height: 1000});
  await expectOffset(initial);
  await expect(reset).toBeHidden();

  if (gesture === 'zoom') {
    await map.locator('.maplibregl-ctrl-zoom-in').click();
    await expectOffset(initial * 2);
  } else {
    await map.scrollIntoViewIfNeeded();
    const box = (await map.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + 80;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 90, y, {steps: 8});
    await page.mouse.up();
    await expect.poll(offset).toBeGreaterThan(initial + 60);
  }
  const manual = await offset();
  await expect(reset).toBeVisible();
  await page.setViewportSize({width: 1080, height: 900});
  await expectOffset(manual);
  await page.setViewportSize({width: 1440, height: 1000});
  await expectOffset(manual);
  if (gesture === 'zoom') {
    await reset.press('Enter');
    await expect(map.locator('canvas')).toBeFocused();
  } else {
    await reset.click();
  }
  await expect(reset).toBeHidden();
  await expectOffset(initial);
  await page.setViewportSize({width: 390, height: 844});
  await expectPhoneFit();
  await expect(reset).toBeHidden();

  await map.locator('.maplibregl-ctrl-zoom-in').click();
  await expect(reset).toBeVisible();
  await page.getByRole('button', {name: /^I-25, north/}).click();
  await expect(marker).toHaveCount(0);
  await expect(reset).toBeHidden();
  await page.getByRole('button', {name: /^I-70, east/}).click();
  await expectPhoneFit();
});

test('stacks opposite directions at their shared fix and lets each letter bring its plow forward', async ({page, dashboard}) => {
  const reports = ['EASTBOUND', 'WESTBOUND'].map((direction, index) => ({
    id: String(index + 1).repeat(32), route: 'I70', direction, longitude: -105.72, latitude: 39.72,
    observedAt: OBSERVED_AT, speed: 24, bearing: index ? 270 : 90
  }));
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({
    json: {status: 'FRESH', completedAt: OBSERVED_AT, staleCorridors: [], reports}
  }));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const pins = page.locator('.plow-marker:visible');
  await expect(pins).toHaveCount(2);
  await expect(page.locator('.plow-marker[data-plow-count]')).toHaveCount(0);
  const separation = () => pins.evaluateAll(nodes => {
    const [a, b] = nodes.map(node => node.getBoundingClientRect());
    return Math.hypot(a.x - b.x, a.y - b.y);
  });
  await expect.poll(separation).toBeLessThan(1);
  const letters = pins.locator('.plow-identifier:visible');
  await expect(letters).toHaveText(['A', 'B']);
  await expect.poll(() => letters.evaluateAll(nodes => {
    const [a, b] = nodes.map(node => node.getBoundingClientRect());
    return a.bottom < b.top || b.bottom < a.top || a.right < b.left || b.right < a.left;
  })).toBe(true);
  const leaders = page.locator('#map .plow-leader');
  const joined = () => pins.evaluateAll(nodes => {
    const lines = [...document.querySelectorAll<SVGLineElement>('#map .plow-leader')];
    const centered = (el: Element, point: DOMPoint) => {
      const r = el.getBoundingClientRect();
      return Math.hypot(r.left + r.width / 2 - point.x, r.top + r.height / 2 - point.y) < 1;
    };
    return nodes.every(pin => lines.some(line => {
      const start = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(line.getScreenCTM()!);
      const end = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(line.getScreenCTM()!);
      return Number(getComputedStyle(line.ownerSVGElement!).zIndex) < Number(getComputedStyle(pin).zIndex) &&
        centered(pin, start) && centered(pin.querySelector('.plow-identifier')!, end);
    }));
  });
  await expect.poll(joined).toBe(true);
  for (const [letter, name] of [['A', 'Aspen'], ['B', 'Birch']]) {
    const pin = pins.filter({hasText: letter});
    await pin.locator('.plow-identifier').click();
    await expect(page.locator('#winter-plow-report-title')).toContainText(name);
    await expect.poll(() => pin.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    })).toBe(true);
    await expect.poll(separation).toBeLessThan(1);
  }
  const toggle = page.getByRole('button', {name: 'Identifiers', exact: true});
  await toggle.click();
  await expect(letters).toHaveCount(0);
  await expect(leaders).toHaveCount(0);
  await expect.poll(separation).toBeLessThan(1);
  await toggle.click();
  await expect(letters).toHaveCount(2);
  await expect.poll(joined).toBe(true);
  await expect.poll(separation).toBeLessThan(1);
  await page.locator('#winter-live-plows').click();
  await expect(leaders).toHaveCount(0);
});

test('a crowded phone map stays within the screen and keeps every plow selectable', async ({page, dashboard}) => {
  await page.setViewportSize({width: 320, height: 844});
  await page.emulateMedia({reducedMotion: 'reduce'});
  const reports = Array.from({length: 38}, (_, i) => ({
    id: (i + 1).toString(16).padStart(32, '0'), route: 'I70', direction: i % 2 ? 'EASTBOUND' : 'WESTBOUND',
    longitude: -105.73 + Math.floor(i / 2) * 0.019, latitude: 39.72,
    observedAt: OBSERVED_AT, speed: 24, bearing: i % 2 ? 90 : 270
  }));
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({
    json: {status: 'FRESH', completedAt: OBSERVED_AT, staleCorridors: [], reports}
  }));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  await expect(page.locator('#plow-space')).toBeVisible();
  await expect(page.locator('.winter-board-row')).toHaveCount(reports.length);
  // Crowding can hide letters but must never move trucks away from their latitude.
  const pins = page.locator('#map .plow-marker:visible');
  await expect(pins).toHaveCount(reports.length);
  const verticalSpread = () => pins.evaluateAll(nodes => {
    const tops = nodes.map(node => node.getBoundingClientRect().top);
    return Math.max(...tops) - Math.min(...tops);
  });
  await expect.poll(verticalSpread).toBeLessThan(1);
  const fits = () => page.locator('#map').evaluate(map => map.getBoundingClientRect().right <= innerWidth);
  await expect.poll(fits).toBe(true);
  await page.locator('.winter-board-row').filter({hasText: 'Lynx 2'}).click();
  await expect(page.locator('.plow-marker[data-selected=true]')).toBeVisible();
  await expect(page.locator('#winter-plow-report-title')).toContainText('Lynx 2');
  await expect.poll(verticalSpread).toBeLessThan(1);
  expect(await fits()).toBe(true);
});

test('shows the new heading immediately after a turnaround and clears it at rest or unknown speed', async ({page, dashboard}) => {
  const fixes = [
    {direction: 'WESTBOUND', speed: 30, bearing: 270},
    {direction: 'EASTBOUND', speed: 32, bearing: 90},
    {direction: 'EASTBOUND', speed: 0, bearing: 90},
    {direction: 'EASTBOUND', speed: null, bearing: null}
  ];
  let index = 0;
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => {
    const completedAt = new Date(Date.parse(OBSERVED_AT) - (3 - index) * 300000).toISOString();
    const report = {id: '1'.repeat(32), route: 'I70', longitude: -105.72, latitude: 39.72,
      observedAt: completedAt, ...fixes[index]};
    return route.fulfill({json: {status: 'FRESH', completedAt, staleCorridors: [], reports: [report]}});
  });
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const pin = page.locator('.plow-marker');
  const ring = () => pin.evaluate(el => getComputedStyle(el).borderTopColor);
  const pointer = pin.locator('.travel-arrow');
  const compass = page.locator('#winter-report-needle');
  const clearance = () => pin.evaluate(el => {
    const circle = el.getBoundingClientRect();
    const arrow = el.querySelector('.travel-arrow')!.getBoundingClientRect();
    return {west: circle.left - arrow.left, east: arrow.right - circle.right};
  });
  const sync = page.locator('#refreshButton');
  await expect(pin).toHaveAttribute('data-direction', 'WB');
  await expect(pointer).toBeVisible();
  await expect(compass).toBeVisible();
  expect((await clearance()).west).toBeGreaterThan(14);
  const west = await ring();
  index++;
  await sync.click();
  await expect(pin).toHaveAttribute('data-direction', 'EB');
  await expect(pin).toHaveAttribute('data-motion', 'moving');
  await expect(pin).not.toHaveCSS('border-top-color', west);
  expect((await clearance()).east).toBeGreaterThan(14);
  await expect(compass).toHaveCSS('fill', await ring());
  const east = await ring();
  index++;
  await sync.click();
  await expect(pin).toHaveAttribute('data-motion', 'stopped');
  await expect(pointer).toBeHidden();
  await expect(compass).toBeHidden();
  await expect(page.locator('#winter-plow-report-title .plow-tag')).toHaveAttribute('data-motion', 'stopped');
  await expect(pin).not.toHaveCSS('border-top-color', east);
  await expect(pin).not.toHaveCSS('border-top-color', west);
  const stopped = await ring();
  index++;
  await sync.click();
  await expect(pin).toHaveAttribute('data-motion', 'unknown');
  await expect(pointer).toBeHidden();
  await expect(compass).toBeHidden();
  await expect(page.locator('#winter-plow-report-title .plow-tag')).toHaveAttribute('data-motion', 'unknown');
  await expect(pin).not.toHaveCSS('border-top-color', stopped);
});

test('crew letters hold their position as the direction arrow turns through a bend', async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  const turns = [290, 310, 290, 0, 290];
  let index = 0;
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => {
    const completedAt = new Date(Date.parse(OBSERVED_AT) - (turns.length - 1 - index) * 300000).toISOString();
    const reports = [-105.5348102, -105.5352568].map((longitude, i) => ({
      id: String(i + 1).repeat(32), route: 'I70', direction: 'WESTBOUND', longitude,
      latitude: 39.7443275, speed: 12, observedAt: completedAt, bearing: turns[index]
    }));
    return route.fulfill({json: {status: 'FRESH', completedAt, staleCorridors: [], reports}});
  });
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const pin = page.locator('.plow-marker[data-plow-count="2"]');
  await expect(pin.locator('.plow-identifier')).toBeVisible();
  // Let the first map layout paint before measuring the bubble's starting position.
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const measure = () => pin.evaluate(el => {
    const bubble = el.querySelector('.plow-identifier')!.getBoundingClientRect();
    const arrow = el.querySelector('.travel-arrow')!.getBoundingClientRect();
    const marker = el.getBoundingClientRect();
    return {offset: Math.round(bubble.top - marker.top), arrow: Math.round(arrow.top - marker.top),
      clear: bubble.bottom < arrow.top || bubble.top > arrow.bottom};
  });
  const start = await measure();
  expect(start.clear).toBe(true);
  for (index = 1; index < turns.length; index++) {
    await page.locator('#refreshButton').click();
    // Wait for the new heading to paint before comparing the two positions.
    await expect.poll(async () => (await measure()).arrow === start.arrow).toBe(turns[index] === turns[0]);
    const next = await measure();
    expect(next.offset).toEqual(start.offset);
    expect(next.clear).toBe(true);
  }
});

test('plow letters expire once per visit and respect a manual choice across syncs', async ({page, dashboard}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.clock.install({time: new Date(OBSERVED_AT)});
  const snapshot = {status: 'FRESH', completedAt: OBSERVED_AT, staleCorridors: [], reports: [{
    id: '1'.repeat(32), route: 'I70', direction: 'WESTBOUND', longitude: -105.72,
    latitude: 39.72, speed: 32, bearing: 270, observedAt: OBSERVED_AT
  }]};
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({json: snapshot}));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const toggle = page.getByRole('button', {name: 'Identifiers', exact: true});
  const letter = page.locator('#map .plow-identifier');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(letter).toHaveText('A');
  await page.clock.fastForward(55_000);
  await expect(letter).toBeVisible();
  await page.locator('#refreshButton').click();
  await page.clock.fastForward(6_000);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(letter).toBeHidden();
  await expect(page.locator('#map .plow-marker')).toBeVisible();
  await toggle.press('Space');
  await expect(letter).toBeVisible();
  await page.reload();
  await expect(letter).toBeVisible();
  await toggle.click();
  await expect(letter).toBeHidden();
  await toggle.click();
  await page.clock.fastForward(65_000);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(letter).toBeVisible();
});

test('groups nearby plows without losing individual reports and waits for repeated movement to suggest a formation', async ({page, dashboard}) => {
  // Synthetic fixes on the I-70 westbound geometry, about a mile apart between checks.
  const west = (id: string, longitude: number, latitude: number, speed: number) => ({
    id: id.repeat(32), route: 'I70', direction: 'WESTBOUND', longitude, latitude, speed, bearing: 290
  });
  const east = {id: '3'.repeat(32), route: 'I70', direction: 'EASTBOUND',
    longitude: -105.249971, latitude: 39.7036407, speed: 12, bearing: 90};
  const snapshot = (completedAt: string, first: ReturnType<typeof west>, second: ReturnType<typeof west>) => ({
    status: 'FRESH', completedAt, staleCorridors: [],
    reports: [first, second, east].map(report => ({...report, observedAt: completedAt}))
  });
  let check = snapshot('2026-10-14T11:50:00Z', west('1', -105.5348102, 39.7443275, 12), west('2', -105.5352568, 39.744426, 13));
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({json: check}));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');

  const total = page.locator('#winter-summary [data-corridor="I70"] [data-route-count]');
  const marker = page.locator('.plow-marker[data-plow-count="2"]');
  const group = page.locator('#winter-plow-group');
  const sync = page.locator('#refreshButton');
  await expect(total).toHaveText('3');
  await expect(marker).toBeVisible();
  await expect(marker).toHaveAccessibleName(/2 plows.*I-70 WB.*Moving close together/);
  await expect(marker.locator('svg.plow-crew-icon')).toBeHidden();
  await expect(page.locator('#plow-key .crew-total')).toHaveCount(0);
  await expect(page.locator('.plow-marker[data-grouped-away="true"]')).toHaveCount(1);
  await expect(page.locator('.plow-marker:visible')).toHaveCount(2);
  await expect(page.locator('.plow-marker[data-direction="EB"]')).toBeVisible();
  await expect(marker.locator('.plow-identifier')).toHaveText('A · B');
  await expect(page.locator('.plow-marker[data-direction="EB"] .plow-identifier')).toHaveText('C');
  await marker.click();
  await expect(group).toContainText('Moving close together');
  await expect(group.getByRole('button')).toHaveCount(2);
  const panelSize = () => page.locator('#selection, #map').evaluateAll(nodes =>
    nodes.map(node => [node.clientWidth, node.clientHeight]));
  const withGroup = await panelSize();
  const clear = page.getByRole('button', {name: 'Clear selection'});
  await clear.click();
  await expect(page.locator('#winter-reset-view')).toBeHidden();
  await page.locator('.plow-marker[data-direction="EB"]').click();
  await expect(group).toBeHidden();
  expect(await panelSize()).toEqual(withGroup);
  await clear.click();
  await expect(marker).toBeInViewport();
  await marker.click();
  await group.getByRole('button', {name: /^Aspen · Near MM /}).click();
  await expect(page.locator('#winter-report-speed')).toHaveText('12');
  await group.getByRole('button', {name: /^Birch · Near MM /}).click();
  await expect(page.locator('#winter-plow-report-title')).toHaveAccessibleName(/^Birch · I-70 WB · Near MM /);
  await expect(page.locator('#winter-report-speed')).toHaveText('13');
  await expect(marker.locator('.plow-identifier')).toHaveText('A · B');

  await sync.click();
  await expect(sync).toBeEnabled();
  await expect(group).toContainText('Moving close together');
  check = snapshot('2026-10-14T11:55:00Z', west('1', -105.5514417, 39.7514765, 12), west('2', -105.5522394, 39.7517113, 13));
  await sync.click();
  await expect(group).toContainText('Possible formation');
  await expect(marker).toHaveAccessibleName(/2 plows.*I-70 WB.*Possible formation/);
  await expect(marker).toHaveAttribute('data-formation', 'true');
  await expect(marker.locator('svg.plow-crew-icon')).toBeVisible();
  await expect(page.locator('#plow-key .crew-total')).toHaveText('1 possible crew · 2 plows');
  await expect(total).toHaveText('3');
  await expect(page.locator('#winter-plow-report-title')).toHaveAccessibleName(/^Birch · I-70 WB · Near MM /);

  await sync.click();
  await expect(sync).toBeEnabled();
  await expect(group).toContainText('Possible formation');
  check = snapshot(OBSERVED_AT, west('1', -105.5551532, 39.7538297, 10), west('2', -105.5891976, 39.7643211, 17));
  await sync.click();
  await expect(group).toBeHidden();
  await expect(marker).toHaveCount(0);
  await expect(page.locator('.plow-marker svg.plow-crew-icon:visible')).toHaveCount(0);
  await expect(page.locator('#plow-key .crew-total')).toHaveCount(0);
  await expect(page.locator('.plow-marker:visible')).toHaveCount(3);
  await expect(page.locator('.plow-marker:visible .plow-identifier')).toHaveText(['A', 'B', 'C']);
  await expect(total).toHaveText('3');
});

test('orders westbound rows along the road and keeps same-mile plows distinct across refreshes', async ({page, dashboard}) => {
  const completedAt = '2026-12-10T00:15:00Z';
  const plow = {route: 'I70', direction: 'WESTBOUND', speed: 27, observedAt: completedAt,
    longitude: -105.828582388241, latitude: 39.696194852106, bearing: 270};
  const reports = [
    {...plow, id: '1'.repeat(32)},
    {...plow, id: '2'.repeat(32), longitude: -105.5348102, latitude: 39.7443275},
    {...plow, id: '3'.repeat(32)},
    {...plow, id: '4'.repeat(32), latitude: 40}
  ];
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({json: {
    status: 'FRESH', completedAt, staleCorridors: [], reports
  }}));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const rows = page.locator('.winter-board-row');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toHaveAccessibleName(/^Birch · I-70 WB · Near MM 23/);
  await expect(rows.nth(1)).toHaveAccessibleName(/^Aspen · I-70 WB · Near MM 220 · 27 mph/);
  await expect(rows.nth(2)).toHaveAccessibleName(/^Cedar · I-70 WB · Near MM 220 · 27 mph/);
  await expect(rows.nth(2).locator('.plow-tag')).toHaveText('C');
  await expect(rows.nth(2)).toContainText('Cedar');
  await expect(rows.last()).toContainText('MM unavailable');
  await rows.nth(2).click();
  await expect(page.locator('#winter-plow-report-title')).toHaveAccessibleName('Cedar · I-70 WB · Near MM 220');
  await expect(page.locator('#winter-plow-report-title')).toContainText('Cedar');
  await expect(page.locator('#winter-plow-group button')).toHaveText([/Aspen/, /Cedar/]);
  await expect(page.locator('.plow-marker[data-plow-count="2"]')).toHaveAccessibleName(/Aspen, Cedar.*MM 220/);
  reports.reverse();
  await page.locator('#refreshButton').click();
  await expect(page.locator('#refreshButton')).toBeEnabled();
  await expect(page.locator('.winter-board-row[aria-pressed=true]')).toHaveAccessibleName(/^Cedar · I-70 WB · Near MM 220/);
  await expect(rows.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.nth(2)).toContainText('Cedar');
  await expect(page.locator('#winter-roster')).not.toContainText(/Report \d/);
});

test('compares plow speeds by corridor and direction on a shared scale', async ({page, dashboard}) => {
  const observedAt = '2026-12-09T23:58:00Z';
  const report = {longitude: -105, latitude: 40, bearing: null, observedAt};
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({json: {
    status: 'FRESH', completedAt: observedAt, staleCorridors: [],
    reports: [
      {...report, id: '1'.repeat(32), route: 'I25', direction: 'NORTHBOUND', speed: 40},
      {...report, id: '2'.repeat(32), route: 'I70', direction: 'WESTBOUND', speed: 20},
      {...report, id: '3'.repeat(32), route: 'I70', direction: 'EASTBOUND', speed: 0},
      {...report, id: '4'.repeat(32), route: 'I70', direction: 'UNKNOWN', speed: null}
    ]
  }}));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1');
  const board = page.getByRole('region', {name: 'Plow speeds by direction'});
  const i25 = board.locator('[data-board-route="I25"]');
  const i70 = board.locator('[data-board-route="I70"]');
  const north = i25.getByRole('region', {name: /Northbound/});
  const west = i70.getByRole('region', {name: /Westbound/});
  await expect(north.getByRole('button')).toContainText('40 mph');
  await expect(north.locator('.winter-board-bar i')).toHaveAttribute('style', 'inline-size:50%');
  await expect(west.locator('.winter-board-bar i')).toHaveAttribute('style', 'inline-size:25%');
  await expect(i70.getByRole('region', {name: /Eastbound/}).getByRole('button')).toContainText('0 mph');
  const unknown = i70.getByRole('region', {name: /Unknown direction/});
  await expect(unknown.getByRole('button')).toContainText('Not reported');
  await expect(unknown.locator('.winter-board-bar i')).toHaveCount(0);
  await west.getByRole('button').click();
  await expect(west.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await expect(west.getByRole('button')).toBeFocused();
  await expect(page.locator('.plow-marker[data-direction="WB"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', {name: /^Birch · I-70 WB · /})).toContainText('Selected plow');

  await page.setViewportSize({width: 390, height: 844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', {name: /^I-70, east/}).click();
  await page.getByRole('group', {name: 'Filter plows by direction'}).getByRole('button', {name: 'Westbound'}).click();
  await expect(west.getByRole('button')).toBeVisible();
  await expect(i70.getByRole('region', {name: /Eastbound/})).toHaveCount(0);
  await expect(page.locator('.plow-marker')).toHaveCount(1);
  await expect(page.locator('#winter-report-direction')).toHaveText('Westbound');
});

test('draws current road conditions without extending point-only reports', async ({page, dashboard}) => {
  const checked = '2026-12-10T00:13:00Z';
  let fetchedAt = checked;
  let law = 'Traction Law Code 15';
  let closure = false;
  await page.clock.setFixedTime(new Date(checked));
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({
    json: {status: 'FRESH', completedAt: checked, staleCorridors: [], reports: []}
  }));
  await page.route('**/dashboard-experimental-api/traffic/latest?*', route => route.fulfill({json: {
    corridor: new URL(route.request().url()).searchParams.get('corridor'),
    incidentProvider: 'cdot', incidentFetchedAt: fetchedAt
  }}));
  await page.route('**/dashboard-experimental-api/traffic/map/incidents/recent?*', route => {
    const corridor = new URL(route.request().url()).searchParams.get('corridor');
    const common = {corridor, incidentProvider: 'cdot', corridorActive: true, eventActive: true, lastMatchedAt: checked};
    return route.fulfill({json: {type: 'FeatureCollection', features: corridor === 'I70' ? [
      {id: 'ice', properties: {...common, sourceType: 'Ice', travelDirection: 'WESTBOUND', sourceStartMarker: 218, sourceEndMarker: 203}},
      {id: 'traction', properties: {...common, sourceType: law, travelDirection: 'EASTBOUND', closestMileMarker: 217}},
      ...(closure ? [{id: 'closure', properties: {...common, sourceType: 'Safety Closure',
        closedDirections: ['W', 'UNKNOWN'], closestMileMarker: 230}}] : [])
    ] : []}});
  });
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const conditions = page.getByRole('region', {name: 'Winter road conditions'});
  const summary = page.locator('#winter-condition-summary');
  const mapLegend = page.locator('.corridor-map-key');
  await expect(mapLegend.getByText('Traction law', {exact: true})).toBeVisible();
  await expect(mapLegend.getByText('Tracked corridor', {exact: true})).toBeVisible();
  await expect(summary).toHaveAttribute('href', '#winter-conditions-title');
  await expect(conditions.getByRole('heading', {name: 'I-70 · Westbound'})).toBeVisible();
  const coverage = conditions.getByRole('region', {name: 'I-70 · Mapped reports'});
  await expect(coverage.getByRole('listitem').filter({hasText: 'Ice report'})).toContainText('12 mi');
  await expect(coverage.getByRole('listitem').filter({hasText: 'Traction or chain law'})).toContainText('1 point');
  await expect(coverage.locator('.winter-condition-strip')).toHaveCount(1);
  const point = conditions.getByRole('button', {name: /^MM 217 · Passenger/});
  await conditions.getByRole('button', {name: /^MM 206–218 ·/}).click();
  await expect(summary).toContainText('I-70 · Westbound · MM 206–218');
  await point.click();
  await expect(point).toHaveAttribute('aria-pressed', 'true');
  await expect(conditions.getByRole('heading', {name: 'I-70 · MM 217 · Eastbound'})).toBeVisible();
  await expect(summary).toContainText('I-70 · Eastbound · MM 217');
  await expect(summary).toContainText('Passenger vehicles: winter equipment required');
  const map = page.locator('#map canvas');
  await expect.poll(async () => {
    const screenshot = await map.screenshot();
    return page.evaluate(async image => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + image)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      let count = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index] === 120 && pixels[index + 1] === 193 && pixels[index + 2] === 92) count++;
      }
      bitmap.close();
      return count;
    }, screenshot.toString('base64'));
  }, {message: 'the green corridor is drawn alongside active reports'}).toBeGreaterThan(100);
  const toggle = conditions.getByRole('button', {name: 'Show on map'});
  await toggle.click();
  await expect(mapLegend.getByText('Traction law', {exact: true})).toBeHidden();
  await expect(mapLegend.getByText('Tracked corridor', {exact: true})).toBeVisible();
  await toggle.click();
  law = 'Chain Law Code 18';
  closure = true;
  await page.getByRole('button', {name: 'Sync now'}).click();
  await expect(mapLegend.getByText('Chain law', {exact: true})).toBeVisible();
  await expect(coverage.getByRole('listitem').filter({hasText: 'Road closure'})).toContainText('1 point');
  await expect(summary).toContainText('Commercial vehicles: chains required');
  await conditions.getByRole('button', {name: /MM 230 · Safety Closure/}).click();
  await expect(summary).toContainText('I-70 · Westbound · MM 230');
  fetchedAt = '2026-12-09T21:00:00Z';
  await page.getByRole('button', {name: 'Sync now'}).click();
  await expect(conditions).toBeHidden();
  await expect(summary).toBeHidden();
  await expect(page.locator('#map')).toBeVisible();
});

test('uses a compact CDOT overview, independent road ranges and corridor fallback', async ({page, dashboard}) => {
  const checked = '2026-12-10T00:15:00Z';
  const expiresAt = Date.parse(checked) + 25 * 60_000;
  await page.clock.setFixedTime(new Date(checked));
  await page.setViewportSize({width: 1440, height: 960});
  const stations = Array.from({length: 25}, (_, n) => ({
    key: 'CDOT-' + n, code: n < 9 ? 'I25' : 'I70', marker: 209 + n * 2, source: 'CDOT',
    coordinates: n < 9 ? [-104.98, 39.76 + n * .06] : [-105.95 + (n - 9) * .06, 39.7],
    temperature: 38 - n, airF: n ? 41 - n : null, gust: n * 2, at: checked, expiresAt
  }));
  let fallback = false;
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({json: {
    status: 'FRESH', completedAt: checked, staleCorridors: [], reports: []
  }}));
  await page.route('**/dashboard-experimental-api/traffic/latest?*', route => route.fulfill({json: {
    corridor: new URL(route.request().url()).searchParams.get('corridor'), incidentProvider: 'cdot', incidentFetchedAt: checked
  }}));
  await page.route('**/dashboard-experimental-api/traffic/map/incidents/recent?*', route =>
    route.fulfill({json: {type: 'FeatureCollection', features: []}}));
  await page.route('**/winter-watch/weather/radar', route => route.fulfill({status: 503}));
  await page.route('**/winter-watch/weather/observations', route => route.fulfill({json: {
    stations: fallback ? [...stations.slice(0, 9), {...stations[10], key: 'CO164', name: 'Georgetown', source: 'IEM'}] : stations,
    pavementCheckedAt: fallback ? null : checked,
    surface: fallback ? [] : [{code: 'I70', start: 206, end: 218, direction: 'shared',
      label: 'Snow, Wet in areas with icy spots', at: checked, expiresAt}], failed: false
  }}));
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1');
  const grid = page.locator('#roadside-grid');
  const status = page.locator('#winter-pavement-status');
  await expect(status).toContainText('Pavement checked');
  await expect(page.locator('#winter-condition-map-key')).toContainText('Ice report');
  await expect(page.locator('#roadside-status')).toContainText('25 stations');
  await expect(grid).toContainText('Highest gust');
  await expect(grid).toContainText('Coldest pavement');
  await page.getByRole('button', {name: 'Show all 25 stations'}).click();
  await expect(grid.locator('button')).toHaveCount(25);
  await expect(grid.locator('time').first()).toContainText('CDOT updated');
  await page.setViewportSize({width: 390, height: 844});
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button', {name: /^I-25, north/}).click();
  await expect(status).toContainText('No pavement reports');
  await expect(page.locator('#winter-condition-map-key')).toBeHidden();
  await expect(grid).not.toContainText('I-70');
  fallback = true;
  await page.getByRole('button', {name: /^I-70, east/}).click();
  await page.getByRole('button', {name: 'Sync now'}).click();
  await expect(status).toContainText('unavailable');
  await expect(page.locator('#winter-condition-map-key')).toBeHidden();
  await expect(grid).toContainText('Georgetown');
  await expect(grid).toContainText('Iowa State');
  await expect(grid).not.toContainText('CDOT updated');
});

for (const frame of [
  {name: 'archived', width: 680, height: 421, bounds: [-107.35, 38.95, -103.95, 41.05]},
  {name: 'live', width: 2193, height: 1579, bounds: [-111.1325, 36.0525, -100.1675, 43.9475]}
]) {
  test(frame.name + ' radar tapers on all sides without dimming either road or retaining earlier echoes', async ({page}) => {
    const {createRadarLayer} = require('../../winter-watch-radar-layer.cjs');
    await page.addScriptTag({content: `window.radar = (${createRadarLayer})({matches: false});`});
    const result = await page.evaluate(async ({width, height, bounds}) => {
      const input = document.createElement('canvas');
      input.width = width;
      input.height = height;
      const paint = input.getContext('2d')!;
      paint.fillStyle = 'rgba(0, 120, 255, .8)';
      paint.fillRect(0, 0, input.width, input.height);
      const radar = (window as any).radar;
      let displayed: CanvasImageSource;
      radar.attach({
        addSource() {}, addLayer() {}, moveLayer() {}, setPaintProperty() {},
        getSource: () => ({updateImage: ({image}: {image: CanvasImageSource}) => { displayed = image; }})
      });
      async function render() {
        const scan = new Image();
        scan.src = input.toDataURL();
        await scan.decode();
        radar.show(scan, bounds);
        const output = document.createElement('canvas');
        output.width = input.width;
        output.height = input.height;
        const ctx = output.getContext('2d')!;
        ctx.drawImage(displayed, 0, 0);
        return (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
      }
      const alpha = await render();
      paint.clearRect(0, 0, input.width, input.height);
      const clear = await render();
      const [west, south, east, north] = bounds;
      const at = (lon: number, lat: number) =>
        alpha(width * (lon - west) / (east - west), height * (north - lat) / (north - south));
      return {
        outside: [alpha(0, height / 2), alpha(width - 1, height / 2), alpha(width / 2, 0), alpha(width / 2, height - 1)],
        halfway: [alpha(width * .06, height / 2), alpha(width * .94, height / 2),
          alpha(width / 2, height * .08), alpha(width / 2, height * .92)],
        roads: [at(-106.07, 39.63), at(-105, 40.59), at(-105, 39.77)],
        cleared: clear(width / 2, height / 2)
      };
    }, frame);
    expect(result.outside).toEqual([0, 0, 0, 0]);
    for (const opacity of result.halfway) {
      expect(opacity).toBeGreaterThan(70);
      expect(opacity).toBeLessThan(135);
    }
    expect(result.roads).toEqual([204, 204, 204]);
    expect(result.cleared).toBe(0);
  });
}

test('layers live radar, reported pavement and plows on the same map', async ({page, dashboard}) => {
  const checked = '2026-12-10T00:15:00Z';
  const now = Date.parse(checked);
  await page.clock.setFixedTime(new Date(now));
  const weather = '**/dashboard-experimental-api/winter-watch/weather';
  const image = '/dashboard-experimental-api/winter-watch/weather/radar/n0q_202612100010.png';
  await page.route('**/dashboard-experimental-api/winter-watch/current', route => route.fulfill({json: {
    status: 'FRESH', completedAt: checked, staleCorridors: [], reports: [{id: 'fedcba9876543210fedcba9876543210',
      route: 'I70', direction: 'WESTBOUND', longitude: -105.828582388241, latitude: 39.696194852106, speed: 27,
      bearing: 270, observedAt: checked}]
  }}));
  await page.route('**/dashboard-experimental-api/traffic/latest?*', route => route.fulfill({json: {
    corridor: new URL(route.request().url()).searchParams.get('corridor'),
    incidentProvider: 'cdot', incidentFetchedAt: checked
  }}));
  await page.route('**/dashboard-experimental-api/traffic/map/incidents/recent?*', route => {
    const corridor = new URL(route.request().url()).searchParams.get('corridor');
    return route.fulfill({json: {type: 'FeatureCollection', features: corridor !== 'I70' ? [] : [{
      id: 'stacked-law', properties: {corridor, incidentProvider: 'cdot', corridorActive: true, eventActive: true,
        sourceType: 'Traction Law Code 15', travelDirection: 'EASTBOUND', sourceStartMarker: 216,
        sourceEndMarker: 245, lastMatchedAt: checked}
    }]}});
  });
  await page.route(weather + '/observations', route => route.fulfill({json: {
    surface: [{code: 'I70', direction: 'shared', start: 216, end: 245, kind: 'surface', tone: 'ice',
      label: 'Wet in areas with icy spots', source: 'CDOT road conditions', at: checked, expiresAt: now + 300_000}],
    stations: [{key: 'west-station', code: 'I70', marker: 218.123, coordinates: [-105.85, 39.69],
      temperature: 18, gust: 21, at: checked, expiresAt: now + 300_000}]
  }}));
  await page.route(weather + '/radar', route => route.fulfill({json: {
    at: '2026-12-10T00:10:00Z', bounds: [-107.35, 38.95, -103.95, 41.05],
    expiresAt: now + 300_000, image
  }}));
  await page.route('**' + image + '?bounds=*', async route => route.fulfill({response: await route.fetch({
    url: dashboard.url + '/dashboard-experimental/winter-watch/storm-radar/n0q_202612100010.png'
  })}));
  const radarResponse = page.waitForResponse(response => new URL(response.url()).pathname === image);
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&corridor=I70');
  const response = await radarResponse;
  expect(response.ok()).toBe(true);
  expect(new URL(response.url()).searchParams.get('bounds')).toBe('-107.35,38.95,-103.95,41.05');
  await expect(page.locator('#winter-live-radar-time')).toContainText('5:10 PM MST');
  await expect(page.locator('.plow-marker')).toHaveCount(1);
  await expect(page.locator('#winter-condition-map-key')).toContainText('Ice report');
  await expect(page.locator('#winter-condition-map-key')).toContainText('Traction law');
  await expect(page.locator('#winter-condition-summary')).toContainText('Wet in areas with icy spots');
  const coverage = page.getByRole('region', {name: 'I-70 · Mapped reports'});
  await expect(coverage.getByRole('listitem').filter({hasText: 'Ice report'})).toContainText('29 mi');
  await expect(coverage.getByRole('listitem').filter({hasText: 'Traction or chain law'})).toContainText('29 mi');
  await expect(page.locator('#winter-live-stations')).toContainText('18°F');
  const plowContext = page.locator('#winter-plow-context');
  await expect(page.locator('#winter-report-milepost')).toHaveText('Near MM 220');
  await expect(page.locator('.winter-board-row')).toContainText('Near MM 220');
  await expect(plowContext).toContainText('18°F pavement');
  await expect(plowContext).toContainText('1.9 mi along I-70');
  await expect(plowContext).not.toContainText('Passenger vehicles');
  await plowContext.getByRole('button', {name: 'Wet in areas with icy spots'}).click();
  await expect(page.getByRole('heading', {name: 'Winter road conditions', exact: true})).toBeFocused();
  await expect(page.locator('#winter-condition-detail')).toContainText('CDOT road conditions');
  const controls = page.getByRole('group', {name: 'Winter map layers'});
  await controls.getByRole('button', {name: 'Radar', exact: true}).click();
  await expect(page.locator('#winter-live-radar-time')).toBeHidden();
  await expect(page.locator('.plow-marker')).toHaveCount(1);
  await controls.getByRole('button', {name: 'Plows', exact: true}).click();
  await expect(page.locator('.plow-marker')).toHaveCount(0);
  await expect(page.locator('#winter-condition-map-key')).toContainText('Ice report');
  await controls.getByRole('button', {name: 'Road conditions', exact: true}).click();
  await expect(page.locator('#winter-condition-map-key')).toBeHidden();
  await expect(page.getByRole('button', {name: 'Show on map'})).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.winter-station-marker')).toHaveCount(0);
  await page.getByRole('button', {name: /Coldest pavement .* Locate station/}).click();
  await expect(controls.getByRole('button', {name: 'Stations', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.winter-station-marker')).toBeFocused();
  await expect(page.locator('#winter-live-station-detail')).toContainText('21 mph gust');
  await expect(page.locator('#winter-live-station-detail time')).toHaveAttribute('datetime', checked);
  await controls.getByRole('button', {name: 'Stations', exact: true}).click();
  await plowContext.getByRole('button', {name: /18°F pavement.*Locate station/}).click();
  await expect(page.locator('.winter-station-marker')).toBeFocused();
  await expect(page.locator('#winter-live-station-detail')).toContainText('MM 218.12');
  await expect(page.locator('#winter-condition-map-key')).toBeHidden();
});

test('replays archived radar and reveals the road snapshot at its capture time', async ({page, dashboard}) => {
  const liveRequests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/dashboard-experimental-api/')) liveRequests.push(request.url());
  });
  const frame = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/storm-radar/n0q_202612100015.png'));
  await page.setViewportSize({width: 390, height: 844});
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&replay=dec9&corridor=I70');
  const initialFrame = await frame;
  expect(initialFrame.ok()).toBe(true);
  expect(new URL(initialFrame.url()).searchParams.get('v')).toMatch(/^[a-f0-9]{12}$/);
  const slider = page.getByRole('slider', {name: 'Replay time'});
  await expect(slider).toHaveAttribute('aria-valuetext', /5:15 PM MST/);
  const highlights = page.getByRole('region', {name: 'Road highlights'});
  await expect(highlights.getByRole('button', {name: /Icy spots and traction law/})).toHaveAttribute('aria-current', 'time');
  const legend = page.getByRole('group', {name: 'Radar intensity'});
  const radar = page.getByRole('button', {name: 'Radar overlay'});
  await expect(legend).toContainText('Weaker');
  await expect(legend).toContainText('Stronger');
  await radar.click();
  await expect(legend).toBeHidden();
  await radar.click();
  await expect(legend).toBeVisible();
  const panel = page.getByRole('region', {name: 'Winter road conditions'});
  await expect(panel.getByRole('button', {name: /Wet in areas with icy spots/}).first()).toBeVisible();
  await page.getByRole('button', {name: 'Play radar'}).click();
  await expect(slider).not.toHaveAttribute('aria-valuetext', /5:15 PM MST/);
  await page.getByRole('button', {name: 'Pause radar'}).click();
  await expect(page.getByRole('button', {name: 'Play radar'})).toBeVisible();
  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext', /4:45 PM MST/);
  await expect(panel).toBeHidden();
  await expect(page.getByText('Tracked corridor', {exact: true})).toBeVisible();
  await slider.press('End');
  await expect(panel).toBeVisible();
  await expect(page.getByText(/CDOT road snapshot · Dec 9, 5:13 PM MST/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(liveRequests).toEqual([]);
});

test('switches to the December 5 storm and replays the archived Floyd Hill closure', async ({page, dashboard}) => {
  await page.goto(dashboard.url + '/dashboard-experimental/winter-watch/?overview=1&live=1&replay=dec9&corridor=I70');
  const dates = page.getByRole('navigation', {name: 'Archived storms'});
  const radarFrame = page.waitForResponse(response =>
    new URL(response.url()).pathname.endsWith('/storm-radar/n0q_202612052330.png'));
  await dates.getByRole('link', {name: 'December 5'}).click();
  expect((await radarFrame).ok()).toBe(true);
  await expect(dates.getByRole('link', {name: 'December 5'})).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', {name: 'December 5 storm replay'})).toBeVisible();
  expect(new URL(page.url()).searchParams.get('corridor')).toBe('I70');
  const slider = page.getByRole('slider', {name: 'Replay time'});
  const closure = page.getByRole('button', {name: 'MM 247 · Safety closure at Floyd Hill'});
  await expect(slider).toHaveAttribute('aria-valuetext', /4:30 PM MST/);
  await expect(closure).toBeVisible();
  for (let step = 0; step < 4; step++) await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', /5:30 PM MST/);
  await expect(closure).toHaveCount(0);
  await expect(page.getByRole('button', {name: /MM 241–259 · Commercial vehicles/})).toBeVisible();
  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext', /2:30 PM MST/);
  await expect(page.getByText('Archived CDOT road reports', {exact: true})).toBeHidden();
  const highlights = page.getByRole('region', {name: 'Road highlights'});
  const floydHill = highlights.getByRole('button', {name: /Safety closure at Floyd Hill/});
  await expect(floydHill.locator('time')).toHaveAttribute('datetime', '2026-12-05T22:14:38.260Z');
  await floydHill.click();
  await expect(slider).toHaveAttribute('aria-valuetext', /3:15 PM MST/);
  await expect(floydHill).toHaveAttribute('aria-current', 'time');
  await expect(closure).toBeVisible();
  const dillon = highlights.getByRole('button', {name: /Safety closure near Dillon/});
  await dillon.click();
  await expect(slider).toHaveAttribute('aria-valuetext', /7:45 PM MST/);
  await expect(page.getByRole('button', {name: 'MM 213 · Safety closure near Dillon'})).toBeVisible();
  await expect(closure).toBeHidden();
  await dates.getByRole('link', {name: 'December 9'}).click();
  await expect(page.getByRole('heading', {name: 'December 9 storm replay'})).toBeVisible();
  await page.getByRole('button', {name: /^I-25, north/}).click();
  await expect(dates.getByRole('link', {name: 'December 5'})).toHaveAttribute('href', /corridor=I25/);
  await dates.getByRole('link', {name: 'December 5'}).click();
  await expect(page.getByRole('link', {name: 'Back to live Winter Watch'})).toHaveAttribute('href', /corridor=I25/);
  await expect(highlights).toBeHidden();
  await expect(page.getByText('Archived CDOT road reports', {exact: true})).toBeHidden();
});

test('the dashboard reuses the animated Winter Watch bar for live and sample navigation', async ({page, dashboard}) => {
  const bar = page.getByRole('link', {name: 'Winter Watch', exact: true});
  const truck = bar.locator('.winter-entry-truck-path');
  await page.goto(dashboard.url + '/dashboard-experimental/?winter-watch=live');
  await expect(bar).toHaveAttribute('href', './winter-watch/?overview=1&live=1');
  await expect(truck.locator('.winter-entry-truck')).toBeVisible();
  await expect(truck).toHaveCSS('animation-name', 'winter-entry-drive');

  await page.emulateMedia({reducedMotion: 'reduce'});
  await expect(truck).toHaveCSS('animation-name', 'none');
  await bar.locator('.winter-entry-scene').evaluate(scene => scene.setAttribute('data-clearing', ''));
  await expect(truck).toHaveCSS('animation-name', 'none');
  await page.goto(dashboard.url + '/dashboard-experimental/?winter-entry=1&event=snowBoth');
  await expect(bar).toHaveAttribute('href', /overview=1&snow=both$/);
  await expect(bar).toHaveAccessibleDescription('Snow reported on both corridors');
  await page.getByRole('button', {name: 'Clear', exact: true}).click();
  await expect(bar).toBeHidden();
});

test('the shortcut slides the dashboard in both directions and leads to the animated return bar', async ({page, dashboard}) => {
  const previewUrl = dashboard.url + '/dashboard-experimental/?winter-watch=live&winter-entry=1&event=clear';
  await page.goto(previewUrl);
  const drawer = page.locator('#winter-entry-shortcut');
  const link = page.getByRole('link', {name: 'Winter Watch', exact: true});
  await expect(drawer).toHaveJSProperty('inert', true);
  await expect(link).toBeHidden();

  const slidePositions = (state: 'snow' | 'clear') => page.evaluate(async state => {
    const top = () => document.querySelector('.corridor-summary-grid')!.getBoundingClientRect().top;
    const positions = [top()];
    document.querySelector<HTMLButtonElement>(`[data-entry-state="${state}"]`)!.click();
    // Sample actual transition progress, not a wall clock that can expire on a busy runner.
    const drawer = document.querySelector('#winter-entry-shortcut')!;
    const slide = drawer.getAnimations().find(animation =>
      animation instanceof CSSTransition && animation.transitionProperty === 'grid-template-rows');
    if (!slide?.effect) throw new Error('Missing Winter Watch slide transition');
    slide.pause();
    await slide.ready;
    slide.currentTime = Number(slide.effect.getComputedTiming().duration) / 2;
    positions.push(top());
    slide.play();
    await slide.finished;
    positions.push(top());
    return positions;
  }, state);

  const expanded = await slidePositions('snow');
  const before = expanded[0], after = expanded.at(-1)!;
  expect(after - before).toBeGreaterThan(20);
  expect(expanded.some(position => position > before + 2 && position < after - 2)).toBe(true);
  await expect(link).toHaveAttribute('href', /overview=1&live=1$/);

  const collapsed = await slidePositions('clear');
  expect(collapsed.at(-1)).toBeCloseTo(before, 0);
  expect(collapsed.some(position => position > before + 2 && position < after - 2)).toBe(true);
  await expect(drawer).toHaveJSProperty('inert', true);

  await page.getByRole('button', {name: 'Snow on I-70', exact: true}).click();
  await link.click();
  await expect(page).toHaveURL(/winter-watch\/\?overview=1&live=1$/);
  const back = page.getByRole('link', {name: 'Back to Dashboard'});
  await expect(back.locator('.winter-highway-car')).toHaveCount(5);
  const carTrack = back.locator('.winter-highway-car-track').first();
  await expect(carTrack).toHaveCSS('animation-name', 'winter-highway-drive');

  await page.emulateMedia({reducedMotion: 'reduce'});
  await expect(carTrack).toHaveCSS('animation-name', 'none');
  const scene = back.locator('.winter-highway-scene');
  const i70 = scene.locator('[data-highway="I70"]');
  const i25 = scene.locator('[data-highway="I25"]');
  await expect(i70).toContainText('I-70');
  await expect(i25).toContainText('I-25');
  await expect(i70.locator('[data-landmark]')).toHaveCount(2);
  await expect(i25.locator('[data-landmark]')).toHaveCount(4);
  const mobyArena = i25.locator('[data-landmark="Moby Arena"]');
  await expect(mobyArena.locator('svg')).toBeVisible();
  await expect(mobyArena.locator('svg text')).toHaveText('CSU');
  const aggieA = i25.locator('[data-landmark="Colorado State University Aggie A"]');
  await expect(aggieA).toHaveText('A');
  expect((await mobyArena.boundingBox())!.x).toBeGreaterThan((await i25.locator('[data-landmark="Downtown Denver"]').boundingBox())!.x);
  expect((await i70.boundingBox())!.x).toBeLessThan((await i25.boundingBox())!.x);

  const nearLane = scene.locator('[data-depth="near"]');
  const farLane = scene.locator('[data-depth="far"]');
  const road = (await scene.locator('.winter-highway-road').boundingBox())!;
  const divider = road.y + road.height / 2;
  for (const car of await farLane.locator('.winter-highway-car').all()) {
    const bounds = (await car.boundingBox())!;
    expect(bounds.y).toBeGreaterThan(road.y);
    expect(bounds.y + bounds.height).toBeLessThan(divider - 0.5);
  }
  const paintOrder = await scene.locator('.winter-highway-lane').evaluateAll(lanes =>
    Object.fromEntries(lanes.map(lane => [lane.getAttribute('data-depth'), Number(getComputedStyle(lane).zIndex)])));
  expect(paintOrder.near).toBeGreaterThan(paintOrder.far);
  const tunnel = i70.locator('.winter-highway-tunnel');
  await expect(tunnel.locator('.winter-highway-tunnel-portal')).toBeVisible();
  expect((await tunnel.boundingBox())!.x).toBe((await i70.boundingBox())!.x);
  expect(paintOrder.far).toBeGreaterThan(await tunnel.evaluate(tunnel => Number(getComputedStyle(tunnel).zIndex)));
  for (const [depth, lane] of [['far', farLane], ['near', nearLane]] as const) {
    const bore = tunnel.locator(`[data-bore="${depth}"]`);
    await expect(bore).toBeVisible();
    const entrance = (await bore.boundingBox())!.x - (await lane.boundingBox())!.x;
    const maskStart = await lane.evaluate(lane => Number(getComputedStyle(lane).maskImage.match(/([\d.]+)px/)?.[1]));
    expect(maskStart).toBeCloseTo(entrance, 1);
  }
  await back.click();
  await expect(page).toHaveURL(/dashboard-experimental\/\?winter-watch=live$/);
});
