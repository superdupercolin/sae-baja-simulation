// The glossary's pictures of the car (features/notes ConceptView): each term drawn by the Whole car view's own
// renderer (lib/draw/scene3d renderScene) with the camera on the part it is about, the car posed for it (wheel travel,
// body roll, steering, heave) at phase u of a loop (0 to 1), and drawn over: the angle, point or path the term names,
// labeled with this car's own number. Every number comes from lib/geometry and the sims; this only draws them.
//   CONCEPTS[id]: { label (what the picture shows, for screen readers), still? (one pose), period? (ms a loop, else
//   4 s), front? (the front axle alone: a view along the axle, where the rear would sit behind it), cam: { yaw, pitch } (deg), focus(k) -> { at, span }, pose(k, u) -> pose, over(d, k, pose) }
//   k: the car (conceptCar), pose: { front: { sL, sR, rack }, rear: { sL, sR }, roll (deg, + leans toward the left
//   wheel), heave: { front, rear } (in, the body's rise over each axle), states } and d: the drawing kit (kit).
import K from '../../engine/kin.js';
import { D2R } from '../constants.js';
import { kingpinFacts, mirrorState, rollAxis, rollCamber, rollCenter, rollLimit } from '../geometry.js';
import { solveModelTravel } from '../suspensionModel.js';
import { alpha, font } from './canvas.js';
import { renderScene } from './scene3d.js';

const X = [1, 0, 0], Z = [0, 0, 1];
const ends = (M) => ({ droop: M.sw0.pts[0].travel, bump: M.sw0.pts.at(-1).travel });
// a loop through the travel: ride height, up to `k` of full bump, back, down to `k` of full droop, back
const swing = (M, u, k = 0.85) => { const s = Math.sin(2 * Math.PI * u), e = ends(M); return s >= 0 ? s * e.bump * k : -s * e.droop * k; };
const wave = (u) => Math.sin(2 * Math.PI * u);

// The car the views draw: the store's designs, models, vehicle and sims. null while a design doesn't assemble.
// metrics: each axle's engine/optcore metrics (anti-dive, anti-squat). The frame's tubes are left out: the
// renderer's outline between the pickups keeps a close view of a corner readable.
export function conceptCar({ geo, models, veh, sims, metrics }) {
  if (!geo || !models?.front || !models?.rear) return null;
  return { geo, models, veh, sims, metrics, wb: veh.wb };
}

// One axle's left and right states: travel each side, and the rack (front) with the right side its mirror
function axleState(M, sL, sR, rack = 0) {
  const steer = M.arch !== 'trailing-links' && rack ? rack : 0;
  const L = solveModelTravel(M, sL, { clamp: true, rack: steer }), Rr = solveModelTravel(M, sR, { clamp: true, rack: -steer });
  return { L, R: mirrorState(Rr), Rraw: Rr };
}
function posed(k, p) {
  const f = p.front || {}, r = p.rear || {};
  return { ...p, states: { front: axleState(k.models.front, f.sL ?? 0, f.sR ?? f.sL ?? 0, f.rack), rear: axleState(k.models.rear, r.sL ?? 0, r.sR ?? r.sL ?? 0) } };
}
// The body's motion for a pose: roll about the axle centerline on the ground, and heave over each axle
function bodyMove(k, p) {
  if (!p.roll && !p.heave) return undefined;
  const a = -(p.roll || 0) * D2R, c = Math.cos(a), s = Math.sin(a), h = p.heave || { front: 0, rear: 0 };
  return (q) => { const z = q[2] + h.rear + (h.front - h.rear) * q[0] / k.wb; return [q[0], q[1] * c - z * s, q[1] * s + z * c]; };
}
// both front wheels at travel s, the body come down over them by s so the tires stay on the ground (pitching about
// the rear axle, so a side view keeps the rear wheels on the ground too)
const settle = (s) => ({ heave: { front: -s, rear: 0 }, front: { sL: s } });
const roll = (k, ax, phi) => { const s = rideHalf(k, ax) * Math.tan(phi * D2R); return { sL: s, sR: -s }; };
const rideHalf = (k, ax) => k.models[ax].sw0.s0.cp[1];

