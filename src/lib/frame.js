// The chassis frame: its tubes and nodes, the default frame, and everything between the car and the frame solver
// (frame/, OpenSees): where the nodes are (pickup nodes follow the suspension's hardpoints), how much each weighs, the
// solver requests (unit loads at the pickups held by inertia relief, and a twist test), and the results read back:
// every test's peak stress in every tube, by superposition of the unit cases over every sample of the test.
//
// Car coordinates: x forward from the rear axle (front axle at x = wheelbase), y left, z up from the ground; inches,
// pounds, psi. Equations: src/engine/frame.js. A frame: {
//   types:   { primary, secondary }: { label, od, wall, E, G, yield, density }   in, psi, lb/in^3
//   nodes:   [{ id, x, y, z }] or [{ id, pickup: { axle, point, side } }]          a pickup takes the design's hardpoint
//   members: [{ id, i, j, type, group }]                                         type: primary | secondary
// }
import Frame from '../engine/frame.js';
import Sim from '../engine/simcore.js';
import { AXES } from './constants.js';
import { clone } from './format.js';

export const TUBE_TYPES = ['primary', 'secondary'];
export const SIDES = ['left', 'right'];
export const FRAME_KEY = 'baja-frame-v1';

// Steel tube defaults: 4130 chromoly, normalized. Two sizes, as the Baja SAE rules group a frame's members. These are
// a starting point to review, not the team's tubes: check them against the current rules and the tube bought.
//   E 29.7e6 psi, G 11.6e6 psi, yield 63,100 psi (normalized 4130), density 0.284 lb/in^3
const STEEL_4130 = { E: 29.7e6, G: 11.6e6, yield: 63100, density: 0.284 };
export const TYPES_DEF = {
  primary: { label: 'Primary', od: 1.25, wall: 0.065, ...STEEL_4130 },
  secondary: { label: 'Secondary', od: 1.0, wall: 0.035, ...STEEL_4130 },
};
export const TYPE_LIMITS = { od: [0.25, 3], wall: [0.01, 0.5], E: [1e6, 5e7], G: [1e6, 2e7], yield: [1e3, 3e5], density: [0.01, 1] };

// The frame-mounted points of each suspension layout: the loads come in there.
export const PICKUPS = {
  aarm: ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'shkU', 'tri'],
  'trailing-links': ['pivot', 'link1I', 'link2I', 'shkU'],
};
// the twist test's loaded and held points (the arm pivots and shock tops)
const TWIST_POINTS = ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'shkU', 'pivot', 'link1I', 'link2I'];

