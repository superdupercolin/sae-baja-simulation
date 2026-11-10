// Chart hover readout: chips above the plot and on the x axis, never over the data; one crosshair per section.
import { expect, test } from '@playwright/test';
import { open, watchErrors } from './helpers.js';

// Hover the middle of a section's first chart.
async function hoverFirst(page, section) {
  const svg = page.locator(`${section} .chart__svg`).first();
  await svg.scrollIntoViewIfNeeded();
  const b = await svg.boundingBox();
  await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.5);
}

for (const [section, series] of [['#sec-travel', 2], ['#sec-sims', 4]]) {
  test(`${section} hover shows value chips on all four charts, clear of the plots`, async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, section === '#sec-sims' ? 'simulation' : 'suspension');
    const charts = page.locator(`${section} .chart`);
    await expect(charts).toHaveCount(4);
    await expect(page.locator('.chart__chip')).toHaveCount(0);
    await hoverFirst(page, section);
    // each chart: one value chip and one x chip
    await expect(page.locator(`${section} .chart__chip`)).toHaveCount(8);
    await expect(charts.first().locator('.chart__val')).toHaveCount(series);
    await expect(charts.first().locator('.chart__chip--x')).toHaveText(/\d (in|s)$/);
    for (let i = 0; i < 4; i++) {
      const chart = charts.nth(i);
      // the plot area is between the top grid strip and the x axis line: find it from the crosshair line
      const cross = await chart.locator('svg > g + g > line').first().boundingBox();
      const val = await chart.locator('.chart__chip:not(.chart__chip--x)').boundingBox();
      const x = await chart.locator('.chart__chip--x').boundingBox();
      expect(val.y + val.height, 'value chip sits above the plot').toBeLessThanOrEqual(cross.y + 0.5);
      expect(x.y, 'x chip sits below the plot').toBeGreaterThanOrEqual(cross.y + cross.height - 0.5);
      // a chip wider than its chart may spill into the tile's padding, never out of the tile
      const box = await chart.locator('xpath=ancestor::*[contains(@class, "tile")][1]').boundingBox();
      expect(val.x).toBeGreaterThanOrEqual(box.x - 0.5);
      expect(val.x + val.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
    }
    await page.mouse.move(2, 2);
    await expect(page.locator('.chart__chip')).toHaveCount(0);
    errors.check();
  });
}

test('arrow keys read a focused chart', async ({ page }) => {
  await open(page);
  const svg = page.locator('#sec-travel .chart__svg').first();
  await svg.focus();
  await page.keyboard.press('ArrowRight');
  const chip = page.locator('#sec-travel .chart').first().locator('.chart__chip--x');
  await expect(chip).toBeVisible();
  const before = await chip.textContent();
  await page.keyboard.press('ArrowRight');
  await expect(chip).not.toHaveText(before);
});

test('travel curve tiles carry no current-value subtitle', async ({ page }) => {
  await open(page);
  await expect(page.locator('#sec-travel .tile__head').first()).toHaveText(/^Camber\s*deg, top in is −$/);
});

test('drivetrain: every chart is the shared chart, and stacked pairs share one crosshair', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'drivetrain');
  // force, engine, CVT ratio, reduction sweep, four simulation plots, shaft speed + torque, diameter speed + launch
  // force, gear sizing
  await expect(page.locator('.drive-page svg[role="img"][aria-keyshortcuts]')).toHaveCount(9);
  await expect(page.locator('.drive-page .chart')).toHaveCount(9);
  for (const name of ['Shaft speed versus vehicle speed', 'Speed versus loaded rolling diameter']) {
    const svg = page.getByRole('img', { name, exact: true });
    const pair = page.locator('.drive-plots').filter({ has: svg });
    await svg.scrollIntoViewIfNeeded();
    const b = await svg.boundingBox();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
    await expect(pair.locator('.chart__chip--x'), name).toHaveCount(2);
    const [a, z] = await pair.locator('.chart__chip--x').allTextContents();
    expect(a).toBe(z);
    await page.mouse.move(2, 2);
    await expect(page.locator('.chart__chip')).toHaveCount(0);
  }
  // torque and power share one plot; the chip gives each its unit
  const engine = page.getByRole('img', { name: 'Engine torque and power versus RPM', exact: true });
  await engine.scrollIntoViewIfNeeded();
  const e = await engine.boundingBox();
  await page.mouse.move(e.x + e.width * 0.5, e.y + e.height * 0.5);
  await expect(page.locator('.chart').filter({ has: engine }).locator('.chart__chip:not(.chart__chip--x)')).toHaveText(/^[\d.]+ N·m\s*[\d.]+ hp$/);
  errors.check();
});

test('drivetrain: sections side by side are the same height', async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 1000 });
  await open(page, 'drivetrain');
  const box = (id) => page.locator(`#${id}`).boundingBox();
  // charts size themselves after first paint, so wait for the rows to settle
  await expect(async () => {
    for (const [a, b] of [['drive-gears', 'drive-performance'], ['drive-shafts', 'drive-tradeoffs']]) {
      const [p, q] = [await box(a), await box(b)];
      expect(Math.abs(p.y - q.y), `${a} and ${b} share a row: ${p.y} ${q.y}`).toBeLessThan(1);
      expect(Math.abs(p.height - q.height), `${a} and ${b} are the same height: ${p.height} ${q.height}`).toBeLessThan(1);
    }
  }).toPass({ timeout: 5000 });
});
