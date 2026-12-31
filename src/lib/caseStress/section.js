// Cutting the case with a plane across one of the drawing's axes: where the plane meets a half's surface, as closed
// outlines, and those outlines filled in, so a cut wall is drawn solid.
import { ShapeUtils, Vector2 } from 'three';

// Points at one place get one number: the surface has a point of its own per side of a sharp edge, and an outline has to
// run on across it.
export function weld(positions) {
  const seen = new Map(), ids = new Uint32Array(positions.length / 3);
  for (let i = 0; i < ids.length; i++) {
    const key = `${positions[3 * i]},${positions[3 * i + 1]},${positions[3 * i + 2]}`;
    if (!seen.has(key)) seen.set(key, i);
    ids[i] = seen.get(key);
  }
  return ids;
}

// The outlines where position[axis] = at crosses triangles [first, first + count) of a surface { positions, index, ids }.
// Each is a list of crossings { a, b, t }: a share t of the way from point a to point b. A crossing belongs to an edge, and
// the two triangles on that edge give it the same name, so outlines close exactly. open: ends that met nothing.
export function outlines({ positions, index, ids }, [first, count], axis, at) {
  const next = new Map(), side = (i) => positions[3 * i + axis] > at;
  const cross = (i, j) => {
    const [a, b] = ids[i] < ids[j] ? [i, j] : [j, i], x = positions[3 * a + axis], y = positions[3 * b + axis];
    return { key: ids[a] * 4294967296 + ids[b], a, b, t: (at - x) / (y - x) };
  };
  for (let k = 3 * first; k < 3 * (first + count); k += 3) {
    const tri = [index[k], index[k + 1], index[k + 2]], up = tri.map(side);
    if (up[0] === up[1] && up[1] === up[2]) continue;
    // round the triangle, the plane is crossed once going up and once coming down
    const rise = [0, 1, 2].find((i) => !up[i] && up[(i + 1) % 3]), fall = [0, 1, 2].find((i) => up[i] && !up[(i + 1) % 3]);
    const from = cross(tri[rise], tri[(rise + 1) % 3]), to = cross(tri[fall], tri[(fall + 1) % 3]);
    if (from.key === to.key) continue;   // a triangle flattened to a line
    if (!next.has(from.key)) next.set(from.key, []);
    next.get(from.key).push({ from, to });
  }
  const loops = [];
  let open = 0;
  for (const [start, list] of next) while (list.length) {
    const loop = [];
    let step = list.pop();
    while (step) {
      loop.push(step.from);
      if (step.to.key === start) break;
      step = next.get(step.to.key)?.pop();
    }
    if (step) loops.push(loop); else open++;
  }
  return { loops, open };
}

const inside = ([x, y], ring) => {
  let is = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) is = !is;
  }
  return is;
};
const area = (ring) => ring.reduce((sum, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return sum + (x * v - u * y) / 2; }, 0);

// The cut faces of one half: { points: [{ a, b, t }], triangles (into points), edges (pairs of points, the outline) }.
export function caps(surface, range, axis, at) {
  const { positions } = surface, [u, v] = [[1, 2], [2, 0], [0, 1]][axis];
  const flat = ({ a, b, t }) => [u, v].map((k) => positions[3 * a + k] + t * (positions[3 * b + k] - positions[3 * a + k]));
  const points = [], triangles = [], edges = [], rings = [];
  for (const loop of outlines(surface, range, axis, at).loops) {
    // two crossings at one place are one point
    const kept = loop.map((p) => ({ p, at: flat(p) })).filter((q, i, all) => { const o = all[(i || all.length) - 1].at; return Math.hypot(q.at[0] - o[0], q.at[1] - o[1]) > 1e-4; });
    if (kept.length < 3) continue;
    const ring = kept.map((q) => q.at), size = area(ring);
    rings.push({ ring, size, start: points.length });
    points.push(...kept.map((q) => q.p));
  }
  // solid outlines run one way round and holes the other; a hole belongs to the smallest solid outline round it
  const solid = rings.filter((r) => r.size < 0).map((r) => ({ ...r, holes: [] }));
  for (const hole of rings.filter((r) => r.size > 0)) {
    const round = solid.filter((s) => -s.size > hole.size && inside(hole.ring[0], s.ring)).sort((p, q) => q.size - p.size);
    round[0]?.holes.push(hole);
  }
  for (const { ring, start } of rings) ring.forEach((_, i) => edges.push(start + i, start + (i + 1) % ring.length));
  for (const { ring, start, holes } of solid) {
    const where = [{ ring, start }, ...holes].flatMap((r) => r.ring.map((_, i) => r.start + i));
    const vectors = (r) => r.map(([x, y]) => new Vector2(x, y));
    for (const face of ShapeUtils.triangulateShape(vectors(ring), holes.map((h) => vectors(h.ring)))) triangles.push(...face.map((i) => where[i]));
  }
  return { points, triangles, edges };
}
