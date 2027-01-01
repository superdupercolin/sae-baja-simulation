import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, pickView, viewerSettings, watchErrors } from './helpers.js';

test('the locking differential shows its readouts and keeps the lock after reload', async ({ page }) => {
  await open(page, 'drivetrain');
  await openSettings(page, 'Design');
  const axle = drawer(page).getByLabel('Axle', { exact: true });
  const lock = drawer(page).getByLabel('Lock', { exact: true });
  const scrub = page.locator('.drive-readouts').getByRole('row', { name: /Scrub in the turn/ });
  await expect(scrub).toHaveCount(0);
  await axle.selectOption('locking');
  await expect(lock).toHaveValue('open');
  await expect(scrub).toContainText('0.0');
  await lock.selectOption('locked');
  await expect(scrub).toContainText('15.1');
  await page.reload();
  await expect(scrub).toContainText('15.1');
});

test('drivetrain context toggles without changing the design and remembers the view', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'drivetrain');
  const toggle = (await viewerSettings(page)).getByRole('switch', { name: 'Show drivetrain' });
  const diagram = page.locator('.drive-gear-view').getByRole('img');
  const summary = page.locator('.drive-readouts');
  const force = page.getByRole('img', { name: 'Tractive force and road resistance', exact: true });
  const reduction = summary.getByRole('row', { name: /Gearbox reduction/ });
  await expect(page.locator('.drive-overview')).toHaveCount(0);
  await expect(reduction).toContainText('8.80:1'); // this design's performance only: Size gears compares other gearboxes
  await expect(summary.getByRole('region', { name: 'Architecture comparison' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'View landing simulation' })).toHaveCount(0);
  // each tooth drawing takes its tile's width
  for (const fit of await page.locator('.drive-tooth-loads .tile').evaluateAll((ts) => ts.map((t) => t.querySelector('svg').getBoundingClientRect().width / t.clientWidth))) expect(fit).toBeGreaterThan(0.85);
  // module and face width on one plot, no toggle; heavy lines the margin, light ones the gears' mass
  const sizing = page.locator('.tile', { has: page.getByRole('heading', { name: 'Gear sizing sensitivity' }) });
  await expect(sizing.getByRole('group', { name: 'Gear dimension to sweep' })).toHaveCount(0);
  await expect(sizing.locator('.drive-legend > span')).toHaveText(['Stage 1 module', 'Stage 1 face width', 'Stage 2 module', 'Stage 2 face width', 'Bending margin', 'Gear mass']);
  await expect(page.locator('.drive-tooth-loads .tile__unit').first()).toHaveText(/^\d+ MPa bending, 380 allowable$/);
  await expect(summary.getByText('Preliminary bending screen', { exact: true })).toHaveCount(0);
  await expect(force.getByText(/^Launch tire force \d+ N$/)).toBeVisible();
  await expect(force.getByText(/^Predicted top speed [\d.]+ mph$/)).toBeVisible();
  await expect(force.getByText(/^RPM ceiling [\d.]+ mph$/)).toBeVisible();
  const ceilingBefore = await force.getByText(/^RPM ceiling/).textContent();
  await expect(await viewerSettings(page)).toContainText('Gears are to scale');
  await expect(summary.getByRole('heading', { name: 'Design summary' })).toBeVisible();
  await expect(summary.getByRole('columnheader').filter({ hasText: /Stage/ })).toHaveText(['Stage 1', 'Stage 2']);
  // the default stages: a 20-tooth pinion at module 2, an 18-tooth one at module 4
  await expect(summary.getByRole('row', { name: /Pinion outside Ø/ }).getByRole('cell')).toHaveText(['44.0', '80.0']);
  // the event times come from a web worker: wait for them, or the snapshot can catch "Calculating event times…"
  await expect(summary.getByRole('row', { name: /150 ft from rest/ })).toContainText(/\d\.\d\d/);
  const before = await summary.innerText();
  await expect(toggle).toBeChecked();
  await expect(diagram).toHaveAccessibleName(/engine, CVT, 2-stage gearbox and driven wheels/);
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(diagram).toHaveAccessibleName('Gearbox pitch circles drawn to a common millimeter scale');
  await expect(page.locator('.drive-context')).toHaveCount(0);
  await expect(diagram).not.toContainText(/CVT|Engine|Driven wheel/);
  await expect(page.locator('.drive-readouts')).toHaveText(before, { useInnerText: true });
  await page.reload();
  await viewerSettings(page);
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await openSettings(page, 'Design');
  await drawer(page).getByLabel('Transmission', { exact: true }).selectOption('fixed');
  await drawer(page).getByLabel('Architecture', { exact: true }).selectOption('1');
  await expect(diagram).toHaveAccessibleName(/engine, fixed coupling, 1-stage gearbox and driven wheels/);
  await expect(diagram.getByText('Fixed coupling')).toBeVisible();
  await expect(diagram.locator('.drive-context-pulley')).toHaveCount(0);
  await expect(diagram).not.toContainText(/CVT|48T/);
  await expect(summary.getByRole('columnheader').filter({ hasText: /Stage/ })).toHaveText(['Stage 1']);
  await expect(reduction).toContainText('3.30:1'); // 66 / 20
  await expect(force.getByText(/^Launch tire force/)).toHaveCount(0);
  await expect(page.getByText('Launch tire force needs a clutch model.', { exact: true })).toBeVisible();
  await expect(force.getByText(/^RPM ceiling/)).not.toHaveText(ceilingBefore);
  await drawer(page).getByLabel('Stage 1 pinion', { exact: true }).fill('12');
  await drawer(page).getByLabel('Stage 1 pinion', { exact: true }).press('Tab');
  await expect(summary.getByRole('img', { name: 'Undercut risk: under 18 teeth' })).toBeVisible();
  await expect(summary.getByRole('row', { name: /Pinion outside Ø/ })).toContainText('28.0'); // 12 teeth + 2 at stage 1's module 2
  await expect(reduction).toContainText('5.50:1'); // 66 / 12
  await drawer(page).getByLabel('Allowable bending stress', { exact: true }).fill('20');
  await drawer(page).getByLabel('Allowable bending stress', { exact: true }).press('Tab');
  await expect(summary.getByRole('img', { name: 'Bending stress above the allowable' })).toBeVisible();
  await drawer(page).getByRole('button', { name: /^Close/ }).click();
  await expect(drawer(page)).toBeHidden();
  for (const width of [390, 900, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await viewerSettings(page);
    await expect(toggle).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  errors.check();
});

