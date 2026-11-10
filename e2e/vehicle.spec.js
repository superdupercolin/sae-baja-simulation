// The shared vehicle: one set of values on every page, tire sizes kept by the car (not by saved designs), and older
// saves carried over on the first load.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

const group = (page, title) => drawer(page).locator('.setting-group', { has: page.getByRole('heading', { name: title, exact: true }) });

async function commit(field, value) {
  await field.fill(value);
  await field.press('Enter');
  await expect(field).toHaveValue(value);
}

test('a tire size set on the suspension page is the drivetrain page\'s tire, and survives a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page);
  await openSettings(page, 'Vehicle');
  await commit(group(page, 'Rear tires').getByLabel('Nominal diameter'), '25');
  await expect(group(page, 'Rear tires').getByText('25.00 in')).toBeVisible();
  await page.keyboard.press('Escape');
  await open(page, 'drivetrain');
  await openSettings(page, 'Vehicle');
  await expect(group(page, 'Rear tires').getByLabel('Nominal diameter')).toHaveValue('25');
  await page.reload();
  await openSettings(page, 'Vehicle');
  await expect(group(page, 'Rear tires').getByLabel('Nominal diameter')).toHaveValue('25');
  errors.check();
});

test('vehicle values saved in their older places carry over', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('baja-aarm-veh')) return;
    localStorage.setItem('baja-aarm-veh', JSON.stringify({ wb: 62, weight: 600, cgh: 20, fpct: 42 }));
    localStorage.setItem('baja-aarm-sim', JSON.stringify({ wuF: 21, wuR: 33, kt: 180, mu: 0.8 }));
    localStorage.setItem('baja-vehicle-setup-v1', JSON.stringify({ driveAxle: 'all', frontRolling: 0.97, rearRolling: 1, longitudinal: 0.65, rolling: 0.06, cdA: 1.4 }));
  });
  const errors = watchErrors(page);
  await open(page);
  await openSettings(page, 'Vehicle');
  const unsprung = group(page, 'Unsprung weight, per corner');
  await expect(unsprung.getByLabel('Front')).toHaveValue('21');
  await expect(unsprung.getByLabel('Rear')).toHaveValue('33');
  await expect(drawer(page).getByLabel('Vertical rate')).toHaveValue('180');
  await expect(drawer(page).getByLabel('Tire / surface friction')).toHaveValue('0.65');
  await expect(drawer(page).getByLabel('Driven axles')).toHaveValue('all');
  await expect(drawer(page).getByLabel('Rolling resistance')).toHaveValue('0.06');
  await expect(drawer(page).getByLabel('Drag area CdA')).toHaveValue('1.4');
  await expect(group(page, 'Front tires').getByLabel('Rolling diameter factor')).toHaveValue('0.97');
  errors.check();
});
