// The Frame page: the frame drawn with its summary, tests and tubes; the Settings drawer's Frame tab edits it; with
// no frame solver running (the end-to-end server has none) the page says so, without errors.
import { expect, test } from '@playwright/test';
import { drawer, open, openCompare, openSettings, watchErrors } from './helpers.js';

test('the frame page: the default frame, its tubes, and what to do without a solver', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'frame');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Frame');
  const summary = page.locator('.frame-summary');
  await expect(summary).toContainText('74 (35 primary)');
  await expect(summary).toContainText('56.6 lb');
  await expect(summary).toContainText('docker compose up -d frame');
  await expect(page.getByRole('img', { name: /frame in 3D/ })).toBeVisible();
  await expect(page.locator('.frame-tubes tbody tr')).toHaveCount(74);
  // a tube picked in the table stays marked
  await page.locator('.frame-tubes tbody tr').first().click();
  await expect(page.locator('.frame-tubes tbody tr.is-picked')).toHaveCount(1);
  errors.check();
});

test('the frame tab: a thicker primary tube weighs more, and the default frame comes back', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'frame');
  await openSettings(page, 'Frame');
  const wall = drawer(page).getByLabel('Wall', { exact: true }).first();
  await wall.fill('0.083');
  await wall.press('Enter');
  await expect(page.locator('.frame-summary')).not.toContainText('56.6 lb');
  await page.reload();
  await expect(page.locator('.frame-summary')).not.toContainText('56.6 lb');   // kept on this device
  await openSettings(page, 'Frame');
  await drawer(page).getByRole('button', { name: 'Default frame' }).click();
  await expect(page.locator('.frame-summary')).toContainText('56.6 lb');
  errors.check();
});

test('the whole car view draws the frame', async ({ page }) => {
  await open(page, 'suspension');
  await expect(page.locator('.car-view canvas').first()).toBeVisible();
});

test('the Whole car title gives the frame for the test on screen, and says when the solver is away', async ({ page }) => {
  const errors = watchErrors(page);
  test.skip(page.viewportSize().width < 600, 'not shown on a phone: the title row has room for the view picker only');
  await open(page, 'simulation');
  const line = page.locator('.car-view .frame-line');
  await expect(line).toContainText('Frame margin');
  await expect(line).toHaveAttribute('title', /solver isn't running/);
  await line.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Frame');
  errors.check();
});

test('the frame tab\'s layout: a node added and the roll hoop split at it, on both sides; a tube removed', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'frame');
  await openSettings(page, 'Frame');
  const d = drawer(page), summary = page.locator('.frame-summary');
  for (const [axis, v] of [['x', 11.1], ['y', 15], ['z', 16.25]]) {
    const input = d.getByLabel(`New node ${axis}`, { exact: true });
    await input.fill(String(v));
    await input.press('Enter');
  }
  await d.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(d.getByText('Added a node at (11.1, 15, 16.25) in and its twin')).toBeVisible();
  await d.getByLabel('Tube to split').selectOption('m2');
  await d.getByLabel('Node to split it at').selectOption('n1L');
  await d.getByRole('button', { name: 'Split' }).click();
  await expect(summary).toContainText('76 (37 primary)');
  await expect(summary).toContainText('56.6 lb');   // the same tube, in two pieces
  await d.getByText(/^Tubes \(76\)$/).click();
  await d.getByRole('button', { name: 'Remove m75 and its twin' }).click();
  await expect(summary).toContainText('74 (35 primary)');
  // a refused edit says why
  await d.getByLabel('Node to split it at').selectOption('AL');
  await d.getByLabel('Tube to split').selectOption('m1');
  await d.getByRole('button', { name: 'Split' }).click();
  await expect(d.getByText('Node AL is already an end of tube m1.')).toBeVisible();
  await drawer(page).getByRole('button', { name: 'Default frame' }).click();
  errors.check();
});

test('Compare judges the car\'s frame: its weight, tubes and rules, and why there are no stresses without a solver', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'frame');
  const d = await openCompare(page);
  const row = (label) => d.locator('.compare-table tr', { has: page.getByRole('rowheader', { name: label }) });
  await expect(row('Frame tube weight (lb)')).toContainText('56.6');
  await expect(row('Frame tubes')).toContainText('74');
  await expect(row('Roll cage rules')).toContainText('All met');
  await expect(row('Frame torsional stiffness (lb·ft/°)')).toContainText('–');
  await expect(d.locator('.compare-table')).toContainText('docker compose up -d frame');
  errors.check();
});
