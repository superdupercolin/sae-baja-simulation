// The gearbox case's saved stress study (src/lib/caseStress): reading its files, the colors, the cut faces and what is
// under the pointer, on a made-up case whose answers are known.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { defaultCurve, defaults, gearbox } from '../src/engine/drivetrain.js';
import { CAMERAS } from '../src/lib/drive3d/layout.js';
import { buildStress } from '../src/lib/caseStress/model.js';
import { rampColor, stressScale } from '../src/lib/caseStress/ramp.js';
import { caps, outlines } from '../src/lib/caseStress/section.js';
import { decodeSurface, readStudy, sameGears, surfaceBytes } from '../src/lib/caseStress/study.js';
import { cutFaces, openStudy, picker } from '../src/lib/caseStress/surface.js';
import { ALONG, UP, eyeOf, projectCase, stand } from '../src/lib/caseStress/view.js';
import { CUP, encode, madeUpStudy } from './fixtures/case-stress.js';

const made = madeUpStudy();
const room = { left: 20, right: 20, top: 20, bottom: 20 }, zoom = { z: 1, px: 0, py: 0 };
const near = (a, b, within, what) => assert.ok(Math.abs(a - b) <= within, `${what ?? ''} ${a} against ${b}`);

test('positions, triangles, stress and movement come back within a step of the file', () => {
  const { positions, index, cases } = decodeSurface(readStudy(made.study), made.buffer);
  assert.equal(positions.length, 3 * made.study.vertices);
  assert.deepEqual([...index], made.index);
  made.positions.forEach((x, i) => near(positions[i], x, 0.004, 'position'));
  made.cases.forEach(({ stress, move }, k) => {
    const { stressMax, moveMax } = made.study.cases[k];
    stress.forEach((x, i) => near(cases[k].stress[i], x, stressMax / 65535, 'stress'));
    move.forEach((x, i) => near(cases[k].move[i], x, moveMax / 32767, 'movement'));
    near(Math.max(...cases[k].stress), stressMax, 1e-4, 'the largest stress');
  });
});

test('an odd number of points still lines up: every block starts on 4 bytes', () => {
  const study = { ...made.study, vertices: 3, triangles: 1, parts: [{ id: 'near', label: 'One', vertices: [0, 3], triangles: [0, 1] }], position: { min: [0, 0, 0], max: [1, 1, 1] },
    cases: [0, 1].map((k) => ({ ...made.study.cases[k], stressMax: 10 * (k + 1), moveMax: 1, peak: { stress: 1, at: [0, 0, 0], part: 'near', settled: true } })) };
  const cases = [1, 2].map((k) => ({ stress: [0, 5 * k, 10 * k], move: [0, 0, 0, 1, -1, 0.5, 0, 0, -1] }));
  const buffer = encode(study, { positions: [0, 0, 0, 1, 0, 0, 0, 1, 1], index: [0, 1, 2], cases });
  assert.equal(buffer.byteLength, 20 + 12 + 2 * (8 + 20));
  assert.equal(surfaceBytes(study), buffer.byteLength);
  const read = decodeSurface(readStudy(study), buffer);
  assert.deepEqual([...read.index], [0, 1, 2]);
  cases.forEach((c, k) => { c.stress.forEach((x, i) => near(read.cases[k].stress[i], x, 1e-3)); c.move.forEach((x, i) => near(read.cases[k].move[i], x, 1e-4)); });
});

