// Compare: a saved profile beside the setup on screen, with each number's difference from the baseline column; the
// cars picked are kept across a reload. Specs share one profiles database, so this one uses its own names.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

const unique = (name) => `${name} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

test('a saved profile and the current setup side by side, with differences from the baseline', async ({ page }) => {
  const errors = watchErrors(page);
  const name = unique('Before diet');
  await open(page, 'compare');
  // save the default car, then make the one on screen lighter
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Profiles' });
  await menu.getByLabel('Name for the profile').fill(name);
  await menu.getByRole('button', { name: 'Save as new' }).click();
  await expect(menu.getByText(`Saved "${name}".`)).toBeVisible();
  await page.keyboard.press('Escape');
  await openSettings(page, 'Vehicle');
  const weight = drawer(page).getByLabel('Weight with driver');
  await weight.fill('560');
  await weight.press('Enter');
  await page.keyboard.press('Escape');

  const results = page.locator('.compare-table');
  await page.getByRole('checkbox', { name }).check();
  await expect(results.getByRole('columnheader', { name: new RegExp(name) })).toBeVisible();
  const row = (label) => results.locator('tr', { has: page.getByRole('rowheader', { name: label, exact: true }) });
  // current setup first (the baseline), then the saved car: 40 lb heavier, and slower to 150 ft
  await expect(row('Weight with driver (lb)').locator('td')).toHaveText(['560 (best)', /^600\s*\+40$/]);
  await expect(row('Weight with driver (lb)').locator('td').first()).toHaveClass(/is-best/);
  await expect(row('Wheel travel, front (in)').locator('td')).toHaveText(['10.3', '10.3']);
  await expect(row('Time to 150 ft (s)').locator('td').nth(1)).toContainText('+');

  // the other car as the baseline turns the differences round
  await page.getByLabel('Differences from').selectOption({ label: name });
  await expect(row('Weight with driver (lb)').locator('td')).toHaveText([/^560 \(best\)\s*−40$/, '600']);

  await page.reload();
  await expect(page.getByRole('checkbox', { name })).toBeChecked();
  await expect(row('Weight with driver (lb)').locator('td')).toHaveCount(2);
  errors.check();
});
