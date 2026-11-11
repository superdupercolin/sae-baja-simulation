// The Frame page: the frame drawn with its summary, tests and tubes; the Settings drawer's Frame tab edits it; with
// no frame solver running (the end-to-end server has none) the page says so, without errors.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

test('the frame page: the default frame, its tubes, and what to do without a solver', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'frame');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Frame');
  const summary = page.locator('.frame-summary');
  await expect(summary).toContainText('75 (31 primary)');
  await expect(summary).toContainText('55.9 lb');
  await expect(summary).toContainText('docker compose up -d frame');
  await expect(page.getByRole('img', { name: /frame in 3D/ })).toBeVisible();
  await expect(page.locator('.frame-tubes tbody tr')).toHaveCount(75);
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
  await expect(page.locator('.frame-summary')).not.toContainText('55.9 lb');
  await page.reload();
  await expect(page.locator('.frame-summary')).not.toContainText('55.9 lb');   // kept on this device
  await openSettings(page, 'Frame');
  await drawer(page).getByRole('button', { name: 'Default frame' }).click();
  await expect(page.locator('.frame-summary')).toContainText('55.9 lb');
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
