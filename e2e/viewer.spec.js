// The one viewer (components/viewer) behind the car, the 2D suspension drawings, the frame and the drivetrain: in one
// place at one size, with one rail of controls, on every page.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, pickView, viewerSettings, watchErrors } from './helpers.js';

const GEO_KEY = 'baja-aarm-kin-v1';

const RAIL = [/^View/, 'Zoom in', 'Zoom out', 'Reset zoom', 'View settings', 'Full page'];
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

test('the controls stand inside the box, clear of its edges', async ({ page }) => {
  for (const hash of ['suspension', 'frame', 'drivetrain', 'simulation']) {
    await open(page, hash);
    await page.waitForTimeout(400); // past the page transition
    for (const stage of await page.locator('.viewer__stage').all()) {
      const box = await stage.boundingBox(), rail = await stage.locator('.viewer__rail').boundingBox(), drawing = await stage.locator('.viewer__drawing:not([hidden])').boundingBox();
      expect(rail.x + rail.width).toBeLessThan(box.x + box.width - 4);
      expect(rail.y).toBeGreaterThan(box.y + 4);
      expect(rail.y + rail.height).toBeLessThan(box.y + box.height);
      expect(drawing.width, 'the drawing fills the box').toBeGreaterThan(box.width - 4);
    }
  }
});

test('full page: any viewer fills the window, works there, and goes back where it was', async ({ page }) => {
  const errors = watchErrors(page), { width, height } = page.viewportSize();
  for (const hash of ['suspension', 'frame', 'drivetrain', 'simulation']) {
    await open(page, hash);
    await page.waitForTimeout(400); // past the page transition
    const viewer = page.locator('.viewer').first(), stage = viewer.locator('.viewer__stage'), before = await stage.boundingBox();
    const below = () => page.evaluate(() => document.documentElement.scrollHeight), tall = await below();
    await viewer.getByRole('button', { name: 'Full page' }).click();
    await expect(viewer).toHaveAttribute('aria-modal', 'true');
    const big = await stage.boundingBox();
    expect(big.width, hash).toBeGreaterThan(width * 0.94);
    expect(big.height, hash).toBeGreaterThan(height * 0.82);
    expect(await below(), 'the page behind keeps its height').toBe(tall);
    const drawing = viewer.locator('.viewer__drawing:not([hidden]) > .drawing');
    await expect.poll(async () => (await drawing.boundingBox()).width).toBeGreaterThan(big.width - 4);
    await viewer.getByRole('button', { name: 'Zoom in' }).click();
    await expect(viewer.getByRole('button', { name: 'Reset zoom' })).toBeEnabled();
    // Escape closes an open panel first, then the full page
    await viewer.getByRole('button', { name: 'View settings' }).click();
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveAttribute('aria-modal', 'true');
    await page.keyboard.press('Escape');
    await expect(viewer).not.toHaveAttribute('aria-modal');
    expect(await stage.boundingBox(), hash).toEqual(before);
  }
  errors.check();
});

test('full page keeps the focus inside, brings the dock on Simulation, and closes on a click outside', async ({ page }) => {
  await open(page, 'simulation');
  const viewer = page.locator('.viewer').first();
  await viewer.getByRole('button', { name: 'Full page' }).click();
  const dock = viewer.getByRole('toolbar', { name: 'Global scenario' });
  await dock.getByRole('button', { name: 'Drop', exact: true }).click();
  await dock.getByRole('button', { name: 'Play' }).click();
  await dock.getByRole('button', { name: 'Pause' }).click();   // a still scene: each Tab is quick, on a busy machine too
  await expect(dock.getByRole('button', { name: 'Play' })).toBeVisible();
  for (let k = 0; k < 30; k++) {
    await page.keyboard.press('Tab');
    expect(await viewer.evaluate((el) => el.contains(document.activeElement)), `Tab ${k + 1}`).toBe(true);
  }
  await page.mouse.click(3, 3);
  await expect(viewer).not.toHaveAttribute('aria-modal');
  await expect(page.getByRole('toolbar', { name: 'Global scenario' })).toHaveCount(1);
});

