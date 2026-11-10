// /mcp: the design study tools for agents (Claude Code, Codex, any MCP client) over MCP's Streamable HTTP transport.
// The tools are thin wrappers on server/study.js studyHandlers and the profiles store, so an agent gets the pages' own
// numbers. Stateless: each POST is one JSON-RPC exchange with a fresh server, so nothing is kept between calls.
// Local only: the Host must be this machine and a browser's Origin must be too, so a web page can't drive it
// (DNS rebinding).
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { localhostHostValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import { z } from 'zod';
import { GUIDANCE } from '../src/lib/evaluate.js';
import { studyHandlers } from './study.js';

// How to work with the tools; MCP clients show this to the model when it connects.
export const INSTRUCTIONS = `Baja SAE car design tools: front and rear double A-arm suspensions on Fox Float 3 air shocks, the vehicle, and a CVT plus gearbox drivetrain. Every number comes from the same models the team's web app shows.

How to work:
- Start with describe_model: it lists every setting you can change (path, unit, limits), the test inputs, and every metric with what it means, which way is better, and where it is calculated. Use its ids and units; don't invent metrics.
- A car is "default", the id of a saved profile (list_profiles), or a profile object. changes edit it first: { path, value } or { path, by }.
- Evaluate before claiming anything. For a trade-off, sweep_setting one setting and read how each metric moves; compare_cars for a few alternatives side by side.
- Settings are coupled: moving a ball joint or pivot also changes bump steer, roll center and travel. Check the Checks rows (good / warn / crit) of every car you recommend.
- These are engineering models with stated assumptions (quasi-static cornering, pitch-plane drop, ideal CVT, Lewis bending); read them with describe_model part "assumptions", and say which result a recommendation rests on and how large the change is.
- Units: inches, pounds, degrees; drivetrain forces in N and gear sizes in mm. Axes: X forward, Y outboard (left corner), Z up, origin on the ground at the axle centerline.

How the settings behave:
${GUIDANCE.map((g) => `- ${g}`).join('\n')}`;

// Numbers to 6 significant figures: the models aren't more precise than that, and the rest costs tokens.
const round = (k, v) => (typeof v === 'number' && Number.isFinite(v) && !Number.isInteger(v) ? Number(v.toPrecision(6)) : v);
const json = (v) => ({ content: [{ type: 'text', text: JSON.stringify(v, round) }] });
const run = (f) => { try { return json(f()); } catch (e) { if (!e.expose) console.error(e); return { isError: true, content: [{ type: 'text', text: e.expose ? e.message : 'Server error.' }] }; } };

const car = z.union([z.string(), z.record(z.string(), z.any())]).optional()
  .describe('"default", a saved profile id, or a profile object { vehicle, designs, drive }. Default: "default".');
const change = z.object({
  path: z.string().optional().describe('A setting path from describe_model, e.g. vehicle.weight, designs.front.pts.ubj.z, drive.settings.g2'),
  value: z.any().optional().describe('The new value (a number, text, or [x, y, z] for a point)'),
  by: z.number().optional().describe('Added to the current number instead of value'),
  op: z.enum(['fitTieRod']).optional().describe('Instead of a path: fitTieRod moves the inner tie rod (front) or toe link (rear) end for the least bump steer, on the car as changed so far'),
  axle: z.enum(['front', 'rear']).optional().describe('The axle an op works on'),
});
const changes = z.array(change).optional().describe('Edits made to the car, in order, before it is run: { path, value }, { path, by } or { op: "fitTieRod", axle } (after geometry changes)');
const tests = z.record(z.string(), z.number()).optional().describe('Test inputs to change, e.g. { "H": 3 } for a 3 ft drop. See describe_model tests.');
const metrics = z.array(z.string()).optional().describe('Metric ids to return (describe_model). Default: all.');
const READ = { readOnlyHint: true, openWorldHint: false };

// One MCP server with the tools, on the profiles store.
export function mcpServer(store, h = studyHandlers(store)) {
  const server = new McpServer({ name: 'baja-design', version: '1.0.0' }, { instructions: INSTRUCTIONS });
  server.registerTool('describe_model', {
    title: 'Describe the model',
    description: 'Units, axes, sign conventions, every setting a change can name (path, unit, limits), the test inputs, every metric (id, unit, which way is better, what it means, where it is calculated), how the settings behave (guidance), and the model\'s assumptions and sources. Call this first.',
    inputSchema: { part: z.enum(['all', 'parameters', 'metrics', 'tests', 'guidance', 'assumptions']).optional().describe('Only part of it. Default: all.') },
    annotations: READ,
  }, ({ part = 'all' }) => run(() => {
    const d = h.model();
    return part === 'all' ? d : { units: d.units, [part]: d[part] };
  }));
  server.registerTool('list_profiles', {
    title: 'List saved profiles',
    description: 'The team\'s saved car profiles: id, name, when saved. Use an id as a car in the other tools.',
    inputSchema: {},
    annotations: READ,
  }, () => run(() => store.list().map((e) => ({ id: e.id, name: e.name, saved: new Date(e.at).toISOString(), version: e.version }))));
  server.registerTool('get_profile', {
    title: 'Get a saved profile',
    description: 'One saved profile in full: vehicle, front and rear designs (hardpoints, shock, alignment, tuning), drivetrain settings and engine curve.',
    inputSchema: { id: z.string() },
    annotations: READ,
  }, ({ id }) => run(() => {
    const e = store.get(id);
    if (!e) throw Object.assign(new Error(`No saved profile has the id "${id}".`), { expose: true });
    return e;
  }));
  server.registerTool('evaluate_car', {
    title: 'Evaluate a car',
    description: 'Runs one car (with optional changes) through the suspension geometry, the drop and cornering sims, the drivetrain runs and the design checks. Returns each metric\'s value (and pass / warn / fail state for checks), the car\'s worst check, and the hardpoints the changes moved.',
    inputSchema: { car, changes, tests, metrics, withProfile: z.boolean().optional().describe('Also return the changed profile (to compare or save it later)') },
    annotations: READ,
  }, (args) => run(() => h.evaluate(args)));
  server.registerTool('compare_cars', {
    title: 'Compare cars',
    description: 'Up to 8 cars side by side under the same tests: per metric, each car\'s value, its difference from the baseline car, and which cars are best where more or less is clearly better.',
    inputSchema: {
      cars: z.array(z.object({ car, changes, name: z.string().optional() })).min(1).max(8),
      baseline: z.number().int().min(0).optional().describe('Index of the car differences are taken from. Default: 0.'),
      tests, metrics,
    },
    annotations: READ,
  }, (args) => run(() => h.compare(args)));
  server.registerTool('sweep_setting', {
    title: 'Sweep one setting',
    description: 'Moves one setting (or one test input, as tests.H) through up to 25 values, everything else held, and returns the chosen metrics at each: how a trade-off moves. Give values, or from, to and steps. by: true adds the values to the car\'s own setting.',
    inputSchema: {
      car, changes,
      path: z.string().describe('The setting to move (describe_model parameters), or tests.<key> for a test input, e.g. tests.H for the drop height'),
      values: z.array(z.union([z.number(), z.array(z.number())])).optional(),
      from: z.number().optional(), to: z.number().optional(), steps: z.number().int().min(2).max(25).optional(),
      by: z.boolean().optional().describe('Values are offsets from the car\'s own setting'),
      after: z.array(change).optional().describe('Changes made at every point after the swept one, e.g. [{ "op": "fitTieRod", "axle": "rear" }] to re-solve bump steer as a hardpoint moves'),
      tests, metrics,
    },
    annotations: READ,
  }, (args) => run(() => h.sweep(args)));
  return server;
}

// A browser request from a page that isn't this app is refused (curl and agents send no Origin).
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
const localOrigin = (req, res, next) => {
  const o = req.headers.origin;
  if (o) { let host = null; try { host = new URL(o).hostname; } catch { /* not a URL */ } if (!LOCAL.has(host)) return res.status(403).json({ error: 'Origin not allowed.' }); }
  next();
};

export function mcpRouter(store) {
  const h = studyHandlers(store);
  const r = express.Router();
  r.use(localhostHostValidation(), localOrigin, express.json({ limit: '1mb' }));
  r.post('/', async (req, res) => {
    const server = mcpServer(store, h);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  // stateless: no server-to-client stream and no sessions to end
  r.all('/', (req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null }));
  return r;
}