// ---- the default frame ----
// A simple rear-braced Baja SAE roll cage (2026 rules, lib/frameRules) around the default car and its default seated
// driver. The front bulkhead's corners are suspension pickups, so the cage, the toe box and the front suspension meet
// at the same nodes: point F is the lower arm's rear pivot, point D the shock top, and the lower front bracing bends
// through the upper arm's rear pivot. Behind the rear roll hoop, a lean engine bay carries the rear pickups. A starting
// point, not the team's frame. Left side here; the right is its mirror. Car coordinates, in.
//   RRH: from A (x 13.3, just behind the seat back's foot) up and back at 18 deg (parallel to the seat back), 30 in wide,
//        to B at 54 in (42 in over the seat bottom); S where the SIM meets it, a shoulder belt bar at 35 in
//   RHO: B to C (x 35, 16 in ahead of the seat's template point); FBM up: C to D (40 deg from vertical, 39.5 in)
//   LFS: A to F and SIM: S to D are over 40 in, so each has an additional support tube from its middle to a named
//        point, kept out of the footwell: the SIM's up to C, the LFS's back to S
//   rear bracing: the triangle B, S, R behind the RRH; the engine bay's lower rail runs on to R, tying it to A
const FREE = {
  AL: [13.3, 15, 9.5], SL: [8.9, 15, 23], beltL: [5.0, 15, 35], BL: [-1.15, 15, 54],   // rear roll hoop
  CL: [35, 12, 54], RL: [-9, 11, 25],                                                    // named points
  seatL: [19.5, 13.8, 9.7], lfsMidL: [35.15, 10.75, 10.25], simMidL: [34.7, 12.5, 23.3], // on the LFS and the SIM
  noseLoL: [70, 6.5, 11], noseHiL: [69, 8, 21],                                         // toe box
};
// named points (the rules' A, B, C, D, F, S, R): free nodes by name, and the pickups that are bulkhead corners
const NAMED = ['A', 'B', 'C', 'S', 'R'];
const NAMED_PICKUPS = { 'F.lcaR': 'F', 'F.shkU': 'D' };
// [i, j, role, label]: role is the rules' member (ROLE_INFO) or 'frame' for the rest; F. / R. are the front / rear
// suspension pickups. Type follows the role (primary or secondary).
const SIDE_MEMBERS = [
  ['AL', 'SL', 'RRH'], ['SL', 'beltL', 'RRH'], ['beltL', 'BL', 'RRH'],
  ['BL', 'CL', 'RHO'], ['CL', 'F.shkU', 'FBM-up'], ['F.shkU', 'F.ucaR', 'FBM-low'], ['F.ucaR', 'F.lcaR', 'FBM-low'],
  ['AL', 'seatL', 'LFS'], ['seatL', 'lfsMidL', 'LFS'], ['lfsMidL', 'F.lcaR', 'LFS'],
  ['SL', 'simMidL', 'SIM'], ['simMidL', 'F.shkU', 'SIM'],
  ['simMidL', 'CL', 'support', 'SIM support'], ['lfsMidL', 'SL', 'support', 'LFS support'],
  ['BL', 'RL', 'FAB'], ['SL', 'RL', 'FAB'],
  // toe box, ahead of the bulkhead
  ['F.lcaR', 'F.lcaF', 'frame', 'Toe box'], ['F.lcaF', 'noseLoL', 'frame', 'Toe box'], ['noseLoL', 'noseHiL', 'frame', 'Toe box'],
  ['F.lcaF', 'F.ucaF', 'frame', 'Toe box'], ['F.ucaF', 'F.ucaR', 'frame', 'Toe box'], ['F.ucaF', 'noseHiL', 'frame', 'Toe box'],
  ['F.shkU', 'noseHiL', 'frame', 'Toe box'], ['F.lcaR', 'F.ucaF', 'frame', 'Toe box'],
  ['F.lcaR', 'F.tri', 'frame', 'Steering rack mount'], ['F.ucaR', 'F.tri', 'frame', 'Steering rack mount'],
  // engine bay: the lower rail runs on up to R, tying it to A (B.3.2.13.2); the toe link mount sits on the upright
  // between the rear pivots. Each tube here earned its place in the frame analysis: without the shock top's tie to R,
  // the A to upper pivot diagonal or the cross tube between the front lower pivots, the drop test yields an engine bay
  // tube; without the one between the rear lower pivots, acceleration and the hill climb do (the drive force).
  ['AL', 'R.lcaF', 'frame', 'Engine bay'], ['R.lcaF', 'R.lcaR', 'frame', 'Engine bay'], ['R.lcaR', 'RL', 'frame', 'Engine bay'],
  ['R.lcaF', 'R.ucaF', 'frame', 'Engine bay'], ['R.ucaF', 'R.ucaR', 'frame', 'Engine bay'], ['AL', 'R.ucaF', 'frame', 'Engine bay'],
  ['R.lcaR', 'R.tri', 'frame', 'Engine bay'], ['R.tri', 'R.ucaR', 'frame', 'Engine bay'], ['R.ucaF', 'R.shkU', 'frame', 'Engine bay'],
  ['R.shkU', 'SL', 'frame', 'Engine bay'], ['R.shkU', 'RL', 'frame', 'Engine bay'], ['R.ucaR', 'RL', 'frame', 'Engine bay'],
];
// [node, role, label]: a tube joining a left node to its right twin
const CROSS = [
  ['AL', 'ALC'], ['BL', 'BLC'], ['CL', 'CLC'], ['F.shkU', 'DLC'], ['F.lcaR', 'FLC'], ['RL', 'RLC'],
  ['beltL', 'belt', 'Shoulder belt bar'], ['seatL', 'UST', 'Under seat tube'], ['lfsMidL', 'frame', 'Floor'],
  ['noseLoL', 'frame', 'Toe box'], ['noseHiL', 'frame', 'Toe box'], ['R.lcaF', 'frame', 'Engine bay'], ['R.lcaR', 'frame', 'Engine bay'],
];
// [left node, right node, role, label]: diagonals across the frame
const DIAGONALS = [['AL', 'BL', 'LDB'], ['seatL', 'lfsMidL', 'frame', 'Floor diagonal']];

