// Pure geometry helpers and the per-axle kinematic model built on the Kin engine.
import K from '../engine/kin.js';
import { D2R, R2D, TIRE_KEYS } from './constants.js';
import { architectureOf, pointKeys } from './suspensionArchitecture.js';
import { angleAtTravel, prepareModel, ridePose, solveModelFraction, solveModelTravel } from './suspensionModel.js';

export const mir = (p) => [p[0], -p[1], p[2]];

// Tire outline in the front (Y-Z) plane: four corners of a D × W rectangle around the wheel center.
export function tireRect(wc, axis, D, W) {
  let uy = axis[1], uz = axis[2];
  const l = Math.hypot(uy, uz) || 1; uy /= l; uz /= l;
  const vy = -uz, vz = uy, c = [wc[1], wc[2]];
  const P = (a, b) => [c[0] + a * W / 2 * uy + b * D / 2 * vy, c[1] + a * W / 2 * uz + b * D / 2 * vz];
  return [P(1, 1), P(1, -1), P(-1, -1), P(-1, 1)];
}

function viewBounds(g, pts) {
  let yMax = 0, zMin = 0, zMax = 0;
  pts.forEach((s) => {
    tireRect(s.wc, s.axis, g.tireDia, g.tireW).forEach((c) => { yMax = Math.max(yMax, Math.abs(c[0])); zMax = Math.max(zMax, c[1]); zMin = Math.min(zMin, c[1]); });
    zMin = Math.min(zMin, s.cp[2]);
  });
  if (architectureOf(g) === 'trailing-links') zMax = Math.max(zMax, ...Object.values(g.pts).map((p) => p[2]));
  else zMax = Math.max(zMax, g.pts.shkU[2], g.pts.ucaF[2], g.pts.ucaR[2]);
  return { yMax: yMax + 1.5, zMin: zMin - 1.5, zMax: zMax + 1.5 };
}

function intersect2(p1, p2, p3, p4) {
  const d1 = [p2[0] - p1[0], p2[1] - p1[1]], d2 = [p4[0] - p3[0], p4[1] - p3[1]];
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((p3[0] - p1[0]) * d2[1] - (p3[1] - p1[1]) * d2[0]) / den;
  return [p1[0] + t * d1[0], p1[1] + t * d1[1]];
}

// One arm in front view, at the contact patch's station x0: where the arm's plane (its two pivots and its ball joint)
// cuts the transverse plane x = x0, as two points [y, z]. With the pivot axis parallel to the centerline this is the
// usual pivot -> ball joint line; with a tilted axis (anti-dive, anti-squat) the line through the pivots' midpoint is
// not the arm's front-view line any more.
function armLine(pf, pr, bj, x0) {
  const n = K.cross(K.sub(pr, pf), K.sub(bj, pf));         // normal of the arm plane
  const dx = pr[0] - pf[0];
  const t = Math.abs(dx) > 1e-9 ? (x0 - pf[0]) / dx : 0.5;   // point of the pivot axis at x0
  const a = [pf[1] + t * (pr[1] - pf[1]), pf[2] + t * (pr[2] - pf[2])];
  return [a, [a[0] + n[2], a[1] - n[1]]];                    // the cut runs along n × x
}

// Front-view instant center of one corner: where the two arms' front-view lines meet.
function frontIC(s) {
  const x0 = s.cp[0];
  return intersect2(...armLine(s.lcaF, s.lcaR, s.lbj, x0), ...armLine(s.ucaF, s.ucaR, s.ubj, x0));
}

export function mirrorState(s) {
  if (s.arch === 'trailing-links') {
    const o = { ...s };
    for (const key of ['pivot', 'link1I', 'link1O', 'link2I', 'link2O', 'wc', 'shkL', 'shkU', 'cp', 'axis']) o[key] = mir(s[key]);
    o.links = s.links.map((l) => ({ inner: mir(l.inner), outer: mir(l.outer) }));
    // Angular velocity is an axial vector under reflection, unlike position and linear velocity.
    o.omega = [-s.omega[0], s.omega[1], -s.omega[2]];
    o.rotation = [s.rotation[0], -s.rotation[1], s.rotation[2], -s.rotation[3]];
    return o;
  }
  const o = {};
  for (const k of ['lbj', 'ubj', 'tro', 'tri', 'wc', 'shkL', 'shkU', 'cp', 'lcaF', 'lcaR', 'ucaF', 'ucaR']) o[k] = mir(s[k]);
  o.axis = [s.axis[0], -s.axis[1], s.axis[2]];
  o.camber = s.camber; o.toe = s.toe; o.shockLen = s.shockLen; o.travel = s.travel; o.theta = s.theta;
  return o;
}