test('solid drivetrain labels stay separate through presets and keyboard navigation', async ({ page }) => {
  const errors = watchErrors(page);
  test.skip(!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), 'WebGL2 unavailable');
  for (const hash of ['drivetrain', 'simulation']) {
    await open(page, hash);
    const labels = page.locator('.drive-labels'), viewer = page.locator('.drive-gear-view, .drive-powertrain');
    await expect(page.locator('.drive-viewport .viewport__solid')).toBeVisible();
    await expect(labels).toHaveAccessibleDescription(/Stage 1, 20 and 66 teeth.*Stage 2, 18 and 48 teeth/);
    for (const width of [390, 820, 1100, 1440, 1920]) {
      await page.setViewportSize({ width, height: 940 });
      for (const name of ['Side', 'Top', 'Iso']) {
        await pickView(page, name, viewer);
        await expect(viewer.getByRole('button', { name: `View: ${name}` })).toBeVisible();
        await expect.poll(() => labels.evaluate(svg => {
          const bounds = svg.getBoundingClientRect();
          const boxes = [...svg.querySelectorAll('text')].map(el => el.getBoundingClientRect());
          return boxes.length === 9 && boxes.every((b, i) => b.left >= bounds.left && b.right <= bounds.right &&
            b.top >= bounds.top && b.bottom <= bounds.bottom && boxes.slice(i + 1).every(c =>
              b.right <= c.left || b.left >= c.right || b.bottom <= c.top || b.top >= c.bottom));
        })).toBe(true);
      }
    }
    const dots = () => labels.locator('circle').evaluateAll(els => els.map(e => e.getAttribute('cx')));
    const before = await dots();
    await labels.press('ArrowLeft');
    await expect.poll(dots).not.toEqual(before);
    await labels.press('=');
    const reset = page.locator('.drive-gear-view, .drive-powertrain').getByRole('button', { name: 'Reset zoom' });
    await expect(reset).toBeEnabled();
    await labels.press('Home');
    await expect(reset).toBeDisabled();
  }
  errors.check();
});

