// The engine, CVT and gearbox in the rear of Whole car, for looks: no model reads them. lib/powertrain has their axes,
// where they stand in the car and the space they take (a change to the shapes here changes its SPACE). The gearbox is
// a two-stage case split down the middle; the engine a single cylinder leaning forward under a caged muffler.
import { ExtrudeGeometry, Group, LatheGeometry, Matrix4, Path, Shape, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCVT } from '../drive3d/cvt.js';
import { sheaveRadii } from '../driveSims.js';
import { places } from '../powertrain.js';
import { mesh, parts } from './parts.js';

const IN = 1 / 25.4, MIDDLE = 86, OUTPUT = 218, SPLIT = 60.75, BELT = -75;   // mm: shafts, the case's joint, the belt

// A round part along z: [z, r] corners, each cut by its own chamfer so the edges catch the light.
function turned(parent, x, y, corners, paint, edge = 2) {
  const profile = [[0, corners[0][0]]];
  corners.forEach(([z, r], i) => {
    const before = corners[i - 1], after = corners[i + 1];
    const outer = (!before || before[1] < r) && (!after || after[1] <= r || after[0] !== z);
    if (!outer) return profile.push([r, z]);
    const first = !before || before[0] === z;
    return first ? profile.push([r - edge, z], [r, z + edge]) : profile.push([r, z - edge], [r - edge, z]);
  });
  profile.push([0, corners.at(-1)[0]]);
  const o = mesh(parent, new LatheGeometry(profile.map(p => new Vector2(...p)), 48), paint);
  o.rotation.x = Math.PI / 2;
  // a lathe turns about y: after the quarter turn its y runs along z, and its normals still face out
  o.position.set(x, y, 0);
  return o;
}
const drum = (parent, x, y, z0, z1, r, paint, edge) => turned(parent, x, y, [[z0, r], [z1, r]], paint, edge);

// The outline of a belt round two circles, for the case's walls, flanges and lugs.
function hull([ax, ay, ar], [bx, by, br], hole) {
  const along = Math.atan2(by - ay, bx - ax), half = Math.acos((ar - br) / Math.hypot(bx - ax, by - ay));
  const shape = new Shape();
  shape.absarc(ax, ay, ar, along + half, along - half, false);
  shape.absarc(bx, by, br, along - half, along + half, false);
  if (hole) shape.holes.push(new Path().absarc(bx, by, hole, 0, 2 * Math.PI, true));
  return shape;
}
function slab(parent, shape, z0, z1, round, paint) {
  const geometry = new ExtrudeGeometry(shape, {
    depth: z1 - z0 - 2 * round, bevelThickness: round, bevelSize: round, bevelOffset: -round, bevelSegments: 4, curveSegments: 40,
  });
  mesh(parent, geometry, paint).position.z = z0 + round;
}

const SCREWS = [[-54, 0], [30, 70], [30, -70], [116, 84], [116, -84], [240, 116], [240, -116], [320, 60], [320, -60]];
const LUGS = [[14, -30, -30, -62], [236, -88, 268, -118], [124, 60, 123, 113]];

