import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';
import { SPOKES } from '../../engine/drivetrain.js';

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

// inner: the radius (mm) of the opening inside the rim, for a gear whose web and hub are drawn apart (webProfile);
// without one the blank is solid.
export function gearGeometry(teeth, module, face, inner) {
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
  return slab(inner ? [rim, circle(inner, -1)] : [rim], face, Math.min(module * 0.06, face / 8));
}

// A circle's points, counterclockwise for an outline (way 1) and clockwise for a hole (way -1).
const circle = (r, way) => Array.from({ length: 96 }, (_, i) => new Vector2(r * Math.cos(i * Math.PI / 48), way * r * Math.sin(i * Math.PI / 48)));

// A flat plate `face` thick around z = 0, its edges beveled. contours: the outline, then its holes.
function slab(contours, face, bevel) {
  // Two cap vertices and three flat-shaded quads per contour edge.
  // Allocate the buffers once, even for a 240-tooth blank.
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

// Half a section through the web and hub, [radius, along the axis], to turn round the shaft: the hub as wide as the
// face, a thin web in its middle, and a blend where the web meets the hub and the rim. Each blend ends short of the
// web's windows (engine/drivetrain gearBody).
const blendOf = ({ inner, hub, web }, face) => Math.min(5, (inner - hub) / 6, (face - web) / 4);
export function webProfile(body, face, bore) {
  const { inner, hub, web } = body;
  const h = face / 2, w = web / 2, blend = blendOf(body, face), bevel = Math.min(1, h / 8);
  const arc = (x, from) => Array.from({ length: 7 }, (_, i) => {
    const a = from + i * Math.PI / 12;
    return [x + blend * Math.cos(a), w + blend + blend * Math.sin(a)];
  });
  const upper = [[bore, h], [hub - bevel, h], [hub, h - bevel], ...arc(hub + blend, Math.PI), ...arc(inner - blend, 1.5 * Math.PI),
    [inner + 0.2, w + blend]];
  return [...upper.map(([r, y]) => [r, -y]), ...upper.reverse()];
}

// The same section without the flat of the web, for a web with windows: the hub's side and the rim's.
export function webEnds(body, face, bore) {
  const profile = webProfile(body, face, bore), middle = (body.hub + body.inner) / 2;
  return [profile.filter(([r]) => r < middle), profile.filter(([r]) => r > middle)];
}

// One window's outline, clockwise: between two spokes that sweep round from the hub to the rim, wider at both ends than
// in the middle, with rounded corners. Widths are shares of the pitch from one spoke to the next (the stress study's).
export function windowOutline({ from, to, open }) {
  const pitch = 2 * Math.PI / SPOKES, depth = to - from;
  const curve = (r, a, b, c) => { const t = (r - from) / depth; return a + (4 * b - 3 * a - c) * t + 2 * (a + c - 2 * b) * t * t; };
  const sweep = (15 + 32 * Math.log(to / from)) * Math.PI / 180;
  const middle = r => pitch / 2 + curve(r, 0, 0.42 * sweep, sweep);
  const half = r => open * pitch * (1 - curve(r, 0.73, 0.4, 0.425)) / 2;
  const side = (r, way) => [r, middle(r) + way * half(r)];
  const round = Math.min(5, depth / 4, half(from) * from * 0.8);
  // from one side round a corner to the arc along the hub or the rim
  const corner = (r, way, inward) => {
    const p = side(r + inward * round, way), q = side(r, way), s = [r, q[1] - way * round / r];
    return Array.from({ length: 7 }, (_, i) => {
      const t = i / 6, mix = k => (1 - t) ** 2 * p[k] + 2 * t * (1 - t) * q[k] + t * t * s[k];
      return [mix(0), mix(1)];
    });
  };
  const line = (n, f) => Array.from({ length: n }, (_, i) => f((i + 1) / (n + 1)));
  const along = way => line(12, t => side(from + round + t * (depth - 2 * round), way));
  const arc = (r, way) => { const a = side(r, way)[1] - way * round / r, b = side(r, -way)[1] + way * round / r; return line(8, t => [r, a + t * (b - a)]); };
  return [
    ...along(-1), ...corner(to, -1, -1), ...arc(to, -1), ...corner(to, 1, -1).reverse(),
    ...along(1).reverse(), ...corner(from, 1, 1), ...arc(from, 1), ...corner(from, -1, 1).reverse(),
  ].reverse().map(([r, a]) => new Vector2(r * Math.cos(a), r * Math.sin(a)));
}

// The flat of the web with its windows. It reaches a little under the blends of webEnds, so no seam shows. Its edges are
// beveled by `bevel`, less where a window comes close to the plate's edge (a shallow ring), so a bevel never carries a
// window's edge across the plate's: each window and each edge moves by one bevel.
export function plateEdges(body, face) {
  const lap = blendOf(body, face) * 0.15;
  return { hub: body.hub + blendOf(body, face) - lap, rim: body.inner - blendOf(body, face) + lap };
}
export function plateBevel(body, face) {
  const { hub, rim } = plateEdges(body, face);
  return Math.max(0, Math.min(0.5, body.web / 8, (body.from - hub) / 2.5, (rim - body.to) / 2.5));
}
export function webPlate(body, face) {
  const { hub, rim } = plateEdges(body, face);
  const one = windowOutline(body), zero = new Vector2();
  const windows = Array.from({ length: SPOKES }, (_, i) => one.map(p => p.clone().rotateAround(zero, i * 2 * Math.PI / SPOKES)));
  return slab([circle(rim, 1), circle(hub, -1), ...windows], body.web, plateBevel(body, face));
}
