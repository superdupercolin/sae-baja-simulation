// A schematic seated adult in the car's center plane. Inches, +X forward, +Z up.
// Segment proportions and mass shares are illustrative, not measured anthropometry.
// This visual estimate is deliberately separate from the vehicle's measured weight/CG inputs.
// Default seat: the hip 16 in up, so the seat pan rests on the default car's lower frame rails (the lower arms' inner
// pivots, 10.2 to 11 in up) and the heels on the cockpit floor at about the same height.
// Shown by default: the driver is most of the sprung mass, so the car reads better with them in it.
export const DRIVER_DEFAULTS = { show: true, seatX: 20, seatZ: 16, recline: 18 };
export const DRIVER_LIMITS = { seatX: [0, 100], seatZ: [6, 30], recline: [0, 45] };
export function readDriver(saved) {
  const out = { ...DRIVER_DEFAULTS, show: typeof saved?.show === 'boolean' ? saved.show : DRIVER_DEFAULTS.show };
  for (const [key, [min, max]] of Object.entries(DRIVER_LIMITS)) {
    if (Number.isFinite(saved?.[key]) && saved[key] >= min && saved[key] <= max) out[key] = saved[key];
  }
  return out;
}

const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
const ellipse = (p, rx, rz) => Array.from({ length: 32 }, (_, i) => {
  const t = i / 32 * Math.PI * 2;
  return [p[0] + rx * Math.cos(t), 0, p[2] + rz * Math.sin(t)];
});
// Thigh and shin (hip to knee, knee to ankle): generic adult lengths, so the legs keep them whatever the posture.
const THIGH = 17, SHIN = 17;
// The ankle (the heel) and the toes from the hip [forward, up], and the foot's half thickness at each: the feet forward
// on the cockpit floor (heels at about the seat pan's height), toes angled up onto the pedals.
const ANKLE = [30, -2.5], TOE = [35.5, -1], ANKLE_R = 1.8, TOE_R = 1.3;
// The knee where the thigh and the shin meet, bent upward (x forward, z up).
function knee(hip, ankle) {
  const dx = ankle[0] - hip[0], dz = ankle[2] - hip[2], d = Math.hypot(dx, dz);
  const along = Math.min((THIGH ** 2 - SHIN ** 2 + d ** 2) / (2 * d), THIGH), rise = Math.sqrt(THIGH ** 2 - along ** 2);
  return [hip[0] + (along * dx - rise * dz) / d, 0, hip[2] + (along * dz + rise * dx) / d];
}
function limb(a, b, ra, rb) {
  const angle = Math.atan2(b[2] - a[2], b[0] - a[0]);
  return [a, b].flatMap((p, end) => Array.from({ length: 13 }, (_, i) => {
    const t = angle + Math.PI / 2 + end * Math.PI + i / 12 * Math.PI, r = end ? rb : ra;
    return [p[0] + Math.cos(t) * r, 0, p[2] + Math.sin(t) * r];
  }));
}
export function seatedDriver(settings) {
  const { seatX: x, seatZ: z, recline } = readDriver(settings);
  const a = recline * Math.PI / 180, up = [-Math.sin(a), 0, Math.cos(a)], front = [Math.cos(a), 0, Math.sin(a)];
  const hip = [x, 0, z];
  const body = (height, depth = 0) => hip.map((v, i) => v + height * up[i] + depth * front[i]);
  const shoulder = body(20), neck = body(22), head = body(26);
  // the feet (ANKLE, TOE); the knees rise to meet them, as in a Baja car's narrow front box
  const ankle = [x + ANKLE[0], 0, z + ANKLE[1]], toe = [x + TOE[0], 0, z + TOE[1]], kneeAt = knee(hip, ankle);
  const elbow = [shoulder[0] + 5, 0, shoulder[2] - 10], hand = [elbow[0] + 10, 0, elbow[2] + 3];
  const shapes = [
    { part: 'seat', points: [body(20, -5), body(-3, -5), [x + 14, 0, z - 3], [x + 14, 0, z - 4.5], body(-4.5, -6.5), body(20, -6.5)] },
    { part: 'body', points: limb(hip, kneeAt, 3.5, 2.5) },
    { part: 'body', points: limb(kneeAt, ankle, 2.3, 1.6) },
    { part: 'body', points: limb(ankle, toe, ANKLE_R, TOE_R) },
    { part: 'body', points: [body(-2, -3), body(-2, 3), body(4, 4.5), body(16, 4.3), body(20, 2.5), body(20, -2.5), body(16, -4), body(4, -3.5)] },
    { part: 'body', points: limb(shoulder, neck, 1.7, 1.7) },
    { part: 'head', points: ellipse(head, 3.4, 4.3) },
    { part: 'head', points: [[head[0] + 2.8, 0, head[2] + 1], [head[0] + 4.2, 0, head[2] - .3], [head[0] + 2.8, 0, head[2] - 1]] },
    { part: 'arm', points: limb(shoulder, elbow, 2, 1.4) },
    { part: 'arm', points: limb(elbow, hand, 1.4, 1.2) },
  ];
  // The two sides of the body are combined in each leg/arm share.
  const masses = [[.5, body(10)], [.08, head], [.2, mid(hip, kneeAt)], [.1, mid(kneeAt, ankle)], [.03, mid(ankle, toe)], [.05, mid(shoulder, elbow)], [.04, mid(elbow, hand)]];
  const cg = [0, 1, 2].map(i => masses.reduce((sum, [share, p]) => sum + share * p[i], 0));
  return { shapes, cg, bounds: shapes.flatMap(s => s.points) };
}

