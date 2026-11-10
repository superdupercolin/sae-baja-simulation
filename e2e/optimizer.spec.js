// The optimizer from the Optimize tab: a run previews a result without changing the design; Apply makes it one undo
// step; Discard leaves the design as it was.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings } from './helpers.js';

async function run(page) {
  await openSettings(page, 'Optimize');
  const d = drawer(page);
  await d.getByRole('button', { name: 'Run optimizer' }).click();
  const apply = d.getByRole('button', { name: /^Apply (result|anyway)$/ });
  await expect(apply).toBeVisible({ timeout: 45_000 });
  return { d, apply };
}

test('a run can be applied as one undo step', async ({ page }) => {
  await open(page);
  const { d, apply } = await run(page);
  await apply.click();
  await expect(apply).toBeHidden();
  await d.getByRole('group', { name: 'Setup section' }).getByRole('button', { name: 'Design', exact: true }).click();
  await expect(d.getByRole('button', { name: 'Undo (1)' })).toBeEnabled();
});

test('a discarded run leaves the design unchanged', async ({ page }) => {
  await open(page);
  const { d } = await run(page);
  await d.getByRole('button', { name: 'Discard' }).click();
  await expect(d.getByRole('button', { name: 'Run optimizer' })).toBeVisible();
  await d.getByRole('group', { name: 'Setup section' }).getByRole('button', { name: 'Design', exact: true }).click();
  await expect(d.getByRole('button', { name: 'Undo (0)' })).toBeDisabled();
});
