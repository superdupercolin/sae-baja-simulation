// Case stress on the Drivetrain page: the saved study loads when its section comes near, its drawing answers the
// settings and the table, and without WebGL the numbers stand alone.
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, pickView, viewerSettings, watchErrors } from './helpers.js';

const study = JSON.parse(fs.readFileSync(new URL('../src/assets/gearbox-stress/study.json', import.meta.url), 'utf8'));
const mpa = (x) => x.toFixed(0);
const section = (page) => page.locator('#drive-case'), tile = (page) => page.locator('.case-stress__view');
// the picture is WebGL's: read back in the page's next frame, after the draw
const picture = (page) => tile(page).locator('.viewport__solid').screenshot();

async function openCase(page) {
  await open(page, 'drive-case');
  await expect(tile(page).locator('.viewport__solid')).toBeVisible({ timeout: 30_000 });
  await expect(tile(page).getByText('Von Mises stress, MPa')).toBeVisible();
}

test('the study loads only when its section comes near', async ({ page }) => {
  const errors = watchErrors(page), asked = [];
  page.on('request', (r) => { if (/surface-.*\.bin|study-.*\.json/.test(r.url())) asked.push(r.url()); });
  await page.setViewportSize({ width: 1440, height: 700 });
  await open(page, 'drivetrain');
  await expect(page.locator('.drive-gear-view .viewport__solid')).toBeVisible({ timeout: 30_000 });
  expect(asked).toEqual([]);
  await page.locator('.navbar').getByRole('link', { name: 'Case stress' }).click();
  await expect(tile(page).locator('.viewport__solid')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => asked.length).toBe(2);
  errors.check();
});

test('a load case is picked from the table or the settings, and both follow', async ({ page }) => {
  const errors = watchErrors(page);
  await openCase(page);
  const rows = section(page).locator('tbody tr');
  await expect(rows).toHaveCount(study.cases.length);
  await expect(section(page).getByRole('columnheader', { name: 'Sharp corners left out' })).toBeVisible();
  // a Highest column only while some case has a reading above its peak
  const higher = study.cases.some((c) => c.raw);
  await expect(section(page).getByRole('columnheader', { name: 'Highest' })).toHaveCount(higher ? 1 : 0);
  for (const [i, c] of study.cases.entries()) {
    await expect(rows.nth(i).getByRole('cell')).toHaveText([...higher ? [mpa((c.raw ?? c.peak).stress)] : [], mpa(c.peak.stress), `${c.factor.toPrecision(2)}×`, c.movement.toFixed(2)]);
    await rows.nth(i).getByRole('button', { name: c.label }).click();
    await expect(tile(page).locator('.stress-key__case')).toHaveText(c.label);
    await expect(tile(page).getByRole('img')).toHaveAccessibleName(new RegExp(`Peak ${mpa(c.peak.stress)} MPa`));
    await expect(tile(page).locator('.case-stress__peak text')).toContainText(`${mpa(c.peak.stress)} MPa peak`);
    // what the factor leaves out is said once in every case; a higher reading there is also marked on the case
    const words = section(page).locator('.case-stress__words > p').filter({ hasText: 'Strength not known' }), left = study.assumes.filter((a) => /\bfactor\b/.test(a));
    if (left.length || c.raw) await expect(words).toContainText(left.length ? left.join(' ') : c.raw.why);
    await expect(tile(page).locator('.case-stress__corner text')).toHaveCount(c.raw ? 1 : 0);
    if (c.raw) {
      await expect(tile(page).locator('.case-stress__corner text')).toContainText(`${mpa(c.raw.stress)} MPa, sharp corner`);
      await expect(words).toContainText(`The highest reading, ${mpa(c.raw.stress)} MPa`);
      if (left.length) await expect(words).not.toContainText(c.raw.why);
    } else if (left.length) await expect(words).not.toContainText('The highest reading');
  }
  const panel = await viewerSettings(page, tile(page));
  await panel.getByLabel('Load case').selectOption({ label: study.cases[0].label });
  await expect(rows.first().getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  // one scale for every case, until asked to fit the case
  const least = study.cases.reduce((a, b) => (a.peak.stress < b.peak.stress ? a : b)), end = tile(page).locator('.stress-key__ticks > span').last();
  await panel.getByLabel('Load case').selectOption({ label: least.label });
  const all = parseFloat(await end.textContent());
  expect(all).toBeGreaterThanOrEqual(Math.max(...study.cases.map((c) => c.peak.stress)));
  await panel.getByRole('button', { name: 'This case' }).click();
  await expect.poll(async () => parseFloat(await end.textContent())).toBeLessThanOrEqual(all);
  errors.check();
});

// the shipped study has no reading above a peak, so a made-up one stands in: the second case gets one 40 MPa higher
test('a case with a higher reading at a sharp corner has its column, its diamond and its words', async ({ page }) => {
  const errors = watchErrors(page), at = study.cases[1].peak.at, stress = study.cases[1].peak.stress + 40;
  await page.route(/study-.*\.json/, async (route) => {
    const made = JSON.parse(await (await route.fetch()).text());
    made.cases[1].raw = { stress, at, why: 'A made-up sharp corner.' };
    await route.fulfill({ json: made });
  });
  await openCase(page);
  const rows = section(page).locator('tbody tr'), words = section(page).locator('.case-stress__words > p').filter({ hasText: 'Strength not known' });
  await expect(section(page).getByRole('columnheader', { name: 'Highest' })).toHaveCount(1);
  await expect(rows.nth(1).getByRole('cell')).toHaveText([mpa(stress), mpa(study.cases[1].peak.stress), `${study.cases[1].factor.toPrecision(2)}×`, study.cases[1].movement.toFixed(2)]);
  await expect(rows.nth(2).getByRole('cell').first()).toHaveText(mpa(study.cases[2].peak.stress));
  await rows.nth(1).getByRole('button').click();
  await expect(tile(page).locator('.case-stress__corner text')).toContainText(`${mpa(stress)} MPa, sharp corner`);
  await expect(words).toContainText(`The highest reading, ${mpa(stress)} MPa`);
  await rows.nth(2).getByRole('button').click();
  await expect(tile(page).locator('.case-stress__corner text')).toHaveCount(0);
  await expect(words).not.toContainText('The highest reading');
  errors.check();
});

test('the halves slide apart, the cut moves, the movement is exaggerated and says so', async ({ page }) => {
  const errors = watchErrors(page);
  await openCase(page);
  const panel = await viewerSettings(page, tile(page)), changed = async (act) => {
    const before = await picture(page);
    await act();
    await expect.poll(async () => (await picture(page)).equals(before)).toBe(false);
  };
  await expect(panel.getByLabel('Cut at')).toHaveCount(0);
  await changed(() => panel.getByLabel('Halves apart').fill('0.6'));
  await changed(() => panel.getByRole('button', { name: 'Along', exact: true }).click());
  await changed(() => panel.getByLabel('Cut at').fill('30'));
  await changed(() => panel.getByRole('button', { name: 'Across', exact: true }).click());
  await changed(() => panel.getByLabel('Cut at').fill('90'));
  // each cut keeps its place
  await panel.getByRole('button', { name: 'Along', exact: true }).click();
  await expect(panel.getByLabel('Cut at')).toHaveValue('30');
  await panel.getByRole('button', { name: 'Off', exact: true }).click();
  await changed(() => panel.getByRole('button', { name: '200×' }).click());
  await expect(tile(page).getByText('Movement exaggerated 200 times')).toBeVisible();
  await page.keyboard.press('Escape');
  // the pointer reads the stress
  await pickView(page, 'Side', tile(page));
  const box = await tile(page).locator('.viewer__stage').boundingBox();
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.25);
  await expect(tile(page).locator('.viewer__hover')).toHaveText(/^[\d.]+ MPa, /);
  errors.check();
});

