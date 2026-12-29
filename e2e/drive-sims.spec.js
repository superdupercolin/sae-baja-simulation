import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';
const dock = page => page.getByRole('toolbar', { name: 'Global scenario' });
const distance = page => page.getByRole('img', { name: 'Distance versus time', exact: true });
const tab = (page, name) => drawer(page).getByRole('group', { name: 'Setup section' }).getByRole('button', { name, exact: true }).click();
async function field(page, label, value) {
  const input = drawer(page).getByLabel(label, { exact: true });
  await input.fill(String(value)); await input.press('Tab');
}

test('design pages keep design tools; one Simulation page owns all scenarios and test inputs', async ({ page }) => {
  const errors = watchErrors(page);
  for (const name of ['suspension', 'drivetrain']) {
    await open(page, name);
    await expect(dock(page)).toHaveCount(0);
    await expect(page.locator('#sec-sims, #drive-sims')).toHaveCount(0);
    // the design pages have no link of their own to Simulation: the navbar has it
    await expect(page.getByRole('link', { name: 'Simulate this design' })).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Simulation', exact: true }).click();
  await expect(dock(page).getByRole('group', { name: 'Scenario' }).getByRole('button')).toHaveText(['Static', 'Bump', 'Roll', 'Drop', 'Corner', 'Brake', 'Acceleration', 'Hill climb']);
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(1);
  await openSettings(page, 'Tests');
  await expect(drawer(page).getByLabel('Drop height', { exact: true })).toHaveCount(1);
  await expect(drawer(page).getByLabel('Run duration', { exact: true })).toBeVisible();
  await expect(drawer(page).getByLabel('Grade', { exact: true })).toBeVisible();
  errors.check();
});

test('coupled acceleration: eight response charts, animated CVT, one clock preserved across design pages', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'simulation');
  await dock(page).getByRole('button', { name: 'Acceleration', exact: true }).click();
  await expect(dock(page).getByRole('group', { name: 'Playback speed' }).getByRole('button')).toHaveText(['0.1×', '0.25×', '1×']);
  await expect(page.locator('#sec-sims, #drive-sims').getByRole('img', { name: /versus time$/ })).toHaveCount(8);
  await expect(distance(page).getByText(/^100 ft in \d\.\d\d s$/)).toBeVisible();
  const split = (await distance(page).getByText(/^100 ft in/).textContent()).match(/in ([\d.]+) s/)[1];
  const clock = dock(page).locator('output');
  await dock(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(clock).not.toHaveText('0.00 s');
  await dock(page).getByRole('button', { name: 'Pause', exact: true }).click();
  await dock(page).getByRole('button', { name: 'Back to the start', exact: true }).click();
  await expect(clock).toHaveText('0.00 s');
  const layout = page.getByRole('img', { name: /^Drivetrain layout/ });
  const solid = page.locator('.drive-viewport .viewport__solid');
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  if (webgl) await expect(solid).toBeVisible();
  // Compare the rendered hardware without the changing ratio text.
  const belt = async () => webgl
    ? (await solid.screenshot({ style: '.drive-labels { visibility: hidden }' })).toString('base64')
    : layout.locator('.drive-context-belt').getAttribute('d');
  await expect(layout).toContainText('CVT 3.00:1');
  const before = await belt();
  await distance(page).scrollIntoViewIfNeeded();
  const b = await distance(page).boundingBox();
  await page.mouse.click(b.x + b.width * .6, b.y + b.height * .5);
  await expect(clock).not.toHaveText('0.00 s');
  await expect(layout).not.toContainText('CVT 3.00:1');
  expect(await belt()).not.toBe(before);
  const held = await clock.textContent();
  await page.getByRole('link', { name: 'Drivetrain', exact: true }).click();
  await expect(page.locator('.drive-readouts').getByRole('row', { name: /100 ft from rest/ })).toContainText(split);
  await page.getByRole('link', { name: 'Suspension', exact: true }).click();
  await page.getByRole('slider', { name: 'Front travel', exact: true }).press('ArrowRight');
  await page.getByRole('link', { name: 'Simulation', exact: true }).click();
  await expect(clock).toHaveText(held);
  await expect(dock(page).getByRole('button', { name: 'Acceleration', exact: true })).toHaveAttribute('aria-pressed', 'true');
  errors.check();
});

