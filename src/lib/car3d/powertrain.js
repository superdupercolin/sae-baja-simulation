// The engine, CVT and gearbox in the rear of Whole car, for looks: no model reads them (lib/powertrain: where they are). The gearbox is a two-stage
// case, split down the middle, stood on end over the rear axle so the engine clears the firewall and the default
// frame's tubes. Shapes are in mm: the case's own axes are x from the input to the output shaft, y square to it and z
// along the shafts toward the car's left; the engine's are x rearward, y up and z left, from the center of its crank.
import { ExtrudeGeometry, Group, LatheGeometry, Matrix4, Path, Shape, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCVT } from '../drive3d/cvt.js';
import { sheaveRadii } from '../driveSims.js';
import { OUTPUT_JOINT } from '../powertrain.js';
import { mesh, parts } from './parts.js';

const IN = 1 / 25.4, MIDDLE = 86, OUTPUT = 218, CENTERS = 215.9;     // shaft spacing; CVT centers, 8.5 in
const HALF = 86.5, SPLIT = 60.75, BELT = -75;                        // z of the car's centerline, the joint and the belt
const TURN = 100 * Math.PI / 180, CVT_LINE = 195 * Math.PI / 180;    // up from the car's front: the case, the CVT's centers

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

function gearbox(body, up, paint) {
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

  const { tube, finish } = parts(body);
  const at = (x, y, z) => new Vector3(x, y, z);
  for (const [x, y] of SCREWS) {
    tube(at(x, y, SPLIT + 7), at(x, y, SPLIT + 8.6), 6.2, paint.rim);
    tube(at(x, y, SPLIT + 8.6), at(x, y, SPLIT + 14.6), 5, paint.gold);
  }
  // Oil drain at the lowest point and a bellows breather at the highest, wherever the case's turn puts them.
  const low = at(OUTPUT, 0, 95).addScaledVector(up, -108), top = at(0, 0, 28).addScaledVector(up, 43);
  const step = (from, sign, d) => from.clone().addScaledVector(up, sign * d);
  tube(low, step(low, -1, 9), 11, paint.coat);
  tube(step(low, -1, 9), step(low, -1, 16), 8, paint.rim);
  tube(top, step(top, 1, 14), 12, paint.coat);
  tube(step(top, 1, 14), step(top, 1, 32), 5, paint.rim);
  for (let i = 0; i < 8; i++) {
    const foot = step(top, 1, 30 + 8 * i);
    tube(foot, step(foot, 1, 8), 11.5, paint.rubber);
    tube(step(foot, 1, 2.2), step(foot, 1, 5.8), 19, paint.rubber);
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
  // tank over the front, air cleaner beside it
  block(-296, -124, 152, 300, -78, 74, 20, paint.shell);
  block(-268, -152, 96, 156, -40, 40, 8, paint.steel);

  const { tube, finish } = parts(body);
  const at = (x, y, z) => new Vector3(x, y, z);
  tube(at(-210, 298, -2), at(-210, 310, -2), 26, paint.gold);
  tube(at(-222, 26, 152), at(-222, 222, 152), 60, paint.mask);
  tube(at(-222, 100, 152), at(-222, 112, 152), 62, paint.rim);
  tube(at(-222, 222, 152), at(-222, 240, 152), 63, paint.steel);
  tube(at(-222, 60, 152), at(-96, 96, 96), 22, paint.steel);
  // exhaust: out of the head, across to a muffler over the back
  tube(at(-52, 108, -34), at(60, 118, -52), 13, paint.rim);
  tube(at(60, 118, -52), at(112, 128, -30), 13, paint.rim);
  tube(at(112, 128, -44), at(112, 128, 122), 36, paint.steel);
  tube(at(112, 128, -36), at(112, 128, -30), 38, paint.rim);
  tube(at(112, 128, 108), at(112, 128, 114), 38, paint.rim);
  tube(at(112, 128, 122), at(152, 118, 150), 11, paint.rim);
  // cover screws: round the shaft side and at the corners of the back plate
  for (let i = 0; i < 8; i++) {
    const t = (i + 0.5) * Math.PI / 4, x = 72 * Math.cos(t), y = 72 * Math.sin(t);
    tube(at(x, y, -116), at(x, y, -110), 5.5, paint.rim);
  }
  for (const y of [-82, -38]) for (const z of [-56, 31, 118]) tube(at(132, y, z), at(137, y, z), 5, paint.rim);
  for (const x of [-104, 122]) for (const z of [-60, 122]) tube(at(x, -106, z), at(x, -98, z), 9, paint.rim);
  finish();
}

// Case axes to the car's: "ahead" of a part (its -x) points `angle` up from the car's front.
const stand = (angle, [x, y, z], scale = IN) => {
  const c = Math.cos(angle) * scale, s = Math.sin(angle) * scale;
  return new Matrix4().set(-c, -s, 0, x, 0, 0, scale, y, -s, c, 0, z, 0, 0, 0, 1);
};

// hub: the wheel centers' height at ride height, in. Everything follows the output shaft, level with them.
export function buildPowertrain(parent, hub, paint) {
  const side = -HALF * IN;
  const input = [OUTPUT_JOINT.x + OUTPUT * IN * Math.cos(TURN), side, hub + OUTPUT * IN * Math.sin(TURN)];
  const crank = [input[0] + CENTERS * IN * Math.cos(CVT_LINE), side + 80 * IN, input[2] + CENTERS * IN * Math.sin(CVT_LINE)];
  const root = new Group();
  root.name = 'powertrain';
  parent.add(root);
  const place = (name, matrix) => {
    const part = new Group();
    part.name = name;
    part.matrixAutoUpdate = false;
    part.matrix.copy(matrix);
    root.add(part);
    return part;
  };
  gearbox(place('gearbox', stand(TURN, input)), new Vector3(Math.sin(TURN) * -1, Math.cos(TURN), 0), paint);
  engine(place('engine', stand(0, crank)), paint);
  // the CVT's own axes are x from the crank to the input shaft and y along them, in units of its shaft spacing
  const span = CENTERS * IN, { primary, secondary } = sheaveRadii(3.9, 0.9);
  const cvt = place('cvt', stand(CVT_LINE, [input[0], side + BELT * IN, input[2]], 1).multiply(new Matrix4().makeRotationX(Math.PI / 2)));
  buildCVT(cvt, { span, y: 0, a: span * primary, b: span * secondary }, paint)(3.9, 0, 0);
}
