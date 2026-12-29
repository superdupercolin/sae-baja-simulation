import { Color, CylinderGeometry, MeshPhongMaterial, Object3D } from 'three';
import { STATIONS } from '../frame.js';
import { marginPaint } from '../draw/frame3d.js';
import { between, instances, parts, v } from './parts.js';

// Whole car uses one cylinder per tube. Frame uses a section per stress station so
// switching the test or the theme changes only the instance colours.
export const PICKUP_FIT = 1.08;

export function buildChassis(parent, placed, paint, analysis) {
  const { nodes, brackets, members } = placed;
  const points = nodes.map(n => v(n.xyz)), radii = points.map(() => 0);
  const batch = parts(parent);
  const stations = analysis ? STATIONS + 1 : 1;
  const material = analysis ? new MeshPhongMaterial({ shininess: 24 }) : paint.coat;
  const tubes = instances(parent, new CylinderGeometry(1, 1, 1, 16), material, members.length * stations);
  const piece = new Object3D();
  members.forEach(({ i, j, tube }, k) => {
    const r = tube.od / 2;
    radii[i] = Math.max(radii[i], r);
    radii[j] = Math.max(radii[j], r);
    const at = u => points[i].clone().lerp(points[j], Math.min(1, Math.max(0, u)));
    for (let s = 0; s < stations; s++) {
      const a = analysis ? at((s - 0.5) / STATIONS) : points[i];
      const b = analysis ? at((s + 0.5) / STATIONS) : points[j];
      between(piece, a, b, r);
      tubes.setMatrixAt(k * stations + s, piece.matrix);
    }
  });
  points.forEach((p, i) => {
    if (radii[i]) batch.ball(p, radii[i], analysis ? paint.steel : paint.coat);
  });
  for (const b of brackets) batch.tube(v(b.xyz), points[b.on], 0.35, paint.steel);
  // A pickup marker is only just wider than the tubes it sits on, so the stress colours at the tube ends stay visible
  // (a 0.94 in ball hid the whole end station of the default front box's 7.6 in tubes).
  if (analysis) {
    nodes.forEach((n, i) => { if (n.pickup) batch.ball(points[i], radii[i] * PICKUP_FIT, paint[n.pickup.axle]); });
    for (const b of brackets) if (b.pickup) batch.ball(v(b.xyz), 0.5, paint[b.pickup.axle]);
  }
  batch.finish();

  let palette, previous;
  return (C, margins) => {
    if (!analysis || (palette === C && margins === previous)) return;
    palette = C;
    previous = margins;
    const surface = new Color(C.surface);
    members.forEach((_, k) => {
      for (let s = 0; s < stations; s++) {
        const margin = margins?.[k]?.[s];
        const [color, strength] = margin == null ? [C['car-paint'], 1] : marginPaint(margin, C);
        tubes.setColorAt(k * stations + s, new Color(color).lerp(surface, 1 - strength));
      }
    });
    if (tubes.instanceColor) tubes.instanceColor.needsUpdate = true;
  };
}