function gearbox(body, { up, front }, paint) {
  // each half's walls close round its own pair of gears; the joint's flanges leave a thin shadow line between them
  slab(body, hull([0, 0, 45.5], [MIDDLE, 0, 76.5]), 7, SPLIT, 6, paint.coat);
  slab(body, hull([MIDDLE, 0, 49.5], [OUTPUT, 0, 109.5]), SPLIT, 112.5, 6, paint.coat);
  for (const [z0, z1] of [[SPLIT - 7, SPLIT - 0.5], [SPLIT + 0.5, SPLIT + 7]]) {
    slab(body, hull([0, 0, 62], [MIDDLE, 0, 93]), z0, z1, 2, paint.coat);
    slab(body, hull([MIDDLE, 0, 66], [OUTPUT, 0, 126]), z0, z1, 2, paint.coat);
  }
  for (const [ax, ay, bx, by] of LUGS) slab(body, hull([ax, ay, 20], [bx, by, 13], 5.25), SPLIT - 14, SPLIT + 7, 2, paint.coat);
  // bearing and seal seats
  turned(body, 0, 0, [[-20, 31], [-12, 31], [-12, 42], [10, 42]], paint.coat, 3);
  drum(body, MIDDLE, 0, -12.5, 10, 46, paint.coat, 5);
  turned(body, OUTPUT, 0, [[30.5, 38], [39, 38], [39, 43.5], [56, 43.5]], paint.coat, 3);
  drum(body, 0, 0, SPLIT, 79, 38, paint.coat, 4);
  drum(body, MIDDLE, 0, 108, 132.6, 46, paint.coat, 3);
  turned(body, OUTPUT, 0, [[108, 46], [132.6, 46], [132.6, 36.5], [140.6, 36.5]], paint.coat, 3);
  // two ribs dip between the wheel side's bearing seats
  for (const y of [36, -36]) {
    const side = new Shape();
    side.moveTo(108, 0);
    side.lineTo(196, 0);
    side.lineTo(196, 17);
    side.quadraticCurveTo(152, -8, 108, 17);
    const rib = mesh(body, new ExtrudeGeometry(side, { depth: 10, bevelEnabled: false, curveSegments: 20 }), paint.coat);
    rib.rotation.x = Math.PI / 2;
    rib.position.set(0, y + 5, 112);
  }
  // the shafts' ends and the half shafts' inner joints
  drum(body, 0, 0, BELT - 28, 0, 12.7, paint.alloy, 1);
  drum(body, OUTPUT, 0, -28, 178, 20, paint.alloy, 1);
  for (const [z0, z1] of [[-30, 24], [146, 203]]) drum(body, OUTPUT, 0, z0, z1, 33, paint.steel, 4);

  const { tube, ball, finish } = parts(body);
  const at = (x, y, z) => new Vector3(x, y, z);
  for (const [x, y] of SCREWS) {
    tube(at(x, y, SPLIT + 7), at(x, y, SPLIT + 8.6), 6.2, paint.rim);
    tube(at(x, y, SPLIT + 8.6), at(x, y, SPLIT + 14.6), 5, paint.gold);
  }
  // oil drain at the lowest point; a bellows breather off the front, clear of the engine
  const step = (from, way, d) => from.clone().addScaledVector(way, d);
  const low = step(at(OUTPUT, 0, 95), up, -108);
  tube(low, step(low, up, -9), 11, paint.coat);
  tube(step(low, up, -9), step(low, up, -16), 8, paint.rim);
  const port = step(at(0, 0, 28), front, 43), foot = step(port, front, 52);
  tube(port, step(port, front, 14), 12, paint.coat);
  tube(step(port, front, 14), foot, 5, paint.rim);
  ball(foot, 5, paint.rim);
  for (let i = 0; i < 8; i++) {
    const fold = step(foot, up, 8 * i - 2);
    tube(fold, step(fold, up, 8), 11.5, paint.rubber);
    tube(step(fold, up, 2.2), step(fold, up, 5.8), 19, paint.rubber);
  }
  finish();
}

