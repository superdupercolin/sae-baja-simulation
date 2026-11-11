// A profile compared with the car on screen, picked in the Profiles menu (the Compare page's dropdown is the same choice), drawn dotted (dashed in the travel curves, the 3D car
// and the drawing) beside the car on screen on both pages, kept across a reload, and gone when it is no longer shown. Specs share one profiles
// database, so this one uses its own name.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

const unique = (name) => `${name} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const dotted = (section) => section.locator('path[stroke-dasharray="2 3"]');

test('a saved profile drawn on both pages\' charts beside the car on screen', async ({ page }) => {
  const errors = watchErrors(page);
  const name = unique('Heavy car');
  await open(page, 'suspension');
  // save a heavier car, then put the default weight back on screen
  await openSettings(page, 'Vehicle');
  const weight = drawer(page).getByLabel('Weight with driver');
  await weight.fill('680');
  await weight.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Profiles' });
  await menu.getByLabel('Name for the profile').fill(name);
  await menu.getByRole('button', { name: 'Save as new' }).click();
  await expect(menu.getByText(`Saved "${name}".`)).toBeVisible();
  await page.keyboard.press('Escape');
  await openSettings(page, 'Vehicle');
  await weight.fill('600');
  await weight.press('Enter');
  await page.keyboard.press('Escape');

  // show it on the pages from its row in the menu
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  const row = menu.locator('li', { hasText: name });
  await row.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(row.getByRole('button', { name: 'Comparing' })).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByText('Compared with the car on screen')).toBeVisible();
  await page.keyboard.press('Escape');

  // the legend says Comparison; the profile's name is its tooltip
  const legend = (scope) => scope.getByTitle(name, { exact: true });
  await expect(legend(page.locator('#sec-travel'))).toBeVisible();
  await expect(legend(page.locator('#sec-travel'))).toHaveText('Comparison');
  // the 3D car draws it dashed, and the 2D drawing's Compare with menu names it
  const geo = page.locator('#sec-geo');
  await expect(legend(geo)).toBeVisible();
  await geo.getByRole('button', { name: '2D', exact: true }).click();
  await expect(geo.getByLabel('Compare with').locator('option:checked')).toHaveText(`Compared profile: ${name}`);
  await geo.getByRole('button', { name: 'Whole car', exact: true }).click();
  await open(page, 'simulation');
  const sims = page.locator('#sec-sims');
  await expect(legend(sims)).toBeVisible();
  await expect(dotted(sims).first()).toBeAttached();

  // kept across a reload, and on the drivetrain page too
  await page.reload();
  await expect(legend(page.locator('#sec-sims'))).toBeVisible();
  await page.getByRole('button', { name: 'Acceleration', exact: true }).click();
  await expect(legend(page.locator('#drive-sims'))).toBeVisible();
  await expect(dotted(page.locator('#drive-sims')).first()).toBeAttached();
  await expect(legend(page).first()).toBeVisible();

  // stop showing it: the dotted lines go
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  await menu.getByRole('button', { name: 'Stop comparing' }).click();
  await page.keyboard.press('Escape');
  await expect(legend(page)).toHaveCount(0);
  await expect(dotted(page.locator('#drive-sims'))).toHaveCount(0);
  errors.check();
});