// The rules' members (lib/frameRules), each with its tube type and the name shown.
export const ROLE_INFO = {
  RRH: ['primary', 'Rear roll hoop'], RHO: ['primary', 'Roll hoop overhead'], 'FBM-up': ['primary', 'Front bracing, upper'],
  'FBM-low': ['primary', 'Front bracing, lower'], LFS: ['primary', 'Lower frame side'], ALC: ['primary', 'Aft lateral cross member'],
  BLC: ['primary', 'Overhead lateral cross member'], CLC: ['primary', 'Upper lateral cross member'], DLC: ['primary', 'SIM lateral cross member'],
  FLC: ['primary', 'Front lateral cross member'], LDB: ['secondary', 'Lateral diagonal bracing'], SIM: ['secondary', 'Side impact member'],
  FAB: ['secondary', 'Fore-aft bracing'], RLC: ['secondary', 'Rear lateral cross member'], UST: ['secondary', 'Under seat tube'],
  support: ['secondary', 'Additional support tube'], belt: ['secondary', 'Shoulder belt bar'], frame: ['secondary', 'Frame'],
};
export const ROLES = Object.keys(ROLE_INFO);

function defaultFrame() {
  const sideId = (name, side) => {
    const s = side === 'left' ? 'L' : 'R';
    if (name.startsWith('F.') || name.startsWith('R.')) return `${name[0] === 'F' ? 'front' : 'rear'}-${name.slice(2)}-${s}`;
    return name.replace(/L$/, s);
  };
  const nodes = [];
  for (const side of SIDES) {
    const s = side === 'left' ? 'L' : 'R';
    for (const ax of AXES) for (const point of PICKUPS.aarm) {
      const key = `${ax === 'front' ? 'F' : 'R'}.${point}`, named = NAMED_PICKUPS[key];
      nodes.push({ id: sideId(key, side), pickup: { axle: ax, point, side }, ...(named ? { point: named + s } : {}) });
    }
    for (const [name, [x, y, z]] of Object.entries(FREE)) {
      const id = sideId(name, side);
      nodes.push({ id, x, y: side === 'left' ? y : -y, z, ...(NAMED.includes(name.slice(0, -1)) ? { point: id } : {}) });
    }
  }
  const members = [];
  const add = (i, j, role, label) => members.push({ id: `m${members.length + 1}`, i, j, type: ROLE_INFO[role][0], group: label || ROLE_INFO[role][1], role });
  for (const side of SIDES) for (const [a, b, role, label] of SIDE_MEMBERS) add(sideId(a, side), sideId(b, side), role, label);
  for (const [a, role, label] of CROSS) add(sideId(a, 'left'), sideId(a, 'right'), role, label);
  for (const [a, b, role, label] of DIAGONALS) add(sideId(a, 'left'), sideId(b, 'right'), role, label);
  return { types: clone(TYPES_DEF), nodes, members };
}
export const FRAME_DEF = defaultFrame();

