// A car's frame as part of the car: editing its layout (lib/frame splitTube, addTube, removeTube, placeNode; both
// sides at once), the same edits as agents' changes (lib/evaluate frame ops), and its numbers in Compare and studies
// (lib/frameCar frameMetrics, lib/compare's Frame rows and checks, server/study). The last tests need the frame solver
// (docker compose up -d frame) and are skipped without it unless FRAME_REQUIRED.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { SIM_DEF } from '../src/lib/constants.js';
import { buildCar, COMPARE_GROUPS, overallState, profileMetrics, statusBy } from '../src/lib/compare.js';
import { DRIVE_SIM_DEF } from '../src/lib/driveSims.js';
import { DRIVER_DEFAULTS, seatReference } from '../src/lib/driver.js';
import { applyChanges, defaultProfile } from '../src/lib/evaluate.js';
import { FRAME_DEF, addTube, mirrorNode, mirrorTube, placeFrame, placeNode, readFrame, removeTube, splitTube } from '../src/lib/frame.js';
import { frameMetrics, frameRequest } from '../src/lib/frameCar.js';
import { analyzeFrame, frameHealth, frameUrl } from '../server/frame.js';
import { templateById } from '../src/lib/templates.js';
import { studyHandlers } from '../server/study.js';
import { openProfiles } from '../server/db.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);
const TESTS = { ...SIM_DEF, ...DRIVE_SIM_DEF };
const SEAT = seatReference(DRIVER_DEFAULTS);
const base = defaultProfile();
const car = buildCar(base, TESTS);
const lengthOf = (frame, id) => { const p = placeFrame(frame, car.geo, car.veh.wb); return p.members.find((m) => m.id === id).length; };
const tube = (frame, a, b) => frame.members.find((m) => (m.i === a && m.j === b) || (m.i === b && m.j === a));
// the rear roll hoop's tube on the left from S to the shoulder belt bar, and a point on it
const RRH = tube(FRAME_DEF, 'SL', 'beltL');
const nodeAt = (id) => FRAME_DEF.nodes.find((n) => n.id === id);
const MID = ['x', 'y', 'z'].map((k) => (nodeAt('SL')[k] + nodeAt('beltL')[k]) / 2);

test('twins: a pickup\'s is the same point on the other side, a free node\'s the one at y mirrored, a tube\'s joins the twins', () => {
  assert.equal(mirrorNode(FRAME_DEF, 'rear-lcaF-L'), 'rear-lcaF-R');
  assert.equal(mirrorNode(FRAME_DEF, 'AL'), 'AR');
  assert.equal(mirrorNode(FRAME_DEF, 'nowhere'), null);
  assert.equal(mirrorTube(FRAME_DEF, RRH.id), tube(FRAME_DEF, 'SR', 'beltR').id);
  // a tube across the car is its own twin
  assert.equal(mirrorTube(FRAME_DEF, tube(FRAME_DEF, 'AL', 'AR').id), tube(FRAME_DEF, 'AL', 'AR').id);
});

test('a node added on both sides, and a tube split at it: two tubes the length of one, on each side', () => {
  const f1 = placeNode(FRAME_DEF, MID);
  assert.deepEqual(f1.nodes.slice(-2).map((n) => [n.id, n.y]), [['n1L', MID[1]], ['n1R', -MID[1]]]);
  const f2 = splitTube(f1, RRH.id, 'n1L');
  assert.equal(f2.members.length, FRAME_DEF.members.length + 2);
  for (const [a, b] of [['SL', 'beltL'], ['SR', 'beltR']]) {
    const s = a.at(-1), mid = `n1${s}`;
    assert.equal(tube(f2, a, b), undefined, `${a}-${b} is split`);
    const one = tube(f2, a, mid), two = tube(f2, mid, b);
    assert.ok(one && two, `${a}-${mid}-${b}`);
    // both pieces keep the tube's size, group and rules member
    for (const t of [one, two]) assert.deepEqual([t.type, t.group, t.role], [RRH.type, RRH.group, RRH.role]);
    near(lengthOf(f2, one.id) + lengthOf(f2, two.id), lengthOf(FRAME_DEF, RRH.id), 1e-9, 'the two pieces add up to the tube');
  }
  assert.equal(new Set(f2.members.map((m) => m.id)).size, f2.members.length, 'ids stay unique');
  // one side only
  assert.equal(splitTube(f1, RRH.id, 'n1L', { both: false }).members.length, FRAME_DEF.members.length + 1);
});