test('full page: the travel sliders and the second viewer\'s dock come along, Shift+Tab stays inside, and the exit hands the focus back', async ({ page }) => {
  await open(page);
  await page.waitForTimeout(400);
  const viewer = page.locator('.viewer').first();
  await viewer.getByRole('button', { name: 'Full page' }).click();
  const slider = viewer.locator('.travel-sliders input[type="range"]').first();
  await expect(slider).toBeVisible();
  const at = await slider.inputValue();
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  expect(await slider.inputValue()).not.toBe(at);
  for (let k = 0; k < 30; k++) {
    await page.keyboard.press('Shift+Tab');
    expect(await viewer.evaluate((el) => el.contains(document.activeElement)), `Shift+Tab ${k + 1}`).toBe(true);
  }
  await viewer.getByRole('button', { name: 'Leave full page' }).click();
  await expect(viewer.getByRole('button', { name: 'Full page' })).toBeFocused();

  await open(page, 'simulation');
  await page.waitForTimeout(400);
  const power = page.locator('.viewer').nth(1);
  await power.getByRole('button', { name: 'Full page' }).click();
  const dock = power.getByRole('toolbar', { name: 'Global scenario' });
  await expect(dock).toBeVisible();
  await dock.getByRole('button', { name: 'Play' }).focus();
  await page.keyboard.press('Escape');
  await expect(power).not.toHaveAttribute('aria-modal');
  await expect(power.getByRole('button', { name: 'Full page' })).toBeFocused();
});

test('the view button shows the view in use, the roll axis too on a page whose list leaves it out', async ({ page }) => {
  await open(page);
  const icon = () => page.locator('.viewer').first().getByRole('button', { name: /^View(:|$)/ }).evaluate((b) => b.querySelector('svg').innerHTML);
  const iso = await icon();
  await pickView(page, 'Roll axis');
  const axis = await icon();
  expect(axis).not.toBe(iso);
  await open(page, 'simulation');
  await page.waitForTimeout(400);
  expect(await icon(), 'Simulation has no Roll axis in its list, and still shows it').toBe(axis);
});

test('full page on a phone on its side: the view list scrolls inside the box', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 300 });
  await open(page);
  const viewer = page.locator('.viewer').first();
  await viewer.getByRole('button', { name: 'Full page' }).click();
  await viewer.getByRole('button', { name: /^View(:|$)/ }).click();
  const menu = viewer.getByRole('menu');
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(300);
  const last = menu.getByRole('menuitemradio').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
});

test('on a touch screen the six rail buttons fit the powertrain box of a wide, short Simulation page', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 1900, height: 1080 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await open(page, 'simulation');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  for (const viewer of await page.locator('.viewer').all()) {
    const stage = await viewer.locator('.viewer__stage').boundingBox(), last = await viewer.locator('.viewer__rail > :last-child').boundingBox();
    expect(last.y + last.height, 'the last button is inside the box').toBeLessThanOrEqual(stage.y + stage.height);
  }
  await context.close();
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
  await page.locator('.travel-sliders').hover();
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
    await page.waitForTimeout(400); // past the page transition, which keeps the last page's viewer first for a moment
    const panel = await viewerSettings(page);
    for (const name of options) await expect(panel.getByLabel(name)).toBeVisible();
    await expect(panel).toContainText('Drag to orbit');
  }
});

// the whole view list is one run for the arrow keys, across its groups (Suspension has the 3D views, then the 2D drawings)
test('the view menu\'s arrow keys run through both groups, wrapping, and Home and End', async ({ page }) => {
  await open(page);
  const viewer = page.locator('.viewer'), menu = viewer.getByRole('menu'), items = viewer.locator('.viewer__views [role="menuitemradio"]');
  const names = await items.evaluateAll((els) => els.map((e) => e.textContent));
  expect(names.length).toBeGreaterThan(6);
  const focused = () => page.evaluate(() => document.activeElement.textContent);
  await viewer.locator('.viewer__rail').getByRole('button').first().focus();
  await page.keyboard.press('Enter');
  expect(await focused()).toBe(names[0]);
  for (const name of names.slice(1)) { await page.keyboard.press('ArrowDown'); expect(await focused()).toBe(name); }
  await page.keyboard.press('ArrowDown');
  expect(await focused(), 'wraps to the first').toBe(names[0]);
  await page.keyboard.press('ArrowUp');
  expect(await focused(), 'wraps to the last').toBe(names.at(-1));
  await page.keyboard.press('Home');
  expect(await focused()).toBe(names[0]);
  await page.keyboard.press('End');
  expect(await focused()).toBe(names.at(-1));
  await page.keyboard.press('Enter');          // the last one is a 2D drawing
  await expect(menu).toBeHidden();
  await expect(page.getByRole('application')).toBeVisible();
});

