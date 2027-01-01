// Independent checks of the equations in the engines: each result is checked against a second method that shares no
// code with the first (rigid-link lengths, virtual work, contact-patch velocity, equilibrium residuals, first-principle
// moment balances), and values the app derives in more than one place are checked against each other.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import K from '../src/engine/kin.js';
import Sim from '../src/engine/simcore.js';
import LoadsEngine from '../src/engine/loads.js';
import Opt from '../src/engine/optcore.js';
import { axleGrip, axleMass, axleScrub, defaults } from '../src/engine/drivetrain.js';
import { response } from '../src/engine/response.js';
import { checkDiff, checkLimit, checkSag, limitFaults, limitText } from '../src/lib/checks.js';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import {
  axleWidth, buildModel, bumpClearance, fitShock, groundDesign, halfTrackSpan, interp, kingpinFacts, mirrorState, rideFacts, rideState, rollAxis,
  rollAxisFromHeights, rollCamber, rollCamberSeries, rollCenter, rollLimit, rollOf, seriesOf, thetaAt, tieRodSearch, tireRect, travelSplit, wheelTravel,
} from '../src/lib/geometry.js';
import { cornerWeight, runSims, scenarioLoad, wheelRateSeries } from '../src/lib/sims.js';

const clone = (o) => structuredClone(o);
const near = (actual, expected, tol, what) => assert.ok(Math.abs(actual - expected) <= tol, `${what}: ${actual} is not within ${tol} of ${expected}`);
const LOADS = LoadsEngine.create(K);
const geo = clone(DEFAULTS);
const models = { front: buildModel(geo.front), rear: buildModel(geo.rear) };
const sims = runSims(geo, models, VEH_DEF, SIM_DEF);
const AX = ['front', 'rear'];
const wuOf = (ax) => (ax === 'front' ? VEH_DEF.wuF : VEH_DEF.wuR);
const vv = { W: VEH_DEF.weight, fpct: VEH_DEF.fpct, wb: VEH_DEF.wb, cgh: VEH_DEF.cgh };
const Wu = { front: VEH_DEF.wuF, rear: VEH_DEF.wuR };

test('axle grip, turn scrub and the tested differential load', () => {
  const open = { axle: 'locking', axleLocked: false }, locked = { ...open, axleLocked: true };
  for (const c of [defaults, locked]) {
    assert.equal(axleGrip(c, 200, 500), 700);
    assert.equal(axleGrip(c, 0, 500), 500);
    near(axleScrub(c, 54, 30), 100 * 54 / 360, 1e-12, '54 inches across a 30 ft radius');
  }
  assert.equal(axleGrip(open, 200, 500), 400);
  assert.equal(axleGrip(open, 500, 0), 0);
  assert.equal(axleScrub(open, 54, 30), 0);
  assert.equal(axleMass(defaults), 0);
  for (const c of [open, locked]) {
    assert.equal(axleMass(c), 2.1);
    assert.deepEqual(checkDiff(c, 1200), [2, 'good']);
    assert.deepEqual(checkDiff(c, 2400), [1, 'good']);
    assert.deepEqual(checkDiff(c, 3000), [0.8, 'warn']);
  }
  assert.deepEqual(checkDiff(defaults, 3000), [null, null]);
  assert.equal(axleMass(open, 2), 4.2, 'all-wheel drive carries a unit on each axle');
  assert.equal(axleMass(defaults, 2), 0);
});

// A front design with both pivot axes tilted, as the optimizer's tilt variables make: upper axis `side`° in side
// view, lower axis `top`° in top view.
function tilted(side, top) {
  const g = clone(DEFAULTS.front), P = g.pts;
  // pivots 8 in (upper) and 10 in (lower) apart, centred on the axle: the tilt is about each pair's midpoint
  P.ucaF[0] = 4; P.ucaR[0] = -4; P.lcaF[0] = 5; P.lcaR[0] = -5;
  const dz = 4 * Math.tan(side * K.D2R), dy = 5 * Math.tan(top * K.D2R);
  P.ucaF[2] += dz; P.ucaR[2] -= dz; P.lcaF[1] += dy; P.lcaR[1] -= dy;
  groundDesign(g);
  return g;
}

