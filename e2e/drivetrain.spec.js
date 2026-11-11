import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

test('drivetrain context toggles without changing the design and remembers the view', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'drivetrain');
  const toggle = page.getByRole('switch', { name: 'Show drivetrain' });
  const diagram = page.locator('.drive-gear-view > svg');
  const summary = page.locator('.drive-readouts');
  const force = page.getByRole('img', { name: 'Tractive force and road resistance', exact: true });
  const reduction = summary.getByRole('row', { name: /Gearbox reduction/ });
  await expect(page.locator('.drive-overview')).toHaveCount(0);
  await expect(reduction).toContainText('8.80:1'); // this design's performance only: Size gears compares other gearboxes
  await expect(summary.getByRole('region', { name: 'Architecture comparison' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'View landing simulation' })).toHaveCount(0);
  // each tooth drawing takes its tile's width
  for (const fit of await page.locator('.drive-tooth-loads .tile').evaluateAll((ts) => ts.map((t) => t.querySelector('svg').getBoundingClientRect().width / t.clientWidth))) expect(fit).toBeGreaterThan(0.85);
  // module and face width on one plot, no toggle; heavy lines the margin, light ones the gears' mass
  const sizing = page.locator('.tile', { has: page.getByRole('heading', { name: 'Gear sizing sensitivity' }) });
  await expect(sizing.getByRole('group', { name: 'Gear dimension to sweep' })).toHaveCount(0);
  await expect(sizing.locator('.drive-legend > span')).toHaveText(['Stage 1 module', 'Stage 1 face width', 'Stage 2 module', 'Stage 2 face width', 'Bending margin', 'Gear mass']);
  await expect(page.locator('.drive-tooth-loads .tile__unit').first()).toHaveText(/^\d+ MPa bending, 380 allowable$/);
  await expect(summary.getByText('Preliminary bending screen', { exact: true })).toHaveCount(0);
  await expect(page.locator('.drive-gear-view .tile__unit')).toHaveText('8.80:1 reduction');
  await expect(force.getByText(/^Launch tire force \d+ N$/)).toBeVisible();
  await expect(force.getByText(/^Predicted top speed [\d.]+ mph$/)).toBeVisible();
  await expect(force.getByText(/^RPM ceiling [\d.]+ mph$/)).toBeVisible();
  const ceilingBefore = await force.getByText(/^RPM ceiling/).textContent();
  await page.getByRole('button', { name: 'About Shaft layout', exact: true }).focus();
  await expect(page.locator('.info__panel:popover-open')).toContainText('Gear pitch circles to scale in mm.');
  await page.keyboard.press('Escape');
  await expect(summary.getByRole('heading', { name: 'Design summary' })).toBeVisible();
  await expect(summary.getByRole('columnheader').filter({ hasText: /Stage/ })).toHaveText(['Stage 1', 'Stage 2']);
  // the default stages: a 20-tooth pinion at module 2, an 18-tooth one at module 4
  await expect(summary.getByRole('row', { name: /Pinion outside Ø/ }).getByRole('cell')).toHaveText(['44.0', '80.0']);
  // the event times come from a web worker: wait for them, or the snapshot can catch "Calculating event times…"
  await expect(summary.getByRole('row', { name: /150 ft from rest/ })).toContainText(/\d\.\d\d/);
  const before = await summary.innerText();
  await expect(toggle).toBeChecked();
  await expect(diagram).toHaveAccessibleName(/engine, CVT, 2-stage gearbox and driven wheels/);
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(diagram).toHaveAccessibleName('Gearbox pitch circles drawn to a common millimeter scale');
  await expect(page.locator('.drive-context')).toHaveCount(0);
  await expect(page.locator('.drive-readouts')).toHaveText(before, { useInnerText: true });
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await openSettings(page, 'Design');
  await drawer(page).getByLabel('Transmission', { exact: true }).selectOption('fixed');
  await drawer(page).getByLabel('Architecture', { exact: true }).selectOption('1');
  await expect(diagram).toHaveAccessibleName(/engine, fixed coupling, 1-stage gearbox and driven wheels/);
  await expect(diagram.getByText('Fixed coupling')).toBeVisible();
  await expect(diagram.locator('.drive-context-pulley')).toHaveCount(0);
  await expect(summary.getByRole('columnheader').filter({ hasText: /Stage/ })).toHaveText(['Stage 1']);
  await expect(reduction).toContainText('3.30:1'); // 66 / 20
  await expect(force.getByText(/^Launch tire force/)).toHaveCount(0);
  await expect(page.getByText('Launch tire force needs a clutch model.', { exact: true })).toBeVisible();
  await expect(force.getByText(/^RPM ceiling/)).not.toHaveText(ceilingBefore);
  await drawer(page).getByLabel('Stage 1 pinion', { exact: true }).fill('12');
  await drawer(page).getByLabel('Stage 1 pinion', { exact: true }).press('Tab');
  await expect(summary.getByRole('img', { name: 'Undercut risk: under 18 teeth' })).toBeVisible();
  await expect(summary.getByRole('row', { name: /Pinion outside Ø/ })).toContainText('28.0'); // 12 teeth + 2 at stage 1's module 2
  await expect(page.locator('.drive-gear-view .tile__unit')).toHaveText('5.50:1 reduction'); // 66 / 12
  await drawer(page).getByLabel('Allowable bending stress', { exact: true }).fill('20');
  await drawer(page).getByLabel('Allowable bending stress', { exact: true }).press('Tab');
  await expect(summary.getByRole('img', { name: 'Bending stress above the allowable' })).toBeVisible();
  await page.keyboard.press('Escape');
  for (const width of [390, 900, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(toggle).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  errors.check();
});
