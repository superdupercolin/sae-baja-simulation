import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, DoubleSide, Mesh, MeshBasicMaterial, OrthographicCamera, Raycaster, Vector3 } from 'three';
import { defaultCurve, defaults, gearbox, wheelRpm } from '../src/engine/drivetrain.js';
import { aimCamera } from '../src/lib/car3d/viewport.js';
import { beltRadii } from '../src/lib/driveSims.js';
import { caseGeometry, caseShape, screwPlaces } from '../src/lib/drive3d/case.js';
import { beltPose } from '../src/lib/drive3d/cvt.js';
import { CAMERAS, cvtLabel, drivable, driveLayout, driveProjection } from '../src/lib/drive3d/layout.js';
import { buildDrive } from '../src/lib/drive3d/model.js';
import { driveStep, playbackMotion } from '../src/lib/drive3d/motion.js';

function design(changes = {}, context = true) {
  const c = { ...defaults, ...changes };
  return driveLayout(gearbox(c, defaultCurve).gears, context, c.cvt, c.low, c.high);
}
const home = { z: 1, px: 0, py: 0 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} vs ${b}`);

test('a small last gear gets a smaller unit, inside its teeth', () => {
  const c = { ...defaults, axle: 'locking', module2: 1 };
  const gears = gearbox(c, defaultCurve).gears;
  const { housing, collar } = driveLayout(gears, true, c.cvt, c.low, c.high, c).differential;
  const gear = gearbox(c, defaultCurve).gears.at(-1);
  assert.ok(housing.r < 47 && housing.r < gear.dg / 2 - 1.25 * gear.module, `${housing.r}`);
  close(collar.r / housing.r, 32 / 47);
});

test('the differential sits in the last gear and the collar slides toward it outside the case', () => {
  for (const stages of [1, 2]) {
    const c = { ...defaults, stages, axle: 'locking' };
    const gears = gearbox(c, defaultCurve).gears;
    const layout = driveLayout(gears, true, c.cvt, c.low, c.high, c);
    const locked = driveLayout(gears, true, c.cvt, c.low, c.high, { ...c, axleLocked: true });
    const { housing, collar } = layout.differential;
    const gear = layout.wheels.at(-1);
    assert.deepEqual(housing, { x: gear.x, y: gear.y, r: 47 });
    assert.equal(collar.r, 32);
    close(collar.y - locked.differential.collar.y, 9.5);
    assert.ok(locked.differential.collar.y - collar.half > caseShape(layout).front.top);
    assert.equal(design({ stages }).differential, undefined);
    const model = buildDrive({ layout });
    assert.equal(model.matches({ layout: locked }), false);
    model.dispose();
  }
});

test('true shaft spacing, pitch diameters and separate axial planes survive projection', () => {
  const layout = design();
  assert.deepEqual(layout.shafts.map(s => s.x), [0, 86, 218]);
  assert.deepEqual(layout.wheels.map(s => s.d), [40, 132, 72, 192]);
  assert.deepEqual(layout.wheels.map(s => s.face), [41, 41, 39, 39]);
  assert.equal(layout.wheels[0].y, layout.wheels[1].y);
  assert.equal(layout.wheels[2].y, layout.wheels[3].y);
  assert.ok(layout.wheels[2].y - 39 / 2 > layout.wheels[1].y + 41 / 2, 'the second stage is nearest the eye');
  assert.ok(layout.wheels[0].y - 41 / 2 > layout.belt.y, 'the first sits between it and the CVT');
  assert.equal(design({ stages: 1 }).wheels[0].y, -41 / 2, 'a single stage is the plane nearest the eye');
  assert.ok(design({ cvt: false }).engine.y < layout.shafts[0].back, 'the engine without a CVT sits beyond the input shaft');
  for (const cam of Object.values(CAMERAS)) {
    const projection = driveProjection(layout, cam, home, 690, 330, 12, false);
    const camera = new OrthographicCamera();
    aimCamera(camera, { ...projection, layout });
    for (const { x, y, r } of layout.wheels) {
      const p = [x, y, r];
      const ndc = new Vector3(...p).project(camera);
      const [u, v] = projection.Pw(p);
      close(u, (1 + ndc.x) * 345);
      close(v, (1 - ndc.y) * 165);
      assert.ok(Math.abs(ndc.z) < 1);
    }
  }
});

test('label lanes fit the narrow tile, design and short wide tile through orbit, zoom and pan', () => {
  const sizes = [[308, 150], [328, 165], [358, 230], [418, 230], [698, 304], [1038, 436], [572, 290], [884, 142]];
  const designs = [design(), design({ stages: 1, cvt: false }), design({}, false),
    design({ p1: 99, g1: 239, module1: 9.75, g2: 237, module2: 9.25, low: 5, high: 0.4 })];
  for (const layout of designs) for (const [w, h] of sizes) {
    for (const cam of [...Object.values(CAMERAS), { yaw: 0, pitch: -0.8 }, { yaw: 1, pitch: 0.3 }]) {
      for (const zoom of [home, { z: 6, px: 260, py: -36 }]) {
        const { marks, sc } = driveProjection(layout, cam, zoom, w, h, 12, false);
        assert.ok(sc > 0.001);
        assert.equal(marks.length, layout.gears.length * 3 + (layout.engine ? 3 : 0));
        marks.forEach((m, i) => {
          assert.ok(m.x >= m.width / 2 && m.x + m.width / 2 <= w);
          assert.ok(m.y >= 6 && m.y + 6 <= h);
          for (const n of marks.slice(i + 1)) {
            assert.ok(Math.abs(n.y - m.y) >= 16 || Math.abs(m.x - n.x) >= (m.width + n.width) / 2 + 5);
          }
        });
      }
    }
  }
});

test('both sheave gaps follow the pitch radii inside fixed rims, opening on descent', () => {
  const { belt } = design({ low: 5, high: 0.4 });
  let prev;
  for (const ratio of [0.4, 0.9, 1, 1.7, 3, 5]) {
    const pose = beltPose(ratio);
    close(pose.primary, beltRadii(ratio).primary);
    close(pose.secondary / pose.primary, ratio);
    assert.ok(pose.primary * belt.span < belt.a && pose.secondary * belt.span < belt.b);
    assert.ok(pose.primaryGap > 0 && pose.secondaryGap > 0);
    if (prev) {
      assert.ok(pose.primaryGap > prev.primaryGap);
      assert.ok(pose.secondaryGap < prev.secondaryGap);
      close((pose.primaryGap - prev.primaryGap) / (prev.primary - pose.primary),
        (prev.secondaryGap - pose.secondaryGap) / (pose.secondary - prev.secondary));
    }
    prev = pose;
  }
});

test('wheel speed governs each mesh during clutch slip, with a common slowdown even after a long frame', () => {
  for (const stages of [1, 2]) {
    const { gears } = design({ stages });
    for (const dt of [0.016, 1]) {
      const { shafts } = driveStep(gears, 22, { mph: 20, rpm: 3400 }, dt);
      assert.ok(shafts[0] > 0);
      gears.forEach(({ p, g }, i) => {
        close(shafts[i] * p, -shafts[i + 1] * g);
        assert.ok(Math.abs(shafts[i] * p) <= 0.4 * Math.PI + 1e-8);
      });
      if (dt < 1) close(Math.abs(shafts.at(-1)), wheelRpm(20, 22) * 2 * Math.PI * dt / (60 * 300));
    }
    const slip = driveStep(gears, 22, { mph: 0, rpm: 1800 }, 0.016);
    assert.ok(slip.engine > 0 && slip.shafts.every(a => a === 0));
  }
});

test('playback only transforms the original meshes and a paused scrub changes the belt alone', () => {
  const layout = design(), model = buildDrive({ layout }), C = {};
  assert.ok(model.matches({ layout: design({ allowable: 440 }) }));
  assert.ok(!model.matches({ layout: design({ face2: 34 }) }));
  const geometry = new Set();
  model.body.traverse(o => { if (o.isMesh) geometry.add(o.geometry); });
  const run = {}, motion = { run, time: 0, diameter: 22, row: { rpm: 3300, mph: 25 } };
  model.update({ C, ratio: 3, motion });
  model.update({ C, ratio: 2, motion: { ...motion, time: 0.02 } });
  const angles = () => model.body.children.slice(0, 3).map(o => o.rotation.y);
  const moving = angles();
  assert.ok(moving[0] > 0 && moving[1] < 0 && moving[2] > 0);
  const unit = model.body.children.at(-1);
  const gaps = () => unit.children.slice(0, 2).map(g => g.children[1].position.y - g.children[0].position.y);
  const before = gaps();
  model.update({ C, ratio: 0.9, motion: null });
  assert.deepEqual(angles(), moving);
  assert.ok(gaps()[0] < before[0] && gaps()[1] > before[1]);
  model.body.traverse(o => { if (o.isMesh) assert.ok(geometry.has(o.geometry)); });
  for (const g of geometry) g.addEventListener('dispose', () => geometry.delete(g));
  model.dispose();
  assert.equal(geometry.size, 0);
});

test('a design with a count or size outside the tools\' ranges is not built in 3D, and the saved values are untouched', () => {
  const ok = (changes = {}) => { const c = { ...defaults, ...changes }; return drivable(gearbox(c, defaultCurve).gears, c.cvt, c.low, c.high); };
  assert.equal(ok(), true);
  assert.equal(ok({ p1: 8, g1: 240, p2: 240, g2: 8, module1: 0.5, module2: 12, face1: 3, face2: 200 }), true, 'every limit itself');
  for (const bad of [{ g1: 100000 }, { p2: 1e9 }, { g1: 241 }, { p1: 7 }, { p1: 20.5 }, { g2: NaN }, { g1: Infinity }, { module1: 0 },
    { module2: 12.5 }, { face1: 2 }, { face2: 1e6 }, { module1: -2 }, { face1: NaN }, { low: 0.5 }, { low: 7 }, { high: 3 }, { high: NaN }]) {
    assert.equal(ok(bad), false, JSON.stringify(bad));
  }
  assert.equal(ok({ cvt: false, low: 99, high: NaN }), true, 'without a CVT its ratios are not drawn');
  assert.equal(drivable([], true, 3, 0.9), false);
});

test('no shaft passes through a gear that is not on it, in a range of valid boxes', () => {
  const [lo, hi] = [8, 240];
  const pairs = [[8, 20], [18, 48], [20, 66], [30, 150], [60, 62], [100, 240], [90, 90], [100, 100], [48, 100], [lo, hi]];
  let boxes = 0;
  for (const stages of [1, 2]) for (const [p1, g1] of pairs) for (const [p2, g2] of stages === 1 ? [[18, 48]] : pairs) {
    for (const [module1, module2] of [[1, 1], [2, 4], [4, 2], [12, 12], [0.5, 12]]) for (const cvt of [true, false]) {
      const c = { ...defaults, stages, p1, g1, p2, g2, module1, module2, cvt };
      const layout = driveLayout(gearbox(c, defaultCurve).gears, true, cvt, c.low, c.high);
      boxes++;
      layout.shafts.forEach((shaft, i) => {
        // the extent each shaft is drawn over, as the model builds it (the input shaft runs on to the CVT)
        const reach = i === 0 && layout.belt ? layout.belt.y - layout.belt.span * 0.2 : shaft.back - 2.1 * shaft.grip;
        const [low, high] = [Math.min(reach, shaft.back), shaft.front + 2.1 * shaft.grip];
        for (const w of layout.wheels) {
          if (w.i === i || w.y + w.face / 2 < low || w.y - w.face / 2 > high) continue;
          assert.ok(Math.abs(shaft.x - w.x) >= w.r + shaft.r, `shaft ${i} through the ${w.teeth}-tooth gear of shaft ${w.i}: ${JSON.stringify(c)}`);
        }
        // its bearing (balls and flange, out to 2.04 r) reaches 1.7 grip past the front plane, never into another shaft's gear
        for (const w of layout.wheels) {
          if (w.i === i || w.y + w.face / 2 <= shaft.front + 1e-9 || w.y - w.face / 2 > shaft.front + 1.7 * shaft.grip) continue;
          assert.ok(Math.abs(shaft.x - w.x) >= w.r + 2.04 * shaft.r, `shaft ${i}'s bearing reaches the ${w.teeth}-tooth gear of shaft ${w.i}: ${JSON.stringify(c)}`);
        }
        assert.ok(shaft.r <= layout.R * 0.25 + 1e-9, `shaft ${i} is a quarter of the gearbox's radius at most: ${JSON.stringify(c)}`);
      });
    }
  }
  assert.ok(boxes > 100, `${boxes} boxes`);
});

