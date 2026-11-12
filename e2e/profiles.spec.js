// Profiles: the whole car saved from the navbar on one page and loaded on another; saved profiles are on the server,
// so they survive a reload and another browser sees them; a profile file opens into the list. Specs share one
// database, so each uses its own profile names.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

const menu = (page) => page.getByRole('dialog', { name: 'Profiles' });
const openMenu = async (page) => {
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  await expect(menu(page)).toBeVisible();
};
async function setWeight(page, value) {
  await openSettings(page, 'Vehicle');
  const weight = drawer(page).getByLabel('Weight with driver');
  await weight.fill(value);
  await weight.press('Enter');
  await expect(weight).toHaveValue(value);
  await page.keyboard.press('Escape');
}

const unique = (name) => `${name} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const row = (page, name) => menu(page).getByRole('listitem').filter({ hasText: name });

test('a profile saved on one page loads on another and survives a reload', async ({ page }) => {
  const errors = watchErrors(page);
  const name = unique('Endurance');
  await open(page);
  await openMenu(page);
  await expect(menu(page).getByText('Unsaved setup')).toBeVisible();
  await menu(page).getByLabel('Name for the profile').fill(name);
  await menu(page).getByRole('button', { name: 'Save as new' }).click();
  await expect(menu(page).getByText(`Saved "${name}".`)).toBeVisible();
  await page.keyboard.press('Escape');

  await open(page, 'drivetrain');
  await setWeight(page, '700');
  await openMenu(page);
  await expect(menu(page).getByText('Unsaved changes')).toBeVisible();
  await row(page, name).getByRole('button', { name: 'Load', exact: true }).click();
  await expect(menu(page).getByText(`Loaded "${name}".`)).toBeVisible();
  await expect(menu(page).getByText('Unsaved changes')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openSettings(page, 'Vehicle');
  await expect(drawer(page).getByLabel('Weight with driver')).toHaveValue('600');
  await page.keyboard.press('Escape');

  // what was there before the load can be put back
  await openMenu(page);
  await menu(page).getByRole('button', { name: 'Undo load' }).click();
  await page.keyboard.press('Escape');
  await openSettings(page, 'Vehicle');
  await expect(drawer(page).getByLabel('Weight with driver')).toHaveValue('700');
  await page.keyboard.press('Escape');

  await page.reload();
  await openMenu(page);
  await expect(row(page, name)).toBeVisible();
  errors.check();
});

// Start from: one of the app's starting cars (lib/templates) is put on screen as an unsaved setup, and Undo load puts
// back the car that was there.
test('a starting car loads from Start from, and Undo load puts the car back', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  await page.getByRole('group', { name: 'Geometry view' }).getByRole('button', { name: '2D' }).click();
  await page.locator('#sec-geo').getByRole('group', { name: 'Design to edit' }).getByRole('button', { name: 'Rear' }).click();
  const joint = () => drawer(page).getByLabel('Trailing arm, Chassis joint Z');
  await openMenu(page);
  await menu(page).getByLabel('Starting car').selectOption('trailing-front-braced');
  await menu(page).locator('.saved-menu__start').getByRole('button', { name: 'Load' }).click();
  await expect(menu(page).getByText('Started from "Trailing arm, front braced".', { exact: false })).toBeVisible();
  await expect(menu(page).getByText('Unsaved setup')).toBeVisible();
  await page.keyboard.press('Escape');
  await openSettings(page, 'Design');
  await expect(joint()).toBeVisible();
  await page.keyboard.press('Escape');

  await openMenu(page);
  await menu(page).getByRole('button', { name: 'Undo load' }).click();
  await expect(menu(page).getByText(/^Put back the setup/)).toBeVisible();
  await page.keyboard.press('Escape');
  await openSettings(page, 'Design');
  await expect(joint()).toHaveCount(0);
  await page.keyboard.press('Escape');
  errors.check();
});

// The menu is 366 px wide on a phone: a row's name gives way (ellipsis), its actions stay on one line beside it.
test('a saved profile is one row, its actions on one line, on a phone', async ({ page }) => {
  const errors = watchErrors(page);
  const name = unique('A long name that gives way to the buttons');
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  await openMenu(page);
  await menu(page).getByLabel('Name for the profile').fill(name);
  await menu(page).getByRole('button', { name: 'Save as new' }).click();
  await expect(row(page, name)).toBeVisible();
  const boxes = await row(page, name).getByRole('button').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { top: r.top, right: r.right }; }));
  expect(boxes).toHaveLength(4); // Load, compare, download, delete
  for (const b of boxes) expect(Math.abs(b.top - boxes[0].top)).toBeLessThan(1);
  const panel = await menu(page).boundingBox();
  expect(Math.max(...boxes.map((b) => b.right))).toBeLessThanOrEqual(panel.x + panel.width);
  expect(await menu(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  errors.check();
});

test('a profile saved in one browser loads in another', async ({ page, browser }) => {
  const errors = watchErrors(page);
  const name = unique('Shared');
  await open(page, 'drivetrain');
  await setWeight(page, '640');
  await openMenu(page);
  await menu(page).getByLabel('Name for the profile').fill(name);
  await menu(page).getByRole('button', { name: 'Save as new' }).click();
  await expect(menu(page).getByText(`Saved "${name}".`)).toBeVisible();

  const other = await browser.newContext();
  const teammate = await other.newPage();
  await open(teammate);
  await openMenu(teammate);
  await row(teammate, name).getByRole('button', { name: 'Load', exact: true }).click();
  await expect(menu(teammate).getByText(`Loaded "${name}".`)).toBeVisible();
  await teammate.keyboard.press('Escape');
  await openSettings(teammate, 'Vehicle');
  await expect(drawer(teammate).getByLabel('Weight with driver')).toHaveValue('640');
  await other.close();
  errors.check();
});

test('a downloaded profile opens into the list', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page);
  await openMenu(page);
  const [download] = await Promise.all([page.waitForEvent('download'), menu(page).getByRole('button', { name: 'Download current setup' }).click()]);
  const path = await download.path();
  await menu(page).locator('input[type=file]').setInputFiles(path);
  await expect(menu(page).getByText(/^Added ".+"\. Load it to use it\.$/)).toBeVisible();
  const added = (await menu(page).getByText(/^Added ".+"/).textContent()).match(/"(.+)"/)[1];
  await expect(menu(page).getByRole('list', { name: 'Saved profiles' }).getByRole('listitem').filter({ hasText: added })).toBeVisible();
  errors.check();
});
