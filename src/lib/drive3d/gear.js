import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';

// An unrotated tooth points along +X. The mating gap must face -X.
export function meshPhase(teeth) {
  return teeth % 2 ? 0 : Math.PI / teeth;
}

// Work in modules. The rolling rack corner cuts back the roots of small
// pinions where a straight extension of the involute would interfere.
function flank(teeth) {
  const pitch = teeth / 2;
  const pressure = Math.PI / 9;
  const base = pitch * Math.cos(pressure);
  // Leave clearance at the root and remove 0.025 module from each flank.
  const depth = 1.08;
  const half = (Math.PI / 4 - 0.025) / pitch + Math.tan(pressure) - pressure;
  const root = pitch - 1.25;
  const points = [];
  const undercut = pitch * Math.sin(pressure) ** 2 < depth;
  const limit = undercut ? base : Math.hypot(pitch - depth, depth / Math.tan(pressure));
  const corner = radius => {
    const travel = Math.sqrt(Math.max(0, radius ** 2 - (pitch - depth) ** 2));
    return (Math.PI / 4 - 0.025 + depth * Math.tan(pressure) + travel) / pitch
      - Math.atan2(travel, pitch - depth);
  };
  points.push([root, corner(pitch - depth)]);
  for (let i = 0; i < 6; i++) {
    const radius = pitch - depth + (limit - pitch + depth) * (i / 6) ** 2;
    points.push([radius, corner(radius)]);
  }
  for (let i = 0; i <= 12; i++) {
    const radius = limit + (pitch + 1 - limit) * (i / 12) ** 2;
    const roll = Math.acos(base / radius);
    const angle = half - Math.tan(roll) + roll;
    points.push([radius, undercut ? Math.min(angle, corner(radius)) : angle]);
  }
  return points;
}

export function gearGeometry(teeth, module, face) {
  const profile = flank(teeth);
  const reverse = [...profile].reverse();
  const rim = [];
  const polar = (r, angle) => new Vector2(r * module * Math.cos(angle), r * module * Math.sin(angle));
  const step = 2 * Math.PI / teeth;
  for (let i = 0; i < teeth; i++) {
    for (const [r, a] of profile) rim.push(polar(r, i * step - a));
    rim.push(polar(teeth / 2 + 1, i * step));
    for (const [r, a] of reverse) rim.push(polar(r, i * step + a));
    rim.push(polar(profile[0][0], (i + 0.5) * step));
  }
  const holes = [];
  const root = profile[0][0];
  if (teeth >= 32) {
    for (let i = 0; i < 6; i++) {
      const center = polar(root * 0.61, i * Math.PI / 3);
      holes.push(Array.from({ length: 24 }, (_, j) =>
        polar(root * 0.21, -j * Math.PI / 12).add(center)));
    }
  }
  // Two cap vertices and three flat-shaded quads per contour edge.
  // Allocate the buffers once, even for a 240-tooth blank.
  const contours = [rim, ...holes];
  const count = contours.reduce((sum, loop) => sum + loop.length, 0);
  const positions = new Float32Array(14 * count * 3);
  let offset = 0;
  function vertex(p, z) {
    positions[offset++] = p.x;
    positions[offset++] = p.y;
    positions[offset++] = z;
    return offset / 3 - 1;
  }
  const indices = [];
  const bevel = Math.min(module * 0.06, face / 8);
  const caps = contours.map(loop => loop.map((p, i) => {
    const prev = loop[(i + loop.length - 1) % loop.length];
    const next = loop[(i + 1) % loop.length];
    const a = p.clone().sub(prev).normalize();
    const b = next.clone().sub(p).normalize();
    const inset = new Vector2(-a.y - b.y, a.x + b.x).multiplyScalar(bevel / (1 + a.dot(b)));
    return p.clone().add(inset);
  }));
  const points = caps.flat();
  const triangles = ShapeUtils.triangulateShape(caps[0], caps.slice(1));
  const height = face / 2;
  for (const z of [height, -height]) {
    const start = offset / 3;
    for (const p of points) vertex(p, z);
    for (const [a, b, c] of triangles) {
      indices.push(start + a, start + (z > 0 ? b : c), start + (z > 0 ? c : b));
    }
  }
  for (const [k, loop] of contours.entries()) {
    const cap = caps[k];
    const bands = [
      [cap, -height], [loop, bevel - height], [loop, height - bevel], [cap, height],
    ];
    for (let i = 0; i < loop.length; i++) {
      const j = (i + 1) % loop.length;
      for (let n = 1; n < bands.length; n++) {
        const [lower, z0] = bands[n - 1];
        const [upper, z1] = bands[n];
        const a = vertex(lower[i], z0);
        vertex(lower[j], z0);
        vertex(upper[j], z1);
        vertex(upper[i], z1);
        indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
