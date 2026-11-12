import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

const car = page => page.locator('.car-view');
const canvas = page => car(page).getByRole('img', { name: 'Whole car in 3D with roll axis and CG', exact: true });
const dock = page => page.getByRole('toolbar', { name: 'Global scenario' });
// The driver's controls are in Settings (Vehicle tab), not on the Whole car tile.
async function driverGroup(page) {
  await openSettings(page, 'Vehicle');
  const group = drawer(page).locator('#driver-illustration');
  await expect(group.getByLabel('Recline from vertical', { exact: true })).toBeVisible();
  return group;
}
const showDriver = page => drawer(page).locator('#driver-illustration').getByRole('switch', { name: 'Show driver' });
async function captureLabels(page) {
  await page.addInitScript(() => {
    window.cgLabels = {};
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      if (text === 'Driver CG (est.)' || text === 'Whole-car CG') window.cgLabels[text] = [x, y];
      return draw.call(this, text, x, y, ...rest);
    };
  });
}

test('driver toggle, posture controls, reset and persistence share one illustration across both pages', async ({ page }) => {
  const errors = watchErrors(page);
  await captureLabels(page);
  await open(page, 'simulation');
  await expect(car(page).getByRole('switch', { name: 'Show driver' })).toHaveCount(0);
  await expect(car(page).getByRole('button', { name: 'Driver position' })).toHaveCount(0);
  // shown by default, in the view the page opens in; turning it on again switches to the Side camera
  await expect(canvas(page)).toHaveAttribute('aria-description', /estimated driver CG/);
  await expect(car(page).getByRole('button', { name: 'Iso', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const group = await driverGroup(page);
  await expect(showDriver(page)).toBeChecked();
  await showDriver(page).uncheck();
  await expect(canvas(page)).not.toHaveAttribute('aria-description', /driver/);
  await showDriver(page).check();
  await expect(car(page).getByRole('button', { name: 'Side', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas(page)).toHaveAttribute('aria-description', /estimated driver CG/);
  await expect.poll(() => page.evaluate(() => Object.keys(window.cgLabels))).toEqual(['Driver CG (est.)', 'Whole-car CG']);
  const before = await group.locator('.kv').textContent();
  await group.getByLabel('Seat ahead of rear axle', { exact: true }).fill('27');
  await group.getByLabel('Seat hip height', { exact: true }).fill('19');
  await group.getByLabel('Recline from vertical', { exact: true }).fill('30');
  await expect(group.locator('.kv')).not.toHaveText(before);
  await expect(drawer(page).getByLabel('Weight with driver', { exact: true })).toHaveValue('600');
  await expect(drawer(page).getByLabel('CG height', { exact: true })).toHaveValue('20');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Suspension', exact: true }).click();
  await car(page).getByRole('button', { name: 'Roll axis', exact: true }).click();
  await expect(car(page).getByRole('img', { name: /^Side view of front/ })).toHaveAttribute('aria-description', /estimated driver CG/);
  await page.reload();
  await driverGroup(page);
  await expect(showDriver(page)).toBeChecked();
  await expect(group.getByLabel('Recline from vertical', { exact: true })).toHaveValue('30');
  await expect(group.getByLabel('Seat ahead of rear axle', { exact: true })).toHaveValue('27');
  await group.getByRole('button', { name: 'Reset driver position' }).click();
  await expect(group.getByLabel('Recline from vertical', { exact: true })).toHaveValue('18');
  await showDriver(page).uncheck();
  await page.keyboard.press('Escape');
  await expect(canvas(page)).not.toHaveAttribute('aria-description', /driver/);
  errors.check();
});

test('driver and whole-car CG markers move with the chassis during drop playback', async ({ page }) => {
  const errors = watchErrors(page);
  await captureLabels(page);
  await open(page, 'simulation');
  await driverGroup(page);
  await showDriver(page).check();
  await page.keyboard.press('Escape');
  await dock(page).getByRole('button', { name: 'Drop', exact: true }).click();
  const before = await page.evaluate(() => window.cgLabels);
  await dock(page).getByRole('slider', { name: 'Playback position' }).fill('600');
  for (const label of ['Driver CG (est.)', 'Whole-car CG']) {
    await expect.poll(() => page.evaluate(key => window.cgLabels[key], label)).not.toEqual(before[label]);
  }
  await driverGroup(page);
  await showDriver(page).uncheck();
  const held = await dock(page).locator('output').textContent();
  await showDriver(page).check();
  await expect(dock(page).locator('output')).toHaveText(held);
  errors.check();
});

test('driver size: a preset shows its stature and weight, is kept across a reload, and typing a stature makes it Custom', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'simulation');
  const group = await driverGroup(page);
  const size = group.getByLabel('Size', { exact: true });
  await expect(size).toHaveValue('p95m');
  await expect(group.getByLabel('Stature', { exact: true })).toHaveValue('73.8');
  const cg = await group.locator('.kv').textContent();
  await size.selectOption({ label: '5th percentile woman' });
  await expect(group.getByLabel('Stature', { exact: true })).toHaveValue('59');
  await expect(group.getByLabel('Driver weight', { exact: true })).toHaveValue('109.7');
  await expect(group.locator('.kv')).not.toHaveText(cg);
  await page.reload();
  await driverGroup(page);
  await expect(size).toHaveValue('p5f');
  await expect(group.getByLabel('Stature', { exact: true })).toHaveValue('59');
  // reset puts back the seat, not the size
  await group.getByRole('button', { name: 'Reset driver position' }).click();
  await expect(size).toHaveValue('p5f');
  await group.getByLabel('Stature', { exact: true }).fill('64');
  await expect(size).toHaveValue('custom');
  await expect(group.getByLabel('Driver weight', { exact: true })).toHaveValue('109.7');
  await page.reload();
  await driverGroup(page);
  await expect(size).toHaveValue('custom');
  await expect(group.getByLabel('Stature', { exact: true })).toHaveValue('64');
  errors.check();
});
