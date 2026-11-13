// A rebuilt app: when the server serves a different build, an open page reloads onto it (state/live checkBuild: when
// its event stream reconnects, or it gets focus again), keeping its page; a page on the same build stays as it is.
import { expect, test } from '@playwright/test';
import { open } from './helpers.js';

const focus = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

test('an open page reloads onto a rebuilt app when it comes back into use, and only then', async ({ page }) => {
  await open(page, 'simulation');
  await page.evaluate(() => { window.__sameLoad = true; });
  // the same build: nothing happens
  await focus(page);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__sameLoad)).toBe(true);
  // the server now serves another build: the page reloads, on the same page
  await page.route('**/', async (route) => {
    if (route.request().resourceType() !== 'fetch') return route.continue();
    // a second check (the event stream reconnecting, say) can be in flight when the first reloads the page: its
    // response is gone by then, and it no longer matters
    const html = await route.fetch().then((r) => r.text()).catch(() => null);
    if (html === null) return route.abort().catch(() => {});
    return route.fulfill({ contentType: 'text/html', body: html.replace(/(<script[^>]*type="module"[^>]*src=")([^"]+)"/, '$1$2?rebuilt"') }).catch(() => {});
  });
  await focus(page);
  await expect.poll(() => page.evaluate(() => window.__sameLoad ?? 'reloaded'), { timeout: 10000 }).toBe('reloaded');
  await expect(page).toHaveURL(/#simulation$/);
  await expect(page.locator('#sec-sims')).toBeVisible();
});
