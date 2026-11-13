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

// [section, series per chart, charts, charts sharing the crosshair]: in Ride and roll, camber in roll is against body
// roll, so it keeps its own crosshair
for (const [section, series, count, linked] of [['#sec-travel', 2, 4, 4], ['#sec-ride', 2, 4, 3], ['#sec-sims', 4, 4, 4]]) {
  test(`${section} hover shows value chips on every chart sharing the crosshair, clear of the plots`, async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, section === '#sec-sims' ? 'simulation' : 'suspension');
    const charts = page.locator(`${section} .chart`);
    await expect(charts).toHaveCount(count);
    await expect(page.locator('.chart__chip')).toHaveCount(0);
    await hoverFirst(page, section);
    // each linked chart: one value chip and one x chip
    await expect(page.locator(`${section} .chart__chip`)).toHaveCount(2 * linked);
    await expect(charts.first().locator('.chart__val')).toHaveCount(series);
    await expect(charts.first().locator('.chart__chip--x')).toHaveText(/\d (in|s)$/);
    for (let i = 0; i < count; i++) {
      const chart = charts.nth(i);
      if (!(await chart.locator('.chart__chip').count())) continue;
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
  // the title and its unit only (the "i" holds the explanation and the limits)
  await expect(page.locator('#sec-travel .tile__title').first().locator(':scope > :not(.info)')).toHaveText(['Camber', 'deg, top in is −']);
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
  // torque and power on one plot, torque on the left axis and power on the right (as on a dyno sheet), each axis
  // titled with its unit; the power ticks sit on the torque gridlines; the chip gives each its unit
  const engine = page.getByRole('img', { name: 'Engine torque and power versus RPM', exact: true });
  await engine.scrollIntoViewIfNeeded();
  expect(await engine.locator('.chart__axis-title').allTextContents()).toEqual(['N·m', 'Engine speed (rpm)', 'hp']);
  const axes = await engine.evaluate((svg) => {
    const ys = (anchor) => [...svg.querySelectorAll(`text[text-anchor="${anchor}"][dominant-baseline="middle"]`)].map((t) => +t.getAttribute('y')).sort((a, b) => a - b);
    const right = [...svg.querySelectorAll('.chart__axis-title')].at(-1);
    return { left: ys('end'), right: ys('start'), turned: right.getAttribute('transform') };
  });
  expect(axes.right).toEqual(axes.left);
  expect(axes.turned).toMatch(/rotate\(90\)/);
  const e = await engine.boundingBox();
  await page.mouse.move(e.x + e.width * 0.5, e.y + e.height * 0.5);
  await expect(page.locator('.chart').filter({ has: engine }).locator('.chart__chip:not(.chart__chip--x)')).toHaveText(/^[\d.]+ N·m\s*[\d.]+ hp$/);
  // gear sizing: bending margin on the left, the gears' mass on the right
  const sizing = page.getByRole('img', { name: 'Bending margin and gear mass', exact: true });
  expect(await sizing.locator('.chart__axis-title').allTextContents()).toEqual(['margin', 'Size against this design (×)', 'gear mass, kg']);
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

// Where one chart's axis titles sit: the y title on its side, its gap to the widest y label, the x title's gap to the x
// labels, and how far each title is off the plot's center.
const axisPlace = (el) => {
  const box = (n) => n.getBoundingClientRect();
  const mid = (b) => [(b.left + b.right) / 2, (b.top + b.bottom) / 2];
  const [yEl, xEl] = el.querySelectorAll('.chart__axis-title');
  const [y, x] = [box(yEl), box(xEl)];
  const xTitleY = +xEl.getAttribute('y');
  const texts = [...el.querySelectorAll('text')];
  const yTicks = texts.filter((t) => t.getAttribute('text-anchor') === 'end' && +t.getAttribute('y') !== xTitleY - 18).map(box);
  const xTicks = texts.filter((t) => +t.getAttribute('y') === xTitleY - 18).map(box); // Chart: B + 16, B + 34
  const grid = box(el.querySelector('line')); // a y grid line: the plot's width
  const plotMid = (box(el).top + 26 + box(el).bottom - 40) / 2; // layoutChart HEAD, FOOT
  return { upright: /rotate\(-90\)/.test(yEl.getAttribute('transform')), yGap: Math.min(...yTicks.map((t) => t.left)) - y.right, xGap: x.top - Math.max(...xTicks.map((t) => t.bottom)),
    y: Math.abs(mid(y)[1] - plotMid), x: Math.abs(mid(x)[0] - (grid.left + grid.right) / 2) };
};

test('every chart names its axes: the y unit on its side at the left, the x quantity and unit, both centered on the plot', async ({ page }) => {
  const errors = watchErrors(page);
  const titles = (section) => page.locator(`${section} .chart__axis-title`).allTextContents();
  await open(page, 'suspension');
  await expect(page.locator('#sec-travel .chart__axis-title')).toHaveCount(8);
  expect(await titles('#sec-travel')).toEqual(['deg', 'Wheel travel (in)', 'deg', 'Wheel travel (in)', 'in', 'Wheel travel (in)', 'deg', 'Wheel travel (in)']);
  expect(await titles('#sec-ride')).toEqual(['ratio', 'Wheel travel (in)', 'lb/in', 'Wheel travel (in)', 'in', 'Wheel travel (in)', 'deg', 'Body roll (deg)']);
  // the last x tick is a plain number: the unit is in the axis title
  await expect(page.locator('#sec-travel .chart__svg').first().locator('text', { hasText: /\d in$/ })).toHaveCount(0);
  await open(page, 'simulation');
  await expect(page.locator('#sec-sims .chart__axis-title')).toHaveCount(8);
  expect(await titles('#sec-sims')).toEqual(['deg', 'Time (s)', 'lb', 'Time (s)', 'in', 'Time (s)', 'g', 'Time (s)']);
  // on every chart the y title is as close to its labels as the x title is to its own, never over them
  for (const name of ['suspension', 'simulation', 'drivetrain']) {
    await open(page, name);
    const charts = page.locator('.chart__svg');
    await expect(charts.first()).toBeVisible();
    for (const place of await charts.evaluateAll((els, fn) => els.map(new Function(`return ${fn}`)()), axisPlace.toString())) {
      const what = `${name}: ${JSON.stringify(place)}`;
      expect(place.upright, what).toBe(true);
      expect(place.yGap, what).toBeGreaterThanOrEqual(2);
      expect(Math.abs(place.yGap - place.xGap), what).toBeLessThan(3);
      expect(place.y, what).toBeLessThan(1);
      expect(place.x, what).toBeLessThan(1);
    }
  }
  errors.check();
});
