// A seated driver in 3D, sized from stature and weight. Inches, +X forward, +Y left, +Z up, the car's axes.
// The body is a set of tapered round segments (capsules: two end points, a radius at each, a sphere when the ends
// coincide) and a helmet, posed in the seat: hip joint at (seatX, ±, seatZ), the trunk reclined from vertical, feet
// forward on the pedals and hands forward on the wheel. Segment lengths are Drillis and Contini's fractions of
// stature (Winter, Biomechanics and Motor Control of Human Movement, 4th ed., fig. 4.1); girths scale with stature and
// with the square root of BMI against a 24 reference. Segment mass shares are Dempster's (Winter, table 4.1), at each
// segment's midpoint: an illustrative CG, deliberately separate from the vehicle's measured weight and CG.
// Sizes: US adults 20 and over, NHANES 2015–2018 (CDC NCHS Vital Health Stat 3(46), 2021, tables 4, 6, 10 and 12),
// the range the 2026 Baja SAE Rules' B.1.2 asks a car to fit (95th percentile man to 5th percentile woman).
// Default seat: the hip 16 in up, so the seat pan rests on the default car's lower frame rails (the lower arms' inner
// pivots, 10.2 to 11 in up) and the heels on the cockpit floor at about the same height.
// Shown by default: the driver is most of the sprung mass, so the car reads better with them in it.

export const DRIVER_SIZES = {
  p95m: { label: '95th percentile man', stature: 73.8, weight: 287.2 },
  p50m: { label: 'Median man', stature: 69.1, weight: 192.6 },
  p5f: { label: '5th percentile woman', stature: 59.0, weight: 109.7 },
  custom: { label: 'Custom' },
};
// The helmet: one size for every driver, width (across, and front to back: it is round in plan) and height (crown to
// the chin bar's bottom), in. A placeholder for a full-face helmet until the team measures its largest one.
export const DRIVER_DEFAULTS = { show: true, seatX: 20, seatZ: 16, recline: 18, size: 'p95m', stature: 73.8, weight: 287.2, helmetWidth: 10.5, helmetHeight: 11.5 };
export const DRIVER_LIMITS = { seatX: [0, 100], seatZ: [6, 30], recline: [0, 45], stature: [54, 80], weight: [80, 400], helmetWidth: [8, 14], helmetHeight: [9, 16] };
export function readDriver(saved) {
  const out = { ...DRIVER_DEFAULTS, show: typeof saved?.show === 'boolean' ? saved.show : DRIVER_DEFAULTS.show };
  for (const [key, [min, max]] of Object.entries(DRIVER_LIMITS)) {
    if (Number.isFinite(saved?.[key]) && saved[key] >= min && saved[key] <= max) out[key] = saved[key];
  }
  if (Object.hasOwn(DRIVER_SIZES, saved?.size)) out.size = saved.size;
  return out;
}
// Where the seat is: the part of the settings a car can carry (lib/profiles `seat`), when its cockpit isn't where the
// default seat is. Undefined unless at least one of its numbers is given; a missing or out of range one takes the default.
export const seatOnly = ({ seatX, seatZ, recline }) => ({ seatX, seatZ, recline });
export const readSeat = (saved) => (Object.values(seatOnly(saved || {})).some(Number.isFinite) ? seatOnly(readDriver(saved)) : undefined);
// The driver's stature and weight: a preset's, or the custom values.
export function driverSize(settings) {
  const s = readDriver(settings), preset = DRIVER_SIZES[s.size];
  return s.size === 'custom' ? { key: 'custom', label: preset.label, stature: s.stature, weight: s.weight } : { key: s.size, ...preset };
}

// Fractions of stature H (Drillis and Contini)
const SEG = { trunk: 0.288, thigh: 0.245, shin: 0.246, upperArm: 0.186, forearm: 0.146, foot: 0.11 };
// The helmet's crown above the top of the head (shell and liner), in
const HELMET_CROWN = 1.75;
const BMI_REF = 24;
const FOOT_UP = 45 * Math.PI / 180;
// The seat surface under the hip joint, in (the seat outline below puts the pan 3 to 4.5 in under it)
const SEAT_BELOW_HIP = 3;

