import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

test('drivetrain context toggles without changing the design and remembers the view', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'drivetrain');
  const toggle = page.getByRole('switch', { name: 'Show drivetrain' });
  const diagram = page.locator('.drive-gear-view > svg');
  const summary = page.locator('.drive-readouts');
  await expect(summary.getByRole('heading', { name: 'Design summary' })).toBeVisible();
  await expect(summary.getByRole('columnheader').filter({ hasText: /Stage/ })).toHaveText(['Stage 1', 'Stage 2']);
  await expect(summary.getByRole('row', { name: /Pinion outside Ø/ })).toContainText('60.0');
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
  await drawer(page).getByLabel('Stage 1 pinion', { exact: true }).fill('12');
  await drawer(page).getByLabel('Stage 1 pinion', { exact: true }).press('Tab');
  await expect(summary.getByRole('img', { name: 'Undercut risk below 18 teeth' })).toBeVisible();
  await expect(summary.getByRole('row', { name: /Pinion outside Ø/ })).toContainText('42.0');
  await drawer(page).getByLabel('Allowable bending stress', { exact: true }).fill('20');
  await drawer(page).getByLabel('Allowable bending stress', { exact: true }).press('Tab');
  await expect(summary.getByRole('img', { name: 'Below allowable bending margin' })).toBeVisible();
  await page.keyboard.press('Escape');
  for (const width of [390, 900, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(toggle).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  errors.check();
});