// Front-view roll center from the left and (mirrored) right corner states.
export function rollCenter(L, R) {
  if (L.arch === 'trailing-links' || R.arch === 'trailing-links') {
    if (L.arch !== R.arch) return null;
    const line = (s) => {
      const v = K.cross(s.omega, K.sub(s.cp, s.pivot));
      if (Math.hypot(v[1], v[2]) < 1e-9) return null;
      const p = [s.cp[1], s.cp[2]], q = [p[0] + v[2], p[1] - v[1]];
      const ic = Math.abs(s.omega[0]) > 1e-9 ? [p[0] - v[2] / s.omega[0], p[1] + v[1] / s.omega[0]] : null;
      return { p, q, ic };
    };
    const a = line(L), b = line(R);
    if (!a || !b) return null;
    let rc = intersect2(a.p, a.q, b.p, b.q);
    // Coincident horizontal lines (the pure transverse-axis case) use the axle midpoint convention.
    if (!rc && Math.abs(a.q[1] - a.p[1]) < 1e-9 && Math.abs(b.q[1] - b.p[1]) < 1e-9 && Math.abs(a.p[1] - b.p[1]) < 1e-9) rc = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2];
    return { icL: a.ic, icR: b.ic, rc };
  }
  const icL = frontIC(L), icR = frontIC(R);
  if (!icL || !icR) return null;
  return { icL, icR, rc: intersect2([L.cp[1], L.cp[2]], icL, [R.cp[1], R.cp[2]], icR) };
}

export function interp(series, x) {
  if (!series.length || x < series[0][0] || x > series[series.length - 1][0]) return null;
  for (let i = 1; i < series.length; i++) {
    if (series[i][0] >= x) {
      const a = series[i - 1], b = series[i], u = (x - a[0]) / ((b[0] - a[0]) || 1);
      return a[1] + u * (b[1] - a[1]);
    }
  }
  return null;
}

export function lerpArr(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  const n = xs.length;
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
  const u = (x - xs[lo]) / ((xs[hi] - xs[lo]) || 1);
  return ys[lo] + u * (ys[hi] - ys[lo]);
}

// Moves the shock's upper eye in Z so the shock sits at the sag target. Mutates g; false if it cannot reach.
export function fitShock(g) {
  const L = g.shock.ext - g.sagTarget / 100 * g.shock.stroke;
  const sl = g.pts.shkL, su = g.pts.shkU;
  const dx = su[0] - sl[0], dy = su[1] - sl[1], r2 = L * L - dx * dx - dy * dy;
  if (r2 <= 0) return false;
  su[2] = +(sl[2] + Math.sqrt(r2)).toFixed(3);
  return true;
}

// ---------- per-axle model ----------

// Kinematic sweep and view bounds for one design. Throws if the linkage does not assemble.
export function buildModel(g, rack = 0) {
  const model = prepareModel(g, rack), { sw } = model;
  if (!sw.pts.length) throw new Error('the linkage does not assemble');
  let tMin = Infinity, tMax = -Infinity;
  sw.pts.forEach((p) => {
    tMin = Math.min(tMin, p.toe); tMax = Math.max(tMax, p.toe);
    const rc = rollCenter(p, mirrorState(p));
    p.rch = rc && rc.rc ? rc.rc[1] : NaN;
    p.halfTrack = halfTrackChange({ sw }, p);
    p.caster = model.arch === 'aarm' ? kingpinFacts(p.lbj, p.ubj, p.cp).caster : null;
  });
  // Sims and loads always run with the wheels straight.
  return { ...model, toeRange: tMax - tMin, bounds: viewBounds(g, sw.pts) };
}

