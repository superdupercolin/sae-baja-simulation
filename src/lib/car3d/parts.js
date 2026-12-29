// All dimensions are inches. The primitives in a batch share one draw call, including moving links.
// Matrices stay local to their parent (body, corner or wheel), so an orbit never touches the parts.
import {
  CylinderGeometry, DynamicDrawUsage, InstancedMesh, Mesh, MeshPhongMaterial, Object3D, SphereGeometry, Vector3,
} from 'three';

export const v = p => new Vector3().fromArray(p);
const Y = new Vector3(0, 1, 0);
const unit = new Object3D();

export function materials() {
  const paint = (token, shine, gloss) => {
    const m = new MeshPhongMaterial({ specular: shine, shininess: gloss });
    m.name = token;
    return m;
  };
  return {
    coat: paint('car-paint', 0x666666, 38), steel: paint('car-steel', 0x484848, 28),
    alloy: paint('car-alloy', 0x999999, 38), rim: paint('car-rim', 0x888888, 48),
    gold: paint('car-joint', 0x777777, 34), rubber: paint('car-rubber', 0x171717, 9),
    seat: paint('car-seat', 0x222222, 14), suit: paint('car-suit', 0x171717, 10),
    belt: paint('car-belt', 0x242424, 14), shell: paint('car-shell', 0xe6e6e6, 70), mask: paint('car-mask', 0x2e2e2e, 20),
    shock: paint('shock', 0x272727, 18), visor: paint('car-visor', 0xffffff, 90), front: paint('front', 0x333333, 24), rear: paint('rear', 0x333333, 24),
  };
}

export function mesh(parent, geometry, material) {
  const o = new Mesh(geometry, material);
  parent.add(o);
  return o;
}

export function instances(parent, geometry, material, count, moving = false) {
  const batch = new InstancedMesh(geometry, material, count);
  if (moving) {
    batch.instanceMatrix.setUsage(DynamicDrawUsage);
    // Travel changes the bounds. The whole vehicle is in view for almost every draw.
    batch.frustumCulled = false;
  }
  parent.add(batch);
  return batch;
}

export function between(object, a, b, radius = 1) {
  const direction = b.clone().sub(a);
  object.position.lerpVectors(a, b, 0.5);
  object.scale.set(radius, direction.length(), radius);
  object.quaternion.setFromUnitVectors(Y, direction.normalize());
  object.updateMatrix();
}

// Record the first pose to size the batches. Later poses write only their transforms, in the same order.
export function parts(parent, moving = false) {
  const tubes = new Map(), balls = new Map();
  function put(groups, material) {
    if (!groups.has(material)) groups.set(material, { material, matrices: [], count: 0 });
    const entry = groups.get(material);
    if (entry.batch) entry.batch.setMatrixAt(entry.count++, unit.matrix);
    else entry.matrices.push(unit.matrix.clone());
  }
  function tube(a, b, r, material) {
    between(unit, a, b, r);
    put(tubes, material);
  }
  function ball(at, r, material) {
    unit.matrix.makeScale(r, r, r).setPosition(at);
    put(balls, material);
  }
  function flush(groups, geometry) {
    for (const entry of groups.values()) {
      if (!entry.batch) {
        entry.batch = instances(parent, geometry(), entry.material, entry.matrices.length, moving);
        entry.matrices.forEach((m, i) => entry.batch.setMatrixAt(i, m));
        entry.matrices = null;
      }
      entry.batch.instanceMatrix.needsUpdate = true;
      entry.count = 0;
    }
  }
  function finish() {
    flush(tubes, () => new CylinderGeometry(1, 1, 1, 16));
    flush(balls, () => new SphereGeometry(1, 16, 12));
  }
  return { tube, ball, finish };
}

export function disposeObject(root) {
  const resources = new Set();
  root.traverse(o => {
    if (o.isInstancedMesh) resources.add(o);
    if (o.geometry) resources.add(o.geometry);
    if (o.material) {
      resources.add(o.material);
      if (o.material.map) resources.add(o.material.map);
    }
  });
  for (const r of resources) r.dispose();
  root.removeFromParent();
}