test('one panel of the rail is open at a time, whether it was hovered or clicked open', async ({ page }) => {
  await open(page);
  const viewer = page.locator('.viewer'), menu = viewer.getByRole('menu'), settings = viewer.getByRole('dialog', { name: 'View settings' });
  const view = viewer.locator('.viewer__rail').getByRole('button').first(), gear = viewer.getByRole('button', { name: 'View settings' });
  await view.hover();
  await expect(menu).toBeVisible();
  await gear.hover();
  await expect(settings).toBeVisible();
  await expect(menu).toBeHidden();
  await view.hover();
  await expect(menu).toBeVisible();
  await expect(settings).toBeHidden();
  // clicked open, then the other hovered
  await view.click();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await expect(menu).toBeVisible();      // held
  await gear.hover();
  await expect(settings).toBeVisible();
  await expect(menu).toBeHidden();
  // a control in use inside the held settings: the focus goes back to its button when another panel replaces it
  await gear.click();
  await settings.getByRole('switch').first().focus();
  await view.hover();
  await expect(menu).toBeVisible();
  await expect(settings).toBeHidden();
  await expect(gear).toBeFocused();
});

test('a panel closes when focus leaves it, but not for a native select inside it', async ({ page }) => {
  await open(page);
  const viewer = page.locator('.viewer'), settings = viewer.getByRole('dialog', { name: 'View settings' }), gear = viewer.getByRole('button', { name: 'View settings' });
  await gear.focus();
  await page.keyboard.press('Enter');
  await expect(settings).toBeVisible();
  // Tab out of the end of the panel
  await gear.focus();
  for (let i = 0; i < 12 && await settings.isVisible(); i++) await page.keyboard.press('Tab');
  await expect(settings).toBeHidden();
  expect(await page.evaluate(() => !!document.activeElement.closest('.flyout'))).toBe(false);
  // and a menu: tab off its last item
  const menu = viewer.getByRole('menu');
  await viewer.locator('.viewer__rail').getByRole('button').first().focus();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  for (let i = 0; i < 12 && await menu.isVisible(); i++) await page.keyboard.press('Tab');
  await expect(menu).toBeHidden();
});

test('a native select inside the settings panel does not close it', async ({ page }) => {
  await open(page, 'frame');
  const viewer = page.locator('.viewer'), settings = await viewerSettings(page), select = settings.locator('select').first();
  await expect(select).toBeVisible();
  await select.click();                                   // the browser's own list
  await expect(settings).toBeVisible();
  await select.selectOption({ index: 1 });
  await expect(settings).toBeVisible();
  await select.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(settings).toBeVisible();
  await page.keyboard.press('Escape');                    // closes it, and nothing else
  await expect(settings).toBeHidden();
  await expect(viewer.getByRole('button', { name: 'View settings' })).toBeFocused();
});

// two fingers (real touch input through the browser's debugging protocol): a second finger during a point drag gives the
// drag up, the point goes back where it was pressed with no undo step, and the two fingers pinch the view
test('a second finger on a dragged point pinches the view and leaves the design as it was', async ({ page }) => {
  await open(page);
  await pickView(page, 'Front suspension, front');
  const viewer = page.locator('.viewer'), canvas = page.getByRole('application'), reset = viewer.getByRole('button', { name: 'Reset zoom' });
  const box = await canvas.boundingBox();
  let at = null;
  for (let y = 0.4; y < 0.75 && !at; y += 0.015) for (let x = 0.6; x < 0.85 && !at; x += 0.012) {
    const p = [box.x + x * box.width, box.y + y * box.height];
    await page.mouse.move(...p);
    if (await canvas.evaluate((c) => c.classList.contains('is-grab'))) at = p;
  }
  expect(at, 'a point under the pointer').not.toBeNull();
  await page.mouse.down();                 // one real drag first, so there is a saved design and one undo step to keep
  await page.mouse.move(at[0] - 12, at[1] - 8, { steps: 4 });
  await page.mouse.up();
  at = [at[0] - 12, at[1] - 8];
  await page.mouse.move(box.x + 5, box.y + 5);
  const geo = () => page.evaluate((k) => localStorage.getItem(k), GEO_KEY);
  const before = await geo();
  await expect(reset).toBeDisabled();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
  const far = [box.x + 0.3 * box.width, box.y + 0.2 * box.height];
  await touch('touchStart', [1, ...at]);
  await touch('touchMove', [1, at[0] - 14, at[1] - 10]);
  await touch('touchMove', [1, at[0] - 28, at[1] - 20]);
  expect(await geo(), 'the dragged point moved').not.toBe(before);
  await touch('touchStart', [1, at[0] - 28, at[1] - 20], [2, ...far]);
  await touch('touchMove', [1, at[0] - 60, at[1] - 40], [2, far[0] + 60, far[1] - 30]);
  await touch('touchMove', [1, at[0] - 90, at[1] - 60], [2, far[0] + 90, far[1] - 50]);
  await touch('touchEnd');
  expect(await geo(), 'the design is as it was').toBe(before);
  await expect(reset).toBeEnabled();                       // the view was pinched
  await openSettings(page, 'Design');
  await expect(drawer(page).getByRole('button', { name: 'Undo (1)' })).toBeVisible();
});
