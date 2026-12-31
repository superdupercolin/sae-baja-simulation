// Exercise the actual three.js meshes, cameras and solver poses without a GPU or a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Matrix4, OrthographicCamera, Vector3 } from 'three';
import { buildModel as solidModel } from '../src/lib/car3d/model.js';
import { PICKUP_FIT } from '../src/lib/car3d/chassis.js';
import { shockPose } from '../src/lib/car3d/suspension.js';
import { aimCamera, createViewport } from '../src/lib/car3d/viewport.js';
import { buildCar } from '../src/lib/compare.js';
import { CAMS, D2R, DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { seatedDriver } from '../src/lib/driver.js';
import { FRAME_DEF, placeFrame, STATIONS } from '../src/lib/frame.js';
import { pickMember } from '../src/lib/draw/frame3d.js';
import { renderScene } from '../src/lib/draw/scene3d.js';
import { buildModel, currentState, rideState, rollAxis } from '../src/lib/geometry.js';
import { SCENARIOS } from '../src/lib/scenarios.js';
import { playbackFrame } from '../src/lib/sims.js';
import { templateById } from '../src/lib/templates.js';

const C = { surface: '#fffaf0', front: '#156cdd', rear: '#578c19', good: '#1c8f2e', warn: '#fab219', crit: '#d03b3b' };
const vector = p => new Vector3(...p);
const near = (a, b, tolerance = 1e-6) => assert.ok(a.distanceTo(b) < tolerance, `${a.toArray()} vs ${b.toArray()}`);
const meshes = body => {
  const result = [];
  body.traverse(o => { if (o.isMesh) result.push(o); });
  return result;
};
const matrixAt = (batch, i) => {
  const m = new Matrix4();
  batch.getMatrixAt(i, m);
  return m;
};

test('WebGL2 unavailable leaves the orbit canvas alone', () => {
  const overlay = { ownerDocument: { createElement: () => ({ getContext: type => { assert.equal(type, 'webgl2'); return null; } }) } };
  assert.equal(createViewport(overlay), null);
});

test('shaft extends out of a fixed length sleeve on both axles through the full sweep', () => {
  for (const g of Object.values(DEFAULTS)) {
    const { pts } = buildModel(g).sw;
    const exposed = pts.map(s => {
      const a = vector(s.shkU), b = vector(s.shkL);
      const at = shockPose(a, b, g.shock);
      near(at(0), a);
      assert.ok(Math.abs(a.distanceTo(at(1)) - (g.shock.ext - g.shock.stroke - 1.4)) < 1e-6);
      assert.ok(Math.abs(a.distanceTo(at(1)) + b.distanceTo(at(1)) - s.shockLen) < 1e-6);
      return b.distanceTo(at(1));
    });
    assert.ok(Math.abs(exposed[0] - exposed.at(-1) - g.shock.stroke) < 1e-5);
  }
});

test('tubes use actual OD and endpoints, Frame keeps the station colours when switching tests', () => {
  const placed = placeFrame(FRAME_DEF, DEFAULTS, VEH_DEF.wb);
  const model = solidModel({ placed });
  const count = STATIONS + 1;
  const tubes = meshes(model.body).find(o => o.count === placed.members.length * count);
  const margins = placed.members.map(() => [0.5, 1, ...Array(STATIONS - 1).fill(4)]);
  model.update({ C, margins });
  for (const [k, m] of placed.members.entries()) {
    const first = matrixAt(tubes, k * count), last = matrixAt(tubes, k * count + STATIONS);
    near(new Vector3(0, -0.5, 0).applyMatrix4(first), vector(placed.nodes[m.i].xyz), 1e-5);
    near(new Vector3(0, 0.5, 0).applyMatrix4(last), vector(placed.nodes[m.j].xyz), 1e-5);
    assert.ok(Math.abs(new Vector3().setFromMatrixScale(first).x * 2 - m.tube.od) < 1e-6);
  }
  const color = new Color();
  tubes.getColorAt(0, color);
  assert.equal(color.getHex(), new Color(C.crit).getHex());
  model.update({ C, margins: margins.map(row => row.toReversed()) });
  tubes.getColorAt(STATIONS, color);
  assert.equal(color.getHex(), new Color(C.crit).getHex());
  model.dispose();
});

for (const template of ['wishbone-rear-braced', 'trailing-front-braced']) {
  test(`${template}: reused meshes follow rack, mirrored roll and all eight playback transforms`, () => {
    const { profile } = templateById(template);
    const { geo, models, veh, sims } = buildCar(profile, SIM_DEF);
    const driver = seatedDriver({ size: 'p5f', seatX: 18, recline: 28 });
    const placed = placeFrame(profile.frame, geo, veh.wb);
    const items = ['rear', 'front'].map(ax => ({ ax, g: geo[ax], M: models[ax], cur: rideState(models[ax]), xo: ax === 'rear' ? 0 : veh.wb }));
    const model = solidModel({ placed, driver, items });
    model.update({ C, items });
    const parts = meshes(model.body);
    const wheels = parts.filter(o => o.isInstancedMesh && o.count === 110).map(o => o.parent);
    assert.equal(wheels.length, 4);
    const verify = ({ cur, xform }) => {
      const next = items.map(it => ({ ...it, cur: cur[it.ax] }));
      assert.ok(model.matches({ placed, driver, items: next }));
      model.update({ C, items: next, xform });
      model.body.updateMatrixWorld(true);
      const world = p => vector(xform ? xform(p) : p);
      near(vector(driver.cg).applyMatrix4(model.body.matrixWorld), world(driver.cg));
      wheels.forEach((wheel, i) => {
        const { cur, xo } = next[Math.floor(i / 2)];
        const { wc, axis } = i % 2 ? cur.R : cur.L;
        const center = vector(wc).add(new Vector3(xo, 0, 0));
        near(wheel.getWorldPosition(new Vector3()), world(center.toArray()));
        near(wheel.localToWorld(new Vector3(0, 1, 0)), world(center.add(vector(axis)).toArray()));
      });
      for (const o of parts) if (o.isInstancedMesh) assert.ok(o.instanceMatrix.array.every(Number.isFinite));
    };
    verify({ cur: { front: currentState(buildModel(geo.front, 1), 0.7, 1, 'roll'), rear: currentState(models.rear, 0.5, 0, 'roll') } });
    for (const { value } of SCENARIOS) {
      const times = sims.scenarios[value].t;
      for (const i of [0, Math.floor(times.length / 3), times.length - 1]) {
        verify(playbackFrame(value, times[i], sims, geo, models, veh, SIM_DEF));
      }
    }
    assert.deepEqual(meshes(model.body).map(o => o.uuid), parts.map(o => o.uuid));
    assert.ok(!model.matches({ placed, driver: null, items }));
    let disposed = 0;
    for (const o of parts) o.geometry.addEventListener('dispose', () => disposed++);
    model.dispose();
    assert.equal(disposed, parts.length);
  });
}

test('camera scale and screen origin match the canvas even after panning in every preset', () => {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2000);
  for (const { yaw, pitch } of Object.values(CAMS)) {
    const cam = { yaw: yaw * D2R, pitch: pitch * D2R };
    for (const w of [390, 820, 1100, 1440, 1920]) {
      const sc = 9.5, h = 500;
      aimCamera(camera, { cam, Pw: () => [190, 220], sc, w, h });
      const point = new Vector3(12, -7, 6).project(camera);
      const x = 12 * Math.sin(cam.yaw) - 7 * Math.cos(cam.yaw);
      const y = 6 * Math.cos(cam.pitch) - (12 * Math.cos(cam.yaw) + 7 * Math.sin(cam.yaw)) * Math.sin(cam.pitch);
      assert.ok(Math.abs((point.x + 1) * w / 2 - (190 + sc * x)) < 1e-6);
      assert.ok(Math.abs((1 - point.y) * h / 2 - (220 - sc * y)) < 1e-6);
    }
  }
});

