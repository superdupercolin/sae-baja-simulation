// The frame solver (frame/: OpenSees in its own container) and the tube calculations around it (src/engine/frame.js),
// each against an answer worked out by hand: beam formulas (cantilever, fixed-fixed beam, a bent cantilever in bending
// and torsion), statics (reactions, symmetry), superposition, and frames the solver must refuse.
//
// The solver tests need the service: docker compose up -d frame (or FRAME_URL pointing at one). Without it they are
// skipped, unless FRAME_REQUIRED is set (scripts/verify.mjs and CI set it when they start the container).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import Frame from '../src/engine/frame.js';
import { frameHealth, frameUrl, solveFrame } from '../server/frame.js';

const near = (actual, expected, what, rel = 1e-9) => assert.ok(Math.abs(actual - expected) <= rel * Math.max(1e-12, Math.abs(expected)), `${what}: ${actual} is not within ${rel} (relative) of ${expected}`);
const zero = (actual, scale, what) => assert.ok(Math.abs(actual) <= 1e-9 * scale, `${what}: ${actual} should be 0 (scale ${scale})`);

// a 1.25 in x 0.065 in steel tube; E and G only need to be plausible here
const STEEL = { E: 29.7e6, G: 11.6e6 };
const T = Frame.tube(1.25, 0.065);
const SEC = Frame.section(T, STEEL);

test('tube section properties', () => {
  const D = 1.25, d = 1.25 - 0.13;
  near(T.A, Math.PI * (D * D - d * d) / 4, 'area');
  near(T.I, T.A * (D * D + d * d) / 16, 'I (as A (D^2 + d^2) / 16)');   // the same quantity by another formula
  near(T.J, 2 * T.I, 'J');
  near(T.c, D / 2, 'outer radius');
  assert.throws(() => Frame.tube(1, 0.6), /wall/);
  assert.throws(() => Frame.tube(0, 0.1), /wall/);
});

test('member forces and stress from local end forces', () => {
  // tension 1000 lb, torque 200 lb*in, end moments (300, 400) at i (500) and (0, 100) at j, shear (30, 40)
  const f = [-1000, -30, -40, -200, 300, 400, 1000, 30, 40, 200, 0, 100];
  const s = Frame.stress(f, T);
  near(s.axial, 1000, 'axial');
  near(s.torque, 200, 'torque');
  near(s.moment, 500, 'larger end moment');
  near(s.shear, 50, 'shear');
  const sigma = 1000 / T.A + 500 * T.c / T.I, tau = 200 * T.c / T.J;
  near(s.sigma, sigma, 'normal stress');
  near(s.tau, tau, 'torsional shear stress');
  near(s.vonMises, Math.sqrt(sigma * sigma + 3 * tau * tau), 'von Mises');
  near(s.shearStress, 2 * 50 / T.A, 'transverse shear stress');
  // compression is as bad as tension at the worst fiber
  near(Frame.stress(f.map((v, k) => (k % 6 === 0 ? -v : v)), T).sigma, sigma, 'normal stress in compression');
});

const health = await frameHealth().catch((e) => e);
const up = !(health instanceof Error);
if (!up && process.env.FRAME_REQUIRED) throw new Error(`FRAME_REQUIRED is set but the frame solver at ${frameUrl()} isn't answering: ${health.message}`);

// helpers for building requests
const node = (id, x, y, z) => ({ id, x, y, z });
const member = (id, i, j, sec = SEC) => ({ id, i, j, ...sec });
const FIXED = [1, 1, 1, 1, 1, 1];
const solve = async (req) => (await solveFrame(req)).cases;
const one = async (req) => (await solve(req))[0];
const refuses = (req, re) => assert.rejects(solveFrame(req), (e) => { assert.equal(e.status, 422); assert.match(e.message, re); return true; });

