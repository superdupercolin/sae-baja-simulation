import assert from 'node:assert/strict';
import test from 'node:test';
import { OrthographicCamera, Vector3 } from 'three';
import { defaultCurve, defaults, gearbox, wheelRpm } from '../src/engine/drivetrain.js';
import { aimCamera } from '../src/lib/car3d/viewport.js';
import { beltRadii } from '../src/lib/driveSims.js';
import { beltPose } from '../src/lib/drive3d/cvt.js';
import { CAMERAS, driveLayout, driveProjection } from '../src/lib/drive3d/layout.js';
import { buildDrive } from '../src/lib/drive3d/model.js';
import { driveStep } from '../src/lib/drive3d/motion.js';

function design(changes = {}, context = true) {
  const c = { ...defaults, ...changes };
  return driveLayout(gearbox(c, defaultCurve).gears, context, c.cvt, c.low, c.high);
}
const home = { z: 1, px: 0, py: 0 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} vs ${b}`);

test('true shaft spacing, pitch diameters and separate axial planes survive projection', () => {
  const layout = design();
  assert.deepEqual(layout.shafts.map(s => s.x), [0, 86, 218]);
  assert.deepEqual(layout.wheels.map(s => s.d), [40, 132, 72, 192]);
  assert.deepEqual(layout.wheels.map(s => s.face), [41, 41, 39, 39]);
  assert.ok(layout.wheels[1].y - 41 / 2 > layout.wheels[2].y + 39 / 2);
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