test('car overlay retains the dashed comparison, CG labels, triad and roll axis above the solids', t => {
  // Exercise the real drawing at a phone width, including the zoom controls in the lower left.
  globalThis.window = { devicePixelRatio: 3 };
  globalThis.getComputedStyle = () => ({ position: 'absolute' });
  t.after(() => { delete globalThis.window; delete globalThis.getComputedStyle; });
  const w = 330, h = 264, labels = new Map(), strokes = [];
  let dash = [];
  const ctx = {
    setTransform() {}, clearRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    save() {}, restore() {}, fill() {}, fillRect() {},
    setLineDash: d => { dash = d; },
    stroke: () => strokes.push(dash.join()),
    measureText: text => ({ width: text.length * 6 }),
    fillText: (label, x, y) => labels.set(label, [x, y]),
  };
  const cv = { clientWidth: w, clientHeight: h, style: {}, getContext: () => ctx };
  const items = ['rear', 'front'].map(ax => {
    const g = DEFAULTS[ax], M = buildModel(g);
    return { ax, M, g, cur: rideState(M), xo: ax === 'front' ? VEH_DEF.wb : 0 };
  });
  const placed = placeFrame(FRAME_DEF, DEFAULTS, VEH_DEF.wb), frame = { placed, xyz: placed.nodes.map(n => n.xyz) };
  const { wb, cgh } = VEH_DEF, ra = rollAxis(items[1].cur, items[0].cur, VEH_DEF);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2000);
  const opts = {
    frame, ra, wb, cgh, driver: seatedDriver({}), vehicleCG: [ra.xcg, 0, cgh], ghosts: [{ ...items[1], xo: wb + 6 }],
    solid: { draw: data => aimCamera(camera, data) },
  };
  for (const { yaw, pitch } of Object.values(CAMS)) {
    labels.clear();
    strokes.length = 0;
    const cam = { yaw: yaw * D2R, pitch: pitch * D2R };
    const { P } = renderScene(cv, cam, items, { ...C, fs: { small: 12, caption: 11 } }, 0.56, 0.8, opts);
    assert.equal(cv.width, 2 * w);
    assert.equal(strokes.filter(d => d === '5,4').length, 14);
    assert.ok(strokes.includes('6,4'));
    assert.deepEqual([...labels.keys()], ['roll axis', 'Driver CG (est.)', 'Whole-car CG', 'X', 'Y', 'Z']);
    const [x, y] = labels.get('roll axis');
    assert.ok(x >= 50 || y < h - 118);
    for (const { xyz } of placed.nodes) {
      const p = vector(xyz).project(camera), [u, v] = P(xyz);
      assert.ok(Math.hypot((p.x + 1) * w / 2 - u, (1 - p.y) * h / 2 - v) < 1e-6);
    }
  }
});