test('adding and removing tubes on both sides; a free node left joined to nothing goes, a pickup stays', () => {
  const f1 = addTube(FRAME_DEF, 'AL', 'rear-ucaF-L', { type: 'primary' });
  const added = f1.members.slice(-2);
  assert.deepEqual(added.map((m) => [m.i, m.j, m.type]), [['AL', 'rear-ucaF-L', 'primary'], ['AR', 'rear-ucaF-R', 'primary']]);
  assert.throws(() => addTube(f1, 'AL', 'rear-ucaF-L'), /already joined/);
  assert.throws(() => addTube(FRAME_DEF, 'AL', 'AL'), /two different nodes/);
  assert.throws(() => addTube(FRAME_DEF, 'AL', 'front-shkU-L'), /bracket/);
  const f2 = removeTube(f1, added[0].id);
  assert.deepEqual(f2, FRAME_DEF, 'removing the added tube (and its twin) gives the frame back');
  // a new node joined by one tube, then the tube removed: the node goes with it
  const f3 = addTube(placeNode(FRAME_DEF, [0, 20, 30]), 'n1L', 'BL');
  assert.deepEqual(removeTube(f3, f3.members.at(-1).id), FRAME_DEF);
  // a pickup left joined to nothing stays (its loads are then off the frame, which the frame's numbers say)
  const lone = FRAME_DEF.members.filter((m) => m.i === 'rear-shkU-L' || m.j === 'rear-shkU-L');
  const f4 = lone.reduce((f, m) => removeTube(f, m.id), FRAME_DEF);
  assert.ok(f4.nodes.some((n) => n.id === 'rear-shkU-L'));
});

test('editing refuses what it can\'t do, saying why', () => {
  assert.throws(() => splitTube(FRAME_DEF, 'nope', 'AL'), /no tube nope/);
  assert.throws(() => splitTube(FRAME_DEF, RRH.id, 'SL'), /already an end/);
  // a tube across the car can't be split at a node off the centerline on both sides
  assert.throws(() => splitTube(placeNode(FRAME_DEF, [13, 5, 9.5]), tube(FRAME_DEF, 'AL', 'AR').id, 'n1L'), /crosses the car/);
  assert.throws(() => placeNode(FRAME_DEF, [1, 2]), /\[x, y, z\]/);
  assert.throws(() => placeNode(FRAME_DEF, [0, 0, 0], { id: 'rear-lcaF-L' }), /follows a suspension hardpoint/);
  // a free node with no twin can be edited one side at a time
  const f = placeNode(FRAME_DEF, [0, 20, 30], { both: false });
  assert.throws(() => addTube(f, 'n1', 'BL'), /no twin/);
  assert.equal(addTube(f, 'n1', 'BL', { both: false }).members.length, FRAME_DEF.members.length + 1);
  // moving a free node moves its twin to the mirror point
  const moved = placeNode(FRAME_DEF, [1, 13, 53], { id: 'BL' });
  assert.deepEqual(['BL', 'BR'].map((id) => { const n = moved.nodes.find((x) => x.id === id); return [n.x, n.y, n.z]; }), [[1, 13, 53], [1, -13, 53]]);
  assert.deepEqual(readFrame(moved), moved);
});

test('agents\' frame ops are the same edits, named in changes; a refused one names the op', () => {
  const p = applyChanges(base, [{ op: 'frameNode', at: MID }, { op: 'frameSplit', member: RRH.id, node: 'n1L' }, { op: 'frameAdd', i: 'n1L', j: 'rear-ucaF-L', type: 'primary' }]);
  assert.deepEqual(p.frame, addTube(splitTube(placeNode(FRAME_DEF, MID), RRH.id, 'n1L'), 'n1L', 'rear-ucaF-L', { type: 'primary' }));
  assert.deepEqual(applyChanges(p, [{ op: 'frameRemove', member: p.frame.members.at(-1).id, both: false }]).frame.members.length, p.frame.members.length - 1);
  assert.throws(() => applyChanges(base, [{ op: 'frameSplit', member: 'nope', node: 'AL' }]), /frameSplit: the frame has no tube nope/);
  assert.throws(() => applyChanges(base, [{ op: 'frameRemove', member: RRH.id, both: 'yes' }]), /both is true or false/);
  assert.throws(() => applyChanges(base, [{ op: 'frameBend' }]), /frameSplit, frameAdd, frameRemove, frameNode/);
  // tube sizes by path
  assert.equal(applyChanges(base, [{ path: 'frame.types.primary.wall', value: 0.083 }]).frame.types.primary.wall, 0.083);
});