// Roll center height from motion alone: the contact point, as a point of the upright, moves at right angles to the
// line from it to the instant center, so the line to the roll center has slope dY/dZ of that point.
function rollCenterFromVelocity(M, th) {
  const S = M.S, h = 1e-5, s = K.solve(S, th, 0);
  const local = K.sub(s.cp, s.lbj), c = s.F.map((e) => K.dot(e, local));
  const atRide = K.add(S.g.pts.lbj, K.add(K.add(K.mul(S.F0[0], c[0]), K.mul(S.F0[1], c[1])), K.mul(S.F0[2], c[2])));
  const a = K.carry(S, K.solve(S, th - h, 0), atRide), b = K.carry(S, K.solve(S, th + h, 0), atRide);
  return s.cp[2] + s.cp[1] * (b[1] - a[1]) / (b[2] - a[2]);
}
const rcHeight = (s) => rollCenter(s, mirrorState(s)).rc[1];

test('kinematics: every rigid link keeps its length through the whole travel', () => {
  for (const g of [DEFAULTS.front, DEFAULTS.rear, tilted(8, 8)]) {
    const M = buildModel(g), P = g.pts, d = (a, b) => K.len(K.sub(a, b));
    for (const s of M.sw.pts) {
      const errs = [
        d(s.lbj, P.lcaF) - d(P.lbj, P.lcaF), d(s.lbj, P.lcaR) - d(P.lbj, P.lcaR), d(s.ubj, P.ucaF) - d(P.ubj, P.ucaF), d(s.ubj, P.ucaR) - d(P.ubj, P.ucaR),
        d(s.ubj, s.lbj) - d(P.ubj, P.lbj), d(s.tro, s.tri) - d(P.tro, P.tri), d(s.tro, s.lbj) - d(P.tro, P.lbj), d(s.tro, s.ubj) - d(P.tro, P.ubj),
        d(s.wc, s.lbj) - d(g.wc, P.lbj), d(s.wc, s.ubj) - d(g.wc, P.ubj), d(s.wc, s.tro) - d(g.wc, P.tro),
        d(s.shkL, P.lcaF) - d(P.shkL, P.lcaF), d(s.shkL, P.lcaR) - d(P.shkL, P.lcaR), K.len(s.axis) - 1,
      ];
      for (const e of errs) near(e, 0, 1e-9, 'link length error (in)');
    }
    near(M.sw.s0.camber, g.staticCamber, 1e-9, 'camber at ride height');
    near(M.sw.s0.toe, g.staticToe, 1e-9, 'toe at ride height');
  }
});

test('roll center: the arm-line construction matches the contact patch motion', () => {
  for (const ax of AX) {
    const M = models[ax], lim = M.sw.lim;
    for (const th of [0, 0.8 * lim.bump.theta, 0.8 * lim.droop.theta]) near(rcHeight(K.solve(M.S, th, 0)), rollCenterFromVelocity(M, th), 0.05, `${ax} roll center (in)`);
  }
});