// ---- reading a saved frame ----
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const idOk = (v) => (typeof v === 'string' && v.trim() !== '') || (finite(v) && Number.isInteger(v));

// A frame from parsed JSON (localStorage, a profile, an import). Missing → the default frame; a bad one throws with a
// readable message. Tube types fill in from the defaults value by value.
export function readFrame(o) {
  if (o === undefined || o === null) return clone(FRAME_DEF);
  if (typeof o !== 'object') throw new Error('the frame isn\'t an object.');
  const types = {};
  for (const t of TUBE_TYPES) {
    const src = o.types && typeof o.types[t] === 'object' && o.types[t] ? o.types[t] : {};
    types[t] = { ...TYPES_DEF[t] };
    for (const [k, [lo, hi]] of Object.entries(TYPE_LIMITS)) if (finite(src[k]) && src[k] >= lo && src[k] <= hi) types[t][k] = src[k];
    if (typeof src.label === 'string' && src.label.trim()) types[t].label = src.label.trim().slice(0, 40);
    if (2 * types[t].wall >= types[t].od) throw new Error(`the ${t} tube's wall is too thick for its diameter.`);
  }
  if (!Array.isArray(o.nodes) || !Array.isArray(o.members)) throw new Error('the frame needs nodes and members.');
  const ids = new Set(), nodes = [];
  for (const n of o.nodes) {
    if (!n || !idOk(n.id)) throw new Error('every frame node needs an id.');
    if (ids.has(n.id)) throw new Error(`frame node ${n.id} is listed twice.`);
    ids.add(n.id);
    if (n.pickup) {
      const { axle, point, side } = n.pickup;
      if (!AXES.includes(axle) || !SIDES.includes(side) || typeof point !== 'string') throw new Error(`frame node ${n.id}: its pickup needs an axle, a point and a side.`);
      nodes.push({ id: n.id, pickup: { axle, point, side }, ...(typeof n.point === 'string' && /^[A-Z][LR]$/.test(n.point) ? { point: n.point } : {}) });
    } else {
      if (![n.x, n.y, n.z].every(finite)) throw new Error(`frame node ${n.id} needs x, y and z.`);
      nodes.push({ id: n.id, x: n.x, y: n.y, z: n.z, ...(typeof n.point === 'string' && /^[A-Z][LR]$/.test(n.point) ? { point: n.point } : {}) });
    }
  }
  const mids = new Set(), members = [];
  for (const m of o.members) {
    if (!m || !idOk(m.id)) throw new Error('every frame member needs an id.');
    if (mids.has(m.id)) throw new Error(`frame member ${m.id} is listed twice.`);
    mids.add(m.id);
    if (!ids.has(m.i) || !ids.has(m.j)) throw new Error(`frame member ${m.id} joins a node that isn't in the frame.`);
    members.push({ id: m.id, i: m.i, j: m.j, type: TUBE_TYPES.includes(m.type) ? m.type : 'secondary', group: typeof m.group === 'string' ? m.group.slice(0, 60) : '', ...(ROLES.includes(m.role) ? { role: m.role } : {}) });
  }
  if (!members.length) throw new Error('the frame has no members.');
  return { types, nodes, members };
}

// ---- the frame on a car ----
// Pickup point of an axle design in car coordinates (front: shifted by the wheelbase; right: mirrored).
const pickupAt = (geo, wb, { axle, point, side }) => {
  const p = geo[axle]?.pts?.[point];
  if (!p) return null;
  return [p[0] + (axle === 'front' ? wb : 0), side === 'right' ? -p[1] : p[1], p[2]];
};

