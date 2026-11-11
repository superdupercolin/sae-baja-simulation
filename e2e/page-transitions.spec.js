import { expect, test } from '@playwright/test';
import { open, watchErrors } from './helpers.js';

// Each page turn (Pages turnPage) as it starts: the direction it slides, read off <html data-page-turn>.
async function recordTurns(page) {
  await page.evaluate(() => {
    window.__turns = [];
    new MutationObserver(() => { const d = document.documentElement.dataset.pageTurn; if (d) window.__turns.push(d); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-page-turn'] });
  });
  return () => page.evaluate(() => window.__turns);
}
const nav = (page, name) => page.getByRole('navigation', { name: 'Engineering pages' }).getByRole('link', { name, exact: true }).click();
const heading = (page, name) => expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();

test('changing page slides toward the page chosen; section links and the navbar stay still', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  const turns = await recordTurns(page);
  await nav(page, 'Drivetrain');
  await heading(page, 'Drivetrain');
  await expect.poll(turns).toEqual(['forward']);
  await page.getByRole('navigation', { name: 'Drivetrain sections' }).getByRole('link', { name: 'Shafts', exact: true }).click();
  await expect(page).toHaveURL(/#drive-shafts$/);
  await nav(page, 'Simulation');
  await expect(page.getByRole('toolbar', { name: 'Global scenario' })).toBeVisible();
  await nav(page, 'Suspension');
  await expect(page.locator('#sec-geo')).toBeVisible();
  await expect.poll(turns).toEqual(['forward', 'forward', 'back']); // the section link was no page turn
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.pageTurn ?? null)).toBeNull();
  // the navbar has its own transition name, so it isn't part of the sliding page
  expect(await page.locator('.navbar-wrap').evaluate((e) => getComputedStyle(e).viewTransitionName)).toBe('navbar');
  errors.check();
});

test('a second page change before the first has finished lands on the second page without errors', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  await page.evaluate(() => new Promise((done) => {
    location.hash = '#assumptions';
    addEventListener('hashchange', () => { location.hash = '#drivetrain'; done(); }, { once: true });
  }));
  await heading(page, 'Drivetrain');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.pageTurn ?? null)).toBeNull();
  await page.waitForTimeout(100); // an unhandled rejection is reported after the fact
  errors.check();
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('pages change at once', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, 'suspension');
    const turns = await recordTurns(page);
    await nav(page, 'Simulation');
    await nav(page, 'Drivetrain');
    await heading(page, 'Drivetrain');
    expect(await turns()).toEqual([]);
    errors.check();
  });
});
