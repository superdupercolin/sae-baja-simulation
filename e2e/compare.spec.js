// Compare: a drawer over any page, the car on screen against one saved car, picked from a dropdown. The table shows both
// with each number's difference from the car on screen, the same choice draws the car on the charts beside it, and it
// is kept across a reload. Specs share one profiles database, so this one uses its own names.
import { expect, test } from '@playwright/test';
import { compareDrawer, drawer, open, openCompare, openSettings, watchErrors } from './helpers.js';

const unique = (name) => `${name} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

test('the car on screen against a saved car: differences, the charts follow, kept across a reload', async ({ page }) => {
  const errors = watchErrors(page);
  const name = unique('Before diet, stock rear arms, soft front');
  await open(page, 'suspension');
  // save the default car, then make the one on screen lighter
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Profiles' });
  await menu.getByLabel('Name for the profile').fill(name);
  await menu.getByRole('button', { name: 'Save as new' }).click();
  await expect(menu.getByText(`Saved "${name}".`)).toBeVisible();
  await page.keyboard.press('Escape');
  await openSettings(page, 'Vehicle');
  const weight = drawer(page).getByLabel('Weight with driver');
  await weight.fill('560');
  await weight.press('Enter');
  await page.keyboard.press('Escape');
  await expect(drawer(page)).toBeHidden();

  const d = await openCompare(page);
  const results = d.locator('.compare-table');
  const row = (label) => results.locator('tr', { has: page.getByRole('rowheader', { name: label, exact: true }) });
  // nothing picked: the car on screen alone
  await expect(results.locator('thead th')).toHaveCount(2);
  const pick = page.getByLabel('Compared with', { exact: true });
  await pick.selectOption({ label: name });
  await expect(results.getByRole('columnheader', { name: new RegExp(name) })).toBeVisible();
  // the Cars card names both: the car on screen is the profile it was saved as, changed since; the picked car's whole
  // name shows in its dropdown
  const onScreen = page.getByRole('region', { name: 'Car on screen' });
  await expect(onScreen).toContainText(name);
  await expect(onScreen).toContainText('Changed since saved');
  // (a select can't wrap: the name shown over it does, in the drawer's width)
  const picked = d.locator('.compare-car__picked');
  await expect(picked).toHaveText(name);
  expect(await picked.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().height > 30), "the picked car's whole name shows, wrapped").toBe(true);
  // the drawer is wide enough here for the two cars side by side, every row label on one line and every value inside
  // its own column (a text value wraps there); the header names the columns by role and stays put while the rows scroll
  const cars = await d.locator('.compare-car').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
  expect(cars[1][1], 'the compared car sits beside the car on screen').toBe(cars[0][1]);
  expect(cars[1][0]).toBeGreaterThan(cars[0][0]);
  const wrapped = await results.locator('tbody th[scope=row]').evaluateAll((ths) => ths.filter((th) => {
    const r = document.createRange();
    r.selectNodeContents(th);
    return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1;
  }).map((th) => th.textContent));
  expect(wrapped, 'row labels on one line').toEqual([]);
  expect(await results.locator('td, th').evaluateAll((cells) => cells.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent)), 'nothing spills into the next column').toEqual([]);
  await expect(results.locator('thead th')).toHaveText(['Result', /Car on screen$/, new RegExp(`Compared car: ${name}$`)]);
  await row('Time to 150 ft (s)').scrollIntoViewIfNeeded();
  await expect(results.locator('thead th').last()).toBeInViewport();
  // the car on screen first, then the saved car: 40 lb heavier, and slower to 150 ft
  await expect(row('Weight with driver (lb)').locator('td')).toHaveText(['560 (best)', /^600\s*\+40$/]);
  await expect(row('Weight with driver (lb)').locator('td').first()).toHaveClass(/is-best/);
  await expect(row('Wheel travel, front (in)').locator('td')).toHaveText(['10.3', '10.3']);
  await expect(row('Time to 150 ft (s)').locator('td').nth(1)).toContainText('+');

  // the same choice draws it on the charts beside the drawer, which stays open across pages
  await expect(page.locator('#sec-travel').getByTitle(name, { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Simulation', exact: true }).click();
  await expect(page.locator('#sec-sims').getByTitle(name, { exact: true })).toBeVisible();
  await expect(d).toBeVisible();
  // opening Settings takes the drawer's place; Compare takes it back
  await openSettings(page);
  await expect(d).toBeHidden();
  await openCompare(page);
  await expect(drawer(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();

  // an old #compare link opens the drawer over the page in use, and the address keeps that page
  await page.goto('/#compare');
  await expect(compareDrawer(page)).toBeVisible();
  await expect(page).toHaveURL(/#simulation$/);
  await expect(page.getByLabel('Compared with', { exact: true })).toHaveValue(/.+/);
  await expect(row('Weight with driver (lb)').locator('td')).toHaveCount(2);
  await page.getByLabel('Compared with', { exact: true }).selectOption({ label: 'Nothing' });
  await expect(row('Weight with driver (lb)').locator('td')).toHaveCount(1);
  errors.check();
});

test('a saved car with a trailing-arm rear: compared on every page, drawn in 3D, then loaded: drawn, typed into, and the Optimize tab says why it doesn\'t search', async ({ page, request }) => {
  const errors = watchErrors(page);
  const name = unique('Trailing arm rear');
  const { defaultProfile } = await import('../src/lib/evaluate.js');
  const { designOnly } = await import('../src/lib/designs.js');
  const { trailingDesign } = await import('../test/fixtures/trailing-arm.js');
  const profile = defaultProfile();
  profile.designs.rear = designOnly(trailingDesign);
  expect((await request.post('/api/profiles', { data: { name, profile } })).status()).toBe(201);

  await open(page, 'suspension');
  const d = await openCompare(page);
  await page.getByLabel('Compared with', { exact: true }).selectOption({ label: name });
  const row = (label) => d.locator('.compare-table tr', { has: page.getByRole('rowheader', { name: label, exact: true }) });
  await expect(row('Suspension, rear').locator('td')).toHaveText(['Double A-arm', 'Trailing arm with lateral links']);
  await expect(row('Trailing arm joint tilt, rear (°)').locator('td').last()).toHaveText(/^\d+\.\d$/);
  await expect(row('Kingpin inclination, rear (°)').locator('td').last()).toHaveText(/^[–-]/);
  await page.keyboard.press('Escape');
  // the rear's 2D drawing draws it as the dashed comparison, in front and side view
  await page.getByRole('group', { name: 'Geometry view' }).getByRole('button', { name: '2D' }).click();
  await page.locator('#sec-geo').getByRole('group', { name: 'Design to edit' }).getByRole('button', { name: 'Rear' }).click();
  await expect(page.locator('[aria-label="Rear suspension design"]')).toBeVisible();
  await expect(page.locator('#sec-geo')).toContainText(name);
  await page.getByRole('group', { name: 'Geometry view' }).getByRole('button', { name: 'Whole car' }).click();
  await open(page, 'simulation');
  await expect(page.locator('#sec-sims').getByRole('img')).toHaveCount(4);
  // the Profiles menu puts it on the pages
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Profiles' });
  await menu.locator('li', { hasText: name }).getByRole('button', { name: 'Load', exact: true }).click();
  await expect(menu).toContainText(`Loaded "${name}"`);
  await page.keyboard.press('Escape');
  await open(page, 'suspension');
  await page.getByRole('group', { name: 'Geometry view' }).getByRole('button', { name: '2D' }).click();
  await page.locator('#sec-geo').getByRole('group', { name: 'Design to edit' }).getByRole('button', { name: 'Rear' }).click();
  await expect(page.locator('[aria-label="Rear suspension design"]')).toBeVisible();
  // its own points, typed into
  await openSettings(page, 'Design');
  const joint = drawer(page).getByLabel('Trailing arm, Chassis joint Z');
  await expect(joint).toHaveValue(String(trailingDesign.pts.pivot[2]));
  await joint.fill(String(trailingDesign.pts.pivot[2] + 0.5));
  await joint.press('Enter');
  await expect(joint).toHaveValue(String(trailingDesign.pts.pivot[2] + 0.5));
  await expect(drawer(page).getByLabel('Lower eye on')).toHaveCount(0);
  await drawer(page).getByRole('group', { name: 'Setup section' }).getByRole('button', { name: 'Optimize', exact: true }).click();
  await expect(drawer(page)).toContainText('doesn\'t run on a trailing arm');
  await page.keyboard.press('Escape');
  for (const p of ['simulation', 'frame']) await open(page, p);
  errors.check();
});