test('a gear\'s spline is never narrower than the shaft that carries it, so the shaft steps up inside the gear', () => {
  for (const c of [defaults, { ...defaults, p1: 30, g1: 36, module1: 1 }, { ...defaults, stages: 1, p1: 90, g1: 90, module1: 2 }]) {
    const layout = driveLayout(gearbox(c, defaultCurve).gears, true, c.cvt, c.low, c.high);
    for (const w of layout.wheels) if (w.body) assert.ok(w.body.bore >= layout.shafts[w.i].r - 1e-9, `${w.teeth}T: spline ${w.body.bore} against shaft ${layout.shafts[w.i].r}`);
  }
});

test('a label leader ends on its gear however steeply the camera looks down', () => {
  for (const layout of [design(), design({ stages: 1, cvt: false })]) {
    for (const cam of [CAMERAS.iso, CAMERAS.side, CAMERAS.top, { yaw: -Math.PI / 4, pitch: 89 * Math.PI / 180 }, { yaw: 2, pitch: -1.2 }]) {
      const { marks, Pw, sc } = driveProjection(layout, cam, home, 700, 330, 12, false);
      for (const w of layout.wheels) {
        const mark = marks.find(m => m.leader && m.text.startsWith(`${w.teeth}T`));
        if (!mark) continue;
        const [cx, cy] = Pw([w.x, w.y, 0]);
        close(mark.target, cx);
        assert.ok(Math.abs(mark.ty - cy) <= w.r * Math.abs(Math.cos(cam.pitch)) * sc + 1e-6, `${w.teeth}T leader ${mark.ty - cy} px off the center`);
      }
    }
  }
});

