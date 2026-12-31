// The case study opened for drawing: decoded, stood up in the drawing's axes, with what the viewer asks of it: the cut
// faces for a section, and what is under the pointer. This half of the viewer loads with three.js, when it is needed.
import { caps, weld } from './section.js';
import { decodeSurface, readStudy } from './study.js';
import { ALONG, eyeOf, shiftOf, stand } from './view.js';

// The points that can be outermost from somewhere: enough to fit the case to the box from any side.
function hull(positions, [first, count]) {
  const kept = new Set(), n = 240;
  for (let k = 0; k < n; k++) {
    const z = 1 - 2 * (k + 0.5) / n, r = Math.sqrt(1 - z * z), turn = k * 2.399963, x = r * Math.cos(turn), y = r * Math.sin(turn);
    let best = first, most = -Infinity;
    for (let i = first; i < first + count; i++) {
      const d = x * positions[3 * i] + y * positions[3 * i + 1] + z * positions[3 * i + 2];
      if (d > most) { most = d; best = i; }
    }
    kept.add(best);
  }
  return [...kept].map((i) => [...positions.subarray(3 * i, 3 * i + 3)]);
}

export function openStudy(raw, buffer) {
  const study = readStudy(raw), { positions, index, cases } = decodeSurface(study, buffer);
  for (const list of [positions, ...cases.map((c) => c.move)]) for (let i = 0; i < list.length; i += 3) list.set(stand([list[i], list[i + 1], list[i + 2]]), i);
  const lo = stand(study.position.min), hi = stand(study.position.max);
  const min = lo.map((v, k) => Math.min(v, hi[k])), max = lo.map((v, k) => Math.max(v, hi[k]));
  // how far each part reaches along the shafts, and which way that puts it from the others
  const ends = study.parts.map(({ vertices: [v, n] }) => { let a = Infinity, b = -Infinity; for (let i = v; i < v + n; i++) { const y = positions[3 * i + ALONG]; a = Math.min(a, y); b = Math.max(b, y); } return [a, b]; });
  const middle = ends.map(([a, b]) => (a + b) / 2), mean = middle.reduce((a, b) => a + b) / middle.length;
  const surface = {
    positions, index, cases, min, max, ids: weld(positions),
    parts: study.parts.map((p, i) => ({ ...p, ends: ends[i], way: study.parts.length > 1 ? Math.sign(middle[i] - mean) : 0, hull: hull(positions, p.vertices) })),
    shafts: study.shafts.map(({ id, at: [x, y] }) => ({ id, at: stand([x, y, 0]) })),
  };
  surface.peaks = study.cases.map(({ peak }) => nearest(surface, peak));
  surface.corners = study.cases.map(({ raw }) => (raw ? nearest(surface, raw) : null));
  return { study, surface };
}

// The surface's own point nearest a place, on its part if it names one, so its mark moves and hides with the surface.
function nearest({ positions, parts }, { at, part }) {
  const p = stand(at);
  let best = null, least = Infinity;
  parts.forEach(({ id, vertices: [first, count] }, k) => {
    if (part && part !== id) return;
    for (let i = first; i < first + count; i++) {
      const d = (positions[3 * i] - p[0]) ** 2 + (positions[3 * i + 1] - p[1]) ** 2 + (positions[3 * i + 2] - p[2]) ** 2;
      if (d < least) { least = d; best = { part: k, vertex: i }; }
    }
  });
  return best;
}

// cut: { axis, at, side } takes away what is past `at` on its side (1 or -1), or null. Each part's cut faces.
export const cutFaces = (surface, cut) => cut && surface.parts.map((p) => caps(surface, p.triangles, cut.axis, cut.at));

// Where a point is drawn: its own place, its movement as exaggerated, and its half's slide along the shafts.
export function placed({ positions, cases }, shown, vertex, shift) {
  const { move } = cases[shown.k];
  return [0, 1, 2].map((a) => positions[3 * vertex + a] + shown.amplify * move[3 * vertex + a] + (a === ALONG ? shift : 0));
}

