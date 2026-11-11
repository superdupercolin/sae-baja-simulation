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

test('the agent shows its work: a car it is considering, then a search the user watches and stops', async ({ page, request }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  await expect.poll(async () => (await request.get('/api/current')).status()).toBe(200);
  const label = unique('lighter');
  const shown = await tool(request, 'show_on_screen', { preview: { changes: [{ path: 'vehicle.weight', value: 570 }], label, note: 'Thirty pounds off.' } });
  expect(shown.pages).toBeGreaterThan(0);
  const banner = page.getByRole('region', { name: 'The agent\'s preview' });
  await expect(banner).toContainText(`An agent shows: ${label}`);
  await expect(banner).toContainText('Thirty pounds off.');
  await expect(banner).toContainText('Drawn dashed and dotted beside the car on screen');
  // it is the compared car, in the Compare drawer and on the charts, without being saved
  await banner.getByRole('button', { name: 'Compare' }).click();
  const compare = page.getByRole('dialog', { name: 'Compare', exact: true });
  await expect(compare.getByLabel('Compared with')).toHaveValue('agent-preview');
  await expect(compare).toContainText('Agent, not saved');
  await expect(compare.getByRole('row', { name: /Weight with driver/ })).toContainText('570');
  // hidden, and back
  await banner.getByRole('button', { name: 'Show car' }).click();
  await expect(banner.getByRole('button', { name: 'Show car' })).toHaveAttribute('aria-pressed', 'false');
  await expect(compare.getByLabel('Compared with')).not.toHaveValue('agent-preview');
  await compare.getByLabel('Compared with').selectOption('agent-preview');
  await expect(banner.getByRole('button', { name: 'Show car' })).toHaveAttribute('aria-pressed', 'true');
  // saved as a proposal; closed, it stays compared as the saved car
  await banner.getByRole('button', { name: 'Save as proposal' }).click();
  await expect(banner).toContainText(`Saved as “Proposal: ${label}”.`);
  await banner.getByRole('button', { name: 'Close' }).click();
  await expect(banner).toHaveCount(0);
  await expect(compare.getByLabel('Compared with').locator('option:checked')).toHaveText(`Proposal: ${label} (agent proposal)`);
  await compare.getByRole('button', { name: 'Close compare' }).click();

  // a whole-car search, drawn as it improves, stopped from the banner
  const job = await tool(request, 'optimize_car', { objective: { terms: [{ metric: 'rollgrad', kind: 'minimize', tol: 0.5 }] }, seconds: 300, wait: 0, show: true, label: 'less roll',
    variables: [{ axle: 'front', id: 'lz' }, { axle: 'rear', id: 'lz' }, { path: 'designs.rear.prog', min: 1, max: 3 }] });
  await expect(banner).toContainText('An agent is searching: less roll');
  await expect(banner).toContainText(/Score [\d.]+ → [\d.]+ \(lower is better\), [\d,]+ cars in \d+ s\./);
  await expect(banner).toContainText('Drawn dashed and dotted beside the car on screen');
  await expect(banner.getByRole('button', { name: 'Save as proposal' })).toHaveCount(0);
  await banner.getByRole('button', { name: 'Stop' }).click();
  await expect(banner).toContainText('Stopped: less roll');
  const stopped = await tool(request, 'check_job', { id: job.id, wait: 10 });
  expect(stopped.status).toBe('cancelled');
  expect(stopped.cancelledBy).toBe('user');
  await banner.getByRole('button', { name: 'Close' }).click();
  await expect(banner).toHaveCount(0);
  errors.check();
});
