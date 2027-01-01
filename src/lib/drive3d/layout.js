// Gear dimensions come straight from gearbox(), in mm. Shafts run along Y, the
// input at X = 0. Each stage has its own axial plane, the first beside the CVT and the last nearest the eye, so the
// input shaft is short and passes no other gear.
import { gearBody } from '../../engine/drivetrain.js';
import { sheaveRadii } from '../driveSims.js';
import { caseShape } from './case.js';
import { fixed } from '../format.js';

export const CAMERAS = {
  iso: { yaw: -119 * Math.PI / 180, pitch: 26 * Math.PI / 180 },
  side: { yaw: -Math.PI / 2, pitch: 0 },
  top: { yaw: -Math.PI / 2, pitch: Math.PI / 2 },
};

// What the 3D model may be built from. A saved or imported design can hold any finite number, and the model's size
// follows the tooth count, so anything outside the ranges the design tools accept (lib/evaluate's DRIVE limits) is
// drawn as the 2D diagram instead, and the saved values stay as they are.
export const DRIVE_DRAWABLE = { teeth: [8, 240], module: [0.5, 12], face: [3, 200], low: [1, 6], high: [0.2, 2] };
const within = (x, [lo, hi]) => Number.isFinite(x) && x >= lo && x <= hi;
export function drivable(gears, cvt, low, high) {
  const range = DRIVE_DRAWABLE;
  return gears.length > 0 && gears.length <= 2
    && gears.every(g => Number.isInteger(g.p) && Number.isInteger(g.g) && within(g.p, range.teeth) && within(g.g, range.teeth)
      && within(g.module, range.module) && within(g.face, range.face) && Number.isFinite(g.center) && g.center > 0)
    && (!cvt || (within(low, range.low) && within(high, range.high)));
}

// The live ratio's words, one format for the label and for the width reserved for it.
export const cvtLabel = ratio => `CVT ${fixed(ratio, 2)}:1`;

export function driveLayout(gears, context, cvt, low, high, { axle, axleLocked } = {}) {
  const R = Math.max(...gears.flatMap(g => [g.outerP, g.outerG])) / 2;
  const gap = R * 0.32;
  const shafts = [{ x: 0 }], wheels = [];
  // where each stage's plane starts: the last stage at 0, the ones before it behind
  const fronts = gears.map((_, stage) => -gears.slice(stage + 1).reduce((sum, { face }) => sum + face + gap, 0));
  gears.forEach(({ p, g, dp, dg, module, center, face }, stage) => {
    const front = fronts[stage], back = front - face;
    shafts.push({ x: shafts[stage].x + center });
    for (const [i, teeth, d] of [[stage, p, dp], [stage + 1, g, dg]]) {
      const shaft = shafts[i];
      const body = i > stage ? gearBody(d, module, face) : null, root = d / 2 - 1.25 * module;
      // a shaft is no thicker than the spline of the gear it carries (the gear's boss steps it up), leaves its pinion a
      // wall, keeps its bearing and flange inside a small gear's teeth, and stays a quarter of the box's radius at most,
      // inside the CVT's belt
      shaft.r = Math.min(shaft.r ?? R * 0.25, body ? Math.min(body.bore, root * 0.3) : root * 0.65);
      shaft.front = front;
      shaft.back ??= back;
      wheels.push({ stage, i, teeth, module, face, d, r: d / 2 + module, x: shaft.x, y: front - face / 2, body });
    }
  });
  // how far a bearing and a flange reach along the shaft: never into the next stage's plane
  for (const shaft of shafts) shaft.grip = Math.min(shaft.r, gap / 2.3);
  const out = shafts.at(-1);
  const end = Math.max(...wheels.map(p => p.x + p.r));
  const tire = context && { x: end + R * 0.98, y: out.back, r: R * 0.62 };
  const span = 1.87 * R;
  const pulley = context && cvt && sheaveRadii(low, high);
  const belt = pulley && { span, y: shafts[0].back - gap - 0.26 * span, a: span * pulley.primary, b: span * pulley.secondary };
  const engine = context && { x: belt ? -span : Math.min(...wheels.map(p => p.x - p.r)) - R * 0.95,
    y: belt ? belt.y - span * 0.32 : shafts[0].back - gap, r: R * 0.53 };
  // A new strength limit or vehicle setting also yields a new gearbox
  // result, but it leaves all the meshes intact.
  const differential = axle === 'locking';
  const key = [context, differential, differential && axleLocked, !!belt, belt && low, belt && high, ...gears.flatMap(g => [g.p, g.g, g.module, g.face])].join('/');
  const layout = { R, gears, shafts, wheels, tire, belt, engine, low, high, key };
  if (differential) {
    const gear = wheels.at(-1);
    const casing = caseShape(layout);
    const seat = casing.seats.find(s => s.i === gear.i && s.way === 1);
    // The CAD unit is 94 mm across in a 48 tooth gear; a smaller gear gets it drawn smaller, inside its teeth.
    const scale = Math.min(1, 0.9 * (gear.d / 2 - 1.25 * gear.module) / 47), r = 47 * scale;
    const edge = Math.max(casing.front.top, seat?.top ?? 0, gear.y + r);
    const travel = 9.5, half = 6;
    layout.differential = {
      housing: { x: out.x, y: gear.y, r },
      collar: { x: out.x, y: edge + half + 1 + (axleLocked ? 0 : travel), r: 32 * scale, half },
    };
  }
  return layout;
}

