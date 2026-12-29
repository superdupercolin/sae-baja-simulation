import { expect, test } from '@playwright/test';
import { open, watchErrors } from './helpers.js';

test('the car and frame share keyboard orbit, pan and zoom with WebGL disabled', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === 'webgl2') { window.triedWebGL = true; return null; }
      return original.call(this, kind, ...args);
    };
  });
  for (const [hash, selector] of [['suspension', '.car-view'], ['frame', '.frame-view']]) {
    await open(page, hash);
    await expect.poll(() => page.evaluate(() => window.triedWebGL)).toBe(true);
    const tile = page.locator(selector), canvas = tile.locator('.drawing--orbit');
    const reset = tile.getByRole('button', { name: 'Reset zoom' });
    await expect(tile.locator('.viewport__solid')).toHaveCount(0);
    const image = () => canvas.evaluate(c => c.toDataURL());
    await canvas.focus();
    const before = await image();
    await canvas.press('ArrowLeft');
    await expect.poll(image).not.toBe(before);
    await canvas.press('Shift+ArrowUp');
    await expect(reset).toBeEnabled();
    await canvas.press('Home');
    await expect(reset).toBeDisabled();
    await canvas.press('=');
    await expect(reset).toBeEnabled();
  }
  errors.check();
});

test('loss and restoration of WebGL keep the same interactive drawing', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page);
  const supported = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const extension = gl?.getExtension('WEBGL_lose_context');
    extension?.loseContext();
    return Boolean(extension);
  });
  test.skip(!supported, 'Browser lacks WebGL2 context recovery');
  const tile = page.locator('.car-view'), solid = tile.locator('.viewport__solid');
  await expect(solid).toBeVisible();
  const drawing = tile.locator('.drawing--orbit');
  await drawing.focus();
  await solid.evaluate(c => {
    window.loss = c.getContext('webgl2').getExtension('WEBGL_lose_context');
    window.loss.loseContext();
  });
  await expect(solid).toBeHidden();
  await drawing.press('Shift+ArrowRight');
  await expect(tile.getByRole('button', { name: 'Reset zoom' })).toBeEnabled();
  await page.evaluate(() => window.loss.restoreContext());
  await expect(solid).toBeVisible();
  await expect(drawing).toBeFocused();
  errors.check();
});
