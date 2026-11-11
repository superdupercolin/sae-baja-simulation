// An agent and the user's screen, end to end over /mcp: show_on_screen moves the open page (a page, a car shown beside
// the user's, a scenario); load_car puts a banner up that says what would change, and only the user's click loads the
// car (or dismisses it); check_request reports the answer. With force the page loads it at once and a modal says so,
// with what changed and Undo load. Runs alone (its own project), since these reach every page.
import { expect, test } from '@playwright/test';
import { drawer, open, openSettings, watchErrors } from './helpers.js';
import { FOCUS } from '../src/lib/focus.js';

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

test('a forced load changes the car at once, and a modal says what was loaded, with Undo load', async ({ page, request }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  await expect.poll(async () => (await request.get('/api/current')).status()).toBe(200);
  const p = await tool(request, 'propose_car', { name: unique('forced'), note: 'Loaded for you.', changes: [{ path: 'vehicle.weight', value: 580 }] });
  const r = await tool(request, 'load_car', { id: p.id, force: true });
  expect([r.status, r.forced]).toEqual(['loaded', true]);
  const modal = page.getByRole('dialog', { name: p.name });
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('Loaded on your screen by an agent');
  await expect(modal).toContainText('Loaded for you.');
  await expect(modal).toContainText(/Weight with driver: \d+ → 580/);
  await expect(page.getByRole('region', { name: 'An agent\'s request' })).toHaveCount(0); // no banner to click
  await modal.getByRole('button', { name: 'OK' }).click();
  await expect(modal).toHaveCount(0);
  await openSettings(page, 'Vehicle');
  await expect(drawer(page).getByLabel('Weight with driver')).toHaveValue('580');
  await page.keyboard.press('Escape');
  // a reload doesn't load it again; Undo load from a second forced load puts back what was there
  await page.reload();
  await expect(page.getByRole('dialog', { name: p.name })).toHaveCount(0);
  const q = await tool(request, 'propose_car', { name: unique('forced again'), note: 'And back.', changes: [{ path: 'vehicle.weight', value: 590 }] });
  await tool(request, 'load_car', { id: q.id, force: true });
  const again = page.getByRole('dialog', { name: q.name });
  await again.getByRole('button', { name: 'Undo load' }).click();
  await expect(again).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Put back the setup from before' })).toBeVisible();
  await openSettings(page, 'Vehicle');
  await expect(drawer(page).getByLabel('Weight with driver')).toHaveValue('580');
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

test('the agent shows its search: the screen says it is designing, its best car drawn, taken over and saved', async ({ page, request }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  await expect.poll(async () => (await request.get('/api/current')).status()).toBe(200);
  const label = unique('less roll');
  const job = await tool(request, 'optimize_car', { objective: { terms: [{ metric: 'rollgrad', kind: 'minimize', tol: 0.5 }] }, seconds: 300, wait: 0, show: true, label,
    variables: [{ axle: 'front', id: 'lz' }, { axle: 'rear', id: 'lz' }, { path: 'designs.rear.prog', min: 1, max: 3 }] });
  const search = page.getByRole('status', { name: 'Agent designing' });
  await expect(search).toContainText(`Searching ${label}`);
  await expect(page.locator('.agent-working')).toHaveCount(1); // the border
  await expect(search).toContainText(/[\d.]+ → [\d.]+/);
  // its best car is the compared car while it runs
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const compare = page.getByRole('dialog', { name: 'Compare', exact: true });
  await expect(compare.getByLabel('Compared with')).toHaveValue('agent-preview');
  await expect(compare).toContainText('Agent search, running');
  await search.getByRole('button', { name: 'Take over' }).click();
  await expect(search).toHaveCount(0);
  await expect(page.locator('.agent-working')).toHaveCount(0);
  const stopped = await tool(request, 'check_job', { id: job.id, wait: 10 });
  expect(stopped.status).toBe('cancelled');
  expect(stopped.cancelledBy).toBe('user');
  // its best car so far is a saved proposal, compared in its place
  expect(stopped.proposal.name).toBe(`Proposal: ${label}`);
  await expect(compare.getByLabel('Compared with').locator('option:checked')).toHaveText(`Proposal: ${label} (agent proposal)`);
  errors.check();
});

test('the agent points at one chart or one Compare row: it opens there and pulses', async ({ page, request }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  await expect.poll(async () => (await request.get('/api/current')).status()).toBe(200);
  // a chart on another page: that page opens, with the test, and the chart pulses
  const shown = await tool(request, 'show_on_screen', { scenario: 'drop', focus: 'sim-wheel-travel' });
  expect(shown.pages).toBeGreaterThan(0);
  await expect(page).toHaveURL(/#simulation$/);
  const chart = page.locator('[data-focus="sim-wheel-travel"]');
  await expect(chart).toHaveClass(/is-focus/);
  await expect(chart).toBeInViewport();
  await page.waitForTimeout(3000);
  await expect(chart).toHaveClass(/is-focus/); // still on for someone who looked away
  await page.mouse.click(5, 300); // until the user does something
  await expect(chart).not.toHaveClass(/is-focus/);
  // a metric id: its row in the Compare drawer
  await tool(request, 'show_on_screen', { focus: 'rollgrad' });
  await expect(page.getByRole('dialog', { name: 'Compare', exact: true })).toBeVisible();
  await expect(page.locator('tr[data-focus="rollgrad"]')).toHaveClass(/is-focus/);
  expect((await tool(request, 'show_on_screen', { focus: 'drive-engine', page: 'simulation' })).error).toMatch(/drivetrain page/);
  errors.check();
});

test('every chart an agent can point at is on its page', async ({ page, request }) => {
  const errors = watchErrors(page);
  for (const at of [...new Set(FOCUS.map((f) => f.page))]) {
    await open(page, at);
    for (const f of FOCUS.filter((x) => x.page === at && !x.edit)) await expect(page.locator(`[data-focus="${f.id}"]`), f.id).toHaveCount(1);
  }
  // one Geometry view at a time: pointing at it sets the view
  for (const f of FOCUS.filter((x) => x.edit)) {
    await tool(request, 'show_on_screen', { focus: f.id });
    await expect(page.locator(`[data-focus="${f.id}"]`), f.id).toHaveClass(/is-focus/);
  }
  errors.check();
});

test('the agent says it is designing: a border and its note until it hands back, or the user takes over', async ({ page, request }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  const pill = page.getByRole('status', { name: 'Agent designing' });
  const r = await tool(request, 'show_on_screen', { working: 'narrowing the track' });
  expect(r.working.note).toBe('narrowing the track');
  await expect(pill).toContainText('Agent designing: narrowing the track');
  await expect(page.locator('.agent-working')).toHaveCount(1);
  // a new note as it goes; false hands back
  await tool(request, 'show_on_screen', { working: 'winning back travel', focus: 'travel-motion-ratio' });
  await expect(pill).toContainText('winning back travel');
  await tool(request, 'show_on_screen', { working: false });
  await expect(pill).toHaveCount(0);
  await expect(page.locator('.agent-working')).toHaveCount(0);
  // the user takes over, and the agent hears it the next time it shows anything
  await tool(request, 'show_on_screen', { working: 'trying stiffer springs' });
  await pill.getByRole('button', { name: 'Take over' }).click();
  await expect(pill).toHaveCount(0);
  const next = await tool(request, 'show_on_screen', { page: 'simulation' });
  expect(next.tookOver.while).toBe('trying stiffer springs');
  errors.check();
});
