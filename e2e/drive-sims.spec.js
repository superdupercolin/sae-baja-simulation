// Drivetrain simulations and the dock: the same bottom bar as the suspension page picks the acceleration run or the
// hill climb and plays it as a cursor on the four Simulations charts; test inputs are in the Settings drawer's Sims
// tab; the design summary carries the event times and the landing check. The shaft layout's CVT belt follows the same clock.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

const dock = (page) => page.getByRole('toolbar', { name: 'Global scenario' });
const sims = (page) => page.locator('#drive-sims');
const distance = (page) => page.getByRole('img', { name: 'Distance versus time', exact: true });
const tab = (page, name) => drawer(page).getByRole('group', { name: 'Setup section' }).getByRole('button', { name, exact: true }).click();
async function setField(page, label, value) {
  const field = drawer(page).getByLabel(label, { exact: true });
  await field.fill(String(value));
  await field.press('Tab');
}

test('the drivetrain dock matches the suspension dock and holds the page\'s only Settings button', async ({ page }) => {
  const errors = watchErrors(page);
  const parts = async () => dock(page).evaluate((el) => [...el.children].map((c) => c.className));
  await open(page);
  const suspension = await parts();
  await open(page, 'drivetrain');
  expect(await parts()).toEqual(suspension);
  await expect(dock(page).getByRole('group', { name: 'Scenario' }).getByRole('button')).toHaveText(['Acceleration', 'Hill climb']);
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(1);
  await expect(page.locator('.navbar').getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0);
  await dock(page).getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(drawer(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer(page)).toBeHidden();
  errors.check();
});

test('acceleration run: four charts, event times on the chart and in the design summary, played from the dock', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'drivetrain');
  await expect(sims(page).getByRole('img', { name: /versus time$/ })).toHaveCount(4);
  await expect(distance(page).getByText(/^100 ft in \d\.\d\d s$/)).toBeVisible();
  await expect(distance(page).getByText(/^150 ft in \d\.\d\d s$/)).toBeVisible();
  // the summary's number for the current architecture is the chart's
  const onChart = (await distance(page).getByText(/^100 ft in/).textContent()).match(/in ([\d.]+) s/)[1];
  const summary = page.locator('.drive-readouts');
  await expect(summary.getByRole('row', { name: /100 ft from rest/ })).toContainText(onChart);
  await expect(summary.getByRole('row', { name: /Steepest launch grade/ })).toContainText(/\d+/);
  await expect(summary.getByRole('row', { name: /Launch grade set by/ })).toContainText(/Engine torque|Tire grip/);
  await expect(page.getByRole('img', { name: 'Acceleration time versus gearbox reduction', exact: true }).getByText(/^This design 9\.00:1$/)).toBeVisible();

  // play: the clock runs, pause holds it, back to the start resets it
  const clock = dock(page).locator('output');
  await expect(clock).toHaveText('0.00 s');
  await dock(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(dock(page).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(clock).not.toHaveText('0.00 s');
  await dock(page).getByRole('button', { name: 'Pause', exact: true }).click();
  const held = await clock.textContent();
  await page.waitForTimeout(200);
  await expect(clock).toHaveText(held);
  await dock(page).getByRole('button', { name: 'Back to the start', exact: true }).click();
  await expect(clock).toHaveText('0.00 s');
  // the shaft layout's CVT is in its lowest ratio at the start
  const layout = page.getByRole('img', { name: /^Drivetrain layout/ });
  const belt = () => layout.locator('.drive-context-belt').getAttribute('d');
  await expect(layout.getByText('CVT 3.00:1', { exact: true })).toBeVisible();
  const atStart = await belt();
  // dragging on a chart scrubs the same clock
  await distance(page).scrollIntoViewIfNeeded();
  const box = await distance(page).boundingBox();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.up();
  await expect(clock).not.toHaveText('0.00 s');
  // part way through the run the CVT has shifted, and its belt has moved
  await expect(layout.getByText('CVT 3.00:1', { exact: true })).toHaveCount(0);
  await expect(layout.getByText(/^CVT \d\.\d\d:1$/)).toBeVisible();
  const partWay = await belt();
  expect(partWay).not.toBe(atStart);
  // at the end of the run it is shifted out
  await dock(page).locator('.dock__playback input[type=range]').press('End');
  await expect(layout.getByText('CVT 0.90:1', { exact: true })).toBeVisible();
  expect(await belt()).not.toBe(partWay);
  errors.check();
});

test('hill climb: picked in the dock, its inputs in Settings, and a grade too steep says why', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'drivetrain');
  await dock(page).getByRole('button', { name: 'Hill climb', exact: true }).click();
  await expect(distance(page).getByText(/^Top in [\d.]+ s at [\d.]+ mph$/)).toBeVisible();
  await expect(sims(page).getByText('ft up a 30% grade', { exact: true })).toBeVisible();
  await openSettings(page, 'Sims');
  const hill = drawer(page).locator('.setting-group', { has: page.getByRole('heading', { name: 'Hill climb', exact: true }) });
  await expect(hill).toContainText('Selected in the dock');
  await setField(page, 'Grade', 90);
  await expect(sims(page).getByText(/^The car can't pull away on a 90% grade: /)).toBeVisible();
  await expect(sims(page).getByRole('img')).toHaveCount(0);
  await expect(dock(page).locator('.dock__playback')).toHaveCount(0);
  // a run-up carries the car part of the way
  await setField(page, 'Grade', 60);
  await setField(page, 'Entry speed', 25);
  await expect(distance(page).getByText(/^Stops after \d+ ft$/)).toBeVisible();
  await expect(sims(page).getByText(/^The car stops \d+ ft up the hill after [\d.]+ s: /)).toBeVisible();
  // test inputs are kept on this device
  await page.reload();
  await dock(page).getByRole('button', { name: 'Hill climb', exact: true }).click();
  await expect(sims(page).getByText('ft up a 60% grade', { exact: true })).toBeVisible();
  await openSettings(page, 'Sims');
  await drawer(page).getByRole('button', { name: 'Reset test inputs', exact: true }).click();
  await expect(sims(page).getByText('ft up a 30% grade', { exact: true })).toBeVisible();
  errors.check();
});

test('landing check follows the suspension drop height, and rotating inertia slows the run', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'drivetrain');
  const summary = page.locator('.drive-readouts');
  const landing = summary.getByRole('row', { name: /Bending margin, 2\.0 ft landing/ });
  await expect(landing).toBeVisible();
  await expect(summary.getByRole('row', { name: /Landing torque on the output/ })).toContainText(/\d+, [\d.]+× the engine's most/);
  const before = await landing.textContent();
  await openSettings(page, 'Sims');
  await setField(page, 'Drop height', 4);
  const higher = summary.getByRole('row', { name: /Bending margin, 4\.0 ft landing/ });
  await expect(higher).toBeVisible();
  expect(await higher.textContent()).not.toBe(before.replace('2.0 ft', '4.0 ft'));
  // the drop height is the suspension sim's own (the drawer stays open from page to page)
  await page.goto('/#suspension');
  await tab(page, 'Sims');
  await expect(drawer(page).getByLabel('Drop height', { exact: true })).toHaveValue('4');
  await page.goto('/#drivetrain');
  const time = async () => +(await distance(page).getByText(/^100 ft in/).textContent()).match(/in ([\d.]+) s/)[1];
  const base = await time();
  await tab(page, 'Design');
  await setField(page, 'Each wheel and tire', 2);
  await expect(async () => expect(await time()).toBeGreaterThan(base)).toPass();
  errors.check();
});
