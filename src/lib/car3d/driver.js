// Trim follows seatedDriver's segments and seat faces. They remain the source of the
// driver's size, posture, helmet envelope and hand positions for every car.
import {
  BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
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
  mesh(head, new SphereGeometry(1, 36, 24), paint.shell);
  mesh(head, new SphereGeometry(1.008, 36, 24), paint.coat).scale.y = 0.09;
  const visor = mesh(head, new SphereGeometry(1.022, 28, 10, Math.PI - 1.15, 2.3, 1.1, 0.73), paint.visor);
  visor.rotation.x = Math.PI / 2;
  const chin = mesh(head, new TorusGeometry(0.76, 0.21, 10, 32, Math.PI), paint.shell);
  chin.rotation.z = -Math.PI / 2;
  chin.position.set(0.22, 0, -0.5);
  const vent = mesh(head, new SphereGeometry(1, 16, 10), paint.visor);
  vent.scale.set(0.065, 0.28, 0.09);
  vent.position.set(1.15, 0, -0.5);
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