describe('frame solver (OpenSees)', { skip: !up && `the frame solver isn't running at ${frameUrl()} (docker compose up -d frame)` }, () => {
  test('reports OpenSees and its version', () => {
    assert.equal(health.solver.name, 'OpenSees');
    assert.match(health.solver.version, /^\d+\.\d+/);
  });

  // A cantilever along x, length L, fixed at a, loaded at b.
  const L = 20;
  const cantilever = (loads, sec = SEC) => ({
    nodes: [node('a', 0, 0, 0), node('b', L, 0, 0)],
    members: [member('m', 'a', 'b', sec)],
    supports: [{ node: 'a', fix: FIXED }],
    cases: [{ id: 'c', loads: [{ node: 'b', ...loads }] }],
  });

  test('each stiffness goes to the right place (A, E, G, J, Iy, Iz all different)', async () => {
    const s = { A: 0.3, Iy: 0.02, Iz: 0.03, J: 0.05, E: 29e6, G: 11e6 };
    const P = 100;
    near((await one(cantilever({ F: [P, 0, 0] }, s))).displacements.b[0], P * L / (s.E * s.A), 'axial stretch PL/EA');
    near((await one(cantilever({ M: [P, 0, 0] }, s))).displacements.b[3], P * L / (s.G * s.J), 'twist TL/GJ');
    // the two bending directions use one second moment each (which is which depends on the member's local axes)
    const uy = (await one(cantilever({ F: [0, P, 0] }, s))).displacements.b[1];
    const uz = (await one(cantilever({ F: [0, 0, P] }, s))).displacements.b[2];
    const want = [s.Iy, s.Iz].map((I) => P * L ** 3 / (3 * s.E * I)).sort();
    const got = [uy, uz].sort();
    near(got[0], want[0], 'tip deflection PL^3/3EI, one axis');
    near(got[1], want[1], 'tip deflection PL^3/3EI, the other');
  });

  test('cantilever in bending: deflection, slope, root moment and reactions; member forces read the right way', async () => {
    const P = 150;
    const r = await one(cantilever({ F: [0, 0, -P] }));
    const d = r.displacements.b;
    near(d[2], -P * L ** 3 / (3 * STEEL.E * T.I), 'tip deflection');
    near(Math.abs(d[4]), P * L ** 2 / (2 * STEEL.E * T.I), 'tip slope PL^2/2EI');
    zero(d[0], 1, 'axial');
    near(r.reactions.a[2], P, 'vertical reaction');
    near(r.reactions.a[4], -P * L, 'root moment reaction about y');   // the support resists the load's moment (r x F)_y = +PL
    const s = Frame.stress(r.members.m, T);
    near(s.moment, P * L, 'largest bending moment (at the root)');
    near(s.shear, P, 'shear');
    zero(s.axial, P, 'axial force');
    near(s.vonMises, P * L * T.c / T.I, 'stress Mc/I');
    for (const v of Object.values(r.checks)) assert.ok(v < 1e-9, `equilibrium check ${v}`);
  });

  test('tension is +, compression -, torque and its stress', async () => {
    const P = 2000;
    near(Frame.memberForces((await one(cantilever({ F: [P, 0, 0] }))).members.m).axial, P, 'tension');
    const c = Frame.stress((await one(cantilever({ F: [-P, 0, 0] }))).members.m, T);
    near(c.axial, -P, 'compression');
    near(c.sigma, P / T.A, 'P/A');
    const t = Frame.stress((await one(cantilever({ M: [300, 0, 0] }))).members.m, T);
    near(t.torque, 300, 'torque');
    near(t.tau, 300 * T.c / T.J, 'Tc/J');
  });

  test('a cantilever at any angle (inclined, and vertical) bends as PL^3/3EI', async () => {
    const P = 80;
    for (const dir of [[1, 2, 2], [0, 0, 1], [0, 1, 0], [-3, 0, 4]]) {
      const n = Math.hypot(...dir), u = dir.map((v) => v / n);
      const end = u.map((v) => v * L);
      // a load square to the member: u x (some axis not along it), normalized
      const ref = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const w = [u[1] * ref[2] - u[2] * ref[1], u[2] * ref[0] - u[0] * ref[2], u[0] * ref[1] - u[1] * ref[0]];
      const wn = Math.hypot(...w), F = w.map((v) => P * v / wn);
      const r = await one({ nodes: [node(1, 0, 0, 0), node(2, ...end)], members: [member('m', 1, 2)], supports: [{ node: 1, fix: FIXED }], cases: [{ id: 'c', loads: [{ node: 2, F }] }] });
      const d = r.displacements['2'];
      const along = d[0] * F[0] / P + d[1] * F[1] / P + d[2] * F[2] / P;
      near(along, P * L ** 3 / (3 * STEEL.E * T.I), `deflection along the load, member along ${dir}`);
      zero(d[0] * u[0] + d[1] * u[1] + d[2] * u[2], 1e-3, `axial movement, member along ${dir}`);
      near(Frame.stress(r.members.m, T).moment, P * L, `root moment, member along ${dir}`);
    }
  });

  // A bent cantilever: fixed at the origin, a along x to the corner, b along y to the tip, P down at the tip. The tip
  // drops by both arms bending and the first arm twisting: P a^3/3EI + P b^3/3EI + P a b^2/GJ.
  const a = 18, b = 12;
  const bent = (cases) => ({
    nodes: [node('o', 0, 0, 0), node('k', a, 0, 0), node('t', a, b, 0)],
    members: [member('m1', 'o', 'k'), member('m2', 'k', 't')],
    supports: [{ node: 'o', fix: FIXED }],
    cases,
  });

  test('bent cantilever: bending and torsion together, and the root reactions', async () => {
    const P = 120, EI = STEEL.E * T.I, GJ = STEEL.G * T.J;
    const r = await one(bent([{ id: 'c', loads: [{ node: 't', F: [0, 0, -P] }] }]));
    near(r.displacements.t[2], -(P * a ** 3 / (3 * EI) + P * b ** 3 / (3 * EI) + P * a * b * b / GJ), 'tip deflection');
    const R = r.reactions.o;
    near(R[2], P, 'vertical reaction');
    near(R[3], P * b, 'reaction moment about x');
    near(R[4], -P * a, 'reaction moment about y');
    const m1 = Frame.memberForces(r.members.m1), m2 = Frame.memberForces(r.members.m2);
    near(Math.abs(m1.torque), P * b, 'first arm torque Pb');
    near(m1.moment, P * a, 'first arm moment Pa (at the root)');
    near(m2.moment, P * b, 'second arm moment Pb (at the corner)');
    zero(m2.torque, P * b, 'second arm torque');
  });

  test('superposition: two cases add up to the case with both loads', async () => {
    const A = { node: 't', F: [10, -20, -100] }, B = { node: 'k', F: [0, 50, 0], M: [30, 0, -40] };
    const [ra, rb, rab] = await solve(bent([{ id: 'a', loads: [A] }, { id: 'b', loads: [B] }, { id: 'ab', loads: [A, B] }]));
    assert.deepEqual([ra.id, rb.id, rab.id], ['a', 'b', 'ab']);
    for (const n of ['k', 't']) for (let k = 0; k < 6; k++) {
      const scale = Math.max(...['k', 't'].flatMap((q) => rab.displacements[q].map(Math.abs)));
      zero(ra.displacements[n][k] + rb.displacements[n][k] - rab.displacements[n][k], scale, `node ${n} dof ${k}`);
    }
  });

  test('fixed-fixed beam, load at the middle: PL^3/192EI and PL/8 (statically indeterminate)', async () => {
    const Lb = 40, P = 500;
    const r = await one({
      nodes: [node('l', 0, 0, 0), node('c', Lb / 2, 0, 0), node('r', Lb, 0, 0)],
      members: [member('m1', 'l', 'c'), member('m2', 'c', 'r')],
      supports: [{ node: 'l', fix: FIXED }, { node: 'r', fix: FIXED }],
      cases: [{ id: 'c', loads: [{ node: 'c', F: [0, 0, -P] }] }],
    });
    near(r.displacements.c[2], -P * Lb ** 3 / (192 * STEEL.E * T.I), 'middle deflection');
    near(r.reactions.l[2], P / 2, 'left reaction');
    near(r.reactions.r[2], P / 2, 'right reaction');
    near(Math.abs(r.reactions.l[4]), P * Lb / 8, 'end moment');
    near(Frame.memberForces(r.members.m1).moment, P * Lb / 8, 'largest moment PL/8');
  });

  test('a symmetric four-legged frame shares a central load equally', async () => {
    const s = 10, h = 15, P = 400;
    const corners = [[s, s], [-s, s], [-s, -s], [s, -s]];
    const req = {
      nodes: [...corners.map(([x, y], k) => node(`g${k}`, x, y, 0)), ...corners.map(([x, y], k) => node(`t${k}`, x, y, h)), node('mid', 0, 0, h)],
      members: [
        ...corners.map((_, k) => member(`leg${k}`, `g${k}`, `t${k}`)),
        ...corners.map((_, k) => member(`edge${k}`, `t${k}`, `t${(k + 1) % 4}`)),
        ...corners.map((_, k) => member(`spoke${k}`, 'mid', `t${k}`)),
      ],
      supports: corners.map((_, k) => ({ node: `g${k}`, fix: FIXED })),
      cases: [{ id: 'c', loads: [{ node: 'mid', F: [0, 0, -P] }] }],
    };
    const r = await one(req);
    for (let k = 0; k < 4; k++) near(r.reactions[`g${k}`][2], P / 4, `leg ${k} vertical reaction`);
    const legs = corners.map((_, k) => Frame.memberForces(r.members[`leg${k}`]));
    for (const l of legs) near(l.axial, legs[0].axial, 'legs alike');
    zero(r.displacements.mid[0], 1e-3, 'no sideways movement');
    zero(r.displacements.mid[1], 1e-3, 'no sideways movement');
  });

  test('many cases in one request come back in order (solved in parallel)', async () => {
    const cases = Array.from({ length: 40 }, (_, k) => ({ id: `c${k}`, loads: [{ node: 't', F: [0, 0, -(k + 1)] }] }));
    const r = await solve(bent(cases));
    assert.deepEqual(r.map((c) => c.id), cases.map((c) => c.id));
    for (let k = 0; k < 40; k++) near(r[k].displacements.t[2], (k + 1) * r[0].displacements.t[2], `case ${k} scales with its load`);
  });

  test('refuses frames it cannot solve honestly, saying why', async () => {
    const base = () => bent([{ id: 'c', loads: [{ node: 't', F: [0, 0, -1] }] }]);
    const withSupports = (supports) => ({ ...base(), supports });
    await refuses(withSupports([]), /isn't held by its supports/);
    await refuses(withSupports([{ node: 'o', fix: [1, 1, 1, 0, 0, 0] }]), /isn't held/);                      // a pin: it can turn
    await refuses(withSupports([{ node: 'o', fix: [1, 1, 1, 0, 0, 0] }, { node: 't', fix: [1, 1, 1, 0, 0, 0] }]), /isn't held/);   // turns about the line o-t
    await refuses({ ...base(), nodes: [...base().nodes, node('x', 50, 50, 50), node('y', 60, 50, 50)], members: [...base().members, member('free', 'x', 'y')] }, /part of the frame with node 'x'/);
    await refuses({ ...base(), nodes: [...base().nodes, node('lonely', 5, 5, 5)] }, /'lonely' isn't on any member/);
    await refuses({ ...base(), nodes: [...base().nodes, node('dup', a, b, 0)] }, /same point/);
    await refuses({ ...base(), members: [...base().members, member('again', 't', 'k')] }, /both join/);
    await refuses({ ...base(), members: [member('m1', 'o', 'k', { ...SEC, A: 0 }), base().members[1]] }, /A must be more than zero/);
    await refuses({ ...base(), members: [member('m1', 'o', 'nowhere'), base().members[1]] }, /'nowhere', which isn't in the frame/);
    await refuses({ ...base(), cases: [{ id: 'c', loads: [{ node: 't', F: [0, 'x', 1] }] }] }, /finite number/);
    await refuses({ ...base(), cases: [] }, /at least one load case/);
  });
});
