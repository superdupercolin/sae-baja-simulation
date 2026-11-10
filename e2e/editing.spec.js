// Design editing through the UI: a typed hardpoint is one undo step, undo / redo restore it (buttons and keyboard),
// and the design is saved across a reload.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings } from './helpers.js';

const POINT = 'Lower arm, Front pivot Z';

test('a typed hardpoint can be undone and redone', async ({ page }) => {
  await open(page);
  await openSettings(page, 'Design');
  const d = drawer(page), input = d.getByLabel(POINT);
  const start = await input.inputValue();
  await input.fill('12');
  await input.press('Enter');
  await expect(input).toHaveValue('12');
  await expect(d.getByRole('button', { name: 'Undo (1)' })).toBeEnabled();

  await d.getByRole('button', { name: 'Undo (1)' }).click();
  await expect(input).toHaveValue(start);
  await d.getByRole('button', { name: 'Redo (1)' }).click();
  await expect(input).toHaveValue('12');

  // Cmd/Ctrl+Z works in the 2D view when focus isn't in a text field.
  await page.keyboard.press('Escape');
  await page.getByRole('group', { name: 'Geometry view' }).getByRole('button', { name: '2D' }).click();
  await page.keyboard.press('ControlOrMeta+z');
  await openSettings(page, 'Design');
  await expect(d.getByLabel(POINT)).toHaveValue(start);
});

test('a design edit survives a reload', async ({ page }) => {
  await open(page);
  await openSettings(page, 'Design');
  const input = drawer(page).getByLabel(POINT);
  await input.fill('12.5');
  await input.press('Enter');
  await expect(input).toHaveValue('12.5');
  await page.reload();
  await openSettings(page, 'Design');
  await expect(drawer(page).getByLabel(POINT)).toHaveValue('12.5');
});

test('the 2D view shows the drawing for the chosen axle', async ({ page }) => {
  await open(page);
  await page.getByRole('group', { name: 'Geometry view' }).getByRole('button', { name: '2D' }).click();
  const axle = page.locator('#sec-geo').getByRole('group', { name: 'Design to edit' });
  await axle.getByRole('button', { name: 'Rear' }).click();
  await expect(page.locator('[aria-label="Rear suspension design"]')).toBeVisible();
  await expect(page.locator('#sec-geo canvas').first()).toBeVisible();
});
