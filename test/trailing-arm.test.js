import assert from 'node:assert/strict';
import { test } from 'node:test';
import K from '../src/engine/kin.js';
import { prepare, solveAtTravel, sweep, trace, carry, geometryFacts, solveLoads, TrailingArmError } from '../src/engine/trailingArm.js';
import { trailingArm, circularArm } from './fixtures/trailing-arm.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} differs from ${b} by more than ${tol}`);
const vectorNear = (a, b, tol = 1e-9) => a.forEach((v, i) => near(v, b[i], tol));
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const solved = (S, t) => { const r = solveAtTravel(S, t); assert.ok(r.ok, JSON.stringify(r)); return r.state; };

// Test-only, independently formulated oracle: Euler rotations, distance constraints, a finite-difference
// Jacobian, and Cramer's rule. Shares neither quaternion updates nor analytic derivatives with production.
function oracle(g, travel) {
  const move = (angles, p) => {
    const [a, b, c] = angles, [x, y, z] = p.map((v, i) => v - g.pivot[i]);
    const y1 = y * Math.cos(a) - z * Math.sin(a), z1 = y * Math.sin(a) + z * Math.cos(a);
    const x2 = x * Math.cos(b) + z1 * Math.sin(b), z2 = -x * Math.sin(b) + z1 * Math.cos(b);
    return [x2 * Math.cos(c) - y1 * Math.sin(c), x2 * Math.sin(c) + y1 * Math.cos(c), z2].map((v, i) => v + g.pivot[i]);
  };
  const residual = (q) => [...g.links.map((l) => distance(move(q, l.outer), l.inner) - distance(l.outer, l.inner)), move(q, g.wc)[2] - g.wc[2] - travel];
  const det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  let q = [0, 0, 0];
  for (let i = 0; i < 30; i++) {
    const e = residual(q);
    if (Math.max(...e.map(Math.abs)) < 1e-10) return (p) => move(q, p);
    const columns = q.map((_, j) => {
      const h = 1e-5, a = residual(q.map((v, k) => v + (k === j ? h : 0))), b = residual(q.map((v, k) => v - (k === j ? h : 0)));
      return a.map((v, k) => (v - b[k]) / (2 * h));
    });
    const matrix = e.map((_, row) => columns.map((col) => col[row])), denominator = det(matrix);
    assert.ok(Math.abs(denominator) > 1e-8, 'oracle Jacobian is nonsingular');
    const step = q.map((_, col) => det(matrix.map((row, j) => row.map((v, k) => k === col ? -e[j] : v))) / denominator);
    q = q.map((v, j) => v + step[j]);
  }
  assert.fail('independent pose calculation did not converge');
}

test('trailing arm: link lengths, rigid carrier distances, alignment, and rotation remain valid through travel', () => {
  const S = prepare(trailingArm), sw = sweep(S);
  assert.ok(sw.ok);
  near(sw.s0.camber, trailingArm.staticCamber);
  near(sw.s0.toe, trailingArm.staticToe);
  const ridePoints = [trailingArm.pivot, trailingArm.wc, trailingArm.shkL, ...trailingArm.links.map((l) => l.outer)];
  for (const s of sw.pts) {
    const points = [s.pivot, s.wc, s.shkL, ...s.links.map((l) => l.outer)];
    points.forEach((p, i) => points.forEach((q, j) => near(distance(p, q), distance(ridePoints[i], ridePoints[j]))));
    s.links.forEach((l, i) => near(distance(l.outer, l.inner), S.lengths[i]));
    near(Math.hypot(...s.axis), 1);
    near(Math.hypot(...s.rotation), 1);
    assert.ok(s.conditioning > 0.1);
  }
});

test('trailing arm: a nonplanar fixture agrees with an independent Euler/distance solver', () => {
  const S = prepare(trailingArm);
  for (const t of [-4, -2, 0, 2, 4]) {
    const s = solved(S, t), other = oracle(trailingArm, t);
    for (const p of [trailingArm.wc, trailingArm.shkL, ...trailingArm.links.map((l) => l.outer)]) vectorNear(carry(S, s, p), other(p), 1e-8);
  }
});

test('trailing arm: transverse-axis fixture matches exact circular motion', () => {
  const S = prepare(circularArm);
  for (const t of [-8, -4, 0, 4, 8]) {
    const s = solved(S, t), angle = Math.asin(t / 20), c = Math.cos(angle), sn = Math.sin(angle);
    for (const p of [circularArm.wc, circularArm.shkL, ...circularArm.links.map((l) => l.outer)]) {
      const [x, y, z] = p.map((v, i) => v - circularArm.pivot[i]);
      vectorNear(carry(S, s, p), [c * x + sn * z, y, -sn * x + c * z + 12], 1e-8);
    }
    near(s.camber, 0); near(s.toe, 0);
    near(geometryFacts(S, s).rollCenter, t, 1e-8); // ground at ride z=0, symmetric patch now at z=t
  }
});

