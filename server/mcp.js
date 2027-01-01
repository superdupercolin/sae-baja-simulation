// /mcp: the design study tools for agents (Claude Code, Codex, any MCP client) over MCP's Streamable HTTP transport.
// The tools are thin wrappers on server/study.js studyHandlers and the profiles store, so an agent gets the pages' own
// numbers. Stateless: each POST is one JSON-RPC exchange with a fresh server, so nothing is kept between calls.
// Every tool reads, except propose_car (saves a new profile marked as an agent's proposal, never changes or deletes one),
// save_objective, show_on_screen (changes what the open pages show, never the car), load_car (asks the user to load a
// car; only their click does) and optimize_car / cancel_job (a background search, server/jobs.js; it saves a proposal
// only when asked). The open pages hear about all of it at once (server/live events).
// Local only: the Host must be this machine and a browser's Origin must be too, so a web page can't drive it
// (DNS rebinding).
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { localhostHostValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import { z } from 'zod';
import { GUIDANCE, HISTORY_KINDS, readObjective } from '../src/lib/evaluate.js';
import { SIZING_LIMITS } from '../src/lib/gearSizing.js';
import { asLive } from './live.js';
import { sizingHandler } from './sizing.js';
import { loadRequest, PAGES, readView } from './screen.js';
import { FOCUS } from '../src/lib/focus.js';
import { studyHandlers } from './study.js';

// How to work with the tools; MCP clients show this to the model when it connects.
export const INSTRUCTIONS = `Baja SAE car design tools: front and rear double A-arm suspensions on Fox Float 3 air shocks, the vehicle, and a CVT plus gearbox drivetrain. Every number comes from the same models the team's web app shows.

How to work:
- Start with describe_model: it lists every setting you can change (path, unit, limits), the test inputs, and every metric with what it means, which way is better, and where it is calculated. Use its ids and units; don't invent metrics.
- A car is "current" (the car on the user's screen), "default" (the app's starting car), "template:<id>" (one of the starting cars, one per layout: template:wishbone-rear-braced, template:trailing-rear-braced, template:wishbone-front-braced, template:trailing-front-braced, and template:wishbone-engine-inside, longer so the engine fits inside the frame), the id of a saved profile (list_profiles), or a profile object. changes edit it first: { path, value }, { path, by }, { op: "variable", axle, id, by } (an optimizer variable, e.g. lz = both lower pivots, track) or { op: "fitTieRod", axle }.
- Results give status (the worst check) and statusBy { front, rear, drivetrain }: judge a question by the part it is about. checks lists the failing (crit) and warning (warn) check ids, and the checks the run could not make (unchecked, each with why): a design isn't cleared until unchecked is empty, so run what it names (usually evaluate_car with metrics left out, which solves the frame).
- To show the user a design, propose_car saves it as a marked proposal with your reasoning and returns links that open it beside their car; give them the links.
- For a whole-car judgement, score cars against the team's objective (list_objectives; objective on evaluate, compare and sweep). If there is none, ask the user for the goals and weights rather than inventing them; save_objective stores what they give you.
- When you design on the user's screen while they watch, say so: show_on_screen working "<what you are doing>" puts a pulsing border and that note on their screen so they keep hands off; working false when you hand back. If show_on_screen answers tookOver, the user has taken the screen back: stop and ask them.
- show_on_screen points the user at what you mean (a page, a section, your proposal shown beside their car, a scenario playing); focus pulses the one chart or Compare row you are talking about, so when you say "the front wheel travel in the drop", show it (focus sim-wheel-travel, scenario drop). load_car asks them to load a design, which only their click does; check_request says what they chose. Only when the user has asked you to load cars for them, load_car force loads it at once: their screen says what was loaded and offers Undo load.
- A car you put on the user's screen is saved: propose_car, then show_on_screen show with its id. Then say in the chat that you saved it, its name, and what it changes and costs (with numbers): the chat is where you explain, the screen only draws the car. Only save cars you show, not every one you evaluate.
- When the user wants to watch you work, optimize_car and optimize_axle with show draw the search's best car beside theirs as it goes; when it ends, a better car is saved as a proposal (propose's name and note, else label and note) and shown in its place. Tell them its name in the chat. They can stop a search from the navbar (check_job then says so); its best car so far is still saved and shown.
- optimize_car searches the whole car against an objective over the variables you choose (geometry on both axles and number settings), in the background; check_job reads its progress and result.
- optimize_axle runs the app's optimizer on one axle with the targets and variables you choose (describe_model part "optimizer" has its cost function and defaults); it can save its result as a proposal.
- size_gears finds gearboxes that meet speed, launch, grade, packaging and bending targets (the drivetrain page's Size gears search), each judged on the whole car including the landing shock check; its changes go straight into evaluate_car, compare_cars or propose_car.
- Compare solid, open and locked axles for grip in Roll and Corner and scrub in a turn.
- Evaluate before claiming anything. For a trade-off, sweep_setting one setting and read how each metric moves; compare_cars for a few alternatives side by side.
- Settings are coupled: moving a ball joint or pivot also changes bump steer, roll center and travel. Check the Checks rows (good / warn / crit) of every car you recommend.
- These are engineering models with stated assumptions (quasi-static cornering, pitch-plane drop, ideal CVT, Lewis bending); read them and their equations with describe_model part "assumptions", and say which result a recommendation rests on and how large the change is.
- Units: inches, pounds, degrees; drivetrain forces in N and gear sizes in mm. Axes: X forward, Y outboard (left corner), Z up, origin on the ground at the axle centerline.

How the settings behave:
${GUIDANCE.map((g) => `- ${g}`).join('\n')}`;

// Numbers to 6 significant figures: the models aren't more precise than that, and the rest costs tokens.
const round = (k, v) => (typeof v === 'number' && Number.isFinite(v) && !Number.isInteger(v) ? Number(v.toPrecision(6)) : v);
const json = (v) => ({ content: [{ type: 'text', text: JSON.stringify(v, round) }] });
const fail = (e) => { if (!e.expose) console.error(e); return { isError: true, content: [{ type: 'text', text: e.expose ? e.message : 'Server error.' }] }; };
const run = (f) => { try { return json(f()); } catch (e) { return fail(e); } };
const runAsync = async (f) => { try { return json(await f()); } catch (e) { return fail(e); } };

const car = z.union([z.string(), z.record(z.string(), z.any())]).optional()
  .describe('"current" (the car on the user\'s screen), "default" (the app\'s starting car), "template:<id>" (a starting car per layout), a saved profile id, or a profile object { vehicle, designs, drive, frame, seat? } (seat: { seatX, seatZ, recline }, where the hips are in inches ahead of the rear axle and above the ground, and degrees from vertical; only for a car whose cockpit isn\'t where the default seat is, and the roll cage rules measure from it, so keep it when you copy a car). Default: "default".');
const change = z.object({
  path: z.string().optional().describe('A setting path from describe_model, e.g. vehicle.weight, designs.front.pts.ubj.z, drive.settings.g2'),
  value: z.any().optional().describe('The new value (a number, text, boolean, or [x, y, z] for a point)'),
  by: z.number().optional().describe('Added to the current number instead of value'),
  op: z.enum(['fitTieRod', 'variable', 'frameSplit', 'frameAdd', 'frameRemove', 'frameNode']).optional().describe('Instead of a path: fitTieRod moves the inner tie rod (front) or toe link (rear) end for the least bump steer, on the car as changed so far; variable moves one of the optimizer\'s variables (id) by `by`, e.g. lz = both lower pivots up, track = upright and wheel out (shock eyes follow, sag held). The frame\'s layout (no axle; both sides unless both is false): frameSplit splits tube `member` at `node`, frameAdd adds a tube from node `i` to node `j` (type primary | secondary), frameRemove removes tube `member`, frameNode adds a free node at `at` [x, y, z] (or moves node `id` there)'),
  axle: z.enum(['front', 'rear']).optional().describe('The axle an op works on (fitTieRod, variable)'),
  id: z.union([z.string(), z.number()]).optional().describe('For op variable: the variable (describe_model part "optimizer" lists them); for frameNode: the node to move, or the new node\'s id'),
  member: z.union([z.string(), z.number()]).optional().describe('For frameSplit and frameRemove: the tube\'s id (the profile\'s frame.members)'),
  node: z.union([z.string(), z.number()]).optional().describe('For frameSplit: the node to split the tube at (frame.nodes; a pickup node is at its hardpoint)'),
  i: z.union([z.string(), z.number()]).optional().describe('For frameAdd: one end\'s node'),
  j: z.union([z.string(), z.number()]).optional().describe('For frameAdd: the other end\'s node'),
  type: z.enum(['primary', 'secondary']).optional().describe('For frameAdd: the tube\'s size (default secondary)'),
  at: z.array(z.number()).length(3).optional().describe('For frameNode: where the node goes, [x, y, z] in car coordinates (x forward from the rear axle, y left, z up from the ground)'),
  both: z.boolean().optional().describe('For the frame ops: the same edit on the other side as well, at the twin node or tube (default true)'),
});
const changes = z.array(change).optional().describe('Edits made to the car, in order, before it is run: { path, value }, { path, by }, { op: "fitTieRod", axle } (after geometry changes) or a frame op ({ op: "frameSplit", member, node } and so on)');
const tests = z.record(z.string(), z.number()).optional().describe('Test inputs to change, e.g. { "H": 3 } for a 3 ft drop, on top of the user\'s own (as their page last sent them) or, with testBase "defaults" or no page open, the defaults. See describe_model tests.');
const testBase = z.enum(['mine', 'defaults']).optional().describe('What tests changes: the user\'s own test inputs (mine, the default when their page has sent them) or the app\'s defaults. The result\'s testsFrom says which.');
const metrics = z.array(z.string()).optional().describe('Metric ids to return (describe_model). Default: all.');
const READ = { readOnlyHint: true, openWorldHint: false };
const show = z.boolean().optional().describe('Draw the search on the user\'s open pages: while it runs the navbar says so (with Stop), and when it ends a result that moved something is saved as a proposal (propose\'s name and note, else label and note) and drawn beside their car (dashed and dotted, as Compare draws a car). Use it when they want to watch; then tell them in the chat what was saved.');
const label = z.string().min(1).max(48).optional().describe('What the screen calls it (with show), and the proposal\'s name without propose, e.g. "lighter rear, same drop"');
const showNote = z.string().max(2000).optional().describe('Why (with show): what the search is after, in a sentence; the proposal\'s note without propose');
const term = z.object({
  metric: z.string().describe('A numeric metric id (describe_model metrics)'),
  kind: z.enum(['goal', 'min', 'max', 'minimize']),
  goal: z.number().optional().describe('The target value, or the limit for min / max (not for minimize)'),
  tol: z.number().describe('The miss that costs 1 at low priority (cost = priority × (miss ÷ tol)²)'),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  hard: z.boolean().optional().describe('A limit: a car that misses it is reported as breaking it'),
});
const objectiveSpec = z.object({ terms: z.array(term).min(1), checks: z.enum(['pass']).optional().describe('pass: every design check that fails counts as a broken limit') });
const objective = z.union([z.string(), objectiveSpec]).optional()
  .describe('Score each car against an objective: the name of a team objective (list_objectives), or one inline { terms, checks? }. Lower scores are better; broken lists the limits missed.');

// One MCP server with the tools, on the profiles store (or a live one, server/live). origin: the app's address, for
// the links propose_car returns.
export function mcpServer(x, h = studyHandlers(x), origin = 'http://127.0.0.1:3000') {
  const live = asLive(x), store = live.store, size = sizingHandler(x, h);
  const server = new McpServer({ name: 'baja-design', version: '1.9.0' }, { instructions: INSTRUCTIONS });
  server.registerTool('describe_model', {
    title: 'Describe the model',
    description: 'Units, axes, sign conventions, every setting a change can name (path, unit, limits), the test inputs, every metric (id, unit, which way is better, what it means, where it is calculated), how the settings behave (guidance), the terms in plain words with their limits (glossary), and the models\' equations, assumptions and sources. Call this first.',
    inputSchema: { part: z.enum(['all', 'parameters', 'metrics', 'tests', 'guidance', 'assumptions', 'glossary', 'optimizer']).optional().describe('Only part of it. Default: all. assumptions: per model, its equations (LaTeX), what it assumes, what it leaves out and its sources. glossary: each term on the pages in plain words, why it matters on a dirt car, and its limits (the rules of thumb the checks use). optimizer: the search\'s cost function, presets, variables and targets (with each axle\'s defaults).') },
    annotations: READ,
  }, ({ part = 'all' }) => run(() => {
    const d = h.model();
    return part === 'all' ? d : { units: d.units, [part]: d[part] };
  }));
  server.registerTool('list_profiles', {
    title: 'List saved profiles',
    description: 'The team\'s saved car profiles: id, name, when saved, and for an agent\'s proposal by: "agent" and its note. Use an id as a car in the other tools.',
    inputSchema: {},
    annotations: READ,
  }, () => run(() => store.list().map((e) => ({ id: e.id, name: e.name, saved: new Date(e.at).toISOString(), version: e.version, ...(e.author ? { by: e.author } : {}), ...(e.note ? { note: e.note } : {}) }))));
  server.registerTool('get_profile', {
    title: 'Get a saved profile',
    description: 'One car in full: vehicle, front and rear designs (hardpoints, shock, alignment, tuning), drivetrain settings and engine curve, and its frame (tube types, nodes with their ids, tubes: what frame ops name). A saved profile, "current", "default" or "template:<id>".',
    inputSchema: { id: z.string().describe('A saved profile id, "current" (the car on the user\'s screen), "default" or "template:<id>"') },
    annotations: READ,
  }, ({ id }) => run(() => {
    if (id === 'current' || id === 'default' || id.startsWith('template:')) return h.profile(id);
    const e = store.get(id);
    if (!e) throw Object.assign(new Error(`No saved profile has the id "${id}".`), { expose: true });
    return e;
  }));
  server.registerTool('evaluate_car', {
    title: 'Evaluate a car',
    description: 'Runs one car (with optional changes) through the suspension geometry, the drop and cornering sims, the drivetrain runs, the frame (the frame solver: a few seconds for a new car; left out unless metrics is left out or names a frame row) and the design checks. Returns each metric\'s value (and pass / warn / fail state for checks), the car\'s worst check, and the hardpoints the changes moved.',
    inputSchema: { car, changes, tests, testBase, metrics, objective,
      history: z.enum(HISTORY_KINDS).optional().describe('Also return one scenario over time (about 60 samples): chassis g, wheel travel, tire load, camber and shock stroke used per wheel, the powertrain channels the test models (speed, distance, engine speed, CVT ratio, tire force and grip), and the test\'s extremes per axle against their thresholds (limits)'),
      limits: z.boolean().optional().describe('Also return every test\'s extremes (stroke used, wheel travel, tire load, camber per axle, min and max with the time and wheel; peak chassis g) against their thresholds (stroke used warns over 90 %, fails past 100 %; 0 lb tire load = the wheel lifts; each axle\'s full bump travel), and the worst of each axle with the test it happens in'),
      withProfile: z.boolean().optional().describe('Also return the changed profile (to compare or save it later)') },
    annotations: READ,
  }, (args) => runAsync(() => h.evaluate(args)));
  server.registerTool('compare_cars', {
    title: 'Compare cars',
    description: 'Up to 8 cars side by side under the same tests: per metric, each car\'s value, its difference from the baseline car, and which cars are best where more or less is clearly better. Each car\'s frame is judged too when metrics is left out or names a frame row.',
    inputSchema: {
      cars: z.array(z.object({ car, changes, name: z.string().optional() })).min(1).max(8),
      baseline: z.number().int().min(0).optional().describe('Index of the car differences are taken from. Default: 0.'),
      tests, testBase, metrics, objective,
    },
    annotations: READ,
  }, (args) => runAsync(() => h.compare(args)));
  server.registerTool('sweep_setting', {
    title: 'Sweep one setting',
    description: 'Moves one setting (or one test input, as tests.H) through up to 25 values, everything else held, and returns the chosen metrics at each: how a trade-off moves. Give values, or from, to and steps. by: true adds the values to the car\'s own setting.',
    inputSchema: {
      car, changes,
      path: z.string().optional().describe('The setting to move (describe_model parameters), or tests.<key> for a test input, e.g. tests.H for the drop height'),
      variable: z.object({ axle: z.enum(['front', 'rear']), id: z.string() }).optional().describe('Instead of path: one of the optimizer\'s variables, moved by each value (in, or °), e.g. { axle: "rear", id: "lz" } for both lower pivots'),
      values: z.array(z.union([z.number(), z.array(z.number()), z.string(), z.boolean()])).optional(),
      from: z.number().optional(), to: z.number().optional(), steps: z.number().int().min(2).max(25).optional(),
      by: z.boolean().optional().describe('Values are offsets from the car\'s own setting'),
      after: z.array(change).optional().describe('Changes made at every point after the swept one, e.g. [{ "op": "fitTieRod", "axle": "rear" }] to re-solve bump steer as a hardpoint moves'),
      tests, testBase, metrics, objective,
    },
    annotations: READ,
  }, (args) => run(() => h.sweep(args)));
  server.registerTool('list_objectives', {
    title: 'List team objectives',
    description: 'The team\'s saved objectives: what a whole car should do, as weighted terms over the metrics (the optimizer\'s cost formula). Use a name as objective in evaluate_car, compare_cars or sweep_setting. If there are none, the team hasn\'t defined one: don\'t invent weights, ask the user.',
    inputSchema: {},
    annotations: READ,
  }, () => run(() => (store.objectives ? store.objectives() : [])));
  server.registerTool('save_objective', {
    title: 'Save a team objective',
    description: 'Saves (or replaces) a team objective under a name, for everyone to score cars against, on the Compare panel too. Only save the terms, goals, tolerances and priorities the user gave you or agreed to; never invent the team\'s weights.',
    inputSchema: { name: z.string().min(1).max(60), objective: objectiveSpec, note: z.string().max(2000).optional().describe('What it is for and who set it') },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, ({ name, objective: o, note }) => run(() => {
    let read;
    try { read = readObjective(o); } catch (e) { throw Object.assign(new Error(`The objective is not valid: ${e.message}`), { expose: true }); }
    return store.putObjective(name.trim(), read, note || '');
  }));
  // a saved proposal as agents get it: with links that open the app showing it
  const linked = (saved) => (saved ? {
    id: saved.id, name: saved.name,
    links: { show: `${origin}/?show=${saved.id}#suspension`, compare: `${origin}/?compare=current,${saved.id}&show=${saved.id}#compare` },
  } : saved);
  const propose = (name, note, profile) => linked(live.propose(name, note, profile));
  // a job as agents get it: its proposal with links
  const jobOut = (j) => (j && j.proposal ? { ...j, proposal: linked(j.proposal) } : j);
  server.registerTool('optimize_axle', {
    title: 'Optimize one axle',
    description: 'Runs the app\'s hardpoint optimizer (the Optimize tab\'s own search and cost function) on one axle of a car: it moves the variables you allow to meet the targets you set, honouring hard limits, then places the tie rod / toe link for bump steer. Starts from the user\'s own Optimize tab settings when their page has shared them (settingsFrom says which), else the tab\'s defaults (preset "basic", that axle\'s default targets); see describe_model part "optimizer" for presets, variables, targets and the cost. Returns each target before and after (met or not), hard limits still broken, the hardpoints moved (flagged when a variable hit its range limit), and the changed car\'s checks. A result with broken limits or variables at their range limits is a compromise: say so. propose saves the result as a proposal.',
    inputSchema: {
      car, changes,
      axle: z.enum(['front', 'rear']),
      settings: z.enum(['mine', 'defaults']).optional().describe('Start from the user\'s own Optimize tab settings (mine, the default when the page has shared them) or the tab\'s defaults'),
      preset: z.string().optional().describe('A preset id: basic (arm heights and width), angles, bj (ball joints too), shock (shock mounts)'),
      variables: z.array(z.object({ id: z.string(), range: z.number().optional() })).optional().describe('Exactly these variables move (overrides the preset); range is ± in the variable\'s unit'),
      pairs: z.object({ upper: z.boolean().optional(), lower: z.boolean().optional() }).optional().describe('Whether each arm\'s two pivots move together (off lets the pivot axis tilt)'),
      targets: z.array(z.object({ id: z.string(), on: z.boolean().optional(), kind: z.enum(['goal', 'min', 'max', 'minimize']).optional(),
        goal: z.number().optional(), tol: z.number().optional(), priority: z.enum(['low', 'medium', 'high']).optional(), hard: z.boolean().optional() }))
        .optional().describe('Target changes merged onto the axle\'s defaults; a target named here counts unless on: false'),
      tests, testBase, metrics,
      propose: z.object({ name: z.string().min(1).max(48), note: z.string().min(1).max(2000) }).optional().describe('Also save the result as a proposal (see propose_car)'),
      withProfile: z.boolean().optional().describe('Also return the changed car (to compare, sweep or propose it later)'),
      show, label, note: showNote,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, ({ propose: prop, ...args }) => runAsync(async () => {
    // shown: the handler saves the result itself (with propose's name and note) and shows it
    const r = await h.optimize(args.show ? { ...args, propose: prop } : args);
    const { _profile: profile, ...rest } = r;
    if (args.show) return { ...rest, proposal: linked(rest.proposal), ...(rest.proposal ? {} : { why: 'Nothing better was found, so nothing was saved.' }) };
    const proposal = prop && rest.moved.length ? propose(prop.name, prop.note, profile) : null;
    return { ...rest, ...(proposal ? { proposal } : {}),
      ...(prop && !rest.moved.length ? { proposal: null, why: 'Nothing better was found, so nothing was saved.' } : {}) };
  }));
  // a job's proposal, saved when it finishes with a better car
  const proposeWhenDone = (prop) => (prop ? (j) => (j.result && j.result.improved && j.status !== 'failed'
    ? { proposal: propose(prop.name, prop.note, j.result.profile) }
    : { proposal: null, why: 'Nothing better was found, so nothing was saved.' }) : undefined);
  const waitFor = z.number().min(0).max(50).optional();
  server.registerTool('optimize_car', {
    title: 'Optimize the whole car',
    description: 'Searches the whole car against an objective (a team objective, or inline terms the user gave you) over the variables you choose: optimizer variables on either axle ({ axle, id, range? }: arm pivots and tilts, ball joints, shock eyes, track) and number settings ({ path, range } or { path, min, max }: progression, damping, tires, weight, gear teeth, ...). Every candidate is the whole car through the pages\' own models; by default a failing design check counts as a broken hard limit. The tie rod / toe link is placed for bump steer as geometry moves and fitted at the end. Runs in the background for up to seconds (default 120): returns the job, after waiting up to wait seconds (default 20) for it to finish; check_job reads it later, cancel_job stops it and keeps the best car so far. The result gives the score and each term before and after, broken limits, each variable\'s move (atRangeLimit when it hit its range), and changes that reproduce the car (pass them to evaluate_car, compare_cars or propose_car). Few variables search best (each car costs ~30 ms, or ~0.2 s if the objective needs event times or link loads); seed each axle\'s geometry with optimize_axle first and use this for what couples them. propose saves a better result as a proposal when it finishes.',
    inputSchema: {
      car, changes, tests, testBase,
      objective: z.union([z.string(), objectiveSpec]).describe('A team objective\'s name (list_objectives) or { terms, checks? }. Only the user\'s goals and weights: if there is none, ask them.'),
      variables: z.array(z.object({
        axle: z.enum(['front', 'rear']).optional(), id: z.string().optional().describe('An optimizer variable (describe_model part "optimizer")'),
        path: z.string().optional().describe('Or a number setting (describe_model parameters); a point\'s coordinate as .x, .y or .z'),
        range: z.number().optional().describe('± from the car\'s own value (an optimizer variable defaults to its own range)'),
        min: z.number().optional(), max: z.number().optional(),
      })).min(1).max(10),
      checks: z.enum(['pass', 'ignore']).optional().describe('pass (default): a failing design check is a broken hard limit'),
      seconds: z.number().min(5).max(900).optional().describe('Time budget, s (default 120)'),
      wait: waitFor.describe('Seconds to wait for the result before returning the job as it stands (default 20, at most 50)'),
      propose: z.object({ name: z.string().min(1).max(48), note: z.string().min(1).max(2000) }).optional().describe('Save a better result as a proposal when it finishes (see propose_car)'),
      withProfile: z.boolean().optional().describe('Also return the result\'s car (a profile)'),
      show: show.describe('Draw the search on the user\'s open pages as it runs: its best car so far beside theirs (dashed and dotted, as Compare draws a car, updated about once a second as it improves), and in the navbar its score with Stop. When it ends (or they stop it) a better car is saved as a proposal (propose\'s name and note, else label and note) and shown in its place. Use it when they want to watch; with a short wait, keep checking the job, tell them how it is going, and what was saved.'),
      label, note: showNote,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, ({ wait, propose: prop, withProfile, ...args }) => runAsync(async () => {
    const j = h.optimizeCar(args.show ? { ...args, propose: prop } : args, args.show ? undefined : proposeWhenDone(prop));
    await live.jobs.wait(j.id, (wait ?? 20) * 1000);
    return { ...jobOut(h.job(j.id, { withProfile })), ...(j.shown !== undefined ? { shown: j.shown } : {}) };
  }));
  server.registerTool('check_job', {
    title: 'Check a background job',
    description: 'A job from optimize_car: its status (queued, running, done, failed, cancelled), progress (cars tried, seconds, best score so far) and, once finished, its result (and proposal, if one was asked for). Without id, lists recent jobs.',
    inputSchema: { id: z.string().optional(), wait: waitFor.describe('Seconds to wait for it to finish first (at most 50)'), withProfile: z.boolean().optional() },
    annotations: READ,
  }, ({ id, wait, withProfile }) => runAsync(async () => {
    if (!id) return h.jobs();
    if (wait) await live.jobs.wait(id, wait * 1000);
    return jobOut(h.job(id, { withProfile }));
  }));
  server.registerTool('cancel_job', {
    title: 'Cancel a background job',
    description: 'Stops an optimize_car job: one waiting never starts; a running one stops at its next step and its best car so far becomes the result (status cancelled). check_job then reads it.',
    inputSchema: { id: z.string() },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, ({ id }) => runAsync(async () => { h.cancelJob(id); return h.job((await live.jobs.wait(id, 5000)).id); }));
  const lim = (k, what) => z.number().min(SIZING_LIMITS[k][0]).max(SIZING_LIMITS[k][1]).optional().describe(`${what} (${SIZING_LIMITS[k][0]} to ${SIZING_LIMITS[k][1]})`);
  server.registerTool('size_gears', {
    title: 'Size gears',
    description: 'Runs the drivetrain page\'s Size gears search on a car: gearboxes (one or two stages, integer teeth, standard modules, 1 mm face widths) that reach the top speed, launch force and starting grade asked for, fit the packaging limits and hold the bending margin, smallest first (at most 12). Each candidate is then judged on the whole car, including the landing shock check, which the search itself doesn\'t consider: its status, statusBy and metrics (default: gear margins, sizes, mass, reduction and the event times). Each candidate\'s changes are drive.settings edits: pass them to evaluate_car, compare_cars or propose_car. minLanding keeps only candidates whose landing shock margin is at least that. Gear mass and inertia are not added to the car, so a heavier gearbox\'s effect on the landing and on performance is not included.',
    inputSchema: {
      car, changes, tests, testBase,
      target: z.object({
        speed: lim('speed', 'Minimum top speed, mph'), launch: lim('launch', 'Minimum launch force, N'), grade: lim('grade', 'Starting grade, %'),
        maxDiameter: lim('maxDiameter', 'Largest gear outside diameter, mm'), maxCenter: lim('maxCenter', 'Largest center distance per stage, mm'),
        maxSpan: lim('maxSpan', 'Largest shaft span, mm'), maxFace: lim('maxFace', 'Widest face, mm'), margin: lim('margin', 'Least bending margin, ×'),
        architecture: z.enum(['both', '1', '2']).optional().describe('Stages searched: both, 1 (single reduction) or 2 (double)'),
      }).optional().describe('Search targets; the rest are the page\'s defaults (speed 30 mph, launch 900 N, grade 20 %, 250 mm gears, 180 mm centers, 350 mm span, 50 mm face, margin 1.5×, both architectures). The result gives the full target used.'),
      minLanding: z.number().optional().describe('Keep only candidates whose landing shock margin (metric landing, ×) is at least this'),
      metrics,
    },
    annotations: READ,
  }, (args) => run(() => size(args)));
  server.registerTool('show_on_screen', {
    title: 'Show something on the user\'s screen',
    description: 'Changes what the user\'s open pages show, at once: open a page or section, show a saved car dashed and dotted beside theirs (show; null stops), set the Compare panel\'s cars, baseline and objective, or pick and play a simulation scenario. It never changes their car or any saved data. Returns how many open pages got it; 0 means the app isn\'t open. Use it to point the user at what you\'re talking about.',
    inputSchema: {
      page: z.enum(PAGES).optional().describe('The page to open; compare opens the Compare panel (a drawer) over the page the user is on; resources is How to, Terms and the model reference (assumptions, its old name, opens it too)'),
      section: z.string().optional().describe('A section anchor: sec-travel, sec-ride, sec-geo (suspension); drive-gears, drive-case, drive-performance, drive-shafts, drive-tradeoffs (drivetrain); sec-vehicle, sec-sims, drive-sims, sec-loads, sim-landing (simulation)'),
      show: z.string().nullable().optional().describe('A saved profile id to draw beside the user\'s car on the pages, or null to stop'),
      compare: z.array(z.string()).optional().describe('The car compared with the car on screen, as ["current", id]: the Compare panel and every chart show it (same as show)'),
      baseline: z.string().optional().describe('No longer used: differences are always from the car on screen'),
      objective: z.string().nullable().optional().describe('The team objective the Compare panel scores against, or null'),
      scenario: z.string().optional().describe('A vehicle scenario: static, heave, roll, drop, corner, brake, accel or hill. Opens Simulation.'),
      play: z.boolean().optional().describe('Play the scenario'),
      working: z.union([z.string().min(1).max(80), z.literal(false)]).optional().describe('Tell the user you are designing on their screen, so they keep hands off: a short note of what you are doing (e.g. "narrowing the track, then winning back travel"), shown with a pulsing border until you send false, or 90 s after your last call. Send it when you start a piece of work they will watch, update the note as you go, and false when you hand back. If they take over, the next show_on_screen says tookOver: stop and ask them.'),
      focus: z.string().optional().describe(`Point at one thing: its page opens, it scrolls into view and a gold outline pulses round it for a couple of seconds. A chart: ${FOCUS.map((f) => `${f.id} (${f.label})`).join('; ')}. Or a metric id from describe_model: its row in the Compare drawer, which opens. With a scenario, the Simulation charts show that test.`),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, ({ working, ...v }) => run(() => {
    // the user took the screen back since the agent last said it was working: it hears that first
    const took = live.tookOver();
    const told = took ? { tookOver: { at: new Date(took.at).toISOString(), while: took.note, next: 'The user took over the screen: stop and ask them how to go on before you show or change anything else.' } } : {};
    const work = working !== undefined ? { working: live.setWork(working) } : {};
    if (!Object.values(v).some((x) => x !== undefined)) {
      if (working === undefined) readView(v, store); // nothing asked for: says so
      return { pages: live.pages(), ...work, ...told };
    }
    const view = readView(v, store);
    const pages = live.show(view);
    return { pages, view, ...work, ...told, ...(pages ? {} : { note: 'No page is open, so nothing changed. Ask the user to open the app.' }) };
  }));
  server.registerTool('load_car', {
    title: 'Ask the user to load a car',
    description: 'Asks the user to load a saved car (usually your proposal) in place of the one on their screen. Their open pages show a banner with the name, your note and exactly what would change; nothing changes unless they click Load, and they can put the previous setup back. Returns the request id and the change summary; check_request tells you what they decided. With force (only when the user has asked you to load cars for them), every open page loads it at once and shows what was loaded, with Undo load; the answer says whether a page has loaded it. Save the design first with propose_car.',
    inputSchema: {
      id: z.string().describe('The saved profile to load'),
      note: z.string().max(2000).optional().describe('Why, for the banner (defaults to the profile\'s note)'),
      force: z.boolean().optional().describe('Load it at once, without the user\'s click: only when the user has asked you to load cars for them'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, ({ id, note, force }) => runAsync(async () => {
    const r = loadRequest(live, id, note, force);
    if (!force) return { requestId: r.id, status: r.status, pages: live.pages(), summary: r.summary, next: 'Tell the user to look at their screen; call check_request to see whether they loaded it.' };
    const done = await live.awaitRequest(r.id, 5000);
    return { requestId: r.id, status: done.status, forced: true, pages: live.pages(), summary: r.summary,
      next: done.status === 'loaded' ? 'Loaded on their screen, which says so (with Undo load). Tell the user in the chat what you loaded and what it changes.' : 'No page has loaded it yet; check_request says when one has.' };
  }));
  server.registerTool('check_request', {
    title: 'Check a load request',
    description: 'Whether the user loaded or dismissed a load_car request (pending until they answer).',
    inputSchema: { id: z.string() },
    annotations: READ,
  }, ({ id }) => run(() => {
    const r = live.request(id);
    if (!r) throw Object.assign(new Error('No such request (requests last until the server restarts).'), { expose: true, status: 404 });
    return { id: r.id, name: r.name, status: r.status, at: new Date(r.at).toISOString(), ...(r.decidedAt ? { decided: new Date(r.decidedAt).toISOString() } : {}) };
  }));
  server.registerTool('propose_car', {
    title: 'Propose a car',
    description: 'Saves a car (with optional changes) as a new team profile named "Proposal: <name>", marked as an agent\'s proposal with your note, so the user can see it beside their own car: it appears in the Profiles menu and the Compare panel at once. Returns its id, its checks, the hardpoints the changes moved, and links that open the app with it shown on the pages or compared with the car on screen. This is how a car goes on the user\'s screen: save it, show it (show_on_screen show), and say in the chat what you saved. Evaluate it first.',
    inputSchema: {
      name: z.string().min(1).max(48).describe('A short name for the design, e.g. "rear arm up 1 in"'),
      note: z.string().min(1).max(2000).describe('Why: what it changes, what it gains and costs (with numbers), and which results it rests on'),
      car, changes,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, ({ name, note, car: ref, changes: ch }) => runAsync(async () => {
    const e = await h.evaluate({ car: ref, changes: ch, withProfile: true, metrics: [] });
    return {
      ...propose(name, note, e.profile), status: e.status, ...(e.moved ? { moved: e.moved } : {}),
      next: 'Give the user the links: show draws it dashed and dotted on the suspension and drivetrain pages beside their car; compare opens the Compare panel with both.',
    };
  }));
  return server;
}

// A browser request from a page that isn't this app is refused (curl and agents send no Origin).
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
const localOrigin = (req, res, next) => {
  const o = req.headers.origin;
  if (o) { let host = null; try { host = new URL(o).hostname; } catch { /* not a URL */ } if (!LOCAL.has(host)) return res.status(403).json({ error: 'Origin not allowed.' }); }
  next();
};

export function mcpRouter(x) {
  const live = asLive(x), h = studyHandlers(live);
  const r = express.Router();
  r.use(localhostHostValidation(), localOrigin, express.json({ limit: '1mb' }));
  r.post('/', async (req, res) => {
    live.touchAgent(); // an agent at work: its note on the screen stays up
    const server = mcpServer(live, h, `${req.protocol}://${req.headers.host}`);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  // stateless: no server-to-client stream and no sessions to end
  r.all('/', (req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null }));
  return r;
}