// Project a cylinder's two ends and its circular section. This bounds the whole
// sweep, including the CVT at either limit, so neither rotation nor shift pumps the zoom.
// cased: leave room for the case round the gears (case.js), which reaches less than this past them.
// pad: kept clear at each side, px (the viewer's rail).
export function driveProjection(layout, cam, zoom, width, h, font, live, pad = 0, cased = false) {
  const w = width - 2 * pad;
  const { R, wheels, shafts, tire, engine, belt, gears, low, high } = layout;
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  const raw = ([x, y, z]) => [x * sy + y * cy, (x * cy - y * sy) * sp - z * cp];
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  const ry = Math.hypot(cy * sp, cp);
  function include({ x, y, r }, half) {
    const [u, v] = raw([x, y, 0]);
    const dx = r * Math.abs(sy) + half * Math.abs(cy), dy = r * ry + half * Math.abs(sy * sp);
    left = Math.min(left, u - dx); right = Math.max(right, u + dx);
    top = Math.min(top, v - dy); bottom = Math.max(bottom, v + dy);
  }
  const room = cased ? 0.24 * R : 0;
  for (const gear of wheels) include({ ...gear, r: gear.r + room }, gear.face / 2 + room / 3);
  for (const { x, front, back, r, grip } of shafts) include({ x, y: (front + back) / 2, r: 2.1 * r }, (front - back) / 2 + 2.2 * grip);
  if (layout.differential) {
    const { housing, collar } = layout.differential;
    include(housing, housing.r);
    include(collar, collar.half);
  }
  if (tire) {
    include(tire, tire.r * 0.42);
    include({ ...engine, r: R * 0.87 }, R * 0.35);
    if (belt) {
      include({ x: 0, y: belt.y, r: belt.b }, belt.span * 0.19);
      include({ x: engine.x, y: belt.y, r: belt.a }, belt.span * 0.19);
    }
  }

  const wide = w > 4 * h && w > 700;
  const labels = [];
  function label(text, part, side, stage, key) {
    const [x, y] = raw([part.x, part.y, 0]);
    // On the circle's own vertical through its center, where the projected ellipse is cp of its radius tall: a leader
    // from the rim's extreme would end off the gear once the camera looks down on it.
    labels.push({ text, x, y: y + side * part.r * Math.abs(cp) * 0.86, side, stage, key });
  }
  // The stage whose plane projects lower on screen is labelled below, the other above, so the two leaders on the
  // intermediate shaft never cross each other's gear (Top looks along the shafts' normal, where they would). A tie
  // (Side) keeps the first stage below.
  const planeV = stage => raw([0, wheels.find(g => g.stage === stage).y, 0])[1];
  const lowest = gears.length > 1 && planeV(1) - planeV(0) > 1e-6 ? 1 : 0;
  for (const gear of wheels) label(`${gear.teeth}T, Ø${+fixed(gear.d, 2)}`, gear, gear.stage === lowest ? 1 : -1, gear.stage);
  if (engine) {
    label('Engine', { ...engine, r: engine.r * 1.46 }, -1);
    label('Driven wheel', tire, 1);
    if (belt) label(live ? cvtLabel(Math.max(low, high)) : `CVT ${fixed(low, 2)}–${fixed(high, 2)}:1`, { ...belt, x: -belt.span / 2, r: (belt.a + belt.b) / 2 }, -1, undefined, 'cvt');
    else label('Fixed coupling', { x: engine.x / 2, y: engine.y, r: R * 0.12 }, -1);
  }
  const dims = gears.map(({ center }, stage) => ({
    text: `${fixed(center)} mm`, stage, dimension: true,
    x: (wheels[2 * stage].x + center / 2) * sy + wheels[2 * stage].y * cy,
  }));
  const rows = side => packRows(labels.filter(l => l.side === side), w, font);
  const above = rows(-1), below = rows(1);
  const line = font + 7;
  const dimRows = packRows(dims, w, font);
  const upper = above.length * line, lower = (below.length + (wide ? 0 : dimRows.length)) * line;
  const fit = Math.min((w - 12) / (right - left), (h - upper - lower - 12) / (bottom - top));
  const sc = Math.max(0.001, fit * zoom.z);
  const screenX = x => w / 2 + zoom.px + (x - (left + right) / 2) * sc;
  const screenY = y => h / 2 + zoom.py + ((upper - lower) / 2 + (y - (top + bottom) / 2) * fit) * zoom.z;
  function Pw(p) {
    const [x, y] = raw(p);
    return [screenX(x), screenY(y)];
  }
  const gap = Math.max(0, (h - upper - lower - fit * (bottom - top)) / 2 - 14);
  const place = (row, y, leader) => {
    const items = row.map(l => ({ ...l, target: screenX(l.x), ty: screenY(l.y), y, leader }));
    let edge = 3;
    for (const l of items) {
      l.x = Math.max(edge + l.width / 2, l.target);
      edge = l.x + l.width / 2 + 6;
    }
    edge = w - 3;
    for (const l of items.reverse()) {
      l.x = Math.min(l.x, edge - l.width / 2);
      edge = l.x - l.width / 2 - 6;
    }
    return items;
  };
  // In a shallow, wide tile the sides have space for the dimensions.
  // Reserve the full height between the two label rows for the gearbox.
  const dimensions = wide
    ? dims.map((l, i) => {
      const margin = l.width / 2 + 10;
      const offset = Math.min(w / 2 - margin, (right - left) * fit / 2 + margin);
      return { ...l, x: w / 2 + (i ? offset : -offset), y: h / 2 };
    })
    : dimRows.flatMap((row, i) => place(row, h - gap - line * (dimRows.length - i - 0.5), false));
  const marks = [
    ...above.flatMap((row, i) => place(row, gap + upper - line * (i + 0.5), !i)),
    ...below.flatMap((row, i) => place(row, h - gap - lower + line * (i + 0.5), !i)),
    ...dimensions,
  ];
  return {
    w: width, h, sc, cam, Pw: p => { const [x, y] = Pw(p); return [x + pad, y]; },
    marks: marks.map(m => ({ ...m, x: m.x + pad, ...(m.target !== undefined && { target: m.target + pad }) })),
  };
}

// Keep a fixed text size. Reserve a conservative advance for Plex Sans (including
// tabular digits), and wrap whole labels to another lane before spreading them.
function packRows(labels, w, font) {
  const rows = [];
  let remaining = 0;
  for (const l of labels.sort((a, b) => a.x - b.x)) {
    const em = [...l.text].reduce((sum, ch) => sum + (/[., :il]/.test(ch) ? 0.32 : /[wØm]/.test(ch) ? 0.91 : 0.62), 0);
    l.width = font * (em + (l.dimension ? 2.3 : 0.5));
    if (remaining < l.width) { rows.push([]); remaining = w - 6; }
    rows.at(-1).push(l);
    remaining -= l.width + 6;
  }
  return rows;
}
