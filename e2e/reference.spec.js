// The Assumptions and sources page: How to (the common jobs, each step's Show me), the Terms (each term with a picture of
// it on the car), then one section per model with its equations set as math beside what it assumes, and the navbar's
// section links.
import { expect, test } from '@playwright/test';
import { compareDrawer, drawer, open, watchErrors } from './helpers.js';
import { FOCUS_BY_ID } from '../src/lib/focus.js';
import { HOWTO } from '../src/lib/howto.js';

test('each model is a section with typeset equations beside its assumptions; sources open in a new tab', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'assumptions');
  await expect(page.locator('.page .section')).toHaveCount(20);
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
  // and the rules of thumb for a dirt car, in their own numbers
  await expect(page.locator('#ref-checks tr', { hasText: 'Caster, front (rule of thumb)' })).toContainText('Under 0°');
  errors.check();
});

// the Settings tabs' names, by lib/howto's settings value
const TAB = { vehicle: 'Vehicle', design: 'Design', optimize: 'Optimize', sim: 'Tests', 'drive-design': 'Design', 'drive-sizing': 'Size gears', frame: 'Frame' };

test('How to: every Show me opens the place its step is about', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'ref-howto');
  const howto = page.locator('#ref-howto');
  await expect(howto.locator('.howto__guide')).toHaveCount(HOWTO.length);
  await expect(howto.locator('code', { hasText: 'docker compose up -d frame' })).toBeVisible();
  for (const g of HOWTO) {
    const shows = g.steps.map((s) => s.show).filter(Boolean);
    for (const [i, at] of shows.entries()) {
      const what = `${g.id}: Show me ${at.label}`;
      const button = howto.locator(`#howto-${g.id} .howto__show`).nth(i);
      await expect(button, what).toHaveAccessibleName(`Show me ${at.label}`);
      await button.click();
      if (at.focus) {
        const f = FOCUS_BY_ID[at.focus];
        await expect(page, what).toHaveURL(new RegExp(`#${f.section || f.page}$`));
        await expect(page.locator(`[data-focus="${at.focus}"]`), what).toHaveClass(/is-focus/);
      } else if (at.compare) await expect(compareDrawer(page), what).toBeVisible();
      else if (at.menu) await expect(page.getByRole('dialog', { name: 'Profiles' }), what).toBeVisible();
      else if (at.settings) {
        await expect(drawer(page), what).toBeVisible();
        if (at.page) {
          await expect(page, what).toHaveURL(new RegExp(`#${at.page}$`));
          await expect(drawer(page).getByRole('group', { name: 'Setup section' }).getByRole('button', { name: TAB[at.settings], exact: true }), what).toHaveAttribute('aria-pressed', 'true');
        } else await expect(drawer(page).getByRole('heading', { name: 'Whole car' }), what).toBeVisible(); // the Vehicle tab, here
      } else await expect(page, what).toHaveURL(new RegExp(`#${at.section || at.page}$`));
      // back to the guides, every drawer and menu closed
      await page.keyboard.press('Escape');
      await expect(drawer(page)).toBeHidden();
      await expect(compareDrawer(page)).toBeHidden();
      await page.evaluate(() => { location.hash = '#ref-howto'; });
      await expect(howto).toBeVisible();
    }
  }
  errors.check();
});

test('Terms: picking a term draws it on the car with its limits and this car\'s number, and links its equations', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'assumptions');
  const terms = page.locator('#ref-terms');
  const picture = terms.locator('#term-picture');
  await expect(terms.getByRole('button', { name: 'Camber', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(picture.getByRole('heading', { name: 'Camber' })).toBeVisible();
  await terms.getByRole('button', { name: 'Caster', exact: true }).click();
  await expect(terms.getByRole('button', { name: 'Caster', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(picture.getByRole('heading', { name: 'Caster' })).toBeVisible();
  await expect(picture.locator('figcaption')).toContainText('Caster fails under 0°, warns under 2° or over 12°.');
  await expect(picture.locator('figcaption')).toContainText('6.0°');
  // the canvas has the car drawn on it
  const drawn = await picture.locator('canvas').evaluate((cv) => {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
  expect(drawn).toBeGreaterThan(1000);
  // the drivetrain's terms show the shaft layout, the frame's the frame
  await terms.getByRole('button', { name: 'CVT', exact: true }).click();
  await expect(picture.locator('svg.drive-gear-svg')).toBeVisible();
  await picture.getByRole('link', { name: 'Equations' }).click();
  await expect(page).toHaveURL(/#ref-powertrain$/);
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