test('the labels of the two stages never put leaders through each other\'s gears', () => {
  for (const layout of [design(), design({ p2: 48 }), design({ cvt: false })]) {
    for (const cam of [CAMERAS.iso, CAMERAS.side, CAMERAS.top]) {
      const leaders = driveProjection(layout, cam, home, 700, 330, 12, false).marks.filter(m => m.leader && m.stage != null);
      for (const [i, a] of leaders.entries()) for (const b of leaders.slice(i + 1)) {
        if (Math.abs(a.target - b.target) > 2) continue;
        const span = m => [Math.min(m.y - m.side * 8, m.ty), Math.max(m.y - m.side * 8, m.ty)];
        const [[a0, a1], [b0, b1]] = [span(a), span(b)];
        assert.ok(a1 < b0 || b1 < a0, `${a.text} and ${b.text} leaders overlap`);
      }
    }
  }
});

test('the input shaft is drawn through to the CVT, even under a large second pinion', () => {
  const layout = design({ p2: 48 }), model = buildDrive({ layout });
  model.body.updateMatrixWorld(true);
  const box = new Box3().setFromObject(model.body.children[0]);
  assert.ok(box.min.y <= layout.belt.y - layout.belt.span * 0.2 + 1e-3, `the input shaft stops at ${box.min.y}`);
  model.dispose();
});