// Where the Baja SAE roll cage rules measure from, for the seat and driver as drawn (seatedDriver's shapes):
//   bottomZ   the inside seat bottom's height (the rules' heights above the seat start here)
//   ref       the template point (B.3.2.8): where a 4 in circle touching the seat bottom and the seat back meets the
//             seat bottom, in the side view [x, z]
//   heelX, toeX   how far forward the driver's heels (the ankle) and toes reach
//   feet      the foot as drawn, ankle then toes: [{ at: [x, z], r }] (r: the foot's half thickness there), for the
//             nose's planes (B.3.2.10)
//   back      the seat back's outer edge, bottom and top [[x, z], [x, z]]: the seat must be ahead of the RRH
export function seatReference(settings) {
  const { seatX: x, seatZ: z, recline } = readDriver(settings);
  const a = recline * Math.PI / 180, up = [-Math.sin(a), Math.cos(a)], front = [Math.cos(a), Math.sin(a)];
  const body = (height, depth) => [x + height * up[0] + depth * front[0], z + height * up[1] + depth * front[1]];
  const corner = body(-3, -5), bottomFront = [x + 14, z - 3], backTop = body(20, -5);
  const unit = (v) => { const n = Math.hypot(v[0], v[1]); return [v[0] / n, v[1] / n]; };
  const along = unit([bottomFront[0] - corner[0], bottomFront[1] - corner[1]]), backDir = unit([backTop[0] - corner[0], backTop[1] - corner[1]]);
  const angle = Math.acos(along[0] * backDir[0] + along[1] * backDir[1]);
  const touch = 4 / Math.tan(angle / 2);   // a 4 in circle in the corner touches the seat bottom this far from it
  const ref = [corner[0] + touch * along[0], corner[1] + touch * along[1]];
  const feet = [{ at: [x + ANKLE[0], z + ANKLE[1]], r: ANKLE_R }, { at: [x + TOE[0], z + TOE[1]], r: TOE_R }];
  return { bottomZ: ref[1], ref, heelX: x + ANKLE[0], toeX: x + TOE[0], feet, back: [body(-4.5, -6.5), body(20, -6.5)] };
}
