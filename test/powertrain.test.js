// The engine and gearbox drawn in Whole car: the space lib/powertrain keeps for them holds what is drawn, and a frame
// with a tube through that space is drawn without them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Matrix4, Vector3 } from 'three';
import { buildModel } from '../src/lib/car3d/model.js';
import { materials } from '../src/lib/car3d/parts.js';
import { buildPowertrain } from '../src/lib/car3d/powertrain.js';
import { buildCar } from '../src/lib/compare.js';
import { SIM_DEF } from '../src/lib/constants.js';
import { placeFrame } from '../src/lib/frame.js';
import { rideState } from '../src/lib/geometry.js';
import { corners, enters, hasRoom, OUTPUT_JOINT, SPACE } from '../src/lib/powertrain.js';
import { TEMPLATES, templateById } from '../src/lib/templates.js';

const carOf = template => {
  const { geo, models, veh } = buildCar(template.profile, SIM_DEF);
  const placed = placeFrame(template.profile.frame, geo, veh.wb), hub = models.rear.sw0.s0.wc[2];
  const items = ['rear', 'front'].map(ax => ({ ax, g: geo[ax], M: models[ax], cur: rideState(models[ax]), xo: ax === 'rear' ? 0 : veh.wb }));
  return { placed, hub, items };
};
// how far a point is outside a part's space, 0 or less inside
const outside = ([x, y, z], part) => Math.max(part.y[0] - y, y - part.y[1], ...(part.x
  ? [part.x[0] - x, x - part.x[1], part.z[0] - z, z - part.z[1]]
  : [Math.hypot(x - part.at[0], z - part.at[1]) - part.r]));

test('every corner drawn is inside the space kept for it', () => {
  const root = new Group(), p = new Vector3(), at = new Matrix4();
  buildPowertrain(root, 0, materials());
  root.updateMatrixWorld(true);
  let points = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    const position = o.geometry.getAttribute('position');
    for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
      at.copy(o.matrixWorld);
      if (o.isInstancedMesh) { const one = new Matrix4(); o.getMatrixAt(i, one); at.multiply(one); }
      for (let k = 0; k < position.count; k++) {
        const point = p.fromBufferAttribute(position, k).applyMatrix4(at).toArray();
        assert.ok(point.every(Number.isFinite));
        const d = Math.min(...SPACE.map(part => outside(point, part)));
        assert.ok(d < 0.05, `${point.map(v => v.toFixed(2))} is ${d.toFixed(2)} in outside`);
        points++;
      }
    }
  });
  assert.ok(points > 10000);
});

test('the double A-arm cars have room for the engine, the narrower trailing-arm frames do not', () => {
  for (const template of TEMPLATES) {
    const { placed, hub, items } = carOf(template);
    const room = items[0].M.arch !== 'trailing-links';
    assert.equal(hasRoom(placed, hub), room, template.id);
    const model = buildModel({ placed, items });
    assert.equal(!!model.body.getObjectByName('powertrain'), room, template.id);
    model.dispose();
  }
});

test('one tube moved through the engine leaves it out, and the parts stand level with the wheel centers', () => {
  const { placed, hub, items } = carOf(templateById('wishbone-rear-braced'));
  const nodes = [...placed.nodes, { xyz: [-8, -12, 18] }, { xyz: [-8, 12, 18] }], n = placed.nodes.length;
  assert.equal(hasRoom({ nodes, members: [...placed.members, { i: n, j: n + 1 }] }, hub), false);
  const model = buildModel({ placed, items });
  model.body.updateMatrixWorld(true);
  const world = (name, point) => model.body.getObjectByName('powertrain').getObjectByName(name).localToWorld(new Vector3(...point));
  // the gearbox's output shaft is where the half shafts end, level with the wheel centers (its case axes: x input to output, in mm)
  const joint = world('gearbox', [218, 0, 0]);
  assert.ok(Math.abs(joint.x - OUTPUT_JOINT.x) < 0.02 && Math.abs(joint.z - hub) < 0.02);
  assert.ok(Math.abs(world('cvt', [0, 0, 0]).z - hub - 8.45) < 0.02, 'the CVT starts at the input shaft');
  assert.ok(Math.abs(world('engine', [0, 0, 0]).z - hub - 6.25) < 0.02, 'the crank');
  model.dispose();
  // the Frame page's own drawing has no items, and no engine
  const frame = buildModel({ placed });
  assert.equal(frame.body.getObjectByName('powertrain'), undefined);
  frame.dispose();
});

test('a tube across the belt between the pulleys leaves the engine out', () => {
  const { placed, hub } = carOf(templateById('wishbone-rear-braced'));
  const nodes = [...placed.nodes, { xyz: [-3.78, -8, hub + 4.96] }, { xyz: [-3.78, -4.5, hub + 4.96] }], n = placed.nodes.length;
  assert.equal(hasRoom({ nodes, members: [...placed.members, { i: n, j: n + 1 }] }, hub), false);
});

test('a line meets a round part by its distance from the shaft, only over the part\'s width', () => {
  const part = { at: [0, 0], r: 3, y: [1, 2] };
  assert.equal(enters([-9, 1.5, 2.9], [9, 1.5, 2.9], part), true);
  assert.equal(enters([-9, 1.5, 3.1], [9, 1.5, 3.1], part), false);
  assert.equal(enters([2.4, 1.5, 2.4], [2.4, 9, 2.4], part), false, 'past the corner of its square');
  assert.equal(enters([-9, 2.1, 0], [9, 2.1, 0], part), false, 'beside it');
  assert.equal(enters([0, -9, 0], [0, 9, 0], part), true, 'along the shaft');
  assert.equal(enters([0, -9, 0], [0, 0.9, 0], part), false, 'stopping short of it');
});

test('the default cars keep their engine while the rear wheels move by half an inch', () => {
  for (const id of ['wishbone-rear-braced', 'wishbone-front-braced']) {
    const { placed, hub } = carOf(templateById(id));
    for (const move of [-0.5, 0, 0.45]) assert.ok(hasRoom(placed, hub + move), `${id}, ${move} in`);
  }
});

test('the framed corners reach the back of the engine', () => {
  const all = corners(11.5);
  assert.ok(Math.min(...all.map(p => p[0])) < -13.5);
  assert.ok(Math.max(...all.map(p => p[2])) > 30);
});