// Drawing over the car: points are the car's (on the body, moved with it) unless world: true
function kit(ctx, proj, C, xo) {
  // box: where the kit has drawn (px, [x0, y0, x1, y1]), so a picture can be framed by its marks too (drawConcept)
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (x0, y0, x1 = x0, y1 = y0) => { box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0); box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1); };
  const at = (p, world) => { const A = world ? proj.Pw(p) : proj.P(p); grow(A[0], A[1]); return A; };
  const ink = C.accent, ref = C['ink-2'];
  const line = (a, b, { col = ink, w = 2, dash, world } = {}) => {
    const A = at(a, world), B = at(b, world);
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]);
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]);
  };
  const path = (pts, { col = ink, w = 2, dash, world } = {}) => {
    ctx.beginPath(); pts.forEach((p, i) => { const A = at(p, world); if (i) ctx.lineTo(A[0], A[1]); else ctx.moveTo(A[0], A[1]); });
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.lineJoin = 'round'; ctx.stroke(); ctx.setLineDash([]);
  };
  const dot = (p, { col = ink, r = 4, world } = {}) => {
    const A = at(p, world);
    grow(A[0] - r - 2, A[1] - r - 2, A[0] + r + 2, A[1] + r + 2);
    ctx.beginPath(); ctx.arc(A[0], A[1], r + 2, 0, 7); ctx.fillStyle = C.surface; ctx.fill();
    ctx.beginPath(); ctx.arc(A[0], A[1], r, 0, 7); ctx.fillStyle = col; ctx.fill();
  };
  // a label on a soft pill, offset (dx, dy) pixels from the point
  const label = (p, text, { dx = 8, dy = -8, align = 'left', world, col = C.ink } = {}) => {
    const A = at(p, world);
    ctx.font = font(C, 'small', 600); ctx.textAlign = align; ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width, x = A[0] + dx, y = A[1] + dy, x0 = align === 'left' ? x - 4 : align === 'right' ? x - w - 4 : x - w / 2 - 4;
    grow(x0, y - 9, x0 + w + 8, y + 9);
    ctx.fillStyle = alpha(C.surface, 0.85); ctx.beginPath(); ctx.roundRect(x0, y - 9, w + 8, 18, 5); ctx.fill();
    ctx.fillStyle = col; ctx.fillText(text, x, y);
  };
  // an arc at `c` from direction a to direction b (3D, through the projection), radius r px, labeled at its middle
  const arc = (c, a, b, text, { r = 34, world, dx = 6, dy = -4 } = {}) => {
    const C0 = at(c, world), A = at(K.add(c, a), world), B = at(K.add(c, b), world);
    const t0 = Math.atan2(A[1] - C0[1], A[0] - C0[0]), t1 = Math.atan2(B[1] - C0[1], B[0] - C0[0]);
    let d = t1 - t0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    grow(C0[0] - r, C0[1] - r, C0[0] + r, C0[1] + r);
    ctx.beginPath(); ctx.arc(C0[0], C0[1], r, t0, t0 + d, d < 0); ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.stroke();
    if (text) {
      const tm = t0 + d / 2, P0 = [C0[0] + Math.cos(tm) * (r + 4), C0[1] + Math.sin(tm) * (r + 4)];
      ctx.font = font(C, 'small', 600); ctx.textBaseline = 'middle'; ctx.textAlign = Math.cos(tm) >= 0 ? 'left' : 'right';
      const w = ctx.measureText(text).width, x = P0[0] + (Math.cos(tm) >= 0 ? dx : -dx), y = P0[1] + dy;
      grow(Math.cos(tm) >= 0 ? x - 4 : x - w - 4, y - 9, Math.cos(tm) >= 0 ? x + w + 4 : x + 4, y + 9);
      ctx.fillStyle = alpha(C.surface, 0.85); ctx.beginPath(); ctx.roundRect(Math.cos(tm) >= 0 ? x - 4 : x - w - 4, y - 9, w + 8, 18, 5); ctx.fill();
      ctx.fillStyle = C.ink; ctx.fillText(text, x, y);
    }
  };
  // a dimension between two points, ticks at the ends, its text at the middle
  const dim = (a, b, text, opts = {}) => {
    line(a, b, { ...opts, w: 1.5 });
    const A = at(a, opts.world), B = at(b, opts.world), n = [B[1] - A[1], A[0] - B[0]], l = Math.hypot(n[0], n[1]) || 1, t = [n[0] / l * 5, n[1] / l * 5];
    [A, B].forEach((E) => { ctx.beginPath(); ctx.moveTo(E[0] - t[0], E[1] - t[1]); ctx.lineTo(E[0] + t[0], E[1] + t[1]); ctx.strokeStyle = opts.col || ink; ctx.lineWidth = 1.5; ctx.stroke(); });
    if (text) label(K.mul(K.add(a, b), 0.5), text, { world: opts.world, align: 'center', dx: opts.dx ?? 0, dy: opts.dy ?? -12 });
  };
  const T = (ax, p) => [p[0] + (ax === 'front' ? xo : 0), p[1], p[2]];
  return { line, path, dot, label, arc, dim, T, ink, ref, C, box };
}

