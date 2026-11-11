// A team objective in the Compare drawer: saved through the API, it appears in the Score against picker without a
// reload, and the cars get a score and the limits they break. Specs share one database, so this uses its own name.
import { expect, test } from '@playwright/test';
import { open, openCompare, watchErrors } from './helpers.js';

test('Compare scores the cars against a team objective', async ({ page, request }) => {
  const errors = watchErrors(page);
  const name = `Light ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await open(page, 'compare');
  await expect(page.locator('.compare-table')).toBeVisible();
  // saved while the page is open: the server's event brings it in
  const res = await request.put(`/api/objectives/${encodeURIComponent(name)}`, {
    data: { objective: { terms: [{ metric: 'weight', kind: 'max', goal: 590, tol: 10, hard: true }, { metric: 'dropg', kind: 'goal', goal: 5, tol: 0.5 }] }, note: 'Lighter than 590 lb.' },
  });
  expect(res.ok()).toBe(true);
  const pick = page.getByLabel('Score against');
  await expect(pick.locator('option', { hasText: name })).toHaveCount(1);
  await pick.selectOption({ label: name });
  const table = page.locator('.compare-table');
  await expect(table.getByText(`Objective: ${name}`)).toBeVisible();
  const row = (label) => table.locator('tr', { has: page.getByRole('rowheader', { name: label, exact: true }) });
  await expect(row('Limits broken').locator('td').first()).toContainText('weight with driver');
  await expect(row('Score (lower is better)').locator('td').first()).toHaveText(/^\d/);
  await page.reload();
  await openCompare(page);
  await expect(page.getByLabel('Score against')).toHaveValue(name, { timeout: 10000 });
  await page.getByLabel('Score against').selectOption({ label: 'No objective' });
  await expect(table.getByText(`Objective: ${name}`)).toHaveCount(0);
  errors.check();
});
