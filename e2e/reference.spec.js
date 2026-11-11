// The Assumptions and sources page: one section per model with its equations set as math beside what it assumes, and
// the navbar's section links.
import { expect, test } from '@playwright/test';
import { open, watchErrors } from './helpers.js';

test('each model is a section with typeset equations beside its assumptions; sources open in a new tab', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'assumptions');
  await expect(page.locator('.page .section')).toHaveCount(15);
  const shock = page.locator('#ref-shock');
  await expect(shock.getByRole('heading', { level: 2 })).toHaveText('Spring and damper');
  await expect(shock.getByRole('heading', { name: 'Equations' })).toBeVisible();
  for (const name of ['Assumes', 'Not modeled', 'Sources']) await expect(shock.getByRole('heading', { name, exact: true })).toBeVisible();
  // an equation is math, not its LaTeX source, in KaTeX's own font
  const spring = shock.locator('.eq', { hasText: 'Air spring' });
  await expect(spring.locator('.eq__math .katex-display')).toHaveCount(4);
  await expect(spring.locator('.katex-html .mfrac').first()).toBeVisible(); // a fraction is stacked
  expect(await spring.locator('.katex .mathnormal').first().evaluate((el) => getComputedStyle(el).fontFamily)).toContain('KaTeX');
  await expect(page.locator('.katex-error')).toHaveCount(0);
  await expect(shock.getByRole('link', { name: 'Fox 830-19-301' })).toHaveAttribute('target', '_blank');
  // the design checks are a table of thresholds
  await expect(page.locator('#ref-checks tr', { hasText: 'Bump steer' })).toContainText('Under 0.5° of toe swing');
  errors.check();
});

test('the navbar\'s section links jump within the page, and a section link opens the page there', async ({ page }) => {
  await open(page, 'assumptions');
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Gears' }).click();
  await expect(page).toHaveURL(/#ref-gears$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Assumptions and sources');
  await expect(page.locator('#ref-gears').getByRole('heading', { level: 2 })).toBeInViewport();
  // the title is clear of the sticky navbar
  const [nav, title] = await Promise.all([page.locator('.navbar').boundingBox(), page.locator('#ref-gears h2').boundingBox()]);
  expect(title.y).toBeGreaterThanOrEqual(nav.y + nav.height);

  await page.goto('/#suspension');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Suspension');
  await page.goto('/#ref-drop');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Assumptions and sources');
  await expect(page.locator('#ref-drop').getByRole('heading', { level: 2 })).toBeInViewport();
});

test('at phone width a long equation wraps or scrolls inside its tile, never the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'assumptions');
  await expect(page.locator('#ref-acceleration .eq__math').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const outside = await page.evaluate(() => [...document.querySelectorAll('.eq__math')].filter((el) => {
    const r = el.getBoundingClientRect(), tile = el.closest('.tile').getBoundingClientRect();
    return r.right > tile.right + 1;
  }).length);
  expect(outside, 'equations stay inside their tile').toBe(0);
});