const sgn = (v, d = 1) => `${v > 0.5 * 10 ** -d ? '+' : v < -0.5 * 10 ** -d ? '−' : ''}${Math.abs(v).toFixed(d)}`;
// the wheel's up direction in its own plane, seen from the front, for a corner state (either side)
const wheelUp = (s) => K.norm(s.axis[1] >= 0 ? K.cross(X, s.axis) : K.cross(s.axis, X));
// where a wheel heads in the top view, for a corner state (either side)
const heading = (s) => K.norm(s.axis[1] >= 0 ? K.cross(s.axis, Z) : K.cross(Z, s.axis));
const R = (k, ax) => k.geo[ax].tireDia / 2;

// A wheel's plane seen from the front, through its center
const wheelPlane = (d, wc, up, r, world) => d.line(K.add(wc, K.mul(up, -r * 1.1)), K.add(wc, K.mul(up, r * 1.15)), { w: 2.5, world });

export const CONCEPTS = {
  camber: {
    front: true,
    label: 'The left front wheel from the front, moving through its travel, its camber against vertical',
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front'), R(k, 'front')], span: R(k, 'front') * 3.2 }),
    pose: (k, u) => settle(swing(k.models.front, u)),
    over(d, k, p) {
      const s = p.states.front.L, wc = d.T('front', s.wc), r = R(k, 'front');
      d.line(K.add(wc, [0, 0, -r * 1.1]), K.add(wc, [0, 0, r * 1.15]), { col: d.ref, w: 1.5, dash: [5, 4] });
      wheelPlane(d, wc, wheelUp(s), r);
      d.arc(wc, [0, 0, r], K.mul(wheelUp(s), r), `${sgn(s.camber, 1)}°`, { r: 46 });
      d.label(K.add(wc, [0, 0, -r]), `${sgn(s.travel, 1)} in travel`, { dy: 14, align: 'center', dx: 0 });
    },
  },
  rollCamber: {
    front: true,
    label: 'The front axle from the front as the body rolls, each tire\'s camber to the ground',
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, 0, R(k, 'front')], span: rideHalf(k, 'front') * 2.6 }),
    pose(k, u) {
      const phi = Math.min(rollLimit(k.models.front), rollLimit(k.models.rear), 6) * 0.9 * wave(u);
      return { roll: phi, front: roll(k, 'front', phi), rear: roll(k, 'rear', phi) };
    },
    over(d, k, p) {
      const M = k.models.front, move = bodyMove(k, p) || ((q) => q);
      ['L', 'R'].forEach((side) => {
        const s = p.states.front[side], wc = move(d.T('front', s.wc)), r = R(k, 'front');
        const up = K.norm(K.sub(move(K.add(d.T('front', s.wc), wheelUp(s))), wc));
        d.line(K.add(wc, [0, 0, -r * 1.1]), K.add(wc, [0, 0, r * 1.15]), { col: d.ref, w: 1.5, dash: [5, 4], world: true });
        wheelPlane(d, wc, up, r, true);
        const toGround = rollCamber(M, side === 'L' ? p.roll : -p.roll);
        d.arc(wc, [0, 0, r], K.mul(up, r), `${sgn(toGround, 1)}°`, { r: 40, world: true });
      });
      d.label([k.wb, 0, R(k, 'front') * 2.4], `Body roll ${sgn(p.roll, 1)}°`, { world: true, align: 'center', dx: 0 });
    },
  },
  toe: {
    front: true,
    label: 'The left front wheel from above as the steering turns a little, its toe against straight ahead',
    cam: { yaw: 0, pitch: 89 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front'), R(k, 'front')], span: R(k, 'front') * 3 }),
    pose: (k, u) => ({ front: { sL: 0, rack: 0.35 * wave(u) } }),
    over(d, k, p) {
      const s = p.states.front.L, wc = d.T('front', s.wc), r = R(k, 'front');
      d.line(K.add(wc, [-r * 1.2, 0, 0]), K.add(wc, [r * 1.3, 0, 0]), { col: d.ref, w: 1.5, dash: [5, 4] });
      d.line(K.add(wc, K.mul(heading(s), -r * 1.1)), K.add(wc, K.mul(heading(s), r * 1.2)), { w: 2.5 });
      d.arc(wc, [r, 0, 0], K.mul(heading(s), r), `toe ${sgn(s.toe, 2)}°`, { r: 52 });
    },
  },
  bumpSteer: {
    front: true,
    label: 'The left front wheel from above moving through its travel, its toe change drawn 20 times larger',
    cam: { yaw: 0, pitch: 89 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front'), R(k, 'front')], span: R(k, 'front') * 3 }),
    pose: (k, u) => settle(swing(k.models.front, u, 1)),
    over(d, k, p) {
      const s = p.states.front.L, s0 = k.models.front.sw0.s0, wc = d.T('front', s.wc), r = R(k, 'front');
      // the toe change from ride height, drawn 20 times larger so a fraction of a degree shows
      const dt = (s.toe - s0.toe) * 20 * D2R, dir = [Math.cos(dt), Math.sin(-dt), 0];
      d.line(K.add(wc, [-r * 1.2, 0, 0]), K.add(wc, [r * 1.3, 0, 0]), { col: d.ref, w: 1.5, dash: [5, 4] });
      d.line(wc, K.add(wc, K.mul(dir, r * 1.3)), { w: 2.5 });
      d.label(K.add(wc, K.mul(dir, r * 1.3)), `${sgn(s.toe - s0.toe, 2)}° at ${sgn(s.travel, 1)} in (drawn 20×)`, { dy: -14 });
    },
  },
  halfTrack: {
    front: true,
    label: 'The left front wheel from the front moving through its travel, its contact patch sliding sideways',
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front'), R(k, 'front') * 0.9], span: R(k, 'front') * 3.4 }),
    pose: (k, u) => settle(swing(k.models.front, u, 1)),
    over(d, k, p) {
      const M = k.models.front, s = p.states.front.L, y0 = M.sw0.s0.cp[1];
      // the contact patch's path as the wheel moves, laid on the ground
      d.path(M.sw0.pts.map((q) => d.T('front', q.cp)), { col: d.ref, w: 1.5, dash: [4, 3] });
      d.line(d.T('front', [s.cp[0], y0, s.cp[2]]), d.T('front', s.cp), { w: 3 });
      d.dot(d.T('front', s.cp));
      d.label(d.T('front', s.cp), `${sgn(s.cp[1] - y0, 2)} in`, { dy: 16 });
    },
  },
  kpi: {
    front: true,
    label: 'The left front wheel from the front, the steering axis through its ball joints leaning in',
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front') * 0.95, R(k, 'front')], span: R(k, 'front') * 3.2 }),
    pose: (k, u) => ({ front: { sL: 0, rack: 0.8 * wave(u) } }),
    over(d, k, p) {
      const s = p.states.front.L, f = kingpinFacts(s.lbj, s.ubj, s.cp), kp = K.norm(K.sub(s.ubj, s.lbj));
      const g = K.add(s.lbj, K.mul(kp, -s.lbj[2] / kp[2]));
      d.line(d.T('front', g), d.T('front', K.add(s.ubj, K.mul(kp, 4))), { w: 2.5 });
      d.line(d.T('front', g), d.T('front', [g[0], g[1], s.ubj[2] + 4]), { col: d.ref, w: 1.5, dash: [5, 4] });
      d.arc(d.T('front', g), [0, 0, 10], K.mul(kp, 10), `KPI ${f.kpi.toFixed(1)}°`, { r: 40, dx: 10 });
      [s.lbj, s.ubj].forEach((q) => d.dot(d.T('front', q), { r: 3.5 }));
    },
  },
  scrub: {
    front: true,
    label: 'The left front wheel from the front, the gap on the ground between the steering axis and the tire',
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front') * 0.95, R(k, 'front') * 0.7], span: R(k, 'front') * 3 }),
    pose: (k, u) => ({ front: { sL: 0, rack: 0.8 * wave(u) } }),
    over(d, k, p) {
      const s = p.states.front.L, f = kingpinFacts(s.lbj, s.ubj, s.cp), kp = K.norm(K.sub(s.ubj, s.lbj));
      const g = K.add(s.lbj, K.mul(kp, -s.lbj[2] / kp[2]));
      d.line(d.T('front', g), d.T('front', K.add(s.ubj, K.mul(kp, 3))), { w: 2 });
      d.dot(d.T('front', g), { r: 3.5 }); d.dot(d.T('front', s.cp), { col: d.C.front, r: 3.5 });
      d.dim(d.T('front', [g[0], g[1], -1.2]), d.T('front', [g[0], s.cp[1], -1.2]), `scrub ${sgn(f.scrub, 2)} in`, { dy: 16 });
    },
  },
  caster: {
    label: 'The left front wheel from the side as it steers, the steering axis leaning back',
    cam: { yaw: -90, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front'), R(k, 'front')], span: R(k, 'front') * 3 }),
    pose: (k, u) => ({ front: { sL: 0, rack: 0.8 * wave(u) } }),
    over(d, k, p) {
      const s = p.states.front.L, f = kingpinFacts(s.lbj, s.ubj, s.cp), kp = K.norm(K.sub(s.ubj, s.lbj));
      const g = K.add(s.lbj, K.mul(kp, -s.lbj[2] / kp[2]));
      d.line(d.T('front', g), d.T('front', K.add(s.ubj, K.mul(kp, 4))), { w: 2.5 });
      d.line(d.T('front', g), d.T('front', [g[0], g[1], s.ubj[2] + 4]), { col: d.ref, w: 1.5, dash: [5, 4] });
      d.arc(d.T('front', g), [0, 0, 10], K.mul(kp, 10), `caster ${sgn(f.caster, 1)}°`, { r: 40, dx: 10 });
      [s.lbj, s.ubj].forEach((q) => d.dot(d.T('front', q), { r: 3.5 }));
    },
  },
  trail: {
    label: 'The left front wheel from the side, the gap on the ground between the steering axis and the tire',
    still: true,
    cam: { yaw: -90, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front'), R(k, 'front') * 0.7], span: R(k, 'front') * 2.6 }),
    pose: () => ({}),
    over(d, k, p) {
      const s = p.states.front.L, f = kingpinFacts(s.lbj, s.ubj, s.cp), kp = K.norm(K.sub(s.ubj, s.lbj));
      const g = K.add(s.lbj, K.mul(kp, -s.lbj[2] / kp[2]));
      d.line(d.T('front', g), d.T('front', K.add(s.ubj, K.mul(kp, 3))), { w: 2 });
      d.dot(d.T('front', g), { r: 3.5 }); d.dot(d.T('front', s.cp), { col: d.C.front, r: 3.5 });
      d.dim(d.T('front', [g[0], s.cp[1], -1.2]), d.T('front', [s.cp[0], s.cp[1], -1.2]), `trail ${sgn(f.trail, 2)} in`, { dy: 16 });
    },
  },
  travel: {
    front: true,
    label: 'The left front wheel from the front, moving from full droop to full bump',
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front'), R(k, 'front') * 1.2], span: R(k, 'front') * 4 }),
    pose: (k, u) => settle(swing(k.models.front, u, 1)),
    over(d, k, p) {
      const M = k.models.front, s = p.states.front.L, s0 = M.sw0.s0, e = ends(M), x = s.wc[0], y = s0.wc[1] + R(k, 'front') + 2;
      d.line(d.T('front', [x, y, s0.wc[2] + e.droop]), d.T('front', [x, y, s0.wc[2] + e.bump]), { col: d.ref, w: 1.5 });
      [e.droop, 0, e.bump].forEach((t) => d.line(d.T('front', [x, y - 1.2, s0.wc[2] + t]), d.T('front', [x, y + 1.2, s0.wc[2] + t]), { col: d.ref, w: 1.5 }));
      d.dot(d.T('front', [x, y, s0.wc[2] + s.travel]));
      d.line(d.T('front', [x, s.wc[1], s.wc[2]]), d.T('front', [x, y, s0.wc[2] + s.travel]), { w: 1.5, dash: [3, 3] });
      d.label(d.T('front', [x, y, s0.wc[2] + s.travel]), `${sgn(s.travel, 1)} in`, { dx: 10, dy: 0 });
    },
  },
  motionRatio: {
    front: true,
    label: 'The left front corner from the front moving through its travel, the shock\'s movement against the wheel\'s',
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front') * 0.6, R(k, 'front') * 1.4], span: R(k, 'front') * 3.8 }),
    pose: (k, u) => settle(swing(k.models.front, u, 0.9)),
    over(d, k, p) {
      const M = k.models.front, s = p.states.front.L, s0 = M.sw0.s0;
      d.line(d.T('front', s.shkU), d.T('front', s.shkL), { col: d.C.shock, w: 5 });
      d.label(d.T('front', K.mul(K.add(s.shkU, s.shkL), 0.5)), `shock ${sgn(s0.shockLen - s.shockLen, 2)} in`, { dx: -10, align: 'right' });
      d.label(d.T('front', s.wc), `wheel ${sgn(s.travel, 2)} in`, { dx: 12, dy: -18 });
      const mr = M.sw0.pts.reduce((a, q) => (Math.abs(q.travel - s.travel) < Math.abs(a.travel - s.travel) ? q : a)).mr;
      d.label(d.T('front', [s.wc[0], s.wc[1], s.wc[2] - R(k, 'front')]), `ratio here ${mr.toFixed(2)}`, { dy: 16, align: 'center', dx: 0 });
    },
  },
  sag: {
    front: true,
    label: 'The left front shock at ride height beside a gauge of its stroke',
    still: true,
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front') * 0.55, R(k, 'front') * 1.5], span: R(k, 'front') * 3.4 }),
    pose: () => ({}),
    over(d, k, p) { shockGauge(d, k, p.states.front.L); },
  },
  stroke: {
    front: true,
    label: 'The left front shock compressing to full bump beside a gauge of its stroke',
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front') * 0.55, R(k, 'front') * 1.5], span: R(k, 'front') * 3.4 }),
    pose: (k, u) => settle(Math.max(0, wave(u)) * ends(k.models.front).bump),
    over(d, k, p) { shockGauge(d, k, p.states.front.L); },
  },
  heave: {
    label: 'The car from the side bobbing on its springs at each axle\'s ride frequency',
    period: 2000,
    cam: { yaw: -90, pitch: 4 },
    focus: (k) => ({ at: [k.wb / 2, 0, R(k, 'rear') * 1.6], span: k.wb * 1.35 }),
    // the body bobbing at each axle's own ride frequency, in real time over a 2 s loop (so the rates differ)
    pose(k, u) {
      const f = (ax) => k.sims?.ax?.[ax]?.freq ?? 2, t = u * 2, a = 1.6;
      const zf = a * Math.sin(2 * Math.PI * f('front') * t), zr = a * Math.sin(2 * Math.PI * f('rear') * t);
      return { heave: { front: zf, rear: zr }, front: { sL: -zf }, rear: { sL: -zr } };
    },
    over(d, k, p) {
      ['front', 'rear'].forEach((ax) => {
        const s = p.states[ax].L, f = k.sims?.ax?.[ax]?.freq;
        if (f) d.label(K.add(d.T(ax, s.wc), [0, 0, R(k, ax) + 2]), `${f.toFixed(2)} Hz`, { world: false, align: 'center', dx: 0 });
      });
    },
  },
  rollCenter: {
    front: true,
    label: 'The front axle from the front, the arms\' lines meeting at the roll center',
    still: true,
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, 0, R(k, 'front') * 0.9], span: rideHalf(k, 'front') * 2.7 }),
    pose: () => ({}),
    over(d, k, p) {
      const st = p.states.front, rc = rollCenter(st.L, st.R);
      if (!rc || !rc.rc) return;
      const yz = (q) => d.T('front', [st.L.wc[0], q[0], q[1]]);
      // each side: the arms' front-view lines out to the instant center, and the contact patch to it
      [[st.L, rc.icL], [st.R, rc.icR]].forEach(([s, ic]) => {
        if (!ic) return;
        [s.ubj, s.lbj].forEach((bj) => d.line(d.T('front', bj), yz(ic), { col: d.ref, w: 1.25, dash: [4, 3] }));
        d.line(d.T('front', s.cp), yz(ic), { w: 1.5 });
        d.dot(yz(ic), { col: d.ref, r: 3 });
      });
      d.dot(yz(rc.rc), { r: 5 });
      d.label(yz(rc.rc), `roll center ${rc.rc[1].toFixed(1)} in`, { dy: -16, align: 'center', dx: 0 });
    },
  },
  rollAxis: {
    label: 'The whole car, the roll axis through the front and rear roll centers, and the CG above it',
    still: true,
    cam: { yaw: -58, pitch: 14 },
    focus: (k) => ({ at: [k.wb / 2, 0, k.veh.cgh * 0.6], span: k.wb * 1.6 }),
    pose: () => ({}),
    axis: true,
    over() {},
  },
  bodyRoll: {
    front: true,
    label: 'The car from the front rolling as it does in the Corner test',
    cam: { yaw: 0, pitch: 3 },
    focus: (k) => ({ at: [k.wb, 0, k.veh.cgh * 0.7], span: rideHalf(k, 'front') * 2.8 }),
    pose(k, u) {
      const c = k.sims?.corner?.rows?.at(-1), phi = (c?.phi ?? 3) * wave(u);
      return { roll: phi, front: roll(k, 'front', phi), rear: roll(k, 'rear', phi) };
    },
    over(d, k, p) {
      const c = k.sims?.corner?.rows?.at(-1);
      d.label([k.wb, 0, k.veh.cgh * 1.5], `${sgn(p.roll, 1)}°${c ? ` of ${c.phi.toFixed(1)}° at ${c.ay.toFixed(2)} g` : ''}`, { world: true, align: 'center', dx: 0 });
    },
  },
  anti: {
    label: 'The car from the side, each wheel\'s path through its travel and the swing arm square to it',
    cam: { yaw: -90, pitch: 2 },
    focus: (k) => ({ at: [k.wb / 2, rideHalf(k, 'rear'), k.veh.cgh * 0.6], span: k.wb * 1.3 }),
    pose: (k, u) => ({ front: { sL: swing(k.models.front, u, 0.5) }, rear: { sL: swing(k.models.rear, u, 0.5) } }),
    over(d, k, p) {
      // each wheel's side-view path near ride height (the contact patch at the front, for outboard brakes; the wheel
      // center at the rear, for inboard drive) and the swing arm square to it. Anti is that arm's slope against the
      // line to the CG height over the other axle (100%), dashed.
      const y = rideHalf(k, 'rear');
      [['front', 'cp', 0, 'anti-dive'], ['rear', 'wc', k.wb, 'anti-squat']].forEach(([ax, key, other, name]) => {
        const pts = k.models[ax].sw0.pts.filter((q) => Math.abs(q.travel) <= 2.5).map((q) => d.T(ax, q[key]));
        if (pts.length < 2) return;
        d.path(pts, { w: 2.5 });
        d.dot(d.T(ax, p.states[ax].L[key]), { r: 3.5 });
        const a = pts[0], b = pts.at(-1), o = d.T(ax, k.models[ax].sw0.s0[key]), toward = ax === 'front' ? -1 : 1;
        const n = K.norm([(b[2] - a[2]) * toward, 0, -(b[0] - a[0]) * toward]), len = k.wb * 0.55;
        d.line(o, K.add(o, K.mul(n[0] * toward >= 0 ? n : K.mul(n, -1), len)), { w: 1.5, dash: [6, 4] });
        d.line(d.T(ax, k.models[ax].sw0.s0.cp), [other, y, k.veh.cgh], { col: d.ref, w: 1.25, dash: [3, 3], world: true });
        const v = k.metrics?.[ax]?.anti;
        if (Number.isFinite(v)) d.label(o, `${name} ${Math.round(v)}%`, { dy: 22, align: 'center', dx: 0 });
      });
      d.dot([k.wb * k.veh.fpct / 100, y, k.veh.cgh], { world: true, col: d.ref, r: 3 });
    },
  },
  dims: {
    label: 'The car from the side, its wheelbase and CG height',
    still: true,
    cam: { yaw: -90, pitch: 4 },
    focus: (k) => ({ at: [k.wb / 2, 0, k.veh.cgh * 0.6], span: k.wb * 1.6 }),
    pose: () => ({}),
    over(d, k) {
      const xcg = k.wb * k.veh.fpct / 100, y = rideHalf(k, 'rear') + 4;
      d.dim([0, y, -2], [k.wb, y, -2], `wheelbase ${k.wb.toFixed(1)} in`, { world: true, dy: 14 });
      d.dim([xcg, 0, 0], [xcg, 0, k.veh.cgh], `CG ${k.veh.cgh.toFixed(1)} in`, { world: true, dx: 46, dy: 0 });
      d.dot([xcg, 0, k.veh.cgh], { world: true, r: 5 });
    },
  },
  track: {
    front: true,
    label: 'The front axle from the front, the track between the contact patches',
    still: true,
    cam: { yaw: 0, pitch: 3 },
    focus: (k) => ({ at: [k.wb, 0, R(k, 'front')], span: rideHalf(k, 'front') * 2.6 }),
    pose: () => ({}),
    over(d, k, p) {
      const st = p.states.front;
      d.dim(d.T('front', [st.L.cp[0], st.R.cp[1], -1.5]), d.T('front', [st.L.cp[0], st.L.cp[1], -1.5]), `track ${(st.L.cp[1] - st.R.cp[1]).toFixed(1)} in`, { dy: 16 });
    },
  },
  clearance: {
    front: true,
    label: 'The left front corner at full bump from the front, the lowest arm point above the ground',
    still: true,
    cam: { yaw: 0, pitch: 2 },
    focus: (k) => ({ at: [k.wb, rideHalf(k, 'front') * 0.55, R(k, 'front') * 0.9], span: R(k, 'front') * 3.8 }),
    pose: (k) => settle(ends(k.models.front).bump),
    over(d, k, p) {
      const s = p.states.front.L, g = k.geo.front, ground = s.cp[2];
      // the ground the tire sits on at full bump, and the lowest arm point above it
      const pts = [g.pts.lcaF, g.pts.lcaR, g.pts.ucaF, g.pts.ucaR, s.lbj, s.ubj];
      const low = pts.reduce((a, q) => (q[2] < a[2] ? q : a));
      d.line(d.T('front', [s.cp[0], -2, ground]), d.T('front', [s.cp[0], s.cp[1] + R(k, 'front'), ground]), { col: d.ref, w: 1.5, dash: [5, 4] });
      d.dim(d.T('front', [s.cp[0], low[1], ground]), d.T('front', [s.cp[0], low[1], low[2]]), `${(low[2] - ground).toFixed(1)} in`, { dx: 40, dy: 0 });
      d.dot(d.T('front', low), { r: 4 });
    },
  },
};