export function staticFrac(M) {
  if (M.arch === 'trailing-links') return fracForTravel(M, 0);
  const lim = M.sw.lim, span = lim.bump.theta - lim.droop.theta;
  return span > 1e-9 ? -lim.droop.theta / span : 0.5;
}
export function fFromTheta(M, th) {
  if (M.arch === 'trailing-links') throw new Error('Trailing-arm motion is parameterized by wheel travel, not A-arm theta.');
  const lim = M.sw.lim, span = lim.bump.theta - lim.droop.theta;
  return span > 1e-9 ? (th - lim.droop.theta) / span : 0.5;
}

// Arm angle that gives wheel travel t on a sweep (clamped to its ends).
export function thetaAt(sw, t) {
  if (sw.s0.arch === 'trailing-links') throw new Error('Trailing-arm motion has no A-arm theta.');
  return angleAtTravel(sw, t);
}

export const fracForTravel = (M, t) => Math.max(0, Math.min(1, M.arch === 'trailing-links'
  ? (t - M.sw.pts[0].travel) / (M.sw.pts.at(-1).travel - M.sw.pts[0].travel)
  : fFromTheta(M, thetaAt(M.sw, t))));

// Left and right corner states at slider position f. In roll mode the right wheel moves opposite the left.
export function currentState(M, f, rack, mode) {
  const L = solveModelFraction(M, f, rack);
  const Rraw = mode === 'roll' ? solveModelTravel(M, -L.travel, { rack: -rack, clamp: true, display: true }) : solveModelFraction(M, f, -rack);
  return { L, R: mirrorState(Rraw), Rraw };
}

// Corner states for given left/right travel on the straight-ahead sweep (sim playback).
export function stateAtTravel(M, sL, sR) {
  const L = solveModelTravel(M, sL, { clamp: true }), Rr = solveModelTravel(M, sR, { clamp: true });
  return { L, R: mirrorState(Rr), Rraw: Rr };
}

export const rcOf = (cur) => {
  if (!cur) return null;
  const r = rollCenter(cur.L, cur.R);
  return r && r.rc ? r.rc : null;
};

export const seriesOf = (M, key) => M.sw.pts.filter((p) => Number.isFinite(p[key])).map((p) => [p.travel, p[key]]);

export const wheelTravel = (M) => M.sw.pts[M.sw.pts.length - 1].travel - M.sw.pts[0].travel;

// Wheel travel each way from ride height, wheels straight (in, both positive).
export const travelSplit = (M) => { const p = M.sw0.pts; return { bump: p[p.length - 1].travel, droop: -p[0].travel }; };

// The axle at ride height, wheels straight: left and right corner states.
export const rideState = (M) => ({ L: M.sw0.s0, R: mirrorState(M.sw0.s0) });

// Shock stroke used at a shock length, % of full stroke (0 = fully extended). At ride height this is the sag.
export const strokeUsedPct = (g, shockLen) => (g.shock.ext - shockLen) / g.shock.stroke * 100;

// Sideways move of the left contact patch from ride height (in, + = outboard) in corner state s.
export const halfTrackChange = (M, s) => s.cp[1] - M.sw.s0.cp[1];

// Camber in pure body roll. The body rolls phi (deg, + = leaning toward the left wheel, which is then the outside
// wheel of the turn) about the axle's centerline on the ground, with no heave: the left wheel moves (t/2)·tan(phi)
// into bump and the right as far into droop (t the ride-height track). The left wheel's camber to the ground is its
// camber to the body plus the roll (the same sum engine/simcore corner makes for the outside and inside wheels).
const rideHalfTrack = (M) => M.sw.s0.cp[1];
export function rollCamber(M, phi) {
  const c = interp(seriesOf(M, 'camber'), rideHalfTrack(M) * Math.tan(phi * D2R));
  return c === null ? null : c + phi;
}
// The most roll (deg) with both wheels inside their travel: the smaller of the bump and droop ends.
export function rollLimit(M) {
  const p = M.sw.pts, s = Math.min(p[p.length - 1].travel, -p[0].travel);
  return s > 0 ? Math.atan(s / rideHalfTrack(M)) * R2D : 0;
}
// Toe near ride height, where the car spends most of its time: within TOE_SPAN in of ride height each way,
// slope: the steepest toe change per inch of wheel travel between neighbouring sweep points (°/in, a magnitude), and
// bump: the toe change from ride height to TOE_SPAN in of bump per inch (°/in, + = toe-in). null where the travel
// doesn't reach that far.
export const TOE_SPAN = 2;
export function toeNearRide(M, span = TOE_SPAN) {
  const s = seriesOf(M, 'toe');
  const t0 = interp(s, 0), tb = interp(s, span), td = interp(s, -span);
  if (t0 === null || tb === null || td === null) return null;
  // the window's points, with its ends interpolated, so a coarse sweep still sees the whole window
  const pts = [[-span, td], ...s.filter(([x]) => x > -span && x < span), [span, tb]];
  let slope = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    if (dx > 1e-6) slope = Math.max(slope, Math.abs((pts[i][1] - pts[i - 1][1]) / dx));
  }
  return { slope, bump: (tb - t0) / span };
}