test('the live ratio label has one format', () => {
  assert.equal(cvtLabel(3), 'CVT 3.00:1');
  const layout = design({ low: 5, high: 0.4 });
  const { marks } = driveProjection(layout, CAMERAS.iso, home, 700, 330, 12, true);
  assert.equal(marks.find(m => m.key === 'cvt').text, cvtLabel(5));
});

test('playback turns the gearbox only for a playing run with a speed, and not under reduced motion', () => {
  const row = { mph: 12, rpm: 3000 }, run = { rows: [{ mph: 0 }, row] }, base = { playing: true, still: false, run, row, time: 1, diameter: 22 };
  assert.deepEqual(playbackMotion(base), { row, run, time: 1, diameter: 22 });
  assert.equal(playbackMotion({ ...base, playing: false }), null, 'paused');
  assert.equal(playbackMotion({ ...base, still: true }), null, 'reduced motion');
  assert.equal(playbackMotion({ ...base, row: null }), null, 'no row');
  // Drop: no speed channel, which rowAt reads between samples as 0 mph
  const drop = { rows: [{ time: 0, mph: null }, { time: 1, mph: null }] };
  assert.equal(playbackMotion({ ...base, run: drop, row: { mph: 0, rpm: null } }), null, 'a run without a speed');
  assert.equal(playbackMotion({ ...base, run: { rows: [{ mph: 0 }] }, row: { mph: 0, rpm: 0 } }), null, 'at rest');
  assert.equal(playbackMotion({ ...base, run: null }), null);
});

