// Trim follows seatedDriver's segments and seat faces. They remain the source of the
// driver's size, posture, helmet envelope and hand positions for every car.
import {
  BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { between, mesh, parts, v } from './parts.js';

function helmet(parent, segment, paint) {
  const { a, b, ra } = segment;
  const head = new Group();
  head.position.lerpVectors(v(a), v(b), 0.5);
  // The long axis follows the segment, as the clearance capsule does: a reclined driver's helmet leans with the spine.
  const axis = v(b).sub(v(a));
  if (axis.z < 0) axis.negate();
  if (axis.lengthSq() > 1e-12) head.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), axis.normalize());
  head.scale.set(ra, ra, ra + v(a).distanceTo(v(b)) / 2);
  parent.add(head);
  mask(head, paint);
  // The drawing runs from the skirt's hem to the crown ridge, a little short of the capsule's ends: stretch it to fill them.
  const stretch = 2 / (CROWN - HEM);
  for (const part of head.children) part.position.z -= (CROWN + HEM) / 2;
  head.scale.z *= stretch;
}

// The lowest and highest points of the drawing below, in units of the helmet's half height (the test measures them).
const HEM = -0.86, CROWN = 1.0311;

const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The dome and its flared skirt, one sheet around the head's axis. At the front it stops at the brow; past the temples
// it runs down to the shoulders. x forward, y left, z up, in units of the helmet's half width and half height: the
// skirt's hem is the widest part, so the helmet keeps the width and height set for the clearance checks.
function dome() {
  const around = 72, down = 26, position = [], index = [];
  for (let i = 0; i <= around; i++) {
    const angle = (i / around) * 2 * Math.PI - Math.PI, side = Math.abs(angle);
    const hem = 0.21 - 0.07 * Math.cos(Math.min(side, 1) * Math.PI) - 1.14 * ease(0.9, 1.16, side);
    for (let j = 0; j <= down; j++) {
      const t = j / down, z = 1 - (1 - hem) * t ** 1.7;
      const cap = 0.79 * Math.sqrt(Math.max(0, 1 - Math.max(0, z) ** 2.5));
      const flare = 0.21 * ease(0.3, -0.95, z) ** 0.8;
      const r = Math.min(1, cap + flare);
      position.push(r * Math.cos(angle) * (Math.cos(angle) > 0 ? 1.06 : 1), r * Math.sin(angle), z);
    }
  }
  for (let i = 0; i < around; i++) for (let j = 0; j < down; j++) {
    const p = i * (down + 1) + j, q = p + down + 1;
    index.push(p, p + 1, q, p + 1, q + 1, q);
  }
  // Merged, so the back seam and the crown's pole shade as one surface.
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setIndex(index);
  const joined = mergeVertices(g);
  joined.computeVertexNormals();
  return joined;
}

