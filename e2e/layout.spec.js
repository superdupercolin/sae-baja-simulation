// Every page loads without errors and fits the window, at desktop (1440), wide (1900) and phone (390) widths.
import { expect, test } from '@playwright/test';
import { open, watchErrors } from './helpers.js';

for (const hash of ['suspension', 'drivetrain', 'simulation', 'compare', 'assumptions']) {
  test(`${hash} page loads without errors or sideways scrolling`, async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, hash);
    await page.waitForTimeout(500); // let the sims and canvases settle
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, 'page is wider than the window').toBeLessThanOrEqual(0);
    errors.check();
  });
}

test('suspension page shows every section and the default results', async ({ page }) => {
  await open(page);
  for (const id of ['sec-travel', 'sec-geo', 'sec-loads']) await expect(page.locator(`#${id}`)).toBeVisible();
  // Default design numbers from CLAUDE.md, as the readouts show them.
  const row = (name) => page.locator('#sec-geo tr', { hasText: name });
  await expect(row('Width (in), 64 max')).toContainText('62.4');
  await expect(row('Wheel travel (in)')).toContainText('10.3');
  await expect(row('Wheel travel (in)')).toContainText('11.8');
});

for (const hash of ['simulation']) {
  test(`the ${hash} page's dock stays inside the window`, async ({ page }) => {
    await open(page, hash);
    const dock = page.getByRole('toolbar', { name: 'Global scenario' });
    await expect(dock).toBeVisible();
    const box = await dock.boundingBox(), vw = page.viewportSize().width;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
  });
}

test('powered simulation views have usable widths with and without the settings drawer', async ({ page }) => {
  await open(page, 'simulation');
  await page.getByRole('button', { name: 'Acceleration', exact: true }).click();
  const widths = async () => {
    for (const tile of await page.locator('.simulation-views > .tile').all()) {
      const box = await tile.boundingBox();
      expect(box.width).toBeGreaterThan(260);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
    }
    const car = await page.locator('.simulation-views .car-view').boundingBox();
    expect(car.height).toBeLessThanOrEqual(380);
    const canvas = await page.locator('.simulation-views .car-view canvas').first().boundingBox();
    expect(canvas.height).toBeGreaterThan(150);
    expect(canvas.y + canvas.height).toBeLessThan(car.y + car.height);
  };
  await widths();
  expect(await page.locator('#sec-loads .load-range').evaluateAll(ranges => ranges.every(range => range.scrollWidth <= range.clientWidth))).toBe(true);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await widths();
});

test('simulation car fits a 14-inch laptop viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 800 });
  await open(page, 'simulation');
  for (const name of ['Drop', 'Acceleration']) {
    await page.getByRole('button', { name, exact: true }).click();
    const car = await page.locator('.simulation-views .car-view').boundingBox();
    expect(car.height).toBeLessThanOrEqual(320);
    expect(car.y + car.height).toBeLessThan(600);
  }
});