test('simulation load ranges stay fixed during scrubbing and follow the test, for both axles at once', async ({ page }) => {
  await open(page, 'simulation');
  await dock(page).getByRole('button', { name: 'Drop', exact: true }).click();
  const shock = (axle) => page.getByRole('table', { name: `${axle} link loads` }).locator('tr[data-k="shock"]');
  const ranges = (axle) => shock(axle).locator('.load-range');
  await expect(ranges('Front')).toHaveCount(4);
  await expect(ranges('Rear')).toHaveCount(4);
  const front = await ranges('Front').allTextContents(), rear = await ranges('Rear').allTextContents();
  expect(rear).not.toEqual(front);
  const current = await shock('Front').locator('td').nth(1).textContent();
  await dock(page).getByRole('slider', { name: 'Playback position' }).fill('600');
  await expect(shock('Front').locator('td').nth(1)).not.toHaveText(current);
  expect(await ranges('Front').allTextContents()).toEqual(front);
  expect(await ranges('Rear').allTextContents()).toEqual(rear);
  // pointing at a member picks it out on both corners
  await shock('Rear').hover();
  await expect(shock('Front')).toHaveClass(/is-active/);
  await dock(page).getByRole('button', { name: 'Acceleration', exact: true }).click();
  expect(await ranges('Rear').allTextContents()).not.toEqual(rear);
  await page.getByRole('link', { name: 'Suspension', exact: true }).click();
  await expect(page.locator('#sec-loads')).toHaveCount(0);
});

test('drivetrain is usable before background analysis finishes and caches results across visits', async ({ page }) => {
  const errors = watchErrors(page);
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  await page.route('**/assets/driveAnalysis-*.js', async route => { await waiting; await route.continue(); });
  let workers = 0;
  page.on('worker', () => workers++);
  try {
    await open(page, 'drivetrain');
    await expect(page.getByRole('heading', { name: 'Drivetrain', exact: true })).toBeVisible();
    await expect(page.getByText('Calculating reduction tradeoffs…')).toBeAttached();
    await openSettings(page, 'Design');
    await expect(drawer(page).getByLabel('Transmission', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
  } finally { release(); }
  const chart = page.getByRole('img', { name: 'Acceleration time versus gearbox reduction', exact: true });
  await expect(chart).toBeAttached();
  await expect(page.getByText('Calculating event times…')).toHaveCount(0);
  const finished = workers;
  expect(finished).toBe(2);
  await page.getByRole('link', { name: 'Suspension', exact: true }).click();
  await page.getByRole('link', { name: 'Drivetrain', exact: true }).click();
  await expect(chart).toBeAttached();
  expect(workers).toBe(finished);
  errors.check();
});

test('every test has the same tiles: the powertrain is drawn and plots what each test models', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'simulation');
  const tiles = () => page.locator('.simulation-page .tile').evaluateAll((ts) => ts.map((t) => t.querySelector('.tile__title h3')?.textContent));
  const sizes = {}, titles = {};
  // how many of the four powertrain plots each test draws, and the note on an empty one
  const plots = { Acceleration: 4, Drop: 1, Static: 3, 'Hill climb': 4, Bump: 4, Brake: 3 };
  for (const [name, count] of Object.entries(plots)) {
    await dock(page).getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('img', { name: /^Drivetrain layout/ })).toBeVisible();
    await expect(page.locator('#drive-sims .tile')).toHaveCount(4);
    await expect(page.locator('#drive-sims').getByRole('img', { name: /versus time$/ })).toHaveCount(count);
    await expect(page.locator('#drive-sims .chart-empty')).toHaveCount(4 - count);
    if (name === 'Drop') await expect(page.locator('#drive-sims').getByText('A vertical drop: no forward speed is modeled', { exact: true })).toBeVisible();
    if (name === 'Static') await expect(page.locator('#drive-sims').getByText(/^At rest the clutch is open/)).toBeVisible();
    // tests with no CVT ratio show the belt at launch; a held speed moves it
    if (count < 4) await expect(page.getByRole('img', { name: /^Drivetrain layout/ })).toContainText(/CVT \d\.\d\d:1/);
    titles[name] = (await tiles()).map((t) => t?.replace(`, ${name}`, '')); // link-load tables name the test
    sizes[name] = await page.evaluate(() => [document.documentElement.scrollHeight,
      ...[...document.querySelectorAll('.simulation-views > .tile, #drive-sims .tile')].map((t) => Math.round(t.getBoundingClientRect().height))]);
  }
  // the same tiles at the same heights, to a pixel: the page's height can round either way (3512 or 3513 px)
  for (const name of Object.keys(plots).slice(1)) {
    expect(titles[name], name).toEqual(titles.Acceleration);
    expect(sizes[name].length, name).toBe(sizes.Acceleration.length);
    sizes[name].forEach((h, i) => expect(Math.abs(h - sizes.Acceleration[i]), `${name}: ${i ? `tile ${i}` : 'page'} height`).toBeLessThanOrEqual(1));
  }
  errors.check();
});

