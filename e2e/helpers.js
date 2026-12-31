// Shared helpers for the end-to-end specs.
import { expect } from '@playwright/test';

// Fail the test on any uncaught page error or console error.
export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return { check: () => expect(errors, errors.join('\n')).toEqual([]) };
}

// Open a page and wait until the app has rendered (and the sims have run, for the suspension page).
export async function open(page, hash = 'suspension') {
  await page.goto(`/#${hash}`);
  await expect(page.locator('.navbar')).toBeVisible();
  if (hash === 'suspension') await expect(page.locator('#sec-geo')).toBeVisible();
}

export const drawer = (page) => page.locator('#vehicle-setup-drawer');

// The Compare drawer, opened from the navbar's Compare button.
export const compareDrawer = (page) => page.getByRole('dialog', { name: 'Compare', exact: true });
export async function openCompare(page) {
  if (!(await compareDrawer(page).isVisible())) await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(compareDrawer(page)).toBeVisible();
  return compareDrawer(page);
}

export async function openSettings(page, tab) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(drawer(page)).toBeVisible();
  if (tab) await drawer(page).getByRole('group', { name: 'Setup section' }).getByRole('button', { name: tab, exact: true }).click();
}

// The viewer (components/viewer): pick a view from its menu, or open its settings panel. tile: the viewer, if the page has two.
export async function pickView(page, name, tile = page.locator('.viewer').first()) {
  await tile.getByRole('button', { name: /^View(:|$)/ }).click();
  await tile.getByRole('menuitemradio', { name, exact: true }).click();
  await expect(tile.getByRole('menu')).toBeHidden();
}
export async function viewerSettings(page, tile = page.locator('.viewer').first()) {
  const panel = tile.getByRole('dialog', { name: 'View settings' });
  if (!(await panel.isVisible())) await tile.getByRole('button', { name: 'View settings' }).click();
  await expect(panel).toBeVisible();
  return panel;
}
