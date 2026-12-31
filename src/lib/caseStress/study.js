// The saved stress study of the gearbox case: study.json (what was solved, and each load case's results) and surface.bin
// (the case's outer surface with the stress and movement at its points). Both were worked out ahead of time; the app
// only shows them. A file that isn't exactly what this reads is refused, never drawn.
//
// surface.bin, little endian, each block padded to 4 bytes: positions uint16 × 3 (min..max per axis), triangles
// uint32 × 3, then for each case its stress uint16 (0..stressMax MPa) and movement int16 × 3 (±moveMax mm).

const bad = (what) => { throw new Error(`The saved case study can't be read: ${what}.`); };
const number = (x, what, least = -Infinity) => (Number.isFinite(x) && x >= least ? x : bad(`${what} is not a number it can be`));
const count = (x, what) => (Number.isInteger(x) && x > 0 ? x : bad(`${what} is not a count`));
const text = (x, what) => (typeof x === 'string' && x ? x : bad(`${what} is missing`));
const point = (p, what) => (Array.isArray(p) && p.length === 3 ? p.map((x) => number(x, what)) : bad(`${what} is not a point`));

const GEARS = ['p1', 'g1', 'module1', 'face1', 'p2', 'g2', 'module2', 'face2'];

export function readStudy(raw) {
  if (raw?.version !== 1) bad(`version ${raw?.version}`);
  count(raw.vertices, 'vertices');
  count(raw.triangles, 'triangles');
  text(raw.solver, 'solver');
  text(raw.material?.name, 'the material');
  number(raw.material.yield, 'the yield stress', 1);
  for (const key of GEARS) number(raw.design?.[key], `design ${key}`, 0);
  const min = point(raw.position?.min, 'position min'), max = point(raw.position?.max, 'position max');
  if (min.some((x, i) => x >= max[i])) bad('its size is empty');
  if (!Array.isArray(raw.assumes)) bad('its assumptions are missing');
  raw.assumes.forEach((a) => text(a, 'an assumption'));
  // the parts share out the points and the triangles, in order, with none left over
  if (!raw.parts?.length) bad('it has no parts');
  let v = 0, t = 0;
  for (const part of raw.parts) {
    text(part.id, 'a part\'s id');
    text(part.label, 'a part\'s label');
    if (part.vertices?.[0] !== v || part.triangles?.[0] !== t) bad(`part ${part.id} starts in the wrong place`);
    v += count(part.vertices[1], `part ${part.id}'s vertices`);
    t += count(part.triangles[1], `part ${part.id}'s triangles`);
  }
  if (v !== raw.vertices || t !== raw.triangles) bad('its parts don\'t add up');
  if (!Array.isArray(raw.shafts)) bad('its shafts are missing');
  for (const { id, at } of raw.shafts) { text(id, 'a shaft\'s id'); number(at?.[0], 'a shaft\'s place'); number(at?.[1], 'a shaft\'s place'); }
  if (!raw.cases?.length) bad('it has no load cases');
  for (const c of raw.cases) {
    text(c.id, 'a case\'s id');
    text(c.label, 'a case\'s label');
    text(c.what, `case ${c.id}'s description`);
    number(c.stressMax, `case ${c.id}'s largest stress`, 1e-9);
    number(c.moveMax, `case ${c.id}'s largest movement`, 0);
    number(c.factor, `case ${c.id}'s factor`, 0);
    number(c.movement, `case ${c.id}'s movement`, 0);
    number(c.peak?.stress, `case ${c.id}'s peak`, 0);
    point(c.peak.at, `case ${c.id}'s peak`);
    if (typeof c.peak.settled !== 'boolean') bad(`case ${c.id} doesn't say whether its peak is settled`);
    if (!raw.parts.some((p) => p.id === c.peak.part)) bad(`case ${c.id}'s peak is on no part`);
    // the highest anywhere, where it isn't the peak: a place the model has no answer for, and why
    if (c.raw) { number(c.raw.stress, `case ${c.id}'s highest stress`, 0); point(c.raw.at, `case ${c.id}'s highest stress`); text(c.raw.why, `why case ${c.id}'s highest stress isn't used`); }
  }
  return raw;
}

const padded = (bytes) => Math.ceil(bytes / 4) * 4;
export const surfaceBytes = ({ vertices: n, triangles, cases }) => padded(6 * n) + 12 * triangles + cases.length * (padded(2 * n) + padded(6 * n));

// { positions (mm), index, cases: [{ stress (MPa), move (mm) }] }, in the study's own axes
export function decodeSurface(study, buffer) {
  const { vertices: n, triangles, position: { min, max } } = study, size = surfaceBytes(study);
  if (buffer.byteLength !== size) bad(`the surface is ${buffer.byteLength} bytes, not ${size}`);
  const data = new DataView(buffer);
  let at = 0;
  const block = (length, bytes, read, scale) => {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) out[i] = scale(read.call(data, at + bytes * i, true), i % 3);
    at += padded(bytes * length);
    return out;
  };
  const positions = block(3 * n, 2, data.getUint16, (x, k) => min[k] + x / 65535 * (max[k] - min[k]));
  const index = new Uint32Array(3 * triangles);
  for (let i = 0; i < index.length; i++) index[i] = data.getUint32(at + 4 * i, true);
  at += 4 * index.length;
  for (const { id, vertices: [v, nv], triangles: [t, nt] } of study.parts) {
    for (let i = 3 * t; i < 3 * (t + nt); i++) if (index[i] < v || index[i] >= v + nv) bad(`part ${id} has a triangle on a point that isn't its own`);
  }
  const cases = study.cases.map(({ stressMax, moveMax }) => ({
    stress: block(n, 2, data.getUint16, (x) => x / 65535 * stressMax),
    move: block(3 * n, 2, data.getInt16, (x) => Math.max(-1, x / 32767) * moveMax),
  }));
  return { positions, index, cases };
}

// The gears the case was drawn for, as [{ p, g, module, face }] per stage, and whether the car's (engine/drivetrain
// gearbox) are the same.
export const studyGears = ({ design: d }) => [1, 2].map((i) => ({ p: d[`p${i}`], g: d[`g${i}`], module: d[`module${i}`], face: d[`face${i}`] }));
export const sameGears = (study, gears) => {
  const own = studyGears(study);
  return gears.length === own.length && own.every((a, i) => ['p', 'g', 'module', 'face'].every((k) => Math.abs(a[k] - gears[i][k]) < 1e-6));
};