// rollCamber from full roll one way to full roll the other: [[phi, camber]].
export function rollCamberSeries(M, n = 61) {
  const lim = rollLimit(M);
  return Array.from({ length: n }, (_, i) => -lim + 2 * lim * i / (n - 1)).map((phi) => [phi, rollCamber(M, phi)]).filter((p) => p[1] !== null);
}
// The body roll (deg) of a left / right pair of wheel travels, as rollCamber takes it.
export const rollOf = (M, sL, sR) => Math.atan((sL - sR) / (2 * rideHalfTrack(M))) * R2D;

// Sideways move of the contact patch between its extremes over the whole travel, wheels straight (in).
export function halfTrackSpan(M) {
  let lo = Infinity, hi = -Infinity;
  M.sw0.pts.forEach((p) => { lo = Math.min(lo, p.cp[1]); hi = Math.max(hi, p.cp[1]); });
  return hi - lo;
}

// Ground clearance at full bump (in): the lowest arm point above the ground under the tire, which has risen by the
// bump travel. The frame pivots stay put; the ball joints are taken from the full-bump corner state sb.
// The points that can be lowest: the frame pivots where they are, the ball joints at full bump. [[key, z]].
const clearancePoints = (g, sb) => {
  const P = g.pts;
  if (architectureOf(g) === 'trailing-links') return [['pivot', P.pivot[2]], ['link1I', P.link1I[2]], ['link2I', P.link2I[2]], ['link1O', sb.link1O[2]], ['link2O', sb.link2O[2]], ['shkL', sb.shkL[2]]];
  return [['lcaF', P.lcaF[2]], ['lcaR', P.lcaR[2]], ['ucaF', P.ucaF[2]], ['ucaR', P.ucaR[2]], ['lbj', sb.lbj[2]], ['ubj', sb.ubj[2]]];
};
export const bumpClearance = (g, sb) => Math.min(...clearancePoints(g, sb).map((p) => p[1])) - sb.cp[2];
// Which point sets bumpClearance (its key: a pivot, or a ball joint at full bump).
export const bumpClearancePoint = (g, sb) => clearancePoints(g, sb).reduce((a, b) => (b[1] < a[1] ? b : a))[0];

export function axleWidth(g, M) {
  const s = M.sw0.s0;
  let m = 0;
  tireRect(s.wc, s.axis, g.tireDia, g.tireW).forEach((c) => { m = Math.max(m, c[0]); });
  return 2 * m;
}

// Roll axis through the front and rear roll centers, with the CG moment arm.
export function rollAxis(curF, curR, veh) {
  const rf = rcOf(curF), rr = rcOf(curR);
  if (!rf || !rr) return null;
  const xcg = veh.wb * veh.fpct / 100; // CG distance ahead of the rear axle
  const zAt = (x) => rr[1] + (rf[1] - rr[1]) * x / veh.wb;
  const yAt = (x) => rr[0] + (rf[0] - rr[0]) * x / veh.wb;
  const za = zAt(xcg);
  return { rf, rr, xcg, za, arm: veh.cgh - za, slope: Math.atan2(rf[1] - rr[1], veh.wb) * R2D, zAt, yAt };
}