test('the case is hidden until picked, and the choice survives a reload', async ({ page }) => {
  const errors = watchErrors(page);
  test.skip(!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), 'WebGL2 unavailable');
  await open(page, 'drivetrain');
  const choice = async () => (await viewerSettings(page)).getByRole('group', { name: 'Case' });
  await expect((await choice()).getByRole('button', { name: 'Hidden' })).toHaveAttribute('aria-pressed', 'true');
  await (await choice()).getByRole('button', { name: 'See-through' }).click();
  await expect((await choice()).getByRole('button', { name: 'See-through' })).toHaveAttribute('aria-pressed', 'true');
  await (await choice()).getByRole('button', { name: 'Solid' }).click();
  await expect((await choice()).getByRole('button', { name: 'Solid' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.drive-viewport .viewport__solid')).toBeVisible();
  await page.reload();
  await expect((await choice()).getByRole('button', { name: 'Solid' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('baja-drivetrain-case-v1')))).toBe('solid');
  errors.check();
});

for (const failure of ['unavailable', 'throw']) {
  test(`drivetrain falls back to the pitch drawing on WebGL failure (${failure})`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(mode => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (kind !== 'webgl2') return get.call(this, kind, ...args);
        if (mode === 'unavailable') { window.simulatedFailure = true; return null; }
        const gl = get.call(this, kind, ...args);
        if (gl) gl.drawElements = () => { window.simulatedFailure = true; throw new Error('Simulated draw failure'); };
        return gl;
      };
    }, failure);
    if (failure === 'throw') test.skip(!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), 'WebGL2 unavailable');
    await open(page, 'drivetrain');
    await expect.poll(() => page.evaluate(() => window.simulatedFailure)).toBe(true);
    await expect(page.locator('.drive-gear-svg')).toBeVisible();
    await expect(page.locator('.drive-gear-svg')).toContainText('20T, Ø40');
    await expect(page.locator('.drive-context-belt')).toBeVisible();
    await expect(page.getByRole('button', { name: 'View', exact: true })).toBeDisabled();
    await expect(page.locator('.drive-gear-view').getByRole('button', { name: 'View settings' })).toBeEnabled();
    await expect(await viewerSettings(page)).toContainText('Show labels');
    await expect(page.getByRole('switch', { name: 'Show labels' })).toBeDisabled();
    errors.check();
  });
}

test('a gear candidate updates the live layout until discarded', async ({ page }) => {
  await open(page, 'drivetrain');
  const diagram = page.locator('.drive-gear-view').getByRole('img');
  await expect(diagram).toContainText('20T, Ø40');
  await openSettings(page, 'Size gears');
  await drawer(page).getByRole('button', { name: 'Find candidates' }).click();
  const original = await diagram.textContent();
  await drawer(page).getByRole('button', { name: 'Preview design' }).first().click();
  await expect(diagram).not.toHaveText(original);
  await drawer(page).getByRole('button', { name: 'Discard preview' }).click();
  await expect(diagram).toHaveText(original);
});

test('context recovery restores the same drivetrain camera', async ({ page }) => {
  await open(page, 'drivetrain');
  test.skip(!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')?.getExtension('WEBGL_lose_context')), 'Context recovery unavailable');
  const viewport = page.locator('.drive-viewport'), solid = viewport.locator('.viewport__solid');
  const top = page.getByRole('button', { name: 'View: Top' });
  await pickView(page, 'Top');
  await solid.evaluate(c => {
    window.loss = c.getContext('webgl2').getExtension('WEBGL_lose_context');
    window.loss.loseContext();
  });
  await expect(viewport.locator('.drive-gear-svg')).toBeVisible();
  await expect(solid).toBeHidden();
  await page.evaluate(() => window.loss.restoreContext());
  await expect(solid).toBeVisible();
  await expect(viewport.locator('.drive-gear-svg')).toHaveCount(0);
  await expect(top).toBeVisible();
});

test('a saved design too large to build in 3D is drawn as the 2D diagram and keeps its values', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => localStorage.setItem('baja-drivetrain-v1', JSON.stringify({ g1: 100000 })));
  await open(page, 'drivetrain');
  await expect(page.locator('.drive-gear-svg')).toBeVisible();
  await expect(page.locator('.drive-gear-svg')).toContainText('100000T');
  await expect(page.locator('.drive-viewport .viewport__solid')).toBeHidden();
  await expect(page.getByRole('button', { name: 'View', exact: true })).toBeDisabled();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('baja-drivetrain-v1')).g1)).toBe(100000);
  errors.check();
});