// designs the case is checked on: the default, one stage, very unequal gears either way, and the largest tooth counts
const CASED = [{}, { stages: 1 }, { stages: 1, cvt: false }, { cvt: false }, { p1: 8, g1: 240 }, { p1: 8, g1: 20, p2: 12, g2: 90 },
  { p1: 60, g1: 62, p2: 48, g2: 48 }, { p1: 100, g1: 240, p2: 30, g2: 150, module1: 4, module2: 4 }, { p1: 90, g1: 30, p2: 90, g2: 30 },
  { p1: 240, g1: 240, p2: 240, g2: 240 }, { face1: 3, face2: 120 }, { module1: 0.5, module2: 12 }, { stages: 1, p1: 8, g1: 8, module1: 12 }, { stages: 1, p1: 20, g1: 98, module1: 2, face1: 3.5 }, { stages: 1, p1: 20, g1: 98, module1: 2, face1: 3 }];

test('the case closes round every gear with a clearance, whatever the design', () => {
  for (const changes of CASED) {
    const layout = design(changes), name = JSON.stringify(changes), shape = caseShape(layout);
    const casting = new Mesh(caseGeometry(shape), new MeshBasicMaterial({ side: DoubleSide })), ray = new Raycaster();
    assert.ok(['position', 'normal'].every(k => casting.geometry.getAttribute(k).array.every(Number.isFinite)), name);
    const wall = (from, way) => { ray.set(from, way); return ray.intersectObject(casting)[0]?.distance; };
    for (const w of layout.wheels) for (let i = 0; i < 24; i++) {
      const a = (i + 0.31) * Math.PI / 12, out = new Vector3(Math.cos(a), 0, Math.sin(a));
      for (const end of [-1, 1]) {
        const y = w.y + end * w.face / 2, side = wall(new Vector3(w.x, y, 0), out);
        assert.ok(side > w.r + 0.02 * layout.R, `${name}: the ${w.teeth}T gear's teeth, ${side} against ${w.r}`);
        const rim = out.clone().multiplyScalar(w.r).add(new Vector3(w.x, y, 0));
        // only a shaft's own hole, or the opening round a fixed coupling, lets a ray out
        if (layout.shafts.some((q, k) => Math.hypot(rim.x - q.x, rim.z) < q.r * (!k && !layout.belt ? 1.86 : 1))) continue;
        const past = wall(rim, new Vector3(0, end, 0));
        assert.ok(past > 0.4 * w.module, `${name}: the ${w.teeth}T gear's face, ${past}`);
      }
    }
    casting.geometry.dispose();
  }
});