test('it says when the car\'s gears are not the ones it was solved for', async ({ page }) => {
  await openCase(page);
  const notice = section(page).getByText('These numbers are not for this car\'s gears.');
  await expect(notice).toHaveCount(0);
  await openSettings(page, 'Design');
  await drawer(page).getByLabel('Stage 1 pinion', { exact: true }).fill('22');
  await drawer(page).getByLabel('Stage 1 pinion', { exact: true }).press('Tab');
  await expect(notice).toBeVisible();
});

test('without WebGL the numbers stand alone and say why, and the surface is never fetched', async ({ page }) => {
  const errors = watchErrors(page), surface = [];
  page.on('request', (r) => { if (/surface-.*\.bin/.test(r.url())) surface.push(r.url()); });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) { return kind === 'webgl2' ? null : original.call(this, kind, ...args); };
  });
  await open(page, 'drive-case');
  await expect(section(page).getByText(/The drawing needs WebGL/)).toBeVisible();
  await expect(tile(page)).toHaveCount(0);
  await expect(section(page).locator('tbody tr')).toHaveCount(study.cases.length);
  expect(surface).toEqual([]);
  errors.check();
});

test('a surface that will not load leaves the numbers, and says so beside the drawing', async ({ page }) => {
  await page.route(/surface-.*\.bin/, (route) => route.fulfill({ status: 404, body: '' }));
  await open(page, 'drive-case');
  await expect(tile(page).getByRole('status')).toContainText('The numbers beside it still hold', { timeout: 30_000 });
  await expect(section(page).locator('tbody tr')).toHaveCount(study.cases.length);
  await expect(section(page).getByText('Strength not known at sharp corners')).toBeVisible();
});

test('on a phone the drawing, its marks and the numbers fit', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openCase(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const stage = await tile(page).locator('.viewer__stage').boundingBox();
  for (const label of await tile(page).locator('.case-stress__marks text').all()) {
    const box = await label.boundingBox();
    expect(box.x, await label.textContent()).toBeGreaterThanOrEqual(stage.x);
    expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width);
  }
  const panel = await viewerSettings(page, tile(page)), box = await panel.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  errors.check();
});