test('a pickup marker hides little of the end stations of the default frame\'s long tubes beyond the joint', () => {
  const { profile } = templateById('wishbone-rear-braced');
  const { geo, veh } = buildCar(profile, SIM_DEF);
  const placed = placeFrame(profile.frame, geo, veh.wb);
  const radii = placed.nodes.map(() => 0);
  for (const { i, j, tube } of placed.members) for (const n of [i, j]) radii[n] = Math.max(radii[n], tube.od / 2);
  let checked = 0;
  for (const { i, j, tube } of placed.members) {
    const length = Math.hypot(...placed.nodes[i].xyz.map((x, k) => x - placed.nodes[j].xyz[k]));
    if (length < 6) continue;
    for (const n of [i, j]) {
      if (!placed.nodes[n].pickup) continue;
      const covers = r => Math.sqrt(Math.max(0, r * r - (tube.od / 2) ** 2));   // how far along the tube a ball of radius r hides it
      const added = covers(PICKUP_FIT * radii[n]) - covers(radii[n]), endStation = length / (2 * STATIONS);
      assert.ok(added < 0.7 * endStation, `the marker hides ${added.toFixed(2)} in more of a ${endStation.toFixed(2)} in end station than the joint`);
      checked++;
    }
  }
  assert.ok(checked > 0);
});