// The frame with every node placed: { nodes: [{ id, xyz, pickup }], members: [{ id, i, j (indices), type, group,
// length, tube, weight }], index (id -> node), weight, error }. A pickup the design doesn't have (another suspension
// layout) is an error, so is a tube of no length.
export function placeFrame(frame, geo, wb) {
  const index = new Map(), nodes = [];
  for (const n of frame.nodes) {
    const xyz = n.pickup ? pickupAt(geo, wb, n.pickup) : [n.x, n.y, n.z];
    if (!xyz) return { error: `Frame node ${n.id} is the ${n.pickup.axle} ${n.pickup.point}, which the ${n.pickup.axle} suspension doesn't have.` };
    index.set(n.id, nodes.length);
    nodes.push({ id: n.id, xyz, pickup: n.pickup || null, point: n.point || null });
  }
  const tubes = Object.fromEntries(TUBE_TYPES.map((t) => [t, Frame.tube(frame.types[t].od, frame.types[t].wall)]));
  const members = [];
  for (const m of frame.members) {
    const i = index.get(m.i), j = index.get(m.j);
    const length = Math.hypot(...nodes[i].xyz.map((v, k) => v - nodes[j].xyz[k]));
    if (!(length > 1e-3)) return { error: `Frame member ${m.id} has no length (nodes ${m.i} and ${m.j} are at the same point).` };
    const tube = tubes[m.type];
    members.push({ id: m.id, i, j, type: m.type, group: m.group, role: m.role || null, length, tube, weight: tube.A * length * frame.types[m.type].density });
  }
  return { nodes, members, index, weight: members.reduce((a, m) => a + m.weight, 0), types: frame.types };
}

// The sprung weight on the frame's nodes (lb each). veh: the store's vehicle; zwc: { front, rear } wheel center heights.
export function frameMasses(placed, veh, zwc) {
  const tubeAt = placed.nodes.map(() => 0);
  for (const m of placed.members) { tubeAt[m.i] += m.weight / 2; tubeAt[m.j] += m.weight / 2; }
  const cg = Frame.sprungCG({ W: veh.weight, fpct: veh.fpct, wb: veh.wb, cgh: veh.cgh }, { front: veh.wuF, rear: veh.wuR }, zwc, Sim.sprung);
  return { masses: Frame.nodeMasses(placed.nodes.map((n) => n.xyz), tubeAt, cg), cg };
}

