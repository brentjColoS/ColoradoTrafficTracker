import {test, expect, OBSERVED_AT} from '../fixtures/dashboard';

test('Winter Watch connects names to plows and highlights the selected report', async ({page, dashboard}) => {
  const applicationReads: string[] = [];
  page.on('request', request => {
    if (/\/(dashboard(?:-experimental)?-api|actuator)\//.test(new URL(request.url()).pathname)) {
      applicationReads.push(request.url());
    }
  });
  await page.goto(`${dashboard.url}/dashboard-experimental/winter-watch/`);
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
