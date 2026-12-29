// Gear dimensions come straight from gearbox(), in mm. Shafts run along Y, the
// input at X = 0. Each stage has its own axial plane, first stage nearest the eye.
import { sheaveRadii } from '../driveSims.js';
import { fixed } from '../format.js';

export const CAMERAS = {
  iso: { yaw: -119 * Math.PI / 180, pitch: 26 * Math.PI / 180 },
  side: { yaw: -Math.PI / 2, pitch: 0 },
  top: { yaw: -Math.PI / 2, pitch: Math.PI / 2 },
};

export function driveLayout(gears, context, cvt, low, high) {
  const R = Math.max(...gears.flatMap(g => [g.outerP, g.outerG])) / 2;
  const gap = R * 0.32;
  const shafts = [{ x: 0 }], wheels = [];
  let back = 0;
  gears.forEach(({ p, g, dp, dg, module, center, face }, stage) => {
    shafts.push({ x: shafts[stage].x + center });
    for (const [i, teeth, d] of [[stage, p, dp], [stage + 1, g, dg]]) {
      const shaft = shafts[i];
      shaft.r = Math.min(shaft.r ?? R * 0.105, (d / 2 - 1.25 * module) * (teeth >= 32 ? 0.25 : 0.42));
      shaft.front ??= back;
      shaft.back = back - face;
      wheels.push({ stage, i, teeth, module, face, d, r: d / 2 + module, x: shaft.x, y: back - face / 2 });
    }
    back -= face + gap;
  });
  const out = shafts.at(-1);
  const end = Math.max(...wheels.map(p => p.x + p.r));
  const tire = context && { x: end + R * 0.98, y: out.back, r: R * 0.62 };
  const span = 1.87 * R;
  const pulley = context && cvt && sheaveRadii(low, high);
  const belt = pulley && { span, y: back - 0.26 * span, a: span * pulley.primary, b: span * pulley.secondary };
  const engine = context && { x: belt ? -span : Math.min(...wheels.map(p => p.x - p.r)) - R * 0.95,
    y: belt ? belt.y - span * 0.32 : shafts[0].back - gap, r: R * 0.53 };
  // A new strength limit or vehicle setting also yields a new gearbox
  // result, but it leaves all the meshes intact.
  const key = [context, !!belt, belt && low, belt && high, ...gears.flatMap(g => [g.p, g.g, g.module, g.face])].join('/');
  return { R, gears, shafts, wheels, tire, belt, engine, low, high, key };
}

// Project a cylinder's two ends and its circular section. This bounds the whole
// sweep, including the CVT at either limit, so neither rotation nor shift pumps the zoom.
export function driveProjection(layout, cam, zoom, w, h, font, live) {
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
  for (const gear of wheels) include(gear, gear.face / 2);
  for (const { x, front, back, r } of shafts) include({ x, y: (front + back) / 2, r: 2.1 * r }, (front - back) / 2 + 2.2 * r);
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
    labels.push({ text, x, y: y + side * part.r * ry * 0.86, side, stage, key });
  }
  for (const gear of wheels) label(`${gear.teeth}T, Ø${+fixed(gear.d, 2)}`, gear, gear.stage ? -1 : 1, gear.stage);
  if (engine) {
    label('Engine', { ...engine, r: engine.r * 1.46 }, -1);
    label('Driven wheel', tire, 1);
    if (belt) label(live ? 'CVT 0.00:1' : `CVT ${fixed(low, 2)}–${fixed(high, 2)}:1`, { ...belt, x: -belt.span / 2, r: (belt.a + belt.b) / 2 }, -1, undefined, 'cvt');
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
  return { w, h, sc, cam, Pw, marks };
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
