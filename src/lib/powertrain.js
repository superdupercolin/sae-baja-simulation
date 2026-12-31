// Where the engine, CVT and gearbox drawn in Whole car sit, and whether a frame has room for them. Car inches: x
// forward from the rear axle, y left, z up from the rear wheels' centers. Kept apart from lib/car3d/powertrain, which
// draws them, so the canvas can use it without loading three.js.
export const OUTPUT_JOINT = { x: 2, y: 4.5 };        // the half shafts' inner joints, 2 in ahead of the wheel centers

// The space the drawing takes: round parts as cylinders across the car, the rest as boxes.
const drum = (at, r, y) => ({ at, r, y });
const box = (x, y, z) => ({ x, y, z });
const OUTPUT = [OUTPUT_JOINT.x, 0], INPUT = [0.51, 8.45], CRANK = [-7.71, 6.25];    // the shafts, [x, z]
// the belt's straight runs: drums between the two pulleys, their radius running from one pulley's to the other's
const BETWEEN = [0.2, 0.4, 0.6, 0.8].map(t => drum([INPUT[0] + t * (CRANK[0] - INPUT[0]), INPUT[1] + t * (CRANK[1] - INPUT[1])],
  4.35 + t * (3.4 - 4.35), [-7.7, -4.9]));
export const SPACE = [
  // the gearbox: its output end and joints, its input end, the breather
  drum(OUTPUT, 5.6, [-2.3, 0.9]), drum(OUTPUT, 4.45, [-3.7, 2.2]), drum(OUTPUT, 1.4, [-4.7, 4.7]),
  box([-3.3, 5.2], [-4.3, 2.1], [3, 11]), box([-1.3, 2.5], [-3.2, -1.4], [10, 14.4]),
  // the CVT and the end of the crank
  drum(INPUT, 4.35, [-7.7, -4.9]), drum(CRANK, 3.4, [-7.7, -3.6]), drum(CRANK, 0.6, [-8.9, -7.4]), ...BETWEEN,
  // the engine: crankcase, starter, head and muffler, tank, air cleaner and its elbow
  box([-13.3, -2.8], [-3.9, 5.8], [0.9, 9.8]), drum(CRANK, 4.4, [5.2, 7.2]), drum(CRANK, 3.5, [7, 7.8]),
  box([-14, -3.3], [-2.8, 6], [8, 12.8]), box([-2.9, 4.1], [-3.5, 2.8], [9.9, 18.6]),
  box([-1.7, 3.7], [2.6, 8.3], [7.1, 15.9]), box([-4.6, -1.5], [2.4, 7.2], [7.4, 11.4]),
];

// The part of the segment a-b with each listed coordinate in its range, as [from, to] along it, or null.
function clip(a, b, ranges) {
  let from = 0, to = 1;
  for (const [k, lo, hi] of ranges) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) { if (a[k] < lo || a[k] > hi) return null; continue; }
    const p = (lo - a[k]) / d, q = (hi - a[k]) / d;
    from = Math.max(from, Math.min(p, q));
    to = Math.min(to, Math.max(p, q));
  }
  return from <= to ? [from, to] : null;
}

// Whether the line from a to b comes into a part's space.
export function enters(a, b, part) {
  if (part.x) return !!clip(a, b, [part.x, part.y, part.z].map(([lo, hi], k) => [k, lo, hi]));
  const inside = clip(a, b, [[1, ...part.y]]);
  if (!inside) return false;
  // seen along the shaft, how near the line passes to its center
  const [p, q] = inside.map(t => [0, 2].map((k, i) => a[k] + t * (b[k] - a[k]) - part.at[i]));
  const dx = q[0] - p[0], dz = q[1] - p[1], length = dx * dx + dz * dz;
  const t = length ? Math.min(1, Math.max(0, -(p[0] * dx + p[1] * dz) / length)) : 0;
  return Math.hypot(p[0] + t * dx, p[1] + t * dz) < part.r;
}

// Whether the frame leaves the engine room: with a tube's centerline through it, Whole car is drawn without one. A tube
// that only grazes it is let through, so the engine doesn't come and go as a rear hardpoint is dragged.
// placed: lib/frame placeFrame. hub: the rear wheel centers' height at ride height, in.
export function hasRoom({ nodes, members }, hub) {
  const at = nodes.map(({ xyz: [x, y, z] }) => [x, y, z - hub]);
  return members.every(({ i, j }) => SPACE.every(part => !enters(at[i], at[j], part)));
}

// The corners of every part's space, from the ground, for framing the view.
export const corners = hub => SPACE.flatMap(({ at, r, ...part }) => {
  const [x, y, z] = at ? [[at[0] - r, at[0] + r], part.y, [at[1] - r, at[1] + r]] : [part.x, part.y, part.z];
  return x.flatMap(a => y.flatMap(b => z.map(c => [a, b, c + hub])));
});