test('trailing arm: analytic motion ratio and velocity agree with finite differences', () => {
  const S = prepare(trailingArm), h = 1e-4;
  for (const t of [-4, 0, 4]) {
    const s = solved(S, t), a = solved(S, t - h), b = solved(S, t + h);
    near(s.mr, -(b.shockLen - a.shockLen) / (2 * h), 1e-7);
    const facts = geometryFacts(S, s, { wheelbase: 62, cgHeight: 20 });
    const wheelVelocity = K.mul(K.sub(b.wc, a.wc), 1 / (2 * h));
    // Freeze the CURRENT contact point onto the carrier; do not differentiate the tire's lowest-point locus.
    const atRide = K.add(S.g.pivot, (() => {
      const q = s.rotation, v = K.sub(s.cp, s.pivot), u = q.slice(1), cross = K.cross(u, v);
      return K.add(v, K.add(K.mul(cross, -2 * q[0]), K.mul(K.cross(u, cross), 2)));
    })());
    const cpVelocity = K.mul(K.sub(carry(S, b, atRide), carry(S, a, atRide)), 1 / (2 * h));
    vectorNear(facts.wheelVelocity, wheelVelocity, 1e-7);
    vectorNear(facts.contactVelocity, cpVelocity, 1e-7);
    near(facts.rollCenter, s.cp[2] + s.cp[1] * cpVelocity[1] / cpVelocity[2], 1e-6);
    near(facts.antiSquat, -wheelVelocity[0] / wheelVelocity[2] * 62 / 20 * 100, 1e-5);
  }
  assert.equal(geometryFacts(S, S.ride).antiSquat, null, 'missing vehicle inputs are not zero anti-squat');
});

test('trailing arm: continuation retraces the same branch after reversals', () => {
  const S = prepare(trailingArm), travels = Array.from({ length: 41 }, (_, i) => -4 + i / 5);
  const r = trace(S, [...travels, ...travels.slice().reverse(), 0]);
  assert.ok(r.ok, JSON.stringify(r));
  travels.forEach((_, i) => {
    vectorNear(r.pts[i].wc, r.pts[81 - i].wc, 1e-8);
    r.pts[i].links.forEach((l, j) => vectorNear(l.outer, r.pts[81 - i].links[j].outer, 1e-8));
  });
  vectorNear(r.pts.at(-1).wc, S.g.wc, 1e-9);
});

test('trailing arm: sweep locates both shock stops and labels search bounds separately', () => {
  const S = prepare(trailingArm), sw = sweep(S, { step: 0.4 });
  assert.equal(sw.lim.droop.reason, 'shock-extension');
  assert.equal(sw.lim.bump.reason, 'shock-compression');
  near(sw.pts[0].shockLen, S.g.shock.ext, 1e-6);
  near(sw.pts.at(-1).shockLen, S.g.shock.ext - S.g.shock.stroke, 1e-6);
  sw.pts.forEach((p, i) => { if (i) assert.ok(p.travel > sw.pts[i - 1].travel); });
  const narrower = sweep(S, { min: -2, max: 2 });
  assert.equal(narrower.lim.droop.reason, 'search-bound');
  assert.equal(narrower.lim.bump.reason, 'search-bound');
  const failed = solveAtTravel(S, 6);
  assert.equal(failed.ok, false); assert.equal(failed.reason, 'shock-compression');
  assert.ok(failed.lastState.travel > 5 && failed.lastState.travel < 6);
  const wide = sweep(S, { min: -100, max: 100, step: 100 });
  assert.equal(wide.lim.droop.reason, 'shock-extension');
  assert.equal(wide.lim.bump.reason, 'shock-compression');
  near(wide.lim.droop.travel, sw.lim.droop.travel, 2e-6);
  near(wide.lim.bump.travel, sw.lim.bump.travel, 2e-6);
});