test('hill test inputs persist; stalled and invalid powertrains leave other tests usable', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'simulation');
  await dock(page).getByRole('button', { name: 'Hill climb', exact: true }).click();
  await expect(distance(page).getByText(/^Top in [\d.]+ s at [\d.]+ mph$/)).toBeVisible();
  await openSettings(page, 'Tests');
  await field(page, 'Grade', 90);
  await expect(page.locator('#drive-sims').getByText(/^The car can't pull away on a 90% grade/)).toBeVisible();
  await expect(dock(page).locator('.dock__playback')).toHaveCount(0);
  await field(page, 'Grade', 60); await field(page, 'Entry speed', 25);
  await expect(distance(page).getByText(/^Stops after \d+ ft$/)).toBeVisible();
  await page.reload();
  await dock(page).getByRole('button', { name: 'Hill climb', exact: true }).click();
  await openSettings(page, 'Tests');
  await expect(drawer(page).getByLabel('Grade', { exact: true })).toHaveValue('60');
  await drawer(page).getByRole('button', { name: 'Reset test inputs', exact: true }).click();
  await expect(drawer(page).getByLabel('Grade', { exact: true })).toHaveValue('30');
  await page.getByRole('link', { name: 'Drivetrain', exact: true }).click();
  await tab(page, 'Design');
  await drawer(page).getByLabel('Transmission', { exact: true }).selectOption('fixed');
  await page.getByRole('link', { name: 'Simulation', exact: true }).click();
  await expect(page.locator('#drive-sims')).toContainText('Enable the CVT');
  await dock(page).getByRole('button', { name: 'Drop', exact: true }).click();
  await expect(page.locator('#sec-sims').getByRole('img')).toHaveCount(4);
  errors.check();
});

test('landing is one shared test, and changing rotating inertia updates the coupled run', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'simulation');
  await dock(page).getByRole('button', { name: 'Drop', exact: true }).click();
  await openSettings(page, 'Tests'); await field(page, 'Drop height', 4);
  await expect(page.locator('#sim-landing')).toHaveCount(0); // the landing numbers live on Drivetrain only
  await page.getByRole('link', { name: 'Drivetrain', exact: true }).click();
  await expect(page.locator('.drive-readouts').getByRole('row', { name: /Margin at 4.0 ft landing/ })).toBeVisible();
  await page.getByRole('link', { name: 'Simulation', exact: true }).click();
  await dock(page).getByRole('button', { name: 'Acceleration', exact: true }).click();
  const time = async () => +(await distance(page).getByText(/^100 ft in/).textContent()).match(/in ([\d.]+) s/)[1];
  const before = await time();
  await page.getByRole('link', { name: 'Drivetrain', exact: true }).click();
  await tab(page, 'Design'); await field(page, 'Each wheel and tire', 2);
  await page.getByRole('link', { name: 'Simulation', exact: true }).click();
  await expect(async () => expect(await time()).toBeGreaterThan(before)).toPass();
  errors.check();
});

