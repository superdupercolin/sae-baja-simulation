// A made-up case study in the format of the real one (src/lib/caseStress/study), for tests only: two closed cups, mouth
// to mouth, with stress and movement from a formula. encode() packs any surface the same way.
const pad = (n) => Math.ceil(n / 4) * 4;

export function encode(study, { positions, index, cases }) {
  const n = positions.length / 3, { min, max } = study.position;
  const size = pad(6 * n) + 4 * index.length + cases.length * (pad(2 * n) + pad(6 * n));
  const out = new DataView(new ArrayBuffer(size));
  let at = 0;
  positions.forEach((x, i) => out.setUint16(at + 2 * i, Math.round((x - min[i % 3]) / (max[i % 3] - min[i % 3]) * 65535), true));
  at += pad(6 * n);
  index.forEach((x, i) => out.setUint32(at + 4 * i, x, true));
  at += 4 * index.length;
  cases.forEach(({ stress, move }, k) => {
    const { stressMax, moveMax } = study.cases[k];
    stress.forEach((x, i) => out.setUint16(at + 2 * i, Math.round(x / stressMax * 65535), true));
    at += pad(2 * n);
    move.forEach((x, i) => out.setInt16(at + 2 * i, Math.round(x / moveMax * 32767), true));
    at += pad(6 * n);
  });
  return out.buffer;
}

export const DESIGN = { p1: 20, g1: 66, module1: 2, face1: 41, p2: 18, g2: 48, module2: 4, face2: 39 };
export const CUP = { x: 300, y: 200, deep: 60, wall: 6 };   // mm: outside size, depth of one cup, wall

// The outside is an ellipse; each cup is its floor and wall, swept from the middle of the outside to the middle of the
// inside. Points are doubled at each sharp edge, as in the real file.
export function madeUpStudy({ around = 48 } = {}) {
  const { x, y, deep, wall } = CUP, positions = [], index = [], parts = [];
  // The ring in the floor passes under the output shaft, where the first case peaks. [share of the ellipse, depth from the mouth, distance in from the outside]
  const rows = [[0, deep, 0], [118 / (x / 2), deep, 0], [1, deep, 0], null, [1, deep, 0], [1, 0, 0], null, [1, 0, 0], [1, 0, wall], null, [1, 0, wall], [1, deep - wall, wall], null, [1, deep - wall, wall], [0, deep - wall, wall]];
  for (const [id, label, way] of [['near', 'CVT side half', -1], ['far', 'Wheel side half', 1]]) {
    const v0 = positions.length / 3, t0 = index.length / 3, starts = [];
    for (const row of rows) {
      starts.push(row && positions.length / 3);
      if (!row) continue;
      const [share, h, set] = row;
      if (!share) positions.push(100, 0, way * h);
      else for (let i = 0; i < around; i++) { const a = 2 * Math.PI * i / around; positions.push(100 + share * (x / 2 - set) * Math.cos(a), share * (y / 2 - set) * Math.sin(a), way * h); }
    }
    const put = (a, b, c) => { if (new Set([a, b, c]).size === 3) index.push(...(way > 0 ? [a, b, c] : [a, c, b])); };
    for (let r = 1; r < rows.length; r++) if (rows[r - 1] && rows[r]) for (let i = 0; i < around; i++) {
      const at = (q, j) => starts[q] + (rows[q][0] ? j % around : 0);
      put(at(r - 1, i), at(r, i), at(r - 1, i + 1));
      put(at(r - 1, i + 1), at(r, i), at(r, i + 1));
    }
    parts.push({ id, label, vertices: [v0, positions.length / 3 - v0], triangles: [t0, index.length / 3 - t0] });
  }
  const n = positions.length / 3, point = (i) => positions.slice(3 * i, 3 * i + 3);
  const made = [['throttle', 'Full throttle', 60, 0.05], ['landing', 'Landing', 150, 0.12]].map(([id, label, stressMax, moveMax], k) => {
    const share = Array.from({ length: n }, (_, i) => { const [px, py] = point(i); return Math.exp(-(((px - 218) / 60) ** 2) - ((py - 40 * k) / 70) ** 2); });
    const most = Math.max(...share), stress = share.map((s) => s / most * stressMax), top = stress.indexOf(Math.max(...stress));
    const part = parts.find((p) => top < p.vertices[0] + p.vertices[1]).id;
    return {
      stress, move: share.flatMap((s) => [0, s / most * moveMax, -s / most * moveMax / 2]),
      row: { id, label, what: `Made-up load ${k + 1}, for tests.`, torque: 40 * (k + 1), stressMax, moveMax, peak: { stress: stressMax * 0.9, at: point(top), part, settled: k === 0 },
        raw: { stress: stressMax, at: point(top), why: 'A sharp corner that keeps rising as the mesh is refined.' }, factor: 276 / (stressMax * 0.9), movement: moveMax },
    };
  });
  const study = {
    version: 1, made: '2026-12-31', solver: 'Made up, for tests', design: DESIGN, material: { name: '6061-T6', yield: 276 }, mesh: { size: 5, elements: 1000, nodes: 2000 },
    assumes: ['The two halves are one piece.'], parts, vertices: n, triangles: index.length / 3,
    position: { min: [100 - x / 2, -y / 2, -deep], max: [100 + x / 2, y / 2, deep] }, axes: 'x from the input to the output shaft, z along the shafts',
    shafts: [{ id: 'input', at: [0, 0] }, { id: 'middle', at: [86, 0] }, { id: 'output', at: [218, 0] }], cases: made.map((m) => m.row),
  };
  return { study, buffer: encode(study, { positions, index, cases: made }), positions, index, cases: made };
}