test('roll center: tilted pivot axes use the arm planes, not the pivots\' midpoints', () => {
  const g = tilted(8, 8), M = buildModel(g), s = K.solve(M.S, 0, 0);
  const mid = (a, b) => [(a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const x = (p1, p2, p3, p4) => { const d1 = [p2[0] - p1[0], p2[1] - p1[1]], d2 = [p4[0] - p3[0], p4[1] - p3[1]], t = ((p3[0] - p1[0]) * d2[1] - (p3[1] - p1[1]) * d2[0]) / (d1[0] * d2[1] - d1[1] * d2[0]); return [p1[0] + t * d1[0], p1[1] + t * d1[1]]; };
  const ic = x(mid(s.lcaF, s.lcaR), [s.lbj[1], s.lbj[2]], mid(s.ucaF, s.ucaR), [s.ubj[1], s.ubj[2]]);
  const midpointRC = s.cp[2] - s.cp[1] / (ic[0] - s.cp[1]) * (ic[1] - s.cp[2]);
  const exact = rollCenterFromVelocity(M, 0);
  assert.ok(Math.abs(midpointRC - exact) > 0.15, 'the midpoint construction is off for this design');
  near(rcHeight(s), exact, 0.06, 'roll center with tilted pivot axes (in)');
});

test('link loads: the upright, the shock arm and the other arm are each in equilibrium', () => {
  for (const ax of AX) {
    const M = models[ax], g = geo[ax], s = K.solve(M.S, 0.05, 0), F = [-120, -200, 350], wu = wuOf(ax);
    const L = LOADS.linkLoads(s, g, F, wu), m = Object.fromEntries(L.members.map((x) => [x.key, x]));
    const sum = (list) => [list.reduce((a, [, v]) => K.add(a, v), [0, 0, 0]), list.reduce((a, [p, v]) => K.add(a, K.cross(p, v)), [0, 0, 0])];
    const neg = (v) => K.mul(v, -1);
    const [uF, uM] = sum([[s.cp, F], [s.wc, [0, 0, -wu]], [m.twoBJ.at, m.twoBJ.vec], [m.rigBJ.at, m.rigBJ.vec], [s.tro, neg(m.tie.vec)]]);
    const [aF, aM] = sum([[m.rigBJ.at, neg(m.rigBJ.vec)], [s.shkL, neg(m.shock.vec)], [m.pivF.at, neg(m.pivF.vec)], [m.pivR.at, neg(m.pivR.vec)]]);
    // the arm without the shock: what its legs put on the frame and its ball joint on the upright must cancel
    const tF = [m.legF.vec, m.legR.vec, m.twoBJ.vec].reduce((a, v) => K.add(a, v), [0, 0, 0]);
    for (const [v, what] of [[uF, 'upright force'], [uM, 'upright moment'], [aF, 'shock arm force'], [aM, 'shock arm moment'], [tF, 'two-force arm']]) near(K.len(v), 0, 1e-8, `${ax} ${what} residual`);
  }
});

test('link loads: static shock force equals the virtual-work value', () => {
  for (const ax of AX) {
    const M = models[ax], Wc = cornerWeight(ax, VEH_DEF), wu = wuOf(ax), h = 1e-5;
    const s = K.solve(M.S, 0, 0), a = K.solve(M.S, -h, 0), b = K.solve(M.S, h, 0);
    const ca = K.carry(M.S, a, s.cp), cb = K.carry(M.S, b, s.cp);
    // tire load does work on the contact point, unsprung weight on the wheel center, the shock on its length
    const virtual = (Wc * (cb[2] - ca[2]) - wu * (b.wc[2] - a.wc[2])) / -(b.shockLen - a.shockLen);
    const page = scenarioLoad('static', 0, sims, geo, models, SIM_DEF, ax).L.shock;
    near(page, virtual, 0.01, `${ax} static shock force (lb)`);
    // the sims hold the car with (corner load − unsprung) ÷ motion ratio at the wheel center: within 0.5%
    near(sims.ax[ax].Fsag / page, 1, 0.005, `${ax} sim shock force over link-load shock force`);
  }
});

test('drop model: a car set down with no drop stays level at ride height', () => {
  const d = Sim.drop(vv, sims.ax, { H: 0, pitch0: 0, kt: VEH_DEF.kt, Wu, T: 6 }), n = d.rec.t.length - 1;
  near(d.rec.th[n], 0, 0.002, 'pitch at rest (deg)');
  near(d.rec.sf[n], 0, 0.002, 'front travel at rest (in)');
  near(d.rec.sr[n], 0, 0.002, 'rear travel at rest (in)');
  near(d.rec.nz[n], 1, 0.001, 'chassis load at rest (g)');
});

test('cornering: the tires carry the whole car and the whole overturning moment', () => {
  const tf = 2 * models.front.sw0.s0.cp[1], tr = 2 * models.rear.sw0.s0.cp[1], rt = (geo.front.tireDia + geo.rear.tireDia) / 4;
  const unsprung = 2 * (Wu.front + Wu.rear), Ws = VEH_DEF.weight - unsprung;
  for (const row of sims.corner.rows) {
    near(row.front.out + row.front.inn + row.rear.out + row.rear.inn, VEH_DEF.weight, 1e-3, 'sum of tire loads (lb)');
    const carried = (row.front.out - row.front.inn) / 2 * tf + (row.rear.out - row.rear.inn) / 2 * tr;
    const phi = row.phi * K.D2R;
    // sprung weight at CG height, its sideways shift as the body rolls about the roll axis, unsprung weight at axle height
    const applied = Ws * row.ay * VEH_DEF.cgh + Ws * Math.sin(phi) * (VEH_DEF.cgh - row.hra) + unsprung * row.ay * rt;
    if (row.ay > 0.05) near(carried / applied, 1, 0.01, `overturning moment at ${row.ay.toFixed(2)} g`);
  }
});

test('braking: the response settles on the load transfer W · h · a / wheelbase', () => {
  const r = sims.scenarios.brake, n = r.t.length - 1;
  const shift = VEH_DEF.weight * VEH_DEF.cgh * SIM_DEF.brake / VEH_DEF.wb / 2;
  near(r.tireLoad.fl[n], cornerWeight('front', VEH_DEF) + shift, 0.5, 'front tire load (lb)');
  near(r.tireLoad.rl[n], cornerWeight('rear', VEH_DEF) - shift, 0.5, 'rear tire load (lb)');
});

test('response: the answers do not move with a four times smaller time step', () => {
  const p = { ...SIM_DEF, kt: VEH_DEF.kt, Wu, track: { front: 2 * models.front.sw0.s0.cp[1], rear: 2 * models.rear.sw0.s0.cp[1] } };
  const peak = (rows) => Math.max(...rows.map((s) => Math.max(...s.tire)));
  for (const kind of ['heave', 'roll', 'brake']) near(peak(response(kind, vv, sims.ax, p, 0.0005)) / peak(response(kind, vv, sims.ax, p, 0.000125)), 1, 0.002, `${kind} peak tire load`);
});

test('one value, one answer: the optimizer, the checks, the hardpoint table and the sims agree', () => {
  const OPT = Opt.create(K, { rollCenter, mirrorState, fitShock, kingpinFacts, tieRodSearch, tireRect, bumpClearance, clone });
  for (const ax of AX) {
    const g = geo[ax], M = models[ax];
    const m = OPT.metrics(g, { ax, wb: VEH_DEF.wb, cgh: VEH_DEF.cgh, fpct: VEH_DEF.fpct, brake: SIM_DEF.brake, sprungCorner: cornerWeight(ax, VEH_DEF) - wuOf(ax) });
    near(m.travel, wheelTravel(M), 0.005, `${ax} wheel travel (in)`);
    near(m.toe, M.toeRange, 0.005, `${ax} bump steer (deg)`);
    near(m.rch, rcHeight(M.sw.s0), 1e-6, `${ax} roll center (in)`);
    near(m.mr, interp(seriesOf(M, 'mr'), 0), 0.001, `${ax} motion ratio`);
    near(m.width, axleWidth(g, M), 1e-9, `${ax} width (in)`);
    // Readouts' through-travel numbers
    const split = travelSplit(M), full = M.sw0.pts.at(-1);
    near(split.bump + split.droop, wheelTravel(M), 1e-9, `${ax} bump + droop travel (in)`);
    near(m.clearance, bumpClearance(g, full), 1e-4, `${ax} ground clearance at full bump (in)`);
    near(m.halfTrack, halfTrackSpan(M), 0.01, `${ax} half-track change over travel (in)`);
    near(m.shockForce, sims.ax[ax].Fsag, 0.05, `${ax} shock force at ride height (lb)`);
    const sag = checkSag(g, M)[0];
    near(rideFacts(g, M).sag, sag, 1e-9, `${ax} sag (%), hardpoint table`);
    near(sims.ax[ax].xs / g.shock.stroke * 100, sag, 0.01, `${ax} sag (%), sim model`);
  }
});

test('readouts: the roll axis at ride height runs through both ride-height roll centers', () => {
  const ra = rollAxis(rideState(models.front), rideState(models.rear), VEH_DEF);
  const rf = rcHeight(models.front.sw0.s0), rr = rcHeight(models.rear.sw0.s0);
  const byHeights = rollAxisFromHeights(rf, rr, VEH_DEF);
  near(ra.slope, byHeights.slope, 1e-9, 'roll axis slope (deg)');
  near(ra.arm, byHeights.arm, 1e-9, 'roll moment arm (in)');
  // the CG's moment arm, from the two heights weighted by the weight split
  near(ra.arm, VEH_DEF.cgh - (rf * VEH_DEF.fpct + rr * (100 - VEH_DEF.fpct)) / 100, 1e-9, 'roll moment arm, by weight split (in)');
});

test('travel limit: a shock longer than the linkage can follow is reported by end and cause', () => {
  for (const ax of AX) assert.deepEqual(limitFaults(models[ax]), [], `${ax} default travel is shock limited`);
  const g = clone(DEFAULTS.front);
  g.shock.stroke = 14; // far more stroke than the arms can swing through
  const M = buildModel(g), faults = limitFaults(M);
  assert.ok(faults.length > 0, 'the linkage stops first');
  assert.deepEqual(checkLimit(g, M), ['linkage', 'warn']);
  for (const f of faults) {
    assert.ok(['droop', 'bump'].includes(f.end) && ['geometry', 'angle'].includes(f.why), JSON.stringify(f));
    assert.equal(M.sw.lim[f.end].limited, f.why);
    assert.match(limitText(f), new RegExp(`^in ${f.end} `));
  }
});

test('wheel rate: the curve integrates back to the wheel force and starts from the ride-height rate', () => {
  for (const ax of AX) {
    const A = sims.ax[ax], rate = wheelRateSeries(A);
    // at ride height it is the rate the ride frequency and damping use
    near(interp(rate, 0), A.kw, 0.02 * A.kw, `${ax} rate at ride height`);
    // the force change from ride height to each end is the area under the rate curve (trapezoids)
    const area = (from, to) => {
      let sum = 0;
      for (let i = 1; i < rate.length; i++) {
        const a = Math.max(from, rate[i - 1][0]), b = Math.min(to, rate[i][0]);
        if (b > a) sum += (b - a) * (interp(rate, a) + interp(rate, b)) / 2;
      }
      return sum;
    };
    for (const end of [rate[0][0], rate[rate.length - 1][0]]) {
      const df = A.wheelSpring(end) - A.wheelSpring(0), lo = Math.min(0, end), hi = Math.max(0, end);
      near(Math.sign(end) * area(lo, hi), df, 0.02 * Math.abs(df) + 0.5, `${ax} force change to ${end.toFixed(2)} in`);
    }
    // a progressive air spring: stiffer at full bump than at ride height
    assert.ok(rate[rate.length - 1][1] > A.kw, `${ax} rate rises toward full bump`);
  }
});

test('camber in roll: adding the roll angle matches tilting the wheel\'s spin axis with the body', () => {
  for (const ax of AX) {
    const M = models[ax], ht = M.sw.s0.cp[1], lim = rollLimit(M);
    assert.ok(lim > 2, `${ax} rolls a few degrees before a wheel runs out of travel`);
    near(rollCamber(M, 0), M.sw.s0.camber, 0.01, `${ax} camber at no roll`);
    for (const phi of [-lim * 0.9, -2, 1, 3, lim * 0.9]) {
      // the left corner at its travel in the body's frame, then the body (and the wheel) turned phi about X
      const s = K.solve(M.S, thetaAt(M.sw, ht * Math.tan(phi * K.D2R)), 0);
      const a = K.norm(s.axis), r = phi * K.D2R;
      const az = -a[1] * Math.sin(r) + a[2] * Math.cos(r);
      near(rollCamber(M, phi), -Math.asin(az) * K.R2D, 0.03, `${ax} camber to the ground at ${phi.toFixed(2)}° roll`);
    }
    // the series spans full roll both ways, and the roll of a pair of opposite travels reads back
    const pts = rollCamberSeries(M);
    near(pts[0][0], -lim, 1e-9, `${ax} series start`);
    near(pts[pts.length - 1][0], lim, 1e-9, `${ax} series end`);
    near(rollOf(M, ht * Math.tan(2 * K.D2R), -ht * Math.tan(2 * K.D2R)), 2, 1e-9, `${ax} roll of opposite travels`);
  }
});

test('half-track change and caster through travel agree with the ride-height values and the mirrored corner', () => {
  for (const ax of AX) {
    const M = models[ax], F = rideFacts(geo[ax], M), t0 = M.sw.s0.cp[1];
    const ht = seriesOf(M, 'halfTrack').map((p) => p[1]);
    near(interp(seriesOf(M, 'halfTrack'), 0), 0, 1e-3, `${ax} half-track change at ride height`);
    near(Math.max(...ht) - Math.min(...ht), halfTrackSpan(M), 0.01, `${ax} half-track span`);
    near(interp(seriesOf(M, 'caster'), 0), F.caster, 0.01, `${ax} caster at ride height`);
    for (const p of M.sw.pts) {
      // half the track between the left corner and its mirror, from ride height
      near(p.halfTrack, (p.cp[1] - mirrorState(p).cp[1]) / 2 - t0, 1e-9, `${ax} half-track at ${p.travel.toFixed(2)} in`);
      // caster: the side-view lean of the ball joint line, top rearward +
      near(p.caster, Math.atan2(p.lbj[0] - p.ubj[0], p.ubj[2] - p.lbj[2]) * K.R2D, 1e-9, `${ax} caster at ${p.travel.toFixed(2)} in`);
    }
  }
});
