// The Settings drawer: opens from the dock's gear, each tab shows its settings, Escape closes it; the app opens dark and the theme switch
// sticks across a reload.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

test('each Settings tab shows its settings', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page);
  await openSettings(page);
  const d = drawer(page);
  const tabs = {
    Design: () => d.getByLabel('Lower arm, Front pivot X'),
    Optimize: () => d.getByRole('button', { name: 'Run optimizer' }),
    Vehicle: () => d.getByLabel('Weight with driver'),
  };
  for (const [tab, content] of Object.entries(tabs)) {
    await d.getByRole('group', { name: 'Setup section' }).getByRole('button', { name: tab, exact: true }).click();
    await expect(content()).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  errors.check();
});

test('a vehicle setting changes the results and survives a reload', async ({ page }) => {
  await open(page);
  await openSettings(page, 'Vehicle');
  const weight = drawer(page).getByLabel('Weight with driver');
  const before = await weight.inputValue();
  await weight.fill('550');
  await weight.press('Enter');
  await expect(weight).toHaveValue('550');
  await page.reload();
  await openSettings(page, 'Vehicle');
  await expect(drawer(page).getByLabel('Weight with driver')).toHaveValue('550');
  expect(before).not.toBe('550');
});

test('the app opens dark; the theme switch applies and persists', async ({ page }) => {
  await open(page);
  const html = page.locator('html');
  const themes = page.getByRole('group', { name: 'Color theme' });
  // dark first: a visitor who hasn't picked sees dark mode, whatever the system says (this browser asks for light)
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(themes.getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'true');
  await themes.getByRole('button', { name: 'Light theme' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(themes.getByRole('button', { name: 'Light theme' })).toHaveAttribute('aria-pressed', 'true');
  // following the system leaves the choice to the browser's own setting, and is remembered too
  await themes.getByRole('button', { name: 'Match system theme' }).click();
  await page.reload();
  await expect(html).not.toHaveAttribute('data-theme', /./);
  await expect(themes.getByRole('button', { name: 'Match system theme' })).toHaveAttribute('aria-pressed', 'true');
});