// Kingpin inclination and caster (deg) of the steering axis through ball joints lbj -> ubj; with the contact patch
// cp, scrub radius and mechanical trail (in) where that axis meets the ground (z = 0).
export function kingpinFacts(lbj, ubj, cp) {
  const kp = K.sub(ubj, lbj);
  const ground = K.add(lbj, K.mul(kp, -lbj[2] / kp[2]));
  return {
    kpi: Math.atan2(-kp[1], kp[2]) * R2D,
    caster: Math.atan2(-kp[0], kp[2]) * R2D,
    scrub: cp[1] - ground[1],
    trail: ground[0] - cp[0],
  };
}

// Roll axis from the front and rear roll center heights (in): slope (° , + = front higher), its height under the CG and
// the roll moment arm (CG height above it). Same geometry as rollAxis, from heights alone.
export function rollAxisFromHeights(rf, rr, veh) {
  const za = rr + (rf - rr) * veh.fpct / 100; // the CG sits fpct% of the wheelbase ahead of the rear axle
  return { slope: Math.atan2(rf - rr, veh.wb) * R2D, za, arm: veh.cgh - za };
}

// The front and rear roll center heights that give a roll axis slope (°) and roll moment arm (in)
export function heightsForRollAxis(slope, arm, veh) {
  const d = veh.wb * Math.tan(slope * D2R), rr = veh.cgh - arm - d * veh.fpct / 100;
  return { rf: rr + d, rr };
}

// Ride-height numbers for the hardpoint editor (inches and degrees).
export function rideFacts(g, M) {
  if (M.arch === 'trailing-links') return { track: 2 * M.sw0.s0.cp[1],
    armLen: K.len(K.sub(g.wc, g.pts.pivot)), link1Len: M.S.lengths[0], link2Len: M.S.lengths[1],
    shockRide: M.S.shockStatic, shockMin: g.shock.ext - g.shock.stroke, sag: strokeUsedPct(g, M.S.shockStatic), toeRange: M.toeRange,
    kpi: null, caster: null, scrub: null, trail: null, steerArm: null };
  const P = g.pts, s = K.solve(M.S, 0, 0), S = M.S;
  const kp = K.sub(P.ubj, P.lbj);
  const u = K.norm(kp), v = K.sub(P.tro, P.lbj);
  const lower = armInfo(g, 'lower'), upper = armInfo(g, 'upper');
  return {
    track: 2 * s.cp[1],
    ...kingpinFacts(P.lbj, P.ubj, s.cp),
    lowerLen: lower.length, lowerAng: lower.angle, upperLen: upper.length, upperAng: upper.angle,
    tieRod: S.trLen,
    steerArm: K.len(K.sub(v, K.mul(u, K.dot(v, u)))),
    shockRide: S.shockStatic,
    shockMin: g.shock.ext - g.shock.stroke,
    sag: strokeUsedPct(g, S.shockStatic),
    toeRange: M.toeRange,
  };
}

// Grid search over the inner tie rod / toe link end (Y, Z) for the least toe change over the arm angles `ths`
// (coarse 0.25 in grid over ±3 in Y and ±4 in Z, then 0.02 in around the best). Returns { before, after, tri }.
export function tieRodSearch(g, ths, rack = 0) {
  const x = g.pts.tri[0];
  const swing = (y, z) => {
    const gg = JSON.parse(JSON.stringify(g)); gg.pts.tri = [x, y, z];
    let S; try { S = K.prepare(gg); } catch { return Infinity; }
    let mn = Infinity, mx = -Infinity;
    for (const t of ths) { const s = K.solve(S, t, rack); if (!s) return Infinity; mn = Math.min(mn, s.toe); mx = Math.max(mx, s.toe); }
    return mx - mn;
  };
  const before = swing(g.pts.tri[1], g.pts.tri[2]);
  let best = { c: before, y: g.pts.tri[1], z: g.pts.tri[2] };
  const y0 = best.y, z0 = best.z;
  for (let y = Math.max(1, y0 - 3); y <= y0 + 3; y += 0.25) for (let z = z0 - 4; z <= z0 + 4; z += 0.25) { const c = swing(y, z); if (c < best.c) best = { c, y, z }; }
  const yb = best.y, zb = best.z;
  for (let y = yb - 0.3; y <= yb + 0.3; y += 0.02) for (let z = zb - 0.3; z <= zb + 0.3; z += 0.02) { if (y < 1) continue; const c = swing(y, z); if (c < best.c) best = { c, y, z }; }
  return { before, after: best.c, tri: [x, +best.y.toFixed(2), +best.z.toFixed(2)] };
}