function engine(body, paint) {
  const block = (x0, x1, y0, y1, z0, z1, round, color) => {
    const o = mesh(body, new RoundedBoxGeometry(x1 - x0, y1 - y0, z1 - z0, 4, round), color);
    o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return o;
  };
  // crankcase on its foot, the shaft side's cover and the starter's housing
  block(-105, 125, -112, 88, -88, 150, 16, paint.alloy);
  block(-122, 140, -134, -106, -78, 140, 6, paint.steel);
  block(-108, 128, -18, -10, -91, 153, 3, paint.steel);
  block(120, 133, -92, -28, -66, 128, 5, paint.alloy);
  for (let i = 0; i < 5; i++) block(120, 134, 0, 72, -60 + 44 * i, -52 + 44 * i, 3, paint.alloy);
  drum(body, 0, 0, -112, -80, 84, paint.alloy, 6);
  turned(body, 0, 0, [[140, 110], [180, 110], [180, 88], [194, 88]], paint.steel, 8);
  drum(body, 0, 0, 192, 200, 32, paint.coat, 4);
  drum(body, 0, 0, -218, -100, 12.7, paint.alloy, 1);
  // the finned barrel leans forward to its head
  const barrel = new Group();
  body.add(barrel);
  barrel.position.set(-18, 62, 30);
  barrel.rotation.z = 0.62;
  const plate = (y0, y1, half, deep, round, color) => {
    const o = mesh(barrel, new RoundedBoxGeometry(2 * half, y1 - y0, 2 * deep, 3, round), color);
    o.position.y = (y0 + y1) / 2;
  };
  plate(0, 72, 50, 58, 10, paint.steel);
  for (let i = 0; i < 6; i++) plate(12 + 10 * i, 17 + 10 * i, 62, 72, 2, paint.alloy);
  plate(70, 88, 56, 66, 6, paint.alloy);
  // the muffler over the head, in its slotted cage, and the air cleaner beside it
  block(-296, -124, 156, 300, -78, 74, 10, paint.steel);
  for (let i = 0; i < 6; i++) {
    const y = 176 + 20 * i;
    block(-298, -290, y, y + 7, i > 1 && i < 5 ? 34 : -62, 62, 2, paint.shell);
    block(-284, -136, y, y + 7, -80, -74, 2, paint.shell);
    block(-284, -136, y, y + 7, 70, 76, 2, paint.shell);
  }
  // the rocker cover on the head's end
  const cover = mesh(body, new RoundedBoxGeometry(26, 84, 104, 4, 12), paint.alloy);
  cover.position.set(-116, 118, 26);
  cover.rotation.z = 0.62;

  const { tube, finish } = parts(body);
  const at = (x, y, z) => new Vector3(x, y, z);
  tube(at(-298, 228, -22), at(-288, 228, -22), 34, paint.rim);
  tube(at(-299, 228, -22), at(-298, 228, -22), 22, paint.shell);
  tube(at(-222, 26, 152), at(-222, 222, 152), 60, paint.mask);
  tube(at(-222, 100, 152), at(-222, 112, 152), 62, paint.rim);
  tube(at(-222, 222, 152), at(-222, 240, 152), 63, paint.steel);
  tube(at(-222, 60, 152), at(-96, 96, 96), 22, paint.steel);
  // the exhaust, out of the head and up into the muffler
  tube(at(-70, 104, -30), at(-150, 112, -46), 14, paint.rim);
  tube(at(-150, 112, -46), at(-168, 160, -46), 14, paint.rim);
  // cover screws: round the shaft side and at the corners of the back plate
  for (let i = 0; i < 8; i++) {
    const t = (i + 0.5) * Math.PI / 4, x = 72 * Math.cos(t), y = 72 * Math.sin(t);
    tube(at(x, y, -116), at(x, y, -110), 5.5, paint.rim);
  }
  for (const y of [-82, -38]) for (const z of [-56, 31, 118]) tube(at(132, y, z), at(137, y, z), 5, paint.rim);
  for (const x of [-104, 122]) for (const z of [-60, 122]) tube(at(x, -106, z), at(x, -98, z), 9, paint.rim);
  finish();
}

// A part's axes to the car's (lib/powertrain places), in `scale` inches to a unit.
const stand = ({ angle, origin: [x, y, z], ...sign }, scale = IN) => {
  const c = Math.cos(angle) * scale, s = Math.sin(angle) * scale;
  return new Matrix4().set(sign.x * c, -s, 0, x, 0, 0, sign.z * scale, y, sign.x * s, c, 0, z, 0, 0, 0, 1);
};

// layout: one of lib/powertrain's LAYOUTS. hub: the wheel centers' height at ride height, in, which the output shaft
// is level with.
export function buildPowertrain(parent, layout, hub, paint) {
  const at = places(layout), root = new Group();
  root.name = 'powertrain';
  root.position.z = hub;
  parent.add(root);
  const place = (name, matrix) => {
    const part = new Group();
    part.name = name;
    part.matrixAutoUpdate = false;
    part.matrix.copy(matrix);
    root.add(part);
    return part;
  };
  const { angle } = at.gearbox;
  gearbox(place('gearbox', stand(at.gearbox)), {
    up: new Vector3(-Math.sin(angle), Math.cos(angle), 0), front: new Vector3(-Math.cos(angle), -Math.sin(angle), 0),
  }, paint);
  engine(place('engine', stand(at.engine)), paint);
  // the CVT's own axes are x from the crank to the input shaft and y along them, in units of its shaft spacing
  const span = 215.9 * IN, { primary, secondary } = sheaveRadii(3.9, 0.9), { origin: [x, y, z], ...way } = at.cvt;
  const cvt = place('cvt', stand({ ...way, origin: [x, y + way.z * BELT * IN, z] }, 1).multiply(new Matrix4().makeRotationX(Math.PI / 2)));
  buildCVT(cvt, { span, y: 0, a: span * primary, b: span * secondary }, paint)(3.9, 0, 0);
}