// The shock beside a ruler of its stroke: full extension, the share in use now, and the 90% warning mark
function shockGauge(d, k, s) {
  const g = k.geo.front, u = K.norm(K.sub(s.shkL, s.shkU)), side = K.norm(K.cross(u, X)), off = K.mul(side, -2.2);
  const at = (x) => d.T('front', K.add(K.add(s.shkU, K.mul(u, g.shock.ext - x)), off)), used = g.shock.ext - s.shockLen;
  d.line(d.T('front', s.shkU), d.T('front', s.shkL), { col: d.C.shock, w: 5 });
  d.line(at(0), at(g.shock.stroke), { col: d.ref, w: 1.5 });
  d.line(at(0), at(Math.min(used, g.shock.stroke)), { w: 4 });
  d.line(at(0.9 * g.shock.stroke), K.add(at(0.9 * g.shock.stroke), K.mul(side, -1.2)), { col: d.C.warn, w: 2 });
  d.label(at(Math.min(used, g.shock.stroke)), `${Math.round(used / g.shock.stroke * 100)}% of stroke`, { dx: -12, align: 'right' });
}

// A concept's pose at phase u with every corner solved: what drawConcept draws (and what the tests check)
export const conceptPose = (id, k, u) => posed(k, CONCEPTS[id].pose(k, u));