test('a file that is short, long, from another version or inconsistent is refused', () => {
  const { study, buffer } = made, change = (edit) => { const s = structuredClone(study); edit(s); return s; };
  for (const size of [0, buffer.byteLength - 4, buffer.byteLength + 4]) assert.throws(() => decodeSurface(study, new ArrayBuffer(size)), /bytes, not/);
  for (const [why, edit] of [
    [/version/, (s) => { s.version = 2; }], [/starts in the wrong place/, (s) => { s.parts[1].vertices[0]++; }], [/don't add up/, (s) => { s.triangles++; }],
    [/largest stress/, (s) => { s.cases[0].stressMax = 0; }], [/no load cases/, (s) => { s.cases = []; }], [/settled/, (s) => { delete s.cases[0].peak.settled; }],
    [/highest stress isn't used/, (s) => { delete s.cases[0].raw.why; }], [/on no part/, (s) => { s.cases[1].peak.part = 'lid'; }], [/not a point/, (s) => { s.position.min = [0, 0]; }], [/size is empty/, (s) => { s.position.max = s.position.min; }], [/design g2/, (s) => { delete s.design.g2; }],
  ]) assert.throws(() => readStudy(change(edit)), why);
  assert.throws(() => readStudy(null), /version/);
  const wrong = buffer.slice(0);
  new DataView(wrong).setUint32(Math.ceil(6 * study.vertices / 4) * 4, study.vertices - 1, true);   // the first half's first triangle, on the other half's point
  assert.throws(() => decodeSurface(study, wrong), /a point that isn't its own/);
});

test('the study knows the gears it was made for: the built-in ones', () => {
  const gears = (changes) => gearbox({ ...defaults, ...changes }, defaultCurve).gears;
  assert.ok(sameGears(made.study, gears()));
  for (const changes of [{ stages: 1 }, { g1: 64 }, { face2: 38 }, { module1: 2.5 }]) assert.ok(!sameGears(made.study, gears(changes)), JSON.stringify(changes));
});

test('the ramp gets lighter all the way, in even steps, so it reads in gray', () => {
  const light = (rgb) => { const [r, g, b] = rgb.map((c) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 116 * Math.cbrt(0.2126 * r + 0.7152 * g + 0.0722 * b) - 16; };
  const steps = Array.from({ length: 11 }, (_, i) => light(rampColor(i / 10))), rise = steps.slice(1).map((l, i) => l - steps[i]);
  assert.ok(Math.min(...rise) > 3.5, `every tenth is lighter: ${rise.map((r) => r.toFixed(1))}`);
  assert.ok(steps.at(-1) - steps[0] > 50);
  assert.deepEqual(rampColor(-1), rampColor(0));
  assert.deepEqual(rampColor(2), rampColor(1));
});

test('the scale ends on a round number at or over the largest peak, and says when a corner is past it', () => {
  assert.deepEqual(stressScale([54, 135]), { top: 150, ticks: [0, 50, 100, 150], over: false });
  assert.deepEqual(stressScale([54]).ticks, [0, 10, 20, 30, 40, 50, 60]);
  assert.equal(stressScale([100], 100).top, 100);
  assert.equal(stressScale([100], 180).over, true);
});

const { study, surface } = openStudy(made.study, made.buffer);

test('standing the case up turns it and never mirrors it', () => {
  const [x, y, z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(stand);
  const cross = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  assert.deepEqual(cross.map((v) => v + 0), z.map((v) => v + 0));
  assert.deepEqual(eyeOf(CAMERAS.side).map((v) => Math.round(v) + 0), [0, 1, 0]);
  assert.deepEqual(surface.parts.map((p) => p.way), [-1, 1], 'the CVT side is the far one from the eye');
});

test('a cut closes: every outline meets itself and the faces cover the wall, no more', () => {
  const { x, y, deep, wall } = CUP;
  // outside the triangulated ellipse is a 48-sided polygon: its area, not the smooth one's
  const ring = (a, b) => 48 / 2 * a * b * Math.sin(2 * Math.PI / 48);
  const area = (range, axis, at) => {
    const { points, triangles } = caps(surface, range, axis, at), [u, v] = [[1, 2], [2, 0], [0, 1]][axis];
    const flat = points.map(({ a, b, t }) => [u, v].map((k) => surface.positions[3 * a + k] + t * (surface.positions[3 * b + k] - surface.positions[3 * a + k])));
    let sum = 0;
    for (let i = 0; i < triangles.length; i += 3) { const [p, q, r] = [0, 1, 2].map((j) => flat[triangles[i + j]]); sum += Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2; }
    return sum;
  };
  for (const { triangles, way } of surface.parts) {
    const at = (axis, value) => { const found = outlines(surface, triangles, axis, value); assert.equal(found.open, 0); return found.loops.length; };
    assert.equal(at(ALONG, way * deep / 2), 2, 'across the shafts: the wall\'s outside and inside');
    near(area(triangles, ALONG, way * deep / 2), ring(x / 2, y / 2) - ring(x / 2 - wall, y / 2 - wall), 2, 'the wall\'s ring');
    assert.equal(at(ALONG, way * (deep - wall / 2)), 1, 'through the floor');
    near(area(triangles, ALONG, way * (deep - wall / 2)), ring(x / 2, y / 2), 2, 'the floor');
    assert.equal(at(UP, 0.01), 1, 'along the shafts: a U');
    near(area(triangles, UP, 0.01), x * deep - (x - 2 * wall) * (deep - wall), 5, 'the U');
    assert.equal(at(UP, y), 0, 'past the case');
  }
});

test('the pointer reads the stress on the near surface, nothing on a cut face, and knows a hidden peak', () => {
  const view = (cam, extra = {}) => {
    const shown = { k: 0, top: 60, amplify: 0, apart: 0, cut: null, faces: null, ...extra };
    shown.faces = cutFaces(surface, shown.cut);
    const projection = projectCase(surface, { cam, zoom, width: 900, height: 600, apart: shown.apart, room });
    return { projection, look: picker(surface, projection, shown) };
  };
  const { projection, look } = view(CAMERAS.side);
  const [x, y] = projection.Pw(stand([218, 0, CUP.deep]));
  const hit = look.at(x, y);
  assert.equal(study.parts[hit.part].id, 'far', 'the Side view faces the wheel side');
  assert.ok(hit.stress > 0 && hit.stress <= 60);
  assert.equal(look.at(2, 2), null);
  // the whole case is inside the room it was given, apart or not
  for (const apart of [0, 1]) for (const cam of Object.values(CAMERAS)) {
    const { projection: p } = view(cam, { apart });
    for (const part of surface.parts) for (const [a, b, c] of part.hull) {
      const [u, v] = p.Pw([a, b + part.way * apart * 0.55 * 2 * CUP.deep, c]);
      assert.ok(u > 19.9 && u < 880.1 && v > 19.9 && v < 580.1);
    }
  }
  // cut away the near half of the wall: the face is solid metal with no stress of its own
  const cut = view(CAMERAS.side, { cut: { axis: ALONG, at: CUP.deep / 2, side: 1 } });
  const face = cut.look.at(...cut.projection.Pw(stand([100 + CUP.x / 2 - CUP.wall / 2, 0, CUP.deep / 2])));
  assert.ok(face && face.stress === undefined);
  const peak = surface.peaks[0], seen = cut.look.sees(peak);
  assert.equal(typeof seen.hidden, 'boolean');
  const behind = view({ yaw: CAMERAS.side.yaw + Math.PI, pitch: 0 }).look.sees(peak);
  assert.notEqual(look.sees(peak).hidden, behind.hidden, 'a peak seen from one side is hidden from the other');
});

test('the drawing cuts, slides and bends with numbers alone, and keeps its meshes', () => {
  const model = buildStress({ surface }), C = { axis: '#5c4938', ink: '#f6ebdb' };
  const shown = { k: 0, top: 60, amplify: 0, apart: 0, cut: null, faces: null };
  model.update({ shown, C });
  const [mesh, cap] = model.body.children, geometry = mesh.geometry;
  assert.equal(cap.visible, false);
  const cut = { axis: UP, at: 0, side: 1 };
  model.update({ shown: { ...shown, k: 1, amplify: 100, apart: 1, cut, faces: cutFaces(surface, cut) }, C });
  assert.equal(mesh.geometry, geometry);
  assert.equal(cap.visible, true);
  assert.ok(cap.geometry.index.count > 0);
  assert.equal(mesh.material.uniforms.amplify.value, 100);
  assert.deepEqual(mesh.material.uniforms.cut.value.toArray(), [0, 0, 1, 0]);
  assert.ok(mesh.material.uniforms.shift.value < 0 && model.body.children[3].material.uniforms.shift.value > 0, 'the halves move apart');
  assert.deepEqual([...geometry.attributes.stress.array.slice(0, 5)], [...surface.cases[1].stress.slice(0, 5)]);
  model.dispose();
});

test('the study the app ships reads whole, is for the built-in gears, and cuts closed anywhere', () => {
  const file = (name) => fs.readFileSync(new URL(`../src/assets/gearbox-stress/${name}`, import.meta.url)), bin = file('surface.bin');
  const real = openStudy(JSON.parse(file('study.json')), new Uint8Array(bin).buffer);
  assert.doesNotMatch(real.study.solver, /made up/i);
  assert.ok(sameGears(real.study, gearbox(defaults, defaultCurve).gears));
  const { surface: s, study: { cases, material } } = real;
  for (const { triangles } of s.parts) for (const axis of [ALONG, UP]) for (let at = s.min[axis] + 1.3; at < s.max[axis]; at += 7) assert.equal(outlines(s, triangles, axis, at).open, 0, `${axis} at ${at}`);
  cases.forEach((c, k) => {
    near(s.cases[k].stress[s.peaks[k].vertex], c.peak.stress, 0.02 * c.peak.stress, `${c.id}: the surface at its peak`);
    near(Math.max(...s.cases[k].stress), (c.raw ?? c.peak).stress, 0.02 * (c.raw ?? c.peak).stress, `${c.id}: no reading above the highest the study names`);
    if (c.raw) near(s.cases[k].stress[s.corners[k].vertex], c.raw.stress, 0.05 * c.raw.stress, `${c.id}: the surface at its sharp corner`);
    near(c.factor, material.yield / c.peak.stress, 0.02, `${c.id}: the factor`);
    near(Math.max(...Array.from({ length: s.ids.length }, (_, i) => Math.hypot(...s.cases[k].move.subarray(3 * i, 3 * i + 3)))), c.movement, 0.02 * c.movement, `${c.id}: the movement`);
  });
});