const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const scale = (a, k) => a.map(v => v * k);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const norm = (a) => Math.hypot(...a);
const unit = (a) => scale(a, 1 / (norm(a) || 1));
const mid = (a, b) => scale(add(a, b), 0.5);
// Two-link reach: the middle joint (knee, elbow) between root and end, links l1 and l2, bent toward `bend` (made
// perpendicular to root -> end). An end out of reach is pulled in to 99.9% of full stretch.
function joint(root, end, l1, l2, bend) {
  const axis = sub(end, root), d = Math.min(norm(axis), 0.999 * (l1 + l2)), u = unit(axis);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), rise = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const b = unit(sub(bend, scale(u, dot(bend, u))));
  return { mid: add(root, add(scale(u, along), scale(b, rise))), end: add(root, scale(u, d)) };
}

// The posed body. Returns
//   size      { key, label, stature, weight }
//   segments  [{ part: 'body' | 'arm' | 'helmet', name, side: 'L' | 'R' | null, a, b, ra, rb }]: tapered capsules, a
//             sphere when a = b; what clearances are measured to and what the 3D view draws
//   seat      [{ part: 'seat', points }]: the seat pan and back as flat 3D quads (box faces)
//   shapes    side-view outlines in the y = 0 plane (the seat, then each segment's profile), for 2D side drawings
//   joints    { hip, knee, ankle, toe, shoulder, elbow, hand } of the left side, and neck, helmet (its top point)
//   cg        illustrative whole-driver CG; bounds: points that enclose the body and seat (for fitting a view)
export function seatedDriver(settings) {
  const s = readDriver(settings), size = driverSize(s), H = size.stature;
  const girth = H * Math.sqrt(Math.min(2, Math.max(0.6, size.weight * 703 / (H * H) / BMI_REF)));
  const { seatX: x, seatZ: z, recline } = s;
  const a = recline * Math.PI / 180, up = [-Math.sin(a), 0, Math.cos(a)], fwd = [Math.cos(a), 0, Math.sin(a)];
  const hip0 = [x, 0, z];
  const body = (height, depth = 0, y = 0) => [hip0[0] + height * up[0] + depth * fwd[0], y, hip0[2] + height * up[2] + depth * fwd[2]];
  const L = Object.fromEntries(Object.entries(SEG).map(([k, f]) => [k, f * H]));
  const segments = [];
  const seg = (part, name, side, A, B, ra, rb = ra) => segments.push({ part, name, side, a: A, b: B, ra, rb });

  // trunk: a pelvis across the hips, a spine, and a flank each side out to the shoulders
  // (each rests on the seat, 3 in under the hip joint: a round part's center sits its radius above that)
  const shoulderZ = L.trunk, neckTop = L.trunk + 0.06 * H, onSeat = (r) => r - SEAT_BELOW_HIP;
  const rPelvis = 0.06 * girth, rSpine = 0.072 * girth, rFlank = 0.058 * girth;
  seg('body', 'pelvis', null, body(onSeat(rPelvis), 0, 0.06 * H), body(onSeat(rPelvis), 0, -0.06 * H), rPelvis);
  seg('body', 'spine', null, body(onSeat(rSpine), 0), body(shoulderZ - 0.02 * H, 0), rSpine, 0.068 * girth);
  seg('body', 'neck', null, body(shoulderZ - 0.02 * H), body(neckTop), 0.03 * girth);
  // the helmet (the settings' size, whoever wears it) sits on the head: its crown HELMET_CROWN over the head's top
  const headR = 0.045 * H, top = L.trunk + 0.137 * H + headR + HELMET_CROWN;
  const helmetR = s.helmetWidth / 2, helmetTop = body(top);
  seg('helmet', 'helmet', null, body(top - Math.max(helmetR, s.helmetHeight - helmetR)), body(top - helmetR), helmetR);

  let joints = null;
  for (const [side, sgn] of [['L', 1], ['R', -1]]) {
    const hy = 0.06 * H * sgn, sy = 0.11 * H * sgn;
    const hip = body(0, 0, hy), shoulder = body(shoulderZ, 0, sy);
    seg('body', 'flank', side, body(onSeat(rFlank), 0, 0.055 * H * sgn), body(shoulderZ - 0.03 * H, 0, 0.08 * H * sgn), rFlank, 0.062 * girth);
    // legs: heels on the pedals, 30 in ahead of the hip and 2.5 in down (the car's, whoever drives); a longer leg
    // bends more at the knee, a shorter one reaches no further than 95% of its length
    const pedal = [30, 0, -2.5], reach = Math.min(norm(pedal), 0.95 * (L.thigh + L.shin));
    const leg = joint(hip, add(hip, scale(unit(pedal), reach)), L.thigh, L.shin, [0, 0, 1]);
    const knee = leg.mid, ankle = leg.end;
    // the foot 45° up from horizontal, about square to the shin: a shoe flat on the pedal
    const toe = add(ankle, scale([Math.cos(FOOT_UP), 0, Math.sin(FOOT_UP)], L.foot));
    seg('body', 'thigh', side, hip, knee, Math.min(0.05 * girth, SEAT_BELOW_HIP), 0.033 * girth);
    seg('body', 'shin', side, knee, ankle, 0.03 * girth, 0.02 * girth);
    seg('body', 'foot', side, ankle, toe, 0.022 * girth, 0.016 * girth);
    // arms: hands forward and down to the wheel at 0.78 of the arm's reach, elbows bent down and out
    const handAt = add(shoulder, scale(unit([0.85, -0.25 * sgn, -0.3]), 0.78 * (L.upperArm + L.forearm)));
    const arm = joint(shoulder, handAt, L.upperArm, L.forearm, [0, 0.4 * sgn, -1]);
    seg('arm', 'upper arm', side, shoulder, arm.mid, 0.032 * girth, 0.026 * girth);
    seg('arm', 'forearm', side, arm.mid, arm.end, 0.025 * girth, 0.018 * girth);
    if (sgn === 1) joints = { hip, knee, ankle, toe, shoulder, elbow: arm.mid, hand: arm.end };
  }
  joints.neck = body(neckTop);
  joints.helmet = helmetTop;

  // seat: pan and back as thin boxes in the same posture (seatReference's outline), as wide as the hips plus 2 in
  const half = Math.max(8, 0.13 * girth + 1);
  const pan = [body(-3, -5), [x + 14, 0, z - 3], [x + 14, 0, z - 4.5], body(-4.5, -6.5)];
  const back = [body(20, -5), body(-3, -5), body(-4.5, -6.5), body(20, -6.5)];
  const seat = [pan, back].flatMap((outline) => box(outline, half));
  const sideOutline = [body(20, -5), body(-3, -5), [x + 14, 0, z - 3], [x + 14, 0, z - 4.5], body(-4.5, -6.5), body(20, -6.5)];

  // Dempster mass shares at segment midpoints (each limb share split between the sides; the neck's is in the helmet's,
  // Dempster's head and neck together)
  const share = { pelvis: 0.142, spine: 0.2, flank: 0.0775, neck: 0, helmet: 0.081, thigh: 0.1, shin: 0.0465, foot: 0.0145, 'upper arm': 0.028, forearm: 0.022 };
  const total = segments.reduce((sum, g) => sum + share[g.name], 0);
  const cg = [0, 1, 2].map(i => segments.reduce((sum, g) => sum + share[g.name] * mid(g.a, g.b)[i], 0) / total);

  const shapes = [{ part: 'seat', points: sideOutline }, ...segments.filter(g => g.side !== 'R').map(g => ({ part: g.part, points: profile(g) }))];
  const bounds = [...seat.flatMap(q => q.points), ...segments.flatMap(g => [g.a, g.b].flatMap((p, i) => {
    const r = i ? g.rb : g.ra;
    return [[p[0] - r, p[1] - r, p[2] - r], [p[0] + r, p[1] + r, p[2] + r]];
  }))];
  return { size, segments, seat, shapes, joints, cg, bounds };
}

