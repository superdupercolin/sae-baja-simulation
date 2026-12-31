// The engine and gearbox drawn in Whole car: the space lib/powertrain keeps for them holds what is drawn, and the layout
// follows the frame: inside it over the axle where there is room, behind the axle, or none.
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
import { corners, enters, layoutFor, LAYOUTS, places, SPACE, toCar, toPart } from '../src/lib/powertrain.js';
import { TEMPLATES, templateById } from '../src/lib/templates.js';

const carOf = template => {
  const { geo, models, veh } = buildCar(template.profile, SIM_DEF);
  const placed = placeFrame(template.profile.frame, geo, veh.wb), hub = models.rear.sw0.s0.wc[2];
  const items = ['rear', 'front'].map(ax => ({ ax, g: geo[ax], M: models[ax], cur: rideState(models[ax]), xo: ax === 'rear' ? 0 : veh.wb }));
  return { placed, hub, items };
};
// how far a point is outside a shape's space, in mm; 0 or less inside
const outside = ([x, y, z], shape) => Math.max(shape.z[0] - z, z - shape.z[1], ...(shape.x
  ? [shape.x[0] - x, x - shape.x[1], shape.y[0] - y, y - shape.y[1]]
  : [Math.hypot(x - shape.at[0], y - shape.at[1]) - shape.r]));
const drawn = (layout, visit) => {
  const root = new Group(), at = new Matrix4(), one = new Matrix4(), p = new Vector3();
  buildPowertrain(root, layout, 0, materials());
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh) return;
    const position = o.geometry.getAttribute('position');
    for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
      at.copy(o.matrixWorld);
      if (o.isInstancedMesh) { o.getMatrixAt(i, one); at.multiply(one); }
      for (let k = 0; k < position.count; k++) visit(p.fromBufferAttribute(position, k).applyMatrix4(at).toArray());
    }
  });
  return root;
};

for (const layout of LAYOUTS) {
  test(`${layout.id}: every corner drawn is inside the space kept for it, and the view's corners go around them all`, () => {
    const at = places(layout), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    let points = 0;
    drawn(layout, point => {
      assert.ok(point.every(Number.isFinite));
      const d = Math.min(...Object.entries(SPACE).flatMap(([part, shapes]) => {
        const local = toPart(point, at[part]);
        return shapes.map(shape => outside(local, shape));
      }));
      assert.ok(d < 1, `${point.map(v => v.toFixed(2))} in is ${d.toFixed(1)} mm outside`);
      point.forEach((v, k) => { low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); });
      points++;
    });
    assert.ok(points > 10000);
    const all = corners(layout, 0);
    for (const k of [0, 1, 2]) {
      assert.ok(Math.min(...all.map(p => p[k])) < low[k] + 0.05 && Math.max(...all.map(p => p[k])) > high[k] - 0.05);
    }
  });

  test(`${layout.id}: the drawing stands where the layout says, and a part's axes read back`, () => {
    const at = places(layout), root = drawn(layout, () => {}), p = [30, -20, 45];
    for (const name of ['gearbox', 'engine']) {
      const seen = new Vector3(...p).applyMatrix4(root.getObjectByName(name).matrixWorld).toArray();
      toCar(p, at[name]).forEach((v, k) => assert.ok(Math.abs(v - seen[k]) < 1e-6, `${name} ${k}`));
      toPart(toCar(p, at[name]), at[name]).forEach((v, k) => assert.ok(Math.abs(v - p[k]) < 1e-9));
    }
    // the output shaft is `ahead` of the wheel centers and `up` from them; the shafts' spacing is the case's and the CVT's
    const output = toCar([218, 0, 86.5], at.gearbox), input = at.gearbox.origin, crank = at.engine.origin;
    assert.ok(Math.hypot(output[0] - layout.ahead, output[1], output[2] - layout.up) < 1e-9);
    assert.ok(Math.abs(Math.hypot(input[0] - output[0], input[2] - output[2]) - 218 / 25.4) < 1e-9);
    assert.ok(Math.abs(Math.hypot(crank[0] - input[0], crank[2] - input[2]) - 8.5) < 1e-9);
    // the belt is on the same side of the engine and the gearbox: left when the engine is turned round
    const belt = toCar([0, 0, -75], at.gearbox)[1], shaft = toCar([0, 0, -155], at.engine)[1];
    assert.ok(Math.abs(belt - shaft) < 1e-9 && Math.sign(belt) === (layout.turned ? 1 : -1));
  });
}

test('the layout follows the frame: inside, behind the axle, or none for the narrow trailing-arm ones', () => {
  const want = { 'wishbone-engine-inside': 'inside', 'wishbone-rear-braced': 'behind', 'wishbone-front-braced': 'behind' };
  for (const template of TEMPLATES) {
    const { placed, hub, items } = carOf(template), layout = layoutFor(placed, hub);
    assert.equal(layout?.id, want[template.id], template.id);
    const model = buildModel({ placed, items });
    assert.equal(!!model.body.getObjectByName('powertrain'), !!layout, template.id);
    model.dispose();
  }
  // the Frame page's own drawing has no items, and no engine
  const frame = buildModel({ placed: carOf(templateById('wishbone-rear-braced')).placed });
  assert.equal(frame.body.getObjectByName('powertrain'), undefined);
  frame.dispose();
});

test('a tube through the engine or the belt moves it or leaves it out; half an inch of wheel height does not', () => {
  const through = (placed, a, b) => {
    const n = placed.nodes.length;
    return { nodes: [...placed.nodes, { xyz: a }, { xyz: b }], members: [...placed.members, { i: n, j: n + 1 }] };
  };
  const inside = carOf(templateById('wishbone-engine-inside')), behind = carOf(templateById('wishbone-rear-braced'));
  assert.equal(layoutFor(through(behind.placed, [-8, -12, 18], [-8, 12, 18]), behind.hub), null);
  // a tube's end between the pulleys, in the middle and on each of the belt's straight runs
  for (const { placed, hub } of [inside, behind]) {
    const layout = layoutFor(placed, hub), at = places(layout);
    for (const run of [-85, 0, 85]) {
      const [a, b] = [[-108, run, -75], [-108, run, -400]].map(p => toCar(p, at.cvt)).map(([x, y, z]) => [x, y, z + hub]);
      assert.notEqual(layoutFor(through(placed, a, b), hub)?.id, layout.id, `${layout.id}, ${run} mm`);
    }
    for (const move of [-0.5, 0.4]) assert.equal(layoutFor(placed, hub + move)?.id, layout.id, `${layout.id}, ${move} in`);
  }
});

test('a line meets a round part by its distance from the shaft, only over the part\'s width', () => {
  const part = { at: [0, 0], r: 3, z: [1, 2] };
  assert.equal(enters([-9, 2.9, 1.5], [9, 2.9, 1.5], part), true);
  assert.equal(enters([-9, 3.1, 1.5], [9, 3.1, 1.5], part), false);
  assert.equal(enters([2.4, 2.4, 1.5], [2.4, 2.4, 9], part), false, 'past the corner of its square');
  assert.equal(enters([-9, 0, 2.1], [9, 0, 2.1], part), false, 'beside it');
  assert.equal(enters([0, 0, -9], [0, 0, 9], part), true, 'along the shaft');
  assert.equal(enters([0, 0, -9], [0, 0, 0.9], part), false, 'stopping short of it');
});