test('without the solver\'s answer a car\'s frame still gives its weight, tube count and rules; the status counts the frame once judged', () => {
  const f = frameMetrics(base.frame, car, TESTS, { error: 'The frame solver isn\'t running.', offline: true }, SEAT);
  assert.equal(f.solved, false);
  assert.equal(f.offline, true);
  near(f.weight, placeFrame(base.frame, car.geo, car.veh.wb).weight, 1e-12, 'tube weight');
  assert.equal(f.tubes, base.frame.members.length);
  assert.deepEqual([f.rules.failing, f.rules.state], [0, 'good']);
  assert.deepEqual([f.stiffness, f.margin, f.check], [null, null, [null, null]]);
  const m = profileMetrics(base, TESTS);
  assert.equal(m.frame, undefined);
  assert.equal(statusBy(m).frame, undefined, 'not judged: no frame status');
  const rows = COMPARE_GROUPS.flatMap((g) => g.rows).filter((r) => r.frame);
  for (const r of rows) assert.ok(r.get ? r.get(m) === null : r.check(m)[0] === null, `${r.id} is empty before the frame is judged`);
  // a frame that can't be put on the car (a trailing-arm rear has no A-arm pivots for its pickups) says why, and
  // counts for nothing
  const trailing = { ...m, frame: frameMetrics(base.frame, { ...car, geo: { ...car.geo, rear: { ...car.geo.rear, pts: {} } } }, TESTS, null, SEAT) };
  assert.match(trailing.frame.error, /suspension doesn't have/);
  assert.equal(statusBy(trailing).frame, 'good');
  assert.equal(overallState(trailing), overallState(m));
  // a broken rule fails the car
  const judged = { ...m, frame: { ...f, check: [1.2, 'warn'], rules: { ...f.rules, failing: 1, state: 'crit' } } };
  assert.equal(statusBy(judged).frame, 'crit');
  assert.equal(overallState(judged), 'crit');
});

const health = await frameHealth().catch((e) => e);
const up = !(health instanceof Error);
if (!up && process.env.FRAME_REQUIRED) throw new Error(`FRAME_REQUIRED is set but the frame solver at ${frameUrl()} isn't answering: ${health.message}`);

describe('a car\'s frame judged by the solver', { skip: !up && `the frame solver isn't running at ${frameUrl()} (docker compose up -d frame)` }, () => {
  test('the default car: stiffness, least margin and where, with the tests\' free points', async () => {
    const f = frameMetrics(base.frame, car, TESTS, await analyzeFrame(frameRequest(base.frame, car)), SEAT);
    assert.equal(f.solved, true, f.error);
    assert.ok(f.stiffness > 0, 'torsional stiffness');
    assert.ok(f.margin > 0 && Number.isFinite(f.margin), 'least margin');
    assert.match(f.where, /^.+ m\d+, (static|heave|bump|roll|drop|corner|brake|accel|acceleration|hill)/i);
    assert.deepEqual(f.free, ['front|tri', 'rear|tri'], 'the tie rods and toe links aren\'t on the default frame');
    assert.equal(f.check[0], f.margin);
  });

  test('evaluate and compare judge each car\'s frame, and the frame\'s edits change its numbers', async () => {
    const h = studyHandlers(openProfiles(':memory:'));
    const changes = [{ op: 'frameNode', at: MID }, { op: 'frameSplit', member: RRH.id, node: 'n1L' }, { op: 'frameAdd', i: 'n1L', j: 'rear-ucaF-L', type: 'primary' }];
    const out = await h.compare({ cars: [{ car: 'default' }, { car: 'default', changes }], testBase: 'defaults' });
    const row = (id) => out.rows.find((r) => r.id === id);
    assert.equal(row('frametubes').values[1], row('frametubes').values[0] + 4, 'two tubes from the split, two added');
    assert.ok(row('frameweight').values[1] > row('frameweight').values[0]);
    assert.notEqual(row('framestiff').values[1], row('framestiff').values[0]);
    assert.ok(out.cars.every((c) => c.statusBy.frame), 'each car\'s status counts its frame');
    // metrics that need no frame leave it out: no solver call, no frame status
    const quick = await h.evaluate({ car: 'default', testBase: 'defaults', metrics: ['travel-front'] });
    assert.equal(quick.statusBy.frame, undefined);
    const one = await h.evaluate({ car: 'default', testBase: 'defaults', metrics: ['framemargin', 'rulescheck'] });
    assert.ok(one.metrics[0].value > 0);
    assert.deepEqual([one.metrics[1].value, one.metrics[1].state], [0, 'good']);
  });

  test('evaluate and compare judge each car\'s roll cage rules, driver clearances included, from its own seat', async () => {
    const h = studyHandlers(openProfiles(':memory:')), inside = templateById('wishbone-engine-inside').profile;
    const { seat, ...seatless } = inside;
    assert.equal(seat.seatX, 26);
    // 3 in forward, the tall driver's shoes leave the default cage (test/frame-rules.test.js); the longer car needs its seat
    const cars = [['default', 'good'], [{ ...base, seat: { seatX: 23, seatZ: 16, recline: 18 } }, 'crit'], ['template:wishbone-engine-inside', 'good'], [inside, 'good'], [seatless, 'crit']];
    const out = await h.compare({ cars: cars.map(([one]) => ({ car: one })), testBase: 'defaults', metrics: ['rulescheck'] });
    assert.deepEqual(out.rows[0].states, cars.map(([, state]) => state));
    for (const [one, state] of cars) assert.equal((await h.evaluate({ car: one, testBase: 'defaults', metrics: ['rulescheck'] })).metrics[0].state, state);
  });
});