// Inner tie rod end for the least bump steer over a model's travel (17 positions, droop to bump).
export function bestInnerTieRod(g, M, rack) {
  if (architectureOf(g) !== 'aarm') throw new Error('A linked trailing arm has no separate toe link to fit.');
  const lim = M.sw.lim;
  const ths = Array.from({ length: 17 }, (_, i) => lim.droop.theta + (lim.bump.theta - lim.droop.theta) * i / 16);
  return tieRodSearch(g, ths, rack).tri;
}

// Moves the shock's lower eye onto the chosen arm, then refits the upper eye. Mutates g.
export function moveLowerEye(g, arm) {
  if (architectureOf(g) !== 'aarm') throw new Error('The trailing-arm shock eye is fixed to its rigid arm.');
  const P = g.pts;
  g.shockOn = arm;
  const a = arm === 'upper' ? [P.ucaF, P.ucaR, P.ubj, 0.62, 0.8] : [P.lcaF, P.lcaR, P.lbj, 0.55, 0.6];
  const inMid = [(a[0][1] + a[1][1]) / 2, (a[0][2] + a[1][2]) / 2];
  P.shkL = [+P.shkL[0].toFixed(2), +(inMid[0] + a[3] * (a[2][1] - inMid[0])).toFixed(2), +(inMid[1] + a[3] * (a[2][2] - inMid[1]) + a[4]).toFixed(2)];
  return fitShock(g);
}

export function sweepCsv(M) {
  const p = M.sw.pts;
  return ['travel_in,camber_deg,toe_deg,shock_len_in,motion_ratio,half_track_change_in']
    .concat(p.map((s) => [s.travel, s.camber, s.toe, s.shockLen, s.mr, halfTrackChange(M, s)].map((v) => v.toFixed(4)).join(',')))
    .join('\n');
}

// ---------- design editing helpers ----------

// Every point of a design that sits on the car (the hardpoints plus the wheel center), as [key, xyz].
export const designPoints = (g) => [...pointKeys(g).map((key) => [key, g.pts[key]]), ['wc', g.wc]];

// Height of the contact patch at ride height. The origin is the ground, so this should be 0.
export function groundGap(g) {
  const s = ridePose(g);
  return s ? s.cp[2] : 0;
}

// Moves every point of a design up by dz. Mutates g.
export function shiftZ(g, dz) {
  if (!dz) return g;
  designPoints(g).forEach(([, p]) => { p[2] = +(p[2] + dz).toFixed(4); });
  return g;
}

// Puts the tire back on the ground at ride height by moving the whole design up or down, if it is off by more
// than `tol` (static camber alone lifts the patch a few thousandths). Mutates g; returns the shift.
export function groundDesign(g, tol = 0.02) {
  let gap;
  try { gap = groundGap(g); } catch { return 0; }
  if (!Number.isFinite(gap) || Math.abs(gap) <= tol) return 0;
  shiftZ(g, -gap);
  return -gap;
}

// Gives a design the vehicle's tire sizes (veh.tires[ax]). A new diameter moves the whole design by the change in
// radius, so the contact patch stays on the ground and the wheel's travel is unchanged; a design that had no tire
// (a saved design or file, which leave tires to the vehicle) is grounded instead. Mutates g.
export function fitTires(g, tires) {
  const had = Number.isFinite(g.tireDia);
  if (had) shiftZ(g, (tires.tireDia - g.tireDia) / 2);
  TIRE_KEYS.forEach((k) => { g[k] = tires[k]; });
  if (!had) groundDesign(g);
  return g;
}