test('wheel travel and tire load say how close each axle comes to its limits in the test on screen', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'simulation');
  const limits = (name) => page.locator('.response-chart', { has: page.getByRole('heading', { name, exact: true }) }).locator('.sim-limit');
  // the drop: each axle's most stroke used is the drop's own (89% and 87% on the default car); its tires start in
  // the air, so 0 lb isn't flagged
  await dock(page).getByRole('button', { name: 'Drop', exact: true }).click();
  await expect(limits('Wheel travel')).toHaveText(['89%', '87%']);
  await expect(limits('Wheel travel').first()).toHaveAttribute('title', /^Front: most shock stroke used in this test, 88\.8% \(left wheel, [\d.]+ s\)/);
  await expect(limits('Tire load')).toHaveText(['0 lb', '0 lb']);
  await expect(limits('Tire load').getByRole('img')).toHaveCount(0);
  // a 4 in road bump lifts a wheel on each axle: a warning beside the tire loads
  await dock(page).getByRole('button', { name: 'Bump', exact: true }).click();
  await expect(limits('Tire load').getByRole('img')).toHaveCount(0);
  await openSettings(page, 'Tests');
  await field(page, 'Road height', 4);
  await expect(limits('Tire load')).toHaveText([/^0 lb/, /^0 lb/]);
  await expect(limits('Tire load').getByRole('img')).toHaveCount(2);
  errors.check();
});

test('a steady ratio only redraws the gearbox during playback with motion enabled', async ({ page }) => {
  await open(page, 'simulation');
  test.skip(!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), 'WebGL2 unavailable');
  const solid = page.locator('.drive-viewport .viewport__solid');
  await dock(page).getByRole('button', { name: 'Bump', exact: true }).click();
  await dock(page).getByRole('button', { name: '0.1×', exact: true }).click();
  await expect(solid).toBeVisible();
  await solid.evaluate(c => {
    const gl = c.getContext('webgl2'), draw = gl.drawElements.bind(gl);
    window.gearDraws = 0;
    gl.drawElements = (...args) => { window.gearDraws++; return draw(...args); };
  });
  const count = () => page.evaluate(() => window.gearDraws);
  const quiet = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const n = await count();
    await page.waitForTimeout(250);
    expect(await count()).toBe(n);
  };
  await quiet();
  const before = await count();
  await dock(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(count).toBeGreaterThan(before);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await quiet();
  const held = await count();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(count).toBeGreaterThan(held);
  await dock(page).getByRole('button', { name: 'Pause', exact: true }).click();
  await quiet();
});

test('a test with no speed to follow never redraws the gearbox while it plays', async ({ page }) => {
  await open(page, 'simulation');
  test.skip(!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), 'WebGL2 unavailable');
  const solid = page.locator('.drive-viewport .viewport__solid');
  await dock(page).getByRole('button', { name: 'Drop', exact: true }).click();
  await dock(page).getByRole('button', { name: '0.1×', exact: true }).click();
  await expect(solid).toBeVisible();
  await solid.evaluate(c => {
    const gl = c.getContext('webgl2'), draw = gl.drawElements.bind(gl);
    window.gearDraws = 0;
    gl.drawElements = (...args) => { window.gearDraws++; return draw(...args); };
  });
  const count = () => page.evaluate(() => window.gearDraws);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const before = await count();
  await dock(page).getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(600);
  expect(await count()).toBe(before);
});
