// An agent and the user's screen, end to end over /mcp: show_on_screen moves the open page (a page, a car shown beside
// the user's, a scenario); load_car puts a banner up that says what would change, and only the user's click loads the
// car (or dismisses it); check_request reports the answer. Runs alone (its own project), since these reach every page.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';

// one at a time: every open page gets every view change and request
test.describe.configure({ mode: 'serial' });

const unique = (name) => `${name} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
async function tool(request, name, args) {
  const res = await request.post('/mcp', { headers: { accept: 'application/json, text/event-stream' }, data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } });
  const r = (await res.json()).result;
  return r.isError ? { error: r.content[0].text } : JSON.parse(r.content[0].text);
}

test('the agent points the page at its proposal, then the user loads it from the banner', async ({ page, request }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  // the page sends its car; wait until the server has it
  await expect.poll(async () => (await request.get('/api/current')).status()).toBe(200);
  const p = await tool(request, 'propose_car', { name: unique('lighter'), note: 'Thirty pounds lighter.', changes: [{ path: 'vehicle.weight', value: 570 }] });

  const shown = await tool(request, 'show_on_screen', { page: 'compare' });
  expect(shown.pages).toBeGreaterThan(0);
  // compare opens the Compare drawer over the page in use, which keeps its address
  await expect(page.getByRole('dialog', { name: 'Compare', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#suspension$/);
  await tool(request, 'show_on_screen', { page: 'suspension', section: 'sec-sims', show: p.id, scenario: 'drop' });
  await expect(page.locator('#sec-sims').getByTitle(p.name, { exact: true })).toBeVisible();

  const r = await tool(request, 'load_car', { id: p.id });
  const banner = page.getByRole('region', { name: 'An agent\'s request' });
  await expect(banner).toContainText(p.name);
  await expect(banner).toContainText('Thirty pounds lighter.');
  await expect(banner).toContainText('Weight with driver: 600 → 570');
  expect((await tool(request, 'check_request', { id: r.requestId })).status).toBe('pending');
  await banner.getByRole('button', { name: 'Load' }).click();
  await expect(page.getByRole('status').filter({ hasText: `Loaded "${p.name}"` })).toBeVisible();
  expect((await tool(request, 'check_request', { id: r.requestId })).status).toBe('loaded');
  await openSettings(page, 'Vehicle');
  await expect(drawer(page).getByLabel('Weight with driver')).toHaveValue('570');
  await page.keyboard.press('Escape');
  errors.check();
});

test('a dismissed request changes nothing', async ({ page, request }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  await expect.poll(async () => (await request.get('/api/current')).status()).toBe(200);
  const p = await tool(request, 'propose_car', { name: unique('heavier'), note: 'Not this one.', changes: [{ path: 'vehicle.weight', value: 650 }] });
  const r = await tool(request, 'load_car', { id: p.id });
  const banner = page.getByRole('region', { name: 'An agent\'s request' });
  await expect(banner).toContainText(p.name);
  await banner.getByRole('button', { name: 'Dismiss' }).click();
  await expect(banner).toHaveCount(0);
  expect((await tool(request, 'check_request', { id: r.requestId })).status).toBe('dismissed');
  await openSettings(page, 'Vehicle');
  await expect(drawer(page).getByLabel('Weight with driver')).toHaveValue('600');
  errors.check();
});

test('the agent runs the user\'s own test inputs, as the page sent them', async ({ page, request }) => {
  const errors = watchErrors(page);
  await open(page, 'simulation');
  await openSettings(page, 'Tests');
  const input = drawer(page).getByLabel('Drop height', { exact: true });
  await input.fill('3'); await input.press('Tab');
  await expect.poll(async () => (await (await request.get('/api/current')).json()).tests?.H).toBe(3);
  const mine = await tool(request, 'evaluate_car', { car: 'current', metrics: ['dropg'] });
  const asked = await tool(request, 'evaluate_car', { car: 'current', metrics: ['dropg'], testBase: 'defaults', tests: { H: 3 } });
  expect(mine.testsFrom).toBe('the user\'s test inputs');
  expect(mine.metrics[0].value).toBe(asked.metrics[0].value);
  // put it back for the specs after this one
  await input.fill('2'); await input.press('Tab');
  await expect.poll(async () => (await (await request.get('/api/current')).json()).tests?.H).toBe(2);
  await page.keyboard.press('Escape');
  errors.check();
});