// Draws concept `id` of car k at phase u on the canvas: the car through renderScene, then the concept over it.
// One frame of a view at phase u, zoomed by `zoom` (scene3d's { z, px, py }, or none). Returns where it drew: the car and
// the marks over it (px, [x0, y0, x1, y1]).
function paint(cv, id, k, u, C, zoom) {
  const v = CONCEPTS[id];
  const p = conceptPose(id, k, u);
  const cam = { yaw: v.cam.yaw * D2R, pitch: v.cam.pitch * D2R };
  const items = [{ ax: 'rear', g: k.geo.rear, M: k.models.rear, cur: p.states.rear, xo: 0 }, { ax: 'front', g: k.geo.front, M: k.models.front, cur: p.states.front, xo: k.wb }].filter((it) => !v.front || it.ax === 'front');
  const ratio = Math.min(0.75, 420 / Math.max(1, cv.clientWidth));
  const move = bodyMove(k, p);
  const ra = v.axis ? rollAxis(p.states.front, p.states.rear, k.veh) : null;
  const proj = renderScene(cv, cam, items, C, ratio, 0.9, { focus: v.focus(k), ...(move ? { xform: move } : {}), ...(ra ? { ra, wb: k.wb, cgh: k.veh.cgh } : {}), ...(zoom ? { zoom } : {}) });
  const d = kit(cv.getContext('2d'), proj, C, k.wb);
  v.over(d, k, p);
  return [Math.min(proj.box[0], d.box[0]), Math.min(proj.box[1], d.box[1]), Math.max(proj.box[2], d.box[2]), Math.max(proj.box[3], d.box[3])];
}

