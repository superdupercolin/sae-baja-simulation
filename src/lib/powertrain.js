// Where the engine, CVT and gearbox drawn in Whole car sit, and whether a frame has room for them. Kept apart from
// lib/car3d/powertrain, which draws them, so the canvas can use it without loading three.js.
//
// Each shape is in its own part's axes, in mm. The gearbox's: x from the input to the output shaft, y square to it,
// z along the shafts. The engine's, from the center of its crank: x away from its head, y up, z along the crank away
// from the CVT. The breather's are the gearbox's, level. The car's, in inches: x forward from the rear axle, y left, z up.
const MM = 25.4, OUTPUT = 218, CENTERS = 215.9, MIDDLE = 86.5, CRANK_Z = 80, RAD = Math.PI / 180;

// turn: the gearbox tipped up about its output shaft; cvt: the way from the input shaft to the crank; both in degrees
// up from the car's front. ahead, up: the output shaft ahead of the wheel centers and above them at ride height, in. turned: the engine faces the back
// of the car, with the CVT on the left. The first one that a frame has room for is drawn: a bay long enough takes the
// engine over the gearbox and inside the frame, a short one only behind the axle.
export const LAYOUTS = [
  { id: 'inside', turn: 26, cvt: 108, ahead: 0.7, up: 3.5, turned: true },
  { id: 'behind', turn: 100, cvt: 195, ahead: 2, up: 0, turned: false },
];
export const JOINT = 4.5;                             // in, the half shafts' inner joints from the centerline

// The space the drawing takes: round parts as cylinders along the shafts, the rest as boxes.
const drum = (at, r, z) => ({ at, r, z });
const box = (x, y, z) => ({ x, y, z });
const O = [OUTPUT, 0], I = [0, 0];
export const SPACE = {
  gearbox: [
    drum(O, 142, [44, 110]), drum(O, 113, [28, 181]), drum(O, 36, [-33, 206]),
    box([-64, 140], [-96, 96], [44, 78]), box([-48, 170], [-84, 84], [-24, 135]), drum([123, 113], 16, [44, 70]),
    // the CVT, on the gearbox's input shaft
    drum(I, 111, [-108, -34]),
  ],
  engine: [
    box([-124, 142], [-136, 90], [-94, 156]), drum(I, 112, [138, 182]), drum(I, 90, [178, 202]),
    drum(I, 87, [-188, -78]), drum(I, 16, [-222, -78]),
    box([-196, 45], [40, 168], [-64, 118]), box([-300, -118], [92, 304], [-84, 80]), box([-290, -154], [20, 244], [84, 218]),
    box([-240, -76], [34, 128], [70, 172]),
  ],
  // the belt between the pulleys: x from the crank to the input shaft, y square to it
  cvt: [box([-CENTERS, 0], [-98, 98], [-108, -40])],
  breather: [box([-116, -40], [-14, 66], [8, 48])],
};

const rotate = (angle, x, z) => [x * Math.cos(angle) + z * Math.sin(angle), z * Math.cos(angle) - x * Math.sin(angle)];
// Each part's place in the car: angle (its front up from the car's), origin (in; z from the wheel centers), and
// whether it is turned round (engine) or mirrored (gearbox and CVT, whose belt changes sides).
export function places({ turn, cvt, ahead, up, turned }) {
  const side = turned ? -1 : 1, a = turn * RAD, b = cvt * RAD;
  const y = -side * MIDDLE / MM;
  const input = [ahead + OUTPUT / MM * Math.cos(a), y, up + OUTPUT / MM * Math.sin(a)];
  const crank = [input[0] + CENTERS / MM * Math.cos(b), y + side * CRANK_Z / MM, input[2] + CENTERS / MM * Math.sin(b)];
  return {
    gearbox: { angle: a, origin: input, x: -1, z: side }, engine: { angle: 0, origin: crank, x: -side, z: side },
    cvt: { angle: b, origin: input, x: -1, z: side }, breather: { angle: 0, origin: input, x: -1, z: side },
  };
}
// A point of the car (in, z from the wheel centers) in a part's axes (mm).
export function toPart([x, y, z], { angle, origin, ...sign }) {
  const [front, up] = rotate(angle, x - origin[0], z - origin[2]);
  return [sign.x * front * MM, up * MM, sign.z * (y - origin[1]) * MM];
}
// And back.
export function toCar([x, y, z], { angle, origin, ...sign }) {
  const [dx, dz] = rotate(-angle, sign.x * x / MM, y / MM);
  return [origin[0] + dx, origin[1] + sign.z * z / MM, origin[2] + dz];
}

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

// Whether the line from a to b comes into a shape, all in the same axes.
export function enters(a, b, shape) {
  if (shape.x) return !!clip(a, b, [shape.x, shape.y, shape.z].map(([lo, hi], k) => [k, lo, hi]));
  const inside = clip(a, b, [[2, ...shape.z]]);
  if (!inside) return false;
  // seen along the shaft, how near the line passes to its center
  const [p, q] = inside.map(t => [0, 1].map(k => a[k] + t * (b[k] - a[k]) - shape.at[k]));
  const dx = q[0] - p[0], dy = q[1] - p[1], length = dx * dx + dy * dy;
  const t = length ? Math.min(1, Math.max(0, -(p[0] * dx + p[1] * dy) / length)) : 0;
  return Math.hypot(p[0] + t * dx, p[1] + t * dy) < shape.r;
}

// The first layout the frame leaves room for, or null: with a tube's centerline through every one, Whole car is drawn
// without an engine. A tube that only grazes it is let through, so the engine doesn't come and go as a rear hardpoint
// is dragged. placed: lib/frame placeFrame. hub: the rear wheel centers' height at ride height, in.
export function layoutFor({ nodes, members }, hub) {
  const ends = nodes.map(({ xyz: [x, y, z] }) => [x, y, z - hub]);
  return LAYOUTS.find(layout => {
    const at = places(layout);
    return Object.entries(SPACE).every(([part, shapes]) => {
      const local = ends.map(p => toPart(p, at[part]));
      return members.every(({ i, j }) => !shapes.some(shape => enters(local[i], local[j], shape)));
    });
  }) ?? null;
}

// The corners of every shape's space in the car, from the ground, for framing the view.
export function corners(layout, hub) {
  const at = places(layout);
  return Object.entries(SPACE).flatMap(([part, shapes]) => shapes.flatMap(({ at: center, r, ...shape }) => {
    const [x, y] = center ? center.map(c => [c - r, c + r]) : [shape.x, shape.y];
    return x.flatMap(a => y.flatMap(b => shape.z.map(c => {
      const p = toCar([a, b, c], at[part]);
      return [p[0], p[1], p[2] + hub];
    })));
  }));
}