// Front-view facts about one A-arm at ride height: length from the pivot axis to the ball joint, and the
// front-view angle above horizontal going outboard (negative = ball joint below the pivots).
export function armInfo(g, arm) {
  const P = g.pts, [a, b, bj] = arm === 'upper' ? [P.ucaF, P.ucaR, P.ubj] : [P.lcaF, P.lcaR, P.lbj];
  const u = K.norm(K.sub(a, b)), v = K.sub(bj, b), perp = K.sub(v, K.mul(u, K.dot(v, u)));
  const mid = [(a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  return { length: K.len(perp), angle: Math.atan2(bj[2] - mid[1], bj[1] - mid[0]) * R2D };
}

// Hardpoints of both corners for CAD: one row per point, right corner mirrored. Inches.
export function hardpointCsv(g, ax, labels) {
  const rows = ['point,side,x_in,y_in,z_in'];
  labels.forEach(([k, label]) => {
    const p = k === 'wc' ? g.wc : g.pts[k];
    const q = (s) => `"${ax} ${label}",${s},${s === 'left' ? p.map((v) => v.toFixed(3)).join(',') : [p[0], -p[1], p[2]].map((v) => v.toFixed(3)).join(',')}`;
    rows.push(q('left'), q('right'));
  });
  return rows.join('\n');
}

// The optimizer's measurements (engine/optcore metrics) that apply to a linked trailing arm, from its model M (lib/
// suspensionModel states, wheel travel as the coordinate), with optcore's definitions: camber at the ends and its gain
// over ±1 in, roll center height and its movement over ±2 in heave and sideways shift at 2° roll, motion ratio and its
// progression, toe swing, half-track change, anti-squat (the wheel center's side-view path, inboard drive), width,
// ground clearance, shock eye height and unused stroke. Kingpin, caster, scrub, trail, arm gap and ball joints are an
// A-arm's and are left out. pivotTilt: the most the front joint tilts off a bolt running across the car (Y) through
// the travel (°): a rod end there turns freely about its bolt, so only this needs its misalignment rating.
// ctx: { ax, wb, cgh }.
export function trailingMetrics(g, M, ctx = {}) {
  const at = (t) => { try { return solveModelTravel(M, t); } catch { return null; } };
  const pts = M.sw0.pts, s0 = M.sw0.s0, sd = pts[0], sb = pts.at(-1);
  const rchOf = (s) => { const r = s && rollCenter(s, mirrorState(s)); return r && r.rc ? r.rc[1] : NaN; };
  const p1 = at(1), m1 = at(-1), rcs = [-2, -1, 0, 1, 2].map((t) => rchOf(at(t)));
  const dr = s0.cp[1] * Math.tan(2 * D2R), rl = at(dr), rr = at(-dr), rcRoll = rl && rr ? rollCenter(rl, mirrorState(rr)) : null;
  const h1 = at(0.5), h0 = at(-0.5);
  const anti = ctx.ax === 'rear' && h1 && h0 && ctx.wb > 0 && ctx.cgh > 0 ? -(h1.wc[0] - h0.wc[0]) / (h1.wc[2] - h0.wc[2]) * ctx.wb / ctx.cgh * 100 : NaN;
  const lim = M.sw0.lim, shockEnds = lim.droop.limited === 'shock' && lim.bump.limited === 'shock';
  // a vector fixed in the arm, rotated by the arm's pose quaternion [w, x, y, z] from ride height
  const turn = ([w, x, y, z], v) => {
    const t = K.mul(K.cross([x, y, z], v), 2);
    return K.add(K.add(v, K.mul(t, w)), K.cross([x, y, z], t));
  };
  const pivotTilt = Math.max(...pts.map((p) => Math.acos(Math.min(1, Math.abs(turn(p.rotation, [0, 1, 0])[1]))) * R2D));
  return {
    camB: sb.camber, camD: sd.camber,
    camGain: p1 && m1 ? (p1.camber - m1.camber) / (p1.wc[2] - m1.wc[2]) : NaN,
    rch: rchOf(s0), rcMove: rcs.every(Number.isFinite) ? Math.max(...rcs) - Math.min(...rcs) : NaN,
    rcLat: rcRoll && rcRoll.rc ? Math.abs(rcRoll.rc[0]) : NaN,
    travel: sb.travel - sd.travel, mr: s0.mr, mrProg: sb.mr / s0.mr,
    unused: shockEnds ? 0 : NaN, toe: M.toeRange, halfTrack: halfTrackSpan(M),
    anti, width: axleWidth(g, M), clearance: bumpClearance(g, sb), shockEye: g.pts.shkU[2], pivotTilt,
  };
}
