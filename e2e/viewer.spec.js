// The one viewer (components/viewer) behind the car, the 2D suspension drawings, the frame and the drivetrain: in one
// place at one size, with one rail of controls, on every page.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, pickView, viewerSettings, watchErrors } from './helpers.js';

const RAIL = [/^View/, 'Zoom in', 'Zoom out', 'Reset zoom', 'View settings'];
const boxes = (page) => page.locator('.viewer').first().evaluate((el) => [el, el.querySelector('.viewer__stage'), el.querySelector('.viewer__rail'), ...el.querySelectorAll('.viewer__rail .btn')]
  .map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height].map(Math.round); }));

test('every design page has the viewer in one place, at one size, with the same controls in the same order', async ({ page }) => {
  const errors = watchErrors(page);
  let first;
  for (const hash of ['suspension', 'frame', 'drivetrain']) {
    await open(page, hash);
    const rail = page.locator('.viewer__rail').first();
    await expect(rail).toBeVisible();
    await expect(rail.locator('.btn')).toHaveCount(RAIL.length);
    for (const [k, name] of RAIL.entries()) await expect(rail.locator('.btn').nth(k)).toHaveAccessibleName(name);
    await page.waitForTimeout(400); // past the page transition
    const [viewer, , ...controls] = await boxes(page);
    first ??= [viewer, controls];
    expect([viewer, controls], hash).toEqual(first);
  }
  // Simulation has two, side by side: the same rail in each
  await open(page, 'simulation');
  for (const rail of await page.locator('.viewer__rail').all()) for (const [k, name] of RAIL.entries()) await expect(rail.locator('.btn').nth(k)).toHaveAccessibleName(name);
  errors.check();
});

test('nothing moves between the 3D and 2D views, and the sliders stay', async ({ page }) => {
  await open(page);
  const start = await boxes(page), sliders = await page.locator('.travel-sliders').boundingBox(), summary = await page.locator('[data-focus="geo-summary"]').boundingBox();
  for (const view of ['Front suspension, front', 'Rear suspension, side', 'Roll axis', 'Iso']) {
    await pickView(page, view);
    expect(await boxes(page), view).toEqual(start);
    expect(await page.locator('.travel-sliders').boundingBox()).toEqual(sliders);
    expect(await page.locator('[data-focus="geo-summary"]').boundingBox()).toEqual(summary);
  }
});

test('the view menu opens on hover, and from the keyboard', async ({ page }) => {
  await open(page);
  const viewer = page.locator('.viewer'), button = viewer.getByRole('button', { name: 'View: Iso' }), menu = viewer.getByRole('menu');
  await expect(menu).toBeHidden();
  await button.hover();
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitemradio', { name: 'Top' }).hover();   // across the gap to the list
  await page.waitForTimeout(300);
  await expect(menu).toBeVisible();
  await page.locator('h1').hover();
  await expect(menu).toBeHidden();
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(menu.getByRole('menuitemradio', { name: 'Iso' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(viewer.getByRole('button', { name: 'View: Front' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(viewer.getByRole('button', { name: 'View: Front' })).toBeFocused();
});

test('a 2D drawing zooms and pans, and a point still drags', async ({ page }) => {
  await open(page);
  await pickView(page, 'Front suspension, front');
  const viewer = page.locator('.viewer'), canvas = page.getByRole('application'), reset = viewer.getByRole('button', { name: 'Reset zoom' });
  await expect(reset).toBeDisabled();
  await viewer.getByRole('button', { name: 'Zoom in' }).click();
  await expect(reset).toBeEnabled();
  await reset.click();
  const box = await canvas.boundingBox(), image = () => canvas.evaluate((c) => c.toDataURL());
  const before = await image();
  await page.mouse.move(box.x + 60, box.y + 60);            // clear of every point
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 90, { steps: 4 });
  await page.mouse.up();
  await expect(reset).toBeEnabled();
  expect(await image()).not.toBe(before);
  await canvas.dblclick({ position: { x: 60, y: 60 } });
  await expect(reset).toBeDisabled();
  // the left lower ball joint: found by the pointer's grab cursor, then dragged; the view stays put
  let at = null;
  for (let y = 0.4; y < 0.75 && !at; y += 0.015) for (let x = 0.6; x < 0.85 && !at; x += 0.012) {
    const p = [box.x + x * box.width, box.y + y * box.height];
    await page.mouse.move(...p);
    if (await canvas.evaluate((c) => c.classList.contains('is-grab'))) at = p;
  }
  expect(at, 'a point under the pointer').not.toBeNull();
  await page.mouse.down();
  await page.mouse.move(at[0] - 12, at[1] - 8, { steps: 4 });
  await page.mouse.up();
  await expect(reset).toBeDisabled();
  await openSettings(page, 'Design');
  await expect(drawer(page).getByRole('button', { name: 'Undo (1)' })).toBeVisible();
});

test('the settings panel holds each drawing\'s own options', async ({ page }) => {
  for (const [hash, options] of [['suspension', ['Show driver']], ['frame', ['Show driver', 'Test shown']], ['drivetrain', ['Show drivetrain', 'Show labels']]]) {
    await open(page, hash);
    const panel = await viewerSettings(page);
    for (const name of options) await expect(panel.getByLabel(name)).toBeVisible();
    await expect(panel).toContainText('Drag to orbit');
  }
});