test('a point anywhere on a solid tube picks it, a point off it does not', () => {
  const segs = [{ k: 3, a: [100, 100], b: [300, 100], r: 15 }, { k: 4, a: [100, 130], b: [300, 130], r: 0 }];
  assert.equal(pickMember(segs, 200, 112), 3);
  assert.equal(pickMember(segs, 200, 113), 3, 'on the thick tube, 13 px from its centreline');
  assert.equal(pickMember(segs, 200, 120), null, 'in the gap between them');
  assert.equal(pickMember(segs, 200, 128), 4);
  assert.equal(pickMember(segs, 200, 60), null);
  assert.equal(pickMember([{ k: 1, a: [0, 0], b: [10, 0] }], 5, 7), 1, 'the old 8 px reach stays for tubes drawn thinner');
});

test('the helmet leans with the reclined spine, as the clearance capsule does', () => {
  const { profile } = templateById('wishbone-rear-braced');
  const { geo, models, veh } = buildCar(profile, SIM_DEF);
  const placed = placeFrame(profile.frame, geo, veh.wb);
  const driver = seatedDriver({ recline: 45, helmetHeight: 16, helmetWidth: 8 });
  const items = ['rear', 'front'].map(ax => ({ ax, g: geo[ax], M: models[ax], cur: rideState(models[ax]), xo: ax === 'rear' ? 0 : veh.wb }));
  const model = solidModel({ placed, driver, items });
  const { a, b } = driver.segments.find(s => s.name === 'helmet');
  const head = model.body.children.find(o => o.isGroup && o.scale.z > o.scale.x * 1.1 && o.children.length > 3);
  assert.ok(head);
  near(head.position, vector(a).add(vector(b)).multiplyScalar(0.5));
  const long = new Vector3(0, 0, 1).applyQuaternion(head.quaternion), axis = vector(b).sub(vector(a)).normalize();
  assert.ok(Math.abs(long.dot(axis)) > 1 - 1e-9, `${long.toArray()} vs ${axis.toArray()}`);
  assert.ok(axis.x !== 0, 'a reclined driver\'s head axis is not vertical');
  model.dispose();
});

test('the drawn helmet fills the width and height set for the clearance checks, and no more', () => {
  const { profile } = templateById('wishbone-rear-braced');
  const { geo, models, veh } = buildCar(profile, SIM_DEF);
  const placed = placeFrame(profile.frame, geo, veh.wb);
  const driver = seatedDriver({ recline: 20, helmetHeight: 16, helmetWidth: 8 });
  const items = ['rear', 'front'].map(ax => ({ ax, g: geo[ax], M: models[ax], cur: rideState(models[ax]), xo: ax === 'rear' ? 0 : veh.wb }));
  const model = solidModel({ placed, driver, items });
  const { a, b, ra } = driver.segments.find(s => s.name === 'helmet');
  const height = vector(b).sub(vector(a)).length() + 2 * ra;
  const head = model.body.children.find(o => o.isGroup && o.scale.z > o.scale.x * 1.1 && o.children.length > 3);
  // vertices in the helmet's own axes, in inches: x forward, y across, z along its long axis
  let across = 0, low = Infinity, high = -Infinity;
  for (const part of head.children) {
    part.updateMatrix();
    const p = part.geometry.getAttribute('position'), q = new Vector3();
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i).applyMatrix4(part.matrix).multiply(head.scale);
      across = Math.max(across, Math.abs(q.y));
      low = Math.min(low, q.z);
      high = Math.max(high, q.z);
    }
  }
  assert.ok(Math.abs(across - ra) < 0.02 * ra, `half width ${across} in, set ${ra}`);
  assert.ok(Math.abs(high - low - height) < 0.02 * height, `crown to chin ${high - low} in, set ${height}`);
  assert.ok(high <= height / 2 * 1.01 && low >= -height / 2 * 1.01, `within the capsule's ends: ${low} to ${high}, half height ${height / 2}`);
  model.dispose();
});