// A side outline (x, z) extruded ±half in y: the six faces of a flat-sided box, each a quad.
function box(outline, half) {
  const at = (p, y) => [p[0], y, p[2]], L = outline.map(p => at(p, half)), R = outline.map(p => at(p, -half));
  const faces = [{ part: 'seat', points: L }, { part: 'seat', points: [...R].reverse() }];
  for (let i = 0; i < outline.length; i++) {
    const j = (i + 1) % outline.length;
    faces.push({ part: 'seat', points: [L[i], L[j], R[j], R[i]] });
  }
  return faces;
}
// A capsule's side-view profile in the y = 0 plane: a half circle round each end joined by the tangents.
function profile({ a, b, ra, rb }) {
  const angle = Math.atan2(b[2] - a[2], b[0] - a[0]);
  return [a, b].flatMap((p, end) => Array.from({ length: 13 }, (_, i) => {
    const t = angle + Math.PI / 2 + end * Math.PI + i / 12 * Math.PI, r = end ? rb : ra;
    return [p[0] + Math.cos(t) * r, 0, p[2] + Math.sin(t) * r];
  }));
}

// Where the Baja SAE roll cage rules measure from, for the seat and driver as drawn (seatedDriver):
//   bottomZ   the inside seat bottom's height (the rules' heights above the seat start here)
//   ref       the template point (B.3.2.8): where a 4 in circle touching the seat bottom and the seat back meets the
//             seat bottom, in the side view [x, z]
//   heelX, toeX   how far forward the driver's heels (the ankle) and toes reach
//   feet      the foot as drawn, ankle then toes: [{ at: [x, z], r }] (r: the foot's half thickness there), for the
//             nose's planes (B.3.2.10)
//   back      the seat back's outer edge, bottom and top [[x, z], [x, z]]: the seat must be ahead of the RRH
export function seatReference(settings) {
  const { seatX: x, seatZ: z, recline, helmetWidth, helmetHeight } = readDriver(settings);
  const a = recline * Math.PI / 180, up = [-Math.sin(a), Math.cos(a)], front = [Math.cos(a), Math.sin(a)];
  const body = (height, depth) => [x + height * up[0] + depth * front[0], z + height * up[1] + depth * front[1]];
  const corner = body(-3, -5), bottomFront = [x + 14, z - 3], backTop = body(20, -5);
  const unit2 = (v) => { const n = Math.hypot(v[0], v[1]); return [v[0] / n, v[1] / n]; };
  const along = unit2([bottomFront[0] - corner[0], bottomFront[1] - corner[1]]), backDir = unit2([backTop[0] - corner[0], backTop[1] - corner[1]]);
  const angle = Math.acos(along[0] * backDir[0] + along[1] * backDir[1]);
  const touch = 4 / Math.tan(angle / 2);   // a 4 in circle in the corner touches the seat bottom this far from it
  const ref = [corner[0] + touch * along[0], corner[1] + touch * along[1]];
  const { joints, segments } = seatedDriver(settings), foot = segments.find((g) => g.name === 'foot');
  const feet = [{ at: [joints.ankle[0], joints.ankle[2]], r: foot.ra }, { at: [joints.toe[0], joints.toe[2]], r: foot.rb }];
  return { bottomZ: ref[1], ref, heelX: joints.ankle[0], toeX: joints.toe[0], feet, back: [body(-4.5, -6.5), body(20, -6.5)], position: { seatX: x, seatZ: z, recline, helmetWidth, helmetHeight } };
}
