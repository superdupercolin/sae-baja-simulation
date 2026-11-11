// Compare: the car on screen against one saved car, picked from a dropdown. The table shows both with each number's
// difference from the car on screen, the same choice draws the car on the other pages' charts, and it is kept across
// a reload. Specs share one profiles database, so this one uses its own names.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

const unique = (name) => `${name} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

test('the car on screen against a saved car: differences, the charts follow, kept across a reload', async ({ page }) => {
  const errors = watchErrors(page);
  const name = unique('Before diet, stock rear arms, soft front');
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
  const row = (label) => results.locator('tr', { has: page.getByRole('rowheader', { name: label, exact: true }) });
  // nothing picked: the car on screen alone
  await expect(results.locator('thead th')).toHaveCount(2);
  const pick = page.getByLabel('Compared with', { exact: true });
  await pick.selectOption({ label: name });
  await expect(results.getByRole('columnheader', { name: new RegExp(name) })).toBeVisible();
  // the Cars card names both: the car on screen is the profile it was saved as, changed since; the picked car's whole
  // name shows in its dropdown
  const onScreen = page.getByRole('region', { name: 'Car on screen' });
  await expect(onScreen).toContainText(name);
  await expect(onScreen).toContainText('Changed since it was saved or loaded.');
  const fits = await pick.evaluate((el) => {
    const cs = getComputedStyle(el), ctx = document.createElement('canvas').getContext('2d');
    ctx.font = cs.font;
    return ctx.measureText(el.selectedOptions[0].text).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) <= el.clientWidth;
  });
  expect(fits, "the picked car's whole name shows").toBe(true);
  // the car on screen first, then the saved car: 40 lb heavier, and slower to 150 ft
  await expect(row('Weight with driver (lb)').locator('td')).toHaveText(['560 (best)', /^600\s*\+40$/]);
  await expect(row('Weight with driver (lb)').locator('td').first()).toHaveClass(/is-best/);
  await expect(row('Wheel travel, front (in)').locator('td')).toHaveText(['10.3', '10.3']);
  await expect(row('Time to 150 ft (s)').locator('td').nth(1)).toContainText('+');

  // the same choice draws it on the charts
  await open(page, 'suspension');
  await expect(page.locator('#sec-travel').getByTitle(name, { exact: true })).toBeVisible();

  await page.goto('/#compare');
  await expect(page.getByLabel('Compared with', { exact: true })).toHaveValue(/.+/);
  await expect(row('Weight with driver (lb)').locator('td')).toHaveCount(2);
  await page.getByLabel('Compared with', { exact: true }).selectOption({ label: 'Nothing' });
  await expect(row('Weight with driver (lb)').locator('td')).toHaveCount(1);
  errors.check();
});