test('each shaft leaves the case through a seat, and the case stays clear of what is round it', () => {
  for (const changes of CASED) {
    const layout = design(changes), name = JSON.stringify(changes), shape = caseShape(layout), geometry = caseGeometry(shape);
    const { shafts, belt, tire, engine } = layout;
    shafts.forEach((shaft, i) => {
      const ends = shape.seats.filter(s => s.i === i && !s.closed);
      assert.ok(ends.length, `${name}: shaft ${i} has no seat`);
      for (const s of ends) assert.ok(s.x === shaft.x && s.outer > shaft.r && (s.bore ?? Infinity) > shaft.r, `${name}: shaft ${i}`);
      // a cup's floor lies beyond the colored ring on the nearest gear's face (0.44 of its module), or the cup is open
      const nearest = layout.wheels.findLast(w => w.i === i);
      for (const s of ends.filter(e => e.way === 1 && e.floor != null)) assert.ok(s.floor >= shaft.front + 0.44 * nearest.module, `${name}: shaft ${i}'s cup floor is inside the gear's ring`);
    });
    // [center x, radius, inner radius, from, to] of the parts turning on the shafts, then what stands beside the box
    const taken = shafts.map(({ x, r, front, grip }) => [x, 2.04 * r, 1.29 * r, front + 0.75 * grip, front + 1.75 * grip]);
    const out = shafts.at(-1);
    taken.push([out.x, 2.6 * out.r, 1.05 * out.r, out.back - 1.5 * out.grip, out.back - 0.9 * out.grip]);
    if (belt) taken.push([0, belt.b, 0, belt.y - 0.2 * belt.span, belt.y + 0.2 * belt.span], [engine.x, belt.a, 0, belt.y - 0.2 * belt.span, belt.y + 0.2 * belt.span]);
    else taken.push([0, 1.75 * shafts[0].r, 1.05 * shafts[0].r, shafts[0].back - 1.87 * shafts[0].r, shafts[0].back - 0.13 * shafts[0].r]);
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      for (const [cx, r, inner, from, to] of taken) {
        const d = Math.hypot(x - cx, z);
        assert.ok(y <= from || y >= to || d >= r || d <= inner, `${name}: the case at ${[x, y, z].map(v => v.toFixed(1))} is in the part at ${cx.toFixed(1)}`);
      }
      assert.ok(x < tire.x - tire.r, `${name}: the case reaches the tire`);
      assert.ok(Math.abs(y - engine.y) > 0.62 * engine.r || x > engine.x + 0.75 * engine.r, `${name}: the case reaches the engine`);
    }
    // a few screws, evenly spaced (a straight line between two is no longer than the way round) and mirrored
    const screws = screwPlaces(shape), steps = screws.map((q, i) => q.distanceTo(screws[(i + 1) % screws.length]));
    assert.ok(screws.length >= 6 && screws.length <= 10);
    assert.ok(Math.min(...steps) > 0.6 * Math.max(...steps), `${name}: ${steps.map(v => v.toFixed(0))}`);
    screws.forEach((q, i) => { close(q.x, screws.at(-1 - i).x); close(q.y, -screws.at(-1 - i).y); });
    geometry.dispose();
  }
});

test('choosing how the case is drawn keeps the gears and their angles, and disposing leaves nothing', () => {
  const layout = design(), model = buildDrive({ layout }), C = {}, run = {};
  const all = () => { const found = new Set(); model.body.traverse(o => { if (o.isMesh) found.add(o); }); return found; };
  const motion = { run, time: 0, diameter: 22, row: { rpm: 3300, mph: 25 } };
  model.update({ C, ratio: 3, motion, casing: 'hidden' });
  model.update({ C, ratio: 3, motion: { ...motion, time: 0.02 }, casing: 'hidden' });
  const gears = all(), angles = () => model.body.children.slice(0, 3).map(o => o.rotation.y), before = angles();
  assert.equal(model.body.getObjectByName('case'), undefined, 'not built until it is asked for');
  let cased;
  for (const casing of ['glass', 'solid', 'hidden', 'glass']) {
    model.update({ C, ratio: 3, motion: { ...motion, time: 0.02 }, casing });
    assert.ok(model.matches({ layout: design() }));
    assert.equal(model.body.getObjectByName('case').visible, casing !== 'hidden');
    assert.deepEqual(angles(), before);
    const now = all();
    assert.ok([...gears].every(m => now.has(m)));
    cased ??= now;
    assert.deepEqual([...now], [...cased], 'the case is built once');
  }
  model.update({ C, ratio: 3, motion: { ...motion, time: 0.04 }, casing: 'glass' });
  assert.notDeepEqual(angles(), before, 'the animation goes on');
  const kept = new Set();
  for (const m of cased) for (const part of [m.geometry, m.material]) {
    kept.add(part);
    part.addEventListener('dispose', () => kept.delete(part));
  }
  model.dispose();
  assert.equal(kept.size, 0);
});

test('the projection leaves room for the case only when it is shown, and only where the gears set the scale', () => {
  const scale = (layout, cased) => driveProjection(layout, CAMERAS.iso, home, 500, 300, 12, false, 48, cased).sc;
  const gears = design({}, false), car = design();
  assert.equal(scale(gears, false), driveProjection(gears, CAMERAS.iso, home, 500, 300, 12, false, 48).sc);
  assert.ok(scale(gears, true) < scale(gears, false) && scale(gears, true) > 0.8 * scale(gears, false));
  assert.equal(scale(car, true), scale(car, false), 'the engine and tire already set the scale');
});
