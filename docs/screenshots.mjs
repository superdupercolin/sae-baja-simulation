// Regenerates the README screenshots in docs/images from the default designs (a fresh browser profile each time).
// Start the app first (npm run dev), then: node docs/screenshots.mjs [base URL, default http://localhost:3000]
// Needs the Playwright browser: npx playwright install chromium
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const base = process.argv[2] || 'http://localhost:3000';
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'images');

const browser = await chromium.launch();
const errors = [];

async function open(hash, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1.5, colorScheme: 'light' });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${hash}: ${e.message}`));
  await page.goto(`${base}/#${hash}`);
  await page.locator('.navbar').waitFor();
  if (hash === 'suspension') await page.locator('#sec-geo').waitFor();
  await page.waitForTimeout(1200); // fonts, first sims run
  return page;
}

// Scroll a section to just under the sticky navbar, park the pointer off the charts, then capture the window.
async function shoot(page, name, section, offset = 150) {
  if (section) {
    await page.evaluate(([sel, off]) => scrollTo(0, document.querySelector(sel).getBoundingClientRect().top + scrollY - off), [section, offset]);
  }
  await page.mouse.move(5, 600);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, name) });
  await page.context().close();
}

// Pick a scenario in the motion dock and scrub to a fraction of its timeline (the scrubber runs 0 to 1000).
async function scenario(page, name, fraction) {
  const dock = page.getByRole('toolbar', { name: 'Global scenario' });
  await dock.getByRole('button', { name, exact: true }).click();
  await dock.locator('input[type=range]').fill(String(Math.round(fraction * 1000)));
}

// The suspension design page, tall enough for both chart rows below Geometry.
{
  const page = await open('suspension', 1440, 1680);
  await shoot(page, 'suspension.png');
}

// The 2D drawing with a previewed optimizer result beside the Optimize tab.
{
  const page = await open('suspension', 1440, 900);
  await page.getByRole('button', { name: 'View: Iso' }).click();
  await page.getByRole('menuitemradio', { name: 'Front suspension, front' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const drawer = page.locator('#vehicle-setup-drawer');
  await drawer.getByRole('group', { name: 'Setup section' }).getByRole('button', { name: 'Optimize', exact: true }).click();
  await drawer.getByRole('button', { name: 'Run optimizer' }).click();
  await drawer.getByRole('button', { name: /^Apply (result|anyway)$/ }).waitFor({ timeout: 45_000 });
  await shoot(page, 'optimizer.png');
}

// The whole car and the charts just after touchdown in the drop, from the top of the page.
{
  const page = await open('simulation', 1440, 1300);
  await scenario(page, 'Drop', 0.38);
  await shoot(page, 'sims.png');
}

// The top of the drivetrain page.
{
  const page = await open('drivetrain', 1440, 900);
  await shoot(page, 'drivetrain.png');
}

await browser.close();
if (errors.length) {
  console.error(`Page errors while capturing:\n${errors.join('\n')}`);
  process.exit(1);
}
console.log(`Wrote 4 screenshots to ${out}`);