// Flat facets, mirrored left and right: each face is a polygon of [x, y, z] corners on the left side.
function facets(faces) {
  const position = [];
  for (const face of faces) for (const sign of [1, -1]) for (let k = 1; k < face.length - 1; k++) {
    const corners = [face[0], face[k], face[k + 1]];
    if (sign > 0) corners.reverse();
    for (const [x, y, z] of corners) position.push(x, sign * y, z);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.computeVertexNormals();
  return g;
}

// A black helmet after a certain film villain's: brow, angled cheeks, round lenses and a triangular grille.
function mask(head, paint) {
  paint.shell.side = DoubleSide;
  mesh(head, dome(), paint.shell);
  // the ridge over the crown and the brow's rolled edge
  const ridge = mesh(head, new TorusGeometry(0.8, 0.035, 8, 40, Math.PI * 0.9), paint.shell);
  ridge.rotation.set(Math.PI / 2, 0, 0);
  ridge.scale.set(1.05, 1.235, 1);
  const brow = mesh(head, new TorusGeometry(0.835, 0.05, 8, 36, 2.1), paint.shell);
  brow.rotation.z = -1.05;
  brow.scale.set(1.05, 1, 1);
  brow.position.z = 0.13;

  const nose = [0.95, 0, 0.12], tip = [1.12, 0, -0.16], temple = [0.6, 0.6, 0.16], cheek = [0.86, 0.5, -0.24];
  const jaw = [0.62, 0.6, -0.46], mouth = [1.04, 0.3, -0.56], chin = [0.88, 0.25, -0.76], under = [0.9, 0, -0.78], lip = [1.08, 0, -0.58];
  mesh(head, facets([
    [nose, temple, cheek, tip], [temple, [0.3, 0.78, 0.1], [0.3, 0.78, -0.46], jaw, cheek], [tip, cheek, mouth], [cheek, jaw, mouth],
    [tip, mouth, lip], [lip, mouth, chin, under], [mouth, jaw, [0.3, 0.78, -0.46], [0.3, 0.7, -0.74], chin],
  ]), paint.mask);

  for (const sign of [-1, 1]) {
    const lens = mesh(head, new SphereGeometry(1, 24, 16), paint.visor);
    lens.scale.set(0.09, 0.205, 0.155);
    lens.position.set(0.87, sign * 0.3, -0.03);
    lens.rotation.set(sign * -0.16, 0, sign * 0.5);
    const tusk = mesh(head, new CylinderGeometry(0.05, 0.05, 0.16, 14), paint.alloy);
    tusk.rotation.z = -Math.PI / 2;
    tusk.position.set(0.99, sign * 0.36, -0.6);
  }
  // the grille: bars that shorten away from the middle, under the nose
  for (let k = -3; k <= 3; k++) {
    const height = 0.36 * (1 - Math.abs(k) / 4.2);
    const bar = mesh(head, new CylinderGeometry(0.02, 0.02, height, 8), paint.alloy);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(1.105 - Math.abs(k) * 0.013, k * 0.07, -0.56 + height / 2);
  }
}

function harness(batch, driver, paint) {
  const spine = driver.segments.find(s => s.name === 'spine');
  const hip = v(driver.joints.hip);
  hip.y = 0;
  const up = v(spine.b).sub(v(spine.a)).normalize();
  const forward = new Vector3(up.z, 0, -up.x);
  const at = (center, y, depth) => center.clone().addScaledVector(forward, depth).setY(y);
  const buckle = at(v(spine.a), 0, spine.ra + 0.65);
  const width = driver.joints.shoulder[1];
  for (const sign of [-1, 1]) {
    const y = sign * width;
    const shoulder = at(v(spine.b), y * 0.49, spine.rb + 0.15);
    const lap = at(hip, y, -1.5);
    const top = at(v(spine.b), y * 0.49, 0).addScaledVector(up, spine.rb);
    batch.tube(top, shoulder, 0.64, paint.belt);
    batch.ball(shoulder, 0.64, paint.belt);
    batch.tube(shoulder, buckle, 0.64, paint.belt);
    batch.tube(buckle, lap, 0.64, paint.belt);
  }
  batch.ball(buckle, 1.08, paint.alloy);
}

export function buildDriver(parent, driver, paint, front) {
  const batch = parts(parent);
  const seat = new BufferGeometry();
  seat.setAttribute('position', new Float32BufferAttribute(driver.seat.flatMap(q => q.points.flat()), 3));
  seat.setIndex(driver.seat.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map(k => 4 * i + k)));
  seat.computeVertexNormals();
  paint.seat.side = DoubleSide;
  mesh(parent, seat, paint.seat);

  for (const segment of driver.segments) {
    const { name, ra, rb } = segment;
    if (name === 'helmet') {
      helmet(parent, segment, paint);
      continue;
    }
    const a = v(segment.a), b = v(segment.b);
    const fabric = name === 'foot' ? paint.rubber : paint.suit;
    const sleeve = mesh(parent, new CylinderGeometry(rb, ra, 1, 20), fabric);
    between(sleeve, a, b);
    batch.ball(a, ra, fabric);
    batch.ball(b, rb, fabric);
    if (name === 'forearm') batch.ball(b, rb * 1.45, paint.rubber);
    if (name === 'upper arm' || name === 'thigh') {
      const t = name === 'thigh' ? 0.8 : 0.33;
      batch.tube(a.clone().lerp(b, t), a.clone().lerp(b, t + 0.12), ra + t * (rb - ra) + 0.09, paint.coat);
    }
  }
  harness(batch, driver, paint);
  const hand = v(driver.joints.hand), center = hand.clone().setY(0);
  const wheel = mesh(parent, new TorusGeometry(hand.y, 0.5, 10, 48), paint.rubber);
  wheel.position.copy(center);
  wheel.rotation.y = Math.PI / 2 - 0.45;
  batch.tube(hand, hand.clone().setY(-hand.y), 0.44, paint.alloy);
  batch.ball(center, 1.19, paint.coat);
  if (front) {
    const rack = v(front.g.pts.tri);
    rack.set(front.xo + rack.x, 0, rack.z);
    batch.tube(center, rack, 0.39, paint.steel);
  }
  batch.finish();
}