// Three nodes that hold the frame against rigid motion and nothing more (3-2-1): the first node in x, y and z; the
// node farthest from it in the two directions across the line between them; the node farthest from that line in the
// direction square to the plane of the three. Under inertia relief they carry no load (their reactions are a check).
function threeTwoOne(xyz) {
  const sub = (a, b) => a.map((v, k) => v - b[k]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (v) => Math.hypot(...v);
  const A = 0;
  const B = xyz.reduce((best, p, k) => (len(sub(p, xyz[A])) > len(sub(xyz[best], xyz[A])) ? k : best), 0);
  const ab = sub(xyz[B], xyz[A]);
  const C = xyz.reduce((best, p, k) => (len(cross(ab, sub(p, xyz[A]))) > len(cross(ab, sub(xyz[best], xyz[A]))) ? k : best), 0);
  const along = (v) => [0, 1, 2].reduce((m, k) => (Math.abs(v[k]) > Math.abs(v[m]) ? k : m), 0);
  const fixB = [1, 1, 1, 0, 0, 0]; fixB[along(ab)] = 0;
  const fixC = [0, 0, 0, 0, 0, 0]; fixC[along(cross(ab, sub(xyz[C], xyz[A])))] = 1;
  return [{ node: A, fix: [1, 1, 1, 0, 0, 0] }, { node: B, fix: fixB }, { node: C, fix: fixC }];
}

// The pickup nodes, each with its corner: [{ index, axle, point, side }].
export const pickupNodes = (placed) => placed.nodes.flatMap((n, index) => (n.pickup ? [{ index, ...n.pickup }] : []));

const DIRS = ['x', 'y', 'z'];
const memberRequest = (placed) => placed.members.map((m) => {
  const t = placed.types[m.type];
  return { id: m.id, i: placed.nodes[m.i].id, j: placed.nodes[m.j].id, ...Frame.section(m.tube, { E: t.E, G: t.G }) };
});

// The unit cases: one per pickup and direction, a 1 lb force there with the inertia relief loads that balance it, on
// 3-2-1 supports. Any test's loads are then a sum of them (superposition). Ids: `<pickup node id>:<x|y|z>`.
export function unitRequest(placed, masses) {
  const xyz = placed.nodes.map((n) => n.xyz);
  const cases = [];
  for (const p of pickupNodes(placed)) for (let d = 0; d < 3; d++) {
    const F = [0, 0, 0]; F[d] = 1;
    const relief = Frame.inertiaRelief(xyz, masses, [{ node: p.index, F }]);
    const loads = relief.map((f, k) => ({ node: placed.nodes[k].id, F: k === p.index ? f.map((v, c) => v + F[c]) : f }));
    cases.push({ id: `${placed.nodes[p.index].id}:${DIRS[d]}`, loads });
  }
  return {
    nodes: placed.nodes.map((n) => ({ id: n.id, x: n.xyz[0], y: n.xyz[1], z: n.xyz[2] })),
    members: memberRequest(placed),
    supports: threeTwoOne(xyz).map((s) => ({ node: placed.nodes[s.node].id, fix: s.fix })),
    cases,
  };
}

// The twist test: the rear pickups (pivots and shock tops) held, the front ones pushed up on the left and down on the
// right, TWIST_LOAD lb a side shared among them. Returns the request and what reading it needs.
export const TWIST_LOAD = 500;
export function twistRequest(placed) {
  const picks = pickupNodes(placed).filter((p) => TWIST_POINTS.includes(p.point));
  const front = picks.filter((p) => p.axle === 'front'), rear = picks.filter((p) => p.axle === 'rear');
  const sideOf = (side) => front.filter((p) => p.side === side);
  const L = sideOf('left'), R = sideOf('right');
  if (!L.length || !R.length || !rear.length) return null;
  const id = (p) => placed.nodes[p.index].id;
  const loads = [...L.map((p) => ({ node: id(p), F: [0, 0, TWIST_LOAD / L.length] })), ...R.map((p) => ({ node: id(p), F: [0, 0, -TWIST_LOAD / R.length] }))];
  const yOf = (list) => list.reduce((a, p) => a + placed.nodes[p.index].xyz[1], 0) / list.length;
  return {
    request: {
      nodes: placed.nodes.map((n) => ({ id: n.id, x: n.xyz[0], y: n.xyz[1], z: n.xyz[2] })),
      members: memberRequest(placed),
      supports: rear.map((p) => ({ node: id(p), fix: [1, 1, 1, 0, 0, 0] })),
      cases: [{ id: 'twist', loads }],
    },
    left: L.map(id), right: R.map(id), span: yOf(L) - yOf(R), torque: TWIST_LOAD * (yOf(L) - yOf(R)),
  };
}

// Torsional stiffness (lb*ft/deg) from the twist case's result.
export function readTwist(twist, result) {
  const avg = (ids) => ids.reduce((a, id) => a + result.displacements[id][2], 0) / ids.length;
  return Frame.torsionalStiffness(twist.torque, avg(twist.left), avg(twist.right), twist.span);
}

// ---- results ----
// The unit cases' member forces as one table: for member m, its 12 local end forces per unit case, in the order of
// cols (`<axle>|<side>|<point>|<0-2>`). response: the solver's answer to unitRequest.
export function unitTable(placed, response) {
  const cols = new Map(), byId = new Map(response.cases.map((c) => [c.id, c]));
  const n = pickupNodes(placed).length * 3;
  const forces = placed.members.map(() => new Float64Array(12 * n));
  let col = 0;
  for (const p of pickupNodes(placed)) for (let d = 0; d < 3; d++) {
    const c = byId.get(`${placed.nodes[p.index].id}:${DIRS[d]}`);
    if (!c) throw new Error(`The frame solver didn't return the unit case for ${placed.nodes[p.index].id} ${DIRS[d]}.`);
    cols.set(`${p.axle}|${p.side}|${p.point}|${d}`, col);
    placed.members.forEach((m, k) => { const f = c.members[m.id]; for (let e = 0; e < 12; e++) forces[k][12 * col + e] = f[e]; });
    col++;
  }
  return { cols, n, forces, checks: response.cases.map((c) => c.checks) };
}

// One test's peak stress in every tube, by superposition: at each sample, every pickup load times its unit case.
// samples: [{ t, loads: [{ axle, side, point, F }] }] (lib/sims frameLoadSampler). Returns { members: [{ vonMises,
// t, axial, moment, torque, margin }] by member, worst: index of the least margin, samples } or { error }.
export function testStress(placed, table, samples) {
  const coef = new Float64Array(table.n), f = new Float64Array(12);
  const out = placed.members.map(() => ({ vonMises: 0, t: null, axial: 0, moment: 0, torque: 0, margin: Infinity }));
  let used = 0;
  for (const { t, loads } of samples) {
    if (!loads) continue;
    coef.fill(0);
    for (const l of loads) for (let d = 0; d < 3; d++) {
      const c = table.cols.get(`${l.axle}|${l.side}|${l.point}|${d}`);
      if (c === undefined) return { error: `The ${l.axle} ${l.side} ${l.point} carries load but isn't a node of the frame.` };
      coef[c] += l.F[d];
    }
    used++;
    placed.members.forEach((m, k) => {
      const U = table.forces[k];
      f.fill(0);
      for (let c = 0; c < table.n; c++) {
        const a = coef[c];
        if (a) for (let e = 0; e < 12; e++) f[e] += a * U[12 * c + e];
      }
      const s = Frame.stress(f, m.tube);
      if (s.vonMises > out[k].vonMises) Object.assign(out[k], { vonMises: s.vonMises, t, axial: s.axial, moment: s.moment, torque: s.torque });
    });
  }
  if (!used) return { error: 'None of the test\'s moments could be solved for link loads.' };
  out.forEach((o, k) => { o.margin = o.vonMises > 0 ? placed.types[placed.members[k].type].yield / o.vonMises : Infinity; });
  const worst = out.reduce((w, o, k) => (o.margin < out[w].margin ? k : w), 0);
  return { members: out, worst, samples: used };
}

// Every test together: per member its least margin and the test it comes from, and the least of all. results: test ->
// testStress result. { members: [{ margin, vonMises, test, t }], worst (member index or null), tests: [{ test,
// member, margin, vonMises, t } | { test, error }] }.
export function frameSummary(placed, results) {
  const members = placed.members.map(() => ({ margin: Infinity, vonMises: 0, test: null, t: null }));
  const tests = [];
  for (const [test, r] of Object.entries(results)) {
    if (r.error) { tests.push({ test, error: r.error }); continue; }
    const w = r.members[r.worst];
    tests.push({ test, member: r.worst, margin: w.margin, vonMises: w.vonMises, t: w.t });
    r.members.forEach((m, k) => { if (m.margin < members[k].margin) members[k] = { margin: m.margin, vonMises: m.vonMises, test, t: m.t }; });
  }
  const any = members.some((m) => m.test !== null);
  return { members, worst: any ? members.reduce((w, m, k) => (m.margin < members[w].margin ? k : w), 0) : null, tests };
}

// ---- files ----
// A frame as CSV, one row per tube type, node, pickup node and member, for a spreadsheet or a CAD export:
//   type,<primary|secondary>,<label>,<od>,<wall>,<E>,<G>,<yield>,<density>
//   node,<id>,<x>,<y>,<z>[,<named point>]     car coordinates, in; the rules' named point (AL, BR, …) if it is one
//   pickup,<id>,<front|rear>,<point>,<left|right>[,<named point>]
//   member,<id>,<node id>,<node id>,<primary|secondary>,<group>[,<role>]   role: the rules' member (RRH, RHO, …)
// Lines starting with # and blank lines are skipped.
const TYPE_COLS = ['od', 'wall', 'E', 'G', 'yield', 'density'];
const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function frameCSV(frame) {
  const rows = [
    ['# Baja SAE frame: tube types, nodes (car coordinates: x forward from the rear axle, y left, z up; in; then the rules\' named point, if any), pickup nodes (at a suspension hardpoint), members (then the rules\' member: RRH, RHO, FBM-up, FBM-low, LFS, SIM, LDB, FAB, ALC, BLC, CLC, DLC, FLC, RLC, UST, support, belt or frame). E, G, yield in psi; density in lb/in^3.'],
    ...TUBE_TYPES.map((t) => ['type', t, frame.types[t].label, ...TYPE_COLS.map((k) => frame.types[t][k])]),
    ...frame.nodes.map((n) => (n.pickup ? ['pickup', n.id, n.pickup.axle, n.pickup.point, n.pickup.side, ...(n.point ? [n.point] : [])] : ['node', n.id, n.x, n.y, n.z, ...(n.point ? [n.point] : [])])),
    ...frame.members.map((m) => ['member', m.id, m.i, m.j, m.type, m.group, ...(m.role ? [m.role] : [])]),
  ];
  return rows.map((r) => (r.length === 1 ? r[0] : r.map(csvCell).join(','))).join('\n') + '\n';
}

function splitCSV(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

// A frame from CSV (frameCSV's format). Throws with the line that doesn't read.
export function readFrameCSV(text) {
  const frame = { types: clone(TYPES_DEF), nodes: [], members: [] };
  text.split(/\r?\n/).forEach((raw, k) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const c = splitCSV(line), num = (v) => Number(v), at = `line ${k + 1}`;
    if (c[0] === 'type') {
      if (!TUBE_TYPES.includes(c[1])) throw new Error(`${at}: the tube type is primary or secondary.`);
      frame.types[c[1]] = { label: c[2] || TYPES_DEF[c[1]].label, ...Object.fromEntries(TYPE_COLS.map((key, i) => [key, num(c[3 + i])])) };
    } else if (c[0] === 'node') {
      const [x, y, z] = c.slice(2, 5).map(num);
      if (![x, y, z].every(Number.isFinite)) throw new Error(`${at}: a node needs x, y and z.`);
      frame.nodes.push({ id: c[1], x, y, z, ...(c[5] ? { point: c[5] } : {}) });
    } else if (c[0] === 'pickup') frame.nodes.push({ id: c[1], pickup: { axle: c[2], point: c[3], side: c[4] }, ...(c[5] ? { point: c[5] } : {}) });
    else if (c[0] === 'member') frame.members.push({ id: c[1], i: c[2], j: c[3], type: c[4], group: c[5] || '', ...(c[6] ? { role: c[6] } : {}) });
    else throw new Error(`${at}: a row starts with type, node, pickup or member.`);
  });
  for (const t of TUBE_TYPES) for (const key of TYPE_COLS) {
    const [lo, hi] = TYPE_LIMITS[key], v = frame.types[t][key];
    if (!(v >= lo && v <= hi)) throw new Error(`the ${t} tube's ${key} must be ${lo}–${hi}.`);
  }
  return readFrame(frame);
}

// A frame file's text (JSON: a frame, or { frame }; else CSV) as a frame. Throws with a readable message.
export function readFrameFile(text) {
  const t = text.trim();
  if (t.startsWith('{')) { const o = JSON.parse(t); return readFrame(o.frame && typeof o.frame === 'object' ? o.frame : o); }
  return readFrameCSV(t);
}