// What is under a place on screen. at(x, y): { part, depth, stress } of the nearest surface, { part, depth } on a cut
// face, or null. sees(place): a peak's or a corner's place on screen, and whether something is in front of it.
export function picker(surface, projection, shown) {
  const { index, positions, cases, parts } = surface, { stress } = cases[shown.k], { cut, faces } = shown;
  const eye = eyeOf(projection.cam), shifts = parts.map((p) => shiftOf(p, shown.apart, surface));
  let flat;
  const screen = (p) => [...projection.Pw(p), p[0] * eye[0] + p[1] * eye[1] + p[2] * eye[2]];
  // the projection is the same sum for every point, so all of them are laid out by its coefficients, once per view
  const lay = () => {
    const all = new Float32Array(positions.length), { move } = cases[shown.k], { amplify } = shown;
    const origin = screen([0, 0, 0]), by = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((p) => screen(p).map((v, i) => v - origin[i]));
    parts.forEach(({ vertices: [v, n] }, k) => {
      for (let i = 3 * v; i < 3 * (v + n); i += 3) {
        const x = positions[i] + amplify * move[i], y = positions[i + 1] + amplify * move[i + 1] + shifts[k], z = positions[i + 2] + amplify * move[i + 2];
        for (let a = 0; a < 3; a++) all[i + a] = origin[a] + x * by[0][a] + y * by[1][a] + z * by[2][a];
      }
    });
    const cutPoints = (faces ?? []).map(({ points }, k) => points.map(({ a, b, t }) => {
      const p = placed(surface, shown, a, shifts[k]), q = placed(surface, shown, b, shifts[k]);
      return screen(p.map((x, i) => x + t * (q[i] - x)));
    }));
    return { all, cutPoints };
  };
  // the shares of a triangle's corners at (x, y), or null outside it
  const shares = (x, y, ax, ay, bx, by, cx, cy) => {
    const d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (!d) return null;
    const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / d, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / d;
    return v < 0 || w < 0 || v + w > 1 ? null : [1 - v - w, v, w];
  };
  const at = (x, y) => {
    const { all, cutPoints } = (flat ??= lay());
    let hit = null;
    parts.forEach(({ triangles: [first, count] }, part) => {
      for (let k = 3 * first; k < 3 * (first + count); k += 3) {
        const a = 3 * index[k], b = 3 * index[k + 1], c = 3 * index[k + 2];
        const ay = all[a + 1], by = all[b + 1], cy = all[c + 1];
        if ((ay < y && by < y && cy < y) || (ay > y && by > y && cy > y)) continue;
        const s = shares(x, y, all[a], ay, all[b], by, all[c], cy);
        if (!s) continue;
        const depth = s[0] * all[a + 2] + s[1] * all[b + 2] + s[2] * all[c + 2];
        if (hit && depth <= hit.depth) continue;
        if (cut && cut.side * (s[0] * positions[a + cut.axis] + s[1] * positions[b + cut.axis] + s[2] * positions[c + cut.axis] - cut.at) > 0) continue;
        hit = { part, depth, stress: s[0] * stress[a / 3] + s[1] * stress[b / 3] + s[2] * stress[c / 3] };
      }
      const { triangles = [] } = faces?.[part] ?? {}, points = cutPoints[part];
      for (let k = 0; k < triangles.length; k += 3) {
        const [p, q, r] = [points[triangles[k]], points[triangles[k + 1]], points[triangles[k + 2]]];
        const s = shares(x, y, p[0], p[1], q[0], q[1], r[0], r[1]);
        const depth = s && s[0] * p[2] + s[1] * q[2] + s[2] * r[2];
        if (s && (!hit || depth >= hit.depth)) hit = { part, depth };
      }
    });
    return hit;
  };
  const sees = ({ part, vertex }) => {
    const [x, y, depth] = screen(placed(surface, shown, vertex, shifts[part])), front = at(x, y);
    const gone = !!cut && cut.side * (positions[3 * vertex + cut.axis] - cut.at) > 0;
    return { x, y, gone, hidden: gone || (!!front && front.depth > depth + 1.5) };
  };
  return { at, sees };
}