test('trailing arm: invalid, singular, near-singular, turning, and unreachable cases fail explicitly', () => {
  for (const change of [g => { g.wc[0] = NaN; }, g => { g.links.pop(); }, g => { g.shock.stroke = 40; }]) {
    const g = structuredClone(trailingArm); change(g);
    assert.throws(() => prepare(g), e => e instanceof TrailingArmError && e.reason === 'invalid-input');
  }
  for (const perturbation of [0, 1e-9]) {
    const g = structuredClone(trailingArm);
    g.links[1] = structuredClone(g.links[0]); g.links[1].outer[2] += perturbation;
    assert.throws(() => prepare(g), e => e.reason === 'singular');
  }
  const radial = structuredClone(trailingArm); radial.links[0].inner = [...radial.pivot];
  assert.throws(() => prepare(radial), e => e.reason === 'singular');
  const turning = structuredClone(circularArm); turning.wc = [0, 5, 20];
  assert.throws(() => prepare(turning), e => e.reason === 'travel-turning-point');
  const S = prepare(trailingArm);
  assert.equal(solveAtTravel(S, 100).reason, 'unreachable');
  assert.equal(solveAtTravel(S, NaN).reason, 'invalid-input');
  assert.equal(trace(S, [0, Infinity]).reason, 'invalid-input');
  assert.equal(sweep(S, { step: 0 }).reason, 'invalid-input');
  const endOfCircle = solveAtTravel(prepare(circularArm), 20);
  assert.equal(endOfCircle.ok, false);
  assert.equal(endOfCircle.reason, 'travel-turning-point');
});

test('trailing arm: preparation owns its inputs and independent calls have no continuation state', () => {
  const g = structuredClone(trailingArm), S = prepare(g), a = solved(S, 3);
  g.pivot[0] += 100; g.links[0].inner[2] += 100;
  solved(S, -4);
  vectorNear(solved(S, 3).wc, a.wc);
});

test('trailing arm: reactions balance vertical, lateral, longitudinal, and combined external wrenches', () => {
  const S = prepare(trailingArm);
  for (const t of [-4, 0, 4]) for (const force of [[0, 0, 350], [0, -200, 350], [-120, 0, 350], [120, -200, 350]]) {
    const s = solved(S, t), forces = [{ at: s.cp, force }, { at: s.wc, force: [0, 0, -30] }], moment = [11, 23, -7];
    const result = solveLoads(S, t, { forces, moment });
    assert.ok(result.ok);
    const all = [...forces, ...result.members.map((m) => ({ at: m.at, force: m.vec }))];
    const totalForce = all.reduce((sum, f) => K.add(sum, f.force), [0, 0, 0]);
    const totalMoment = all.reduce((sum, f) => K.add(sum, K.cross(f.at, f.force)), moment);
    vectorNear(totalForce, [0, 0, 0], 1e-8);
    vectorNear(totalMoment, [0, 0, 0], 1e-8);
    for (const member of result.members.filter((m) => m.kind === 'axial')) near(K.len(member.vec), Math.abs(member.F));
  }
});

test('trailing arm: vertical shock compression equals independent virtual work', () => {
  const S = prepare(trailingArm), h = 1e-4;
  for (const t of [-4, 0, 4]) {
    const s = solved(S, t), forces = [{ at: s.cp, force: [0, 0, 350] }, { at: s.wc, force: [0, 0, -30] }];
    // The independent Euler solver supplies all displacement derivatives.
    const a = oracle(S.g, t - h), b = oracle(S.g, t + h), q = s.rotation, u = q.slice(1), v = K.sub(s.cp, s.pivot);
    const inverseCp = K.add(s.pivot, K.add(v, K.add(K.mul(K.cross(u, v), -2 * q[0]), K.mul(K.cross(u, K.cross(u, v)), 2))));
    const shockDelta = distance(b(S.g.shkL), S.g.shkU) - distance(a(S.g.shkL), S.g.shkU);
    const virtual = (350 * (b(inverseCp)[2] - a(inverseCp)[2]) - 30 * (b(S.g.wc)[2] - a(S.g.wc)[2])) / -shockDelta;
    const result = solveLoads(S, t, { forces });
    assert.ok(result.ok); near(result.shockCompression, virtual, 0.01);
    assert.ok(result.shockCompression > 0);
  }
});

test('trailing arm: load application points and free moments are explicit, not an implicit drive model', () => {
  const S = prepare(trailingArm), s = S.ride, F = [100, 0, 0];
  const contact = solveLoads(S, 0, { forces: [{ at: s.cp, force: F }] });
  const hub = solveLoads(S, 0, { forces: [{ at: s.wc, force: F }] });
  const equivalent = solveLoads(S, 0, { forces: [{ at: s.wc, force: F }], moment: K.cross(K.sub(s.cp, s.wc), F) });
  near(contact.shockCompression, equivalent.shockCompression);
  assert.ok(Math.abs(hub.shockCompression - contact.shockCompression) > 10);
});

test('trailing arm: a shock with zero leverage has finite kinematics but no load solution', () => {
  const g = structuredClone(circularArm); g.shkU = [...g.pivot];
  const S = prepare(g);
  near(S.ride.mr, 0);
  assert.equal(solveLoads(S, 0, { forces: [{ at: S.ride.cp, force: [0, 0, 350] }] }).reason, 'singular-load');
  assert.equal(solveLoads(S, 0, { forces: [{ at: [0, 0, 0], force: [NaN, 0, 0] }] }).reason, 'invalid-input');
});