// Each view's focus frames it for a picture about as wide as it is tall. On a canvas of another shape, or where a view
// leaves a band empty, the picture is zoomed in (up to FIT_MAX) and centered on what it draws, the part on the canvas:
// a view that crops the car keeps its crop. Worked out over the loop's poses once per view, car and canvas size.
const FIT_PAD = 16, FIT_MAX = 1.8;
const fits = new WeakMap(); // car -> Map('<view> <w> <h>' -> zoom)
function fitZoom(cv, id, k, C) {
  const w = cv.clientWidth, h = cv.clientHeight, key = `${id} ${w} ${h}`;
  let byCar = fits.get(k);
  if (!byCar) fits.set(k, (byCar = new Map()));
  if (byCar.has(key)) return byCar.get(key);
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const u of CONCEPTS[id].still ? [0.25] : [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
    const r = paint(cv, id, k, u, C, null);
    b[0] = Math.min(b[0], r[0]); b[1] = Math.min(b[1], r[1]); b[2] = Math.max(b[2], r[2]); b[3] = Math.max(b[3], r[3]);
  }
  const x0 = Math.max(0, b[0]), y0 = Math.max(0, b[1]), x1 = Math.min(w, b[2]), y1 = Math.min(h, b[3]);
  let zoom = null;
  if (x1 > x0 && y1 > y0) {
    const z = Math.max(1, Math.min(FIT_MAX, (w - 2 * FIT_PAD) / (x1 - x0), (h - 2 * FIT_PAD) / (y1 - y0)));
    zoom = { z, px: -((x0 + x1) / 2 - w / 2) * z, py: -((y0 + y1) / 2 - h / 2) * z };
  }
  byCar.set(key, zoom);
  return zoom;
}

export function drawConcept(cv, id, k, u, C) {
  if (!CONCEPTS[id] || !k) return;
  paint(cv, id, k, u, C, fitZoom(cv, id, k, C));
}
