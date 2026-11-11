// An agent's proposal, end to end: proposed through /mcp, it appears in an open Compare drawer without a reload,
// marked with its note; its link opens the app with it on the pages; and the agent reads the car on screen as
// "current". Specs share one profiles database, so this one uses its own names.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

const unique = (name) => `${name} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// one MCP tool call, as an agent's client makes it
async function tool(request, name, args) {
  const res = await request.post('/mcp', {
    headers: { accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
  });
  const r = (await res.json()).result;
  return { error: r.isError, data: r.isError ? r.content[0].text : JSON.parse(r.content[0].text) };
}

test('an agent proposes a car: it appears at once, marked, and its link shows it on the pages', async ({ page, request }) => {
  const errors = watchErrors(page);
  const name = unique('rear arm up');
  await open(page, 'compare');
  const pick = page.getByLabel('Compared with', { exact: true });
  await expect(pick).toBeVisible();

  const { data: p } = await tool(request, 'propose_car', {
    name, note: 'Rear clearance +0.85 in; bump steer held by fitTieRod.',
    changes: [{ path: 'designs.rear.pts.lcaF.z', by: 1 }, { path: 'designs.rear.pts.lcaR.z', by: 1 }, { path: 'designs.rear.pts.lbj.z', by: 1 }, { op: 'fitTieRod', axle: 'rear' }],
  });
  expect(p.name).toBe(`Proposal: ${name}`);
  // no reload: the server's event refreshes the list, and the proposal is marked as one
  await expect(pick.locator('option', { hasText: `${p.name} (agent proposal)` })).toHaveCount(1);
  await pick.selectOption({ label: `${p.name} (agent proposal)` });
  // marked as a proposal, with its reasoning
  const compared = page.getByRole('region', { name: 'Compared car' });
  await expect(compared.getByText('Agent proposal', { exact: true })).toBeVisible();
  await expect(compared.locator('blockquote')).toContainText('bump steer held by fitTieRod');

  // the link opens the app with it on the pages, then drops the query from the address
  const link = new URL(p.links.show);
  await page.goto(link.pathname + link.search + link.hash);
  await expect(page.locator('#sec-travel').getByTitle(p.name, { exact: true })).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Profiles' });
  await expect(menu.locator('li', { hasText: p.name })).toContainText('Agent proposal');
  await menu.getByRole('button', { name: 'Stop comparing' }).click();
  await page.keyboard.press('Escape');
  errors.check();
});

test('the agent reads the car on screen as "current"', async ({ page, request }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  await openSettings(page, 'Vehicle');
  const weight = drawer(page).getByLabel('Weight with driver');
  await weight.fill('615');
  await weight.press('Enter');
  await page.keyboard.press('Escape');
  // the page sends its car half a second after a change, and again on focus: other specs' pages run alongside and
  // send theirs, so focus this one (as a person would by using it) while waiting
  await expect.poll(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(700);
    return (await tool(request, 'evaluate_car', { car: 'current', metrics: ['weight'] })).data.metrics?.[0].value;
  }, { timeout: 15000 }).toBe(615);
  errors.check();
});
