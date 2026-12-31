// The chassis frame: its tubes and nodes, the default frame, and everything between the car and the frame solver
// (frame/, OpenSees): where the nodes are (pickup nodes follow the suspension's hardpoints), how much each weighs, the
// solver requests (unit loads at the pickups held by inertia relief, and a twist test), and the results read back:
// every test's peak stress in every tube, by superposition of the unit cases over every sample of the test.
//
// Car coordinates: x forward from the rear axle (front axle at x = wheelbase), y left, z up from the ground; inches,
// pounds, psi. Equations: src/engine/frame.js. A frame: {
//   types:   { primary, secondary }: { label, od, wall, E, G, yield, density }   in, psi, lb/in^3
//   nodes:   [{ id, x, y, z }] or [{ id, pickup: { axle, point, side }, on? }]   a pickup takes the design's hardpoint;
//            with `on` (a node id) it is on a rigid bracket to that node, which it loads with its force and the moment
//            of the offset: no tube, a bracket to design later
//   members: [{ id, i, j, type, group }]                                         type: primary | secondary
// }
import Frame from '../engine/frame.js';
import Sim from '../engine/simcore.js';
import { AXES, DEFAULTS, VEH_DEF } from './constants.js';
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

// The frame-mounted points of each suspension layout: the loads come in there when the frame has a node at the point.
// A point the frame leaves out (the default frame's tie rod and toe link inner ends) is free in space: its load isn't
// applied to the frame (testStress lists it).
export const PICKUPS = {
  aarm: ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'shkU', 'tri'],
  'trailing-links': ['pivot', 'link1I', 'link2I', 'shkU'],
};
// the default frame's pickups: the arm pivots and shock tops
const DEFAULT_PICKUPS = ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'shkU'];
// the twist test's loaded and held points (the arm pivots and shock tops)
const TWIST_POINTS = ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'shkU', 'pivot', 'link1I', 'link2I'];

// ---- the default frame ----
// A simple Baja SAE roll cage (2026 rules, lib/frameRules) around the default car, braced behind the rear roll hoop and
// ahead of it, sized for the rules' range of drivers in the default seat (B.3.3: the 95th percentile man's helmet 6 in
// under the roof). A starting point, not the team's frame. Left side here; the right is its mirror. Car coordinates, in.
//   RRH: from A (x 13.3, just behind the seat back's foot) up and back at 18 deg (parallel to the seat back), 30 in wide,
//        to B at 56.2 in (44.4 in over the seat bottom), all in one plane with its cross members, diagonal and shoulder
//        belt bar (B.3.2.6); S where the SIM meets it (25.5 in up, so the bent member S to B stays under 33 in), the
//        belt bar at 35 in
//   RHO: B to C (x 38, 19 in ahead of the seat's template point, so the FBM up to D stays under 40 in); FBM up: C to
//        D (D: below)
//   front box: the front arms' rear pivots are on the front bulkhead's vertical, FBM-low, one straight tube from F (the
//        lower rear pivot) through the upper rear pivot up to D; their front pivots on the box's front vertical, one
//        straight tube from the lower front pivot through the upper one to the box's top corner. Rails join the two at
//        the bottom, the upper pivots and the top; the shock top sits on two short tubes off the top rail's ends
//   LFS: A to F and SIM: S to D would run over 40 in between named points, so each side is front braced too (B.3.2.13.1):
//        a tube from C down to P, the SIM's middle, and one from P down to Q, the LFS's
//   rear bracing: the triangle B, S, R behind the RRH. The rear arms' front pivots are on the RRH's side legs, between
//        A and S (on the firewall); their rear pivots on the rear vertical, one straight tube from the lower rear pivot
//        through the upper one up to R; the engine bay's rails run back from the front pivots to it, tying R to A
//   the tie rod and toe link inner ends aren't on the frame
// D, the box's top corner and R are on the lines through the default car's pivots, so those tubes are straight on it.
const pivot = (axle, point) => { const p = DEFAULTS[axle].pts[point]; return [p[0] + (axle === 'front' ? VEH_DEF.wb : 0), p[1], p[2]]; };
const onLine = (a, b, z) => { const t = (z - a[2]) / (b[2] - a[2]); return a.map((v, k) => +(v + t * (b[k] - v)).toFixed(3)); };
const atX = (a, b, x) => { const t = (x - a[0]) / (b[0] - a[0]); return a.map((v, k) => +(v + t * (b[k] - v)).toFixed(3)); };
const D_ = onLine(pivot('front', 'lcaR'), pivot('front', 'ucaR'), 23.5);
const BOX_TOP = onLine(pivot('front', 'lcaF'), pivot('front', 'ucaF'), 23.5);   // the front vertical runs through both front pivots
const R_ = onLine(pivot('rear', 'lcaR'), pivot('rear', 'ucaR'), 25), S_ = [8.1, 15, 25.5], C_ = [38, 12, 57.2], SIM_MID = [34.7, 16, 23.3];
const A_ = [13.3, 15, 9.5], LFS_MID = [35.15, 10.75, 10.25];
// a point of the RRH's plane (through A and S; the same all the way across) at height z, y from the centerline
const onHoop = (y, z) => [onLine(A_, S_, z)[0], y, z];
// the point of segment a-b nearest p
const nearest = (a, b, p) => { const d = b.map((v, k) => v - a[k]), t = d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / d.reduce((s, v) => s + v * v, 0); return a.map((v, k) => +(v + t * d[k]).toFixed(3)); };
const FREE = {
  AL: A_, SL: S_, beltL: onHoop(16.5, 35), BL: onHoop(12, 56.2),   // rear roll hoop
  CL: C_,                                                                      // named points
  DL: D_,
  RL: R_,
  lfsMidL: LFS_MID, seatL: atX(A_, LFS_MID, 19.5), fabShkL: nearest(S_, R_, pivot('rear', 'shkU')), simMidL: SIM_MID, // on the LFS and the SIM
  boxTopL: BOX_TOP,                                                                      // front box, leaning forward
  boxShkL: atX(D_, BOX_TOP, pivot('front', 'shkU')[0]),                                  // on the top rail, by the shock top
};
// named points (the rules' A, B, C, D, F, S, R, P, Q): the free nodes that are (left side), and the pickups that are
const NAMED = { AL: 'A', BL: 'B', CL: 'C', DL: 'D', SL: 'S', RL: 'R', simMidL: 'P', lfsMidL: 'Q' };
const NAMED_PICKUPS = { 'F.lcaR': 'F' };
// the shock tops, on rigid brackets to the nearest node (no tube: brackets to design later)
const BRACKETED = { 'F.shkU': 'boxShkL' };
// [i, j, role, label]: role is the rules' member (ROLE_INFO) or 'frame' for the rest; F. / R. are the front / rear
// suspension pickups. Type follows the role (primary or secondary).
const SIDE_MEMBERS = [
  ['AL', 'R.lcaF', 'RRH'], ['R.lcaF', 'R.ucaF', 'RRH'], ['R.ucaF', 'SL', 'RRH'], ['SL', 'beltL', 'RRH'], ['beltL', 'BL', 'RRH'],
  ['BL', 'CL', 'RHO'], ['CL', 'DL', 'FBM-up'], ['DL', 'F.ucaR', 'FBM-low'], ['F.ucaR', 'F.lcaR', 'FBM-low'],
  ['AL', 'seatL', 'LFS'], ['seatL', 'lfsMidL', 'LFS'], ['lfsMidL', 'F.lcaR', 'LFS'],
  ['SL', 'simMidL', 'SIM'], ['simMidL', 'DL', 'SIM'],
  ['simMidL', 'CL', 'FAB', 'Front bracing'], ['lfsMidL', 'simMidL', 'FAB', 'Front bracing'],
  ['BL', 'RL', 'FAB'], ['SL', 'fabShkL', 'FAB', '', 'primary'], ['fabShkL', 'RL', 'FAB', '', 'primary'],   // primary: the shock top's post is on it
  ['R.shkU', 'fabShkL', 'frame', 'Shock post', 'primary'],
  // front box, ahead of the bulkhead: the lower front pivot is its bottom front corner, and its front vertical leans
  // forward through the upper front pivot. The shock top is on a bracket (a short tube to the nearest node, to be
  // designed later), with a post from there down to the upper rear pivot
  ['F.lcaR', 'F.lcaF', 'frame', 'Front box'], ['F.lcaF', 'F.ucaF', 'frame', 'Front box'], ['F.ucaF', 'boxTopL', 'frame', 'Front box'],
  ['DL', 'boxShkL', 'frame', 'Front box'], ['boxShkL', 'boxTopL', 'frame', 'Front box'],
  // rear box: the front pivots are on the RRH (above); rails from them back to the rear vertical, which runs up through
  // the upper rear pivot to R (B.3.2.13.2: R tied to A); a tube from the upper front pivot to the shock top
  ['R.lcaF', 'R.lcaR', 'frame', 'Engine bay'],
  ['R.lcaR', 'R.ucaR', 'frame', 'Rear vertical'], ['R.ucaR', 'RL', 'frame', 'Rear vertical'],
  ['R.ucaF', 'R.ucaR', 'frame', 'Engine bay'], ['R.ucaF', 'R.shkU', 'frame', 'Engine bay'],
];
// [node, role, label]: a tube joining a left node to its right twin
const CROSS = [
  ['AL', 'ALC'], ['BL', 'BLC'], ['CL', 'CLC'], ['DL', 'DLC'], ['F.lcaR', 'FLC'], ['RL', 'RLC'],
  ['beltL', 'belt', 'Shoulder belt bar'], ['seatL', 'UST', 'Under seat tube'], ['lfsMidL', 'frame', 'Floor'],
  ['F.lcaF', 'frame', 'Front box'], ['boxTopL', 'frame', 'Front box'], ['R.lcaR', 'frame', 'Engine bay'],
];
// [left node, right node, role, label]: diagonals across the frame
const DIAGONALS = [['AL', 'BL', 'LDB'], ['AL', 'lfsMidL', 'frame', 'Floor diagonal']];

// The rules' members (lib/frameRules), each with its tube type and the name shown.
export const ROLE_INFO = {
  RRH: ['primary', 'Rear roll hoop'], RHO: ['primary', 'Roll hoop overhead'], 'FBM-up': ['primary', 'Front bracing, upper'],
  'FBM-low': ['primary', 'Front bracing, lower'], LFS: ['primary', 'Lower frame side'], ALC: ['primary', 'Aft lateral cross member'],
  BLC: ['primary', 'Overhead lateral cross member'], CLC: ['primary', 'Upper lateral cross member'], DLC: ['primary', 'SIM lateral cross member'],
  FLC: ['primary', 'Front lateral cross member'], ELC: ['primary', 'Nose lower cross member'], GLC: ['primary', 'Nose upper cross member'], LDB: ['secondary', 'Lateral diagonal bracing'], SIM: ['secondary', 'Side impact member'],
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
    for (const ax of AXES) for (const point of DEFAULT_PICKUPS) {
      const key = `${ax === 'front' ? 'F' : 'R'}.${point}`, named = NAMED_PICKUPS[key];
      const on = BRACKETED[key];
      nodes.push({ id: sideId(key, side), pickup: { axle: ax, point, side }, ...(named ? { point: named + s } : {}), ...(on ? { on: sideId(on, side) } : {}) });
    }
    for (const [name, [x, y, z]] of Object.entries(FREE)) {
      const id = sideId(name, side);
      nodes.push({ id, x, y: side === 'left' ? y : -y, z, ...(NAMED[name] ? { point: NAMED[name] + s } : {}) });
    }
  }
  const members = [];
  const add = (i, j, role, label, type) => members.push({ id: `m${members.length + 1}`, i, j, type: type || ROLE_INFO[role][0], group: label || ROLE_INFO[role][1], role });
  for (const side of SIDES) for (const [a, b, role, label, type] of SIDE_MEMBERS) add(sideId(a, side), sideId(b, side), role, label, type);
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
      nodes.push({ id: n.id, pickup: { axle, point, side }, ...(typeof n.point === 'string' && /^[A-Z][LR]$/.test(n.point) ? { point: n.point } : {}), ...(idOk(n.on) ? { on: n.on } : {}) });
    } else {
      if (![n.x, n.y, n.z].every(finite)) throw new Error(`frame node ${n.id} needs x, y and z.`);
      nodes.push({ id: n.id, x: n.x, y: n.y, z: n.z, ...(typeof n.point === 'string' && /^[A-Z][LR]$/.test(n.point) ? { point: n.point } : {}) });
    }
  }
  for (const n of nodes) if (n.on !== undefined && (!ids.has(n.on) || nodes.find((x) => x.id === n.on).on !== undefined || n.on === n.id)) throw new Error(`frame node ${n.id} is on a bracket to ${n.on}, which isn't a node of the frame's tubes.`);
  const mids = new Set(), members = [];
  for (const m of o.members) {
    if (!m || !idOk(m.id)) throw new Error('every frame member needs an id.');
    if (mids.has(m.id)) throw new Error(`frame member ${m.id} is listed twice.`);
    mids.add(m.id);
    if (!ids.has(m.i) || !ids.has(m.j)) throw new Error(`frame member ${m.id} joins a node that isn't in the frame.`);
    if (nodes.some((n) => n.on !== undefined && (n.id === m.i || n.id === m.j))) throw new Error(`frame member ${m.id} joins a pickup that is on a bracket.`);
    members.push({ id: m.id, i: m.i, j: m.j, type: TUBE_TYPES.includes(m.type) ? m.type : 'secondary', group: typeof m.group === 'string' ? m.group.slice(0, 60) : '', ...(ROLES.includes(m.role) ? { role: m.role } : {}) });
  }
  if (!members.length) throw new Error('the frame has no members.');
  return { types, nodes, members };
}

// ---- editing the frame's layout ----
// Splitting a tube at a node, adding or removing a tube, adding or moving a free node: the Settings Frame tab and
// agents' changes (lib/evaluate OPS) both edit through these. Each returns a new frame (read back by readFrame) or throws
// a readable message. both: the same edit on the other side as well, where the frame has a twin (a pickup's twin is
// the same point on the other side; a free node's is the one at (x, −y, z)); a node on the centerline is its own twin.
const MIRROR_TOL = 1e-3;
export function mirrorNode(frame, id) {
  const n = frame.nodes.find((x) => x.id === id);
  if (!n) return null;
  if (n.pickup) return frame.nodes.find((x) => x.pickup && x.pickup.axle === n.pickup.axle && x.pickup.point === n.pickup.point && x.pickup.side !== n.pickup.side)?.id ?? null;
  if (Math.abs(n.y) < MIRROR_TOL) return n.id;
  return frame.nodes.find((x) => !x.pickup && Math.abs(x.x - n.x) < MIRROR_TOL && Math.abs(x.y + n.y) < MIRROR_TOL && Math.abs(x.z - n.z) < MIRROR_TOL)?.id ?? null;
}
const tubeBetween = (frame, a, b) => frame.members.find((m) => (m.i === a && m.j === b) || (m.i === b && m.j === a));
export function mirrorTube(frame, id) {
  const m = frame.members.find((x) => x.id === id);
  if (!m) return null;
  const a = mirrorNode(frame, m.i), b = mirrorNode(frame, m.j);
  return a !== null && b !== null ? tubeBetween(frame, a, b)?.id ?? null : null;
}
// a fresh id: the prefix and one more than the highest number already used with it
const freshId = (list, prefix, taken = []) => {
  const re = new RegExp(`^${prefix}(\\d+)`), n = [...list.map((x) => x.id), ...taken].reduce((k, id) => Math.max(k, Number(re.exec(String(id))?.[1] ?? 0)), 0);
  return `${prefix}${n + 1}`;
};
const findTube = (frame, id) => { const m = frame.members.find((x) => x.id === id); if (!m) throw new Error(`the frame has no tube ${id}.`); return m; };
const findNode = (frame, id) => { const n = frame.nodes.find((x) => x.id === id); if (!n) throw new Error(`the frame has no node ${id}.`); return n; };
// the edit on one side, then (both) on its twin; `twin(frame)` gives the twin's arguments or null when there is none
function bothSides(frame, both, one, twin, what) {
  const next = clone(frame);
  const other = both ? twin(next) : null;
  if (both && other === null) throw new Error(`${what} has no twin on the other side: turn off both sides to edit one side only.`);
  one(next, null);
  if (other !== false && other !== null) one(next, other);
  return readFrame(next);
}

// The tube split in two at a node (a tube from each end to it, both of its size, group and rules member). The node
// should lie on the tube: a node off its line makes a bend.
export function splitTube(frame, member, node, { both = true } = {}) {
  const at = (f, m, n) => {
    const t = findTube(f, m), x = findNode(f, n);
    if (t.i === n || t.j === n) throw new Error(`node ${n} is already an end of tube ${m}.`);
    if (x.on !== undefined) throw new Error(`node ${n} is on a bracket, so no tube can end at it.`);
    const k = f.members.indexOf(t), id = freshId(f.members, 'm');
    f.members.splice(k, 1, { ...t, j: n }, { ...t, id, i: n });
  };
  return bothSides(frame, both, (f, o) => (o ? at(f, o[0], o[1]) : at(f, member, node)), (f) => {
    findTube(f, member); findNode(f, node);
    const m = mirrorTube(f, member), n = mirrorNode(f, node);
    if (m === null || n === null) return null;
    if (m === member) { if (n !== node) throw new Error(`tube ${member} crosses the car: split it at a node on the centerline, or turn off both sides.`); return false; }
    return [m, n];
  }, `Tube ${member} or node ${node}`);
}

// A new tube between two nodes. type: primary | secondary (default secondary); group: what it is called.
export function addTube(frame, i, j, { type = 'secondary', group = 'Frame', both = true } = {}) {
  if (!TUBE_TYPES.includes(type)) throw new Error('a tube\'s type is primary or secondary.');
  const add = (f, a, b) => {
    if (a === b) throw new Error('a tube needs two different nodes.');
    for (const id of [a, b]) if (findNode(f, id).on !== undefined) throw new Error(`node ${id} is on a bracket, so no tube can end at it.`);
    if (tubeBetween(f, a, b)) throw new Error(`nodes ${a} and ${b} are already joined by a tube.`);
    f.members.push({ id: freshId(f.members, 'm'), i: a, j: b, type, group: String(group || 'Frame').slice(0, 60) });
  };
  return bothSides(frame, both, (f, o) => (o ? add(f, o[0], o[1]) : add(f, i, j)), (f) => {
    findNode(f, i); findNode(f, j);
    const a = mirrorNode(f, i), b = mirrorNode(f, j);
    if (a === null || b === null) return null;
    return (a === i && b === j) || (a === j && b === i) ? false : [a, b];
  }, `Node ${i} or ${j}`);
}

// A tube taken out, and with it any free node it leaves joined to nothing (a pickup stays, its loads then off the frame).
export function removeTube(frame, member, { both = true } = {}) {
  const drop = (f, m) => {
    const t = findTube(f, m);
    f.members.splice(f.members.indexOf(t), 1);
    for (const id of [t.i, t.j]) {
      const n = f.nodes.find((x) => x.id === id);
      if (n && !n.pickup && !f.members.some((x) => x.i === id || x.j === id) && !f.nodes.some((x) => x.on === id)) f.nodes.splice(f.nodes.indexOf(n), 1);
    }
  };
  if (frame.members.length <= (both ? 2 : 1)) throw new Error('a frame needs at least one tube.');
  return bothSides(frame, both, (f, o) => drop(f, o ?? member), (f) => { findTube(f, member); const m = mirrorTube(f, member); return m === null ? null : m === member ? false : m; }, `Tube ${member}`);
}

// A free node put at [x, y, z] (in, car coordinates): a new one (its id given or n1, n2, …, with an L / R pair for
// both sides off the centerline), or one already in the frame moved there (its twin to the mirror point).
export function placeNode(frame, at, { id, both = true } = {}) {
  if (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite)) throw new Error('a node\'s position is [x, y, z] in inches.');
  if (id !== undefined && !idOk(id)) throw new Error('a node id is a name or a number.');
  const old = id !== undefined ? frame.nodes.find((x) => x.id === id) : null;
  if (old && old.pickup) throw new Error(`node ${id} follows a suspension hardpoint: move the hardpoint instead.`);
  const twin = old && both ? mirrorNode(frame, id) : null;
  if (old && both && twin === null) throw new Error(`node ${id} has no twin on the other side: turn off both sides to move it alone.`);
  const next = clone(frame), mirror = [at[0], -at[1], at[2]], pair = both && Math.abs(at[1]) >= MIRROR_TOL;
  const put = (nid, p) => {
    const n = next.nodes.find((x) => x.id === nid);
    if (n) Object.assign(n, { x: p[0], y: p[1], z: p[2] }); else next.nodes.push({ id: nid, x: p[0], y: p[1], z: p[2] });
  };
  if (old) { put(id, at); if (pair && twin !== id) put(twin, mirror); return readFrame(next); }
  if (!pair) { put(id ?? freshId(frame.nodes, 'n'), at); return readFrame(next); }
  const base = id ?? freshId(frame.nodes, 'n'), side = at[1] > 0 ? 'L' : 'R';
  const name = String(base).replace(/[LR]$/, ''), mine = id ?? `${name}${side}`, theirs = `${name}${side === 'L' ? 'R' : 'L'}`;
  if (frame.nodes.some((x) => x.id === mine || x.id === theirs)) throw new Error(`node ${frame.nodes.some((x) => x.id === mine) ? mine : theirs} is already in the frame.`);
  put(mine, at); put(theirs, mirror);
  return readFrame(next);
}

// ---- the frame on a car ----
// Pickup point of an axle design in car coordinates (front: shifted by the wheelbase; right: mirrored).
const pickupAt = (geo, wb, { axle, point, side }) => {
  const p = geo[axle]?.pts?.[point];
  if (!p) return null;
  return [p[0] + (axle === 'front' ? wb : 0), side === 'right' ? -p[1] : p[1], p[2]];
};

// The frame with every node placed: { nodes: [{ id, xyz, pickup }], brackets: [{ id, xyz, pickup, on (node index) }], members: [{ id, i, j (indices), type, group,
// length, tube, weight }], index (id -> node), weight, error }. A pickup the design doesn't have (another suspension
// layout) is an error, so is a tube of no length.
export function placeFrame(frame, geo, wb) {
  const index = new Map(), nodes = [], brackets = [];
  for (const n of frame.nodes) {
    const xyz = n.pickup ? pickupAt(geo, wb, n.pickup) : [n.x, n.y, n.z];
    if (!xyz) return { error: `Frame node ${n.id} is the ${n.pickup.axle} ${n.pickup.point}, which the ${n.pickup.axle} suspension doesn't have.` };
    if (n.on !== undefined) { brackets.push({ id: n.id, xyz, pickup: n.pickup, on: n.on }); continue; }
    index.set(n.id, nodes.length);
    nodes.push({ id: n.id, xyz, pickup: n.pickup || null, point: n.point || null });
  }
  for (const b of brackets) b.on = index.get(b.on);
  const tubes = Object.fromEntries(TUBE_TYPES.map((t) => [t, Frame.tube(frame.types[t].od, frame.types[t].wall)]));
  const members = [];
  for (const m of frame.members) {
    const i = index.get(m.i), j = index.get(m.j);
    const length = Math.hypot(...nodes[i].xyz.map((v, k) => v - nodes[j].xyz[k]));
    if (!(length > 1e-3)) return { error: `Frame member ${m.id} has no length (nodes ${m.i} and ${m.j} are at the same point).` };
    const tube = tubes[m.type];
    members.push({ id: m.id, i, j, type: m.type, group: m.group, role: m.role || null, length, tube, weight: tube.A * length * frame.types[m.type].density });
  }
  return { nodes, members, brackets, index, weight: members.reduce((a, m) => a + m.weight, 0), types: frame.types };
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

// The pickups, each with its corner: [{ id, index (the node it loads), xyz (where its load acts), axle, point, side }].
export const pickupNodes = (placed) => [
  ...placed.nodes.flatMap((n, index) => (n.pickup ? [{ id: n.id, index, xyz: n.xyz, ...n.pickup }] : [])),
  ...(placed.brackets || []).map((b) => ({ id: b.id, index: b.on, xyz: b.xyz, ...b.pickup })),
];
// A pickup's force F as a load at its node: the force, and on a bracket the moment of its offset.
const loadAt = (placed, p, F) => {
  const r = p.xyz.map((v, k) => v - placed.nodes[p.index].xyz[k]);
  return { node: p.index, F, M: [r[1] * F[2] - r[2] * F[1], r[2] * F[0] - r[0] * F[2], r[0] * F[1] - r[1] * F[0]] };
};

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
    const at = loadAt(placed, p, F);
    const relief = Frame.inertiaRelief(xyz, masses, [at]);
    const loads = relief.map((f, k) => ({ node: placed.nodes[k].id, F: k === p.index ? f.map((v, c) => v + F[c]) : f, ...(k === p.index ? { M: at.M } : {}) }));
    cases.push({ id: `${p.id}:${DIRS[d]}`, loads });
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
  const asLoad = (p, Fz) => { const l = loadAt(placed, p, [0, 0, Fz]); return { node: id(p), F: l.F, M: l.M }; };
  const loads = [...L.map((p) => asLoad(p, TWIST_LOAD / L.length)), ...R.map((p) => asLoad(p, -TWIST_LOAD / R.length))];
  const yOf = (list) => list.reduce((a, p) => a + p.xyz[1], 0) / list.length;
  return {
    request: {
      nodes: placed.nodes.map((n) => ({ id: n.id, x: n.xyz[0], y: n.xyz[1], z: n.xyz[2] })),
      members: memberRequest(placed),
      supports: [...new Set(rear.map(id))].map((node) => ({ node, fix: [1, 1, 1, 0, 0, 0] })),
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
    const c = byId.get(`${p.id}:${DIRS[d]}`);
    if (!c) throw new Error(`The frame solver didn't return the unit case for ${p.id} ${DIRS[d]}.`);
    cols.set(`${p.axle}|${p.side}|${p.point}|${d}`, col);
    placed.members.forEach((m, k) => { const f = c.members[m.id]; for (let e = 0; e < 12; e++) forces[k][12 * col + e] = f[e]; });
    col++;
  }
  return { cols, n, forces, checks: response.cases.map((c) => c.checks) };
}

// One test's peak stress in every tube, by superposition: at each sample, every pickup load times its unit case.
// Stations along each tube where its stress is worked out: STATIONS + 1 of them, end i to end j (engine stressAlong).
export const STATIONS = 8;

// samples: [{ t, loads: [{ axle, side, point, F }] }] (lib/sims frameLoadSampler). A load at a point that isn't a
// node of the frame (free in space, as the default frame's tie rod ends) isn't applied. Returns { members: [{ vonMises,
// t, axial, moment, torque, margin, along: the peak stress at each station }] by member, worst: index of the least margin, samples, free: the loaded points
// left off the frame, as 'axle|point' } or { error }.
export function testStress(placed, table, samples) {
  const coef = new Float64Array(table.n), f = new Float64Array(12);
  const out = placed.members.map(() => ({ vonMises: 0, t: null, axial: 0, moment: 0, torque: 0, margin: Infinity, along: new Float64Array(STATIONS + 1) }));
  const free = new Set();
  let used = 0;
  for (const { t, loads } of samples) {
    if (!loads) continue;
    coef.fill(0);
    for (const l of loads) for (let d = 0; d < 3; d++) {
      const c = table.cols.get(`${l.axle}|${l.side}|${l.point}|${d}`);
      if (c === undefined) { free.add(`${l.axle}|${l.point}`); continue; }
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
      const s = Frame.stress(f, m.tube), along = Frame.stressAlong(f, m.tube, STATIONS), o = out[k].along;
      for (let i = 0; i <= STATIONS; i++) if (along[i] > o[i]) o[i] = along[i];
      if (s.vonMises > out[k].vonMises) Object.assign(out[k], { vonMises: s.vonMises, t, axial: s.axial, moment: s.moment, torque: s.torque });
    });
  }
  if (!used) return { error: 'None of the test\'s moments could be solved for link loads.' };
  out.forEach((o, k) => { o.margin = o.vonMises > 0 ? placed.types[placed.members[k].type].yield / o.vonMises : Infinity; });
  const worst = out.reduce((w, o, k) => (o.margin < out[w].margin ? k : w), 0);
  return { members: out, worst, samples: used, free: [...free].sort() };
}

// Every test together: per member its least margin and the test it comes from, and the least of all. results: test ->
// testStress result. { members: [{ margin, vonMises, test, t, along: each station's peak stress over every test }], worst (member index or null), tests: [{ test,
// member, margin, vonMises, t } | { test, error }], free: the loaded points left off the frame in any test }.
export function frameSummary(placed, results) {
  const members = placed.members.map(() => ({ margin: Infinity, vonMises: 0, test: null, t: null })), along = placed.members.map(() => new Float64Array(STATIONS + 1));
  const tests = [], free = new Set();
  for (const [test, r] of Object.entries(results)) {
    if (r.error) { tests.push({ test, error: r.error }); continue; }
    for (const p of r.free || []) free.add(p);
    const w = r.members[r.worst];
    tests.push({ test, member: r.worst, margin: w.margin, vonMises: w.vonMises, t: w.t });
    r.members.forEach((m, k) => {
      if (m.margin < members[k].margin) members[k] = { margin: m.margin, vonMises: m.vonMises, test, t: m.t };
      for (let i = 0; i <= STATIONS; i++) if (m.along[i] > along[k][i]) along[k][i] = m.along[i];
    });
  }
  members.forEach((m, k) => { m.along = along[k]; });
  const any = members.some((m) => m.test !== null);
  return { members, worst: any ? members.reduce((w, m, k) => (m.margin < members[w].margin ? k : w), 0) : null, tests, free: [...free].sort() };
}

// Each tube's margin at each station (yield over the station's peak stress), from a testStress or frameSummary member
// list; null where a tube has no result.
export const marginsAlong = (placed, members) => members.map((m, k) => {
  if (!m.along || m.test === null) return null;   // frameSummary: no test reached it
  const y = placed.types[placed.members[k].type].yield;
  return Array.from(m.along, (s) => (s > 0 ? y / s : Infinity));
});

// ---- files ----
// A frame as CSV, one row per tube type, node, pickup node and member, for a spreadsheet or a CAD export:
//   type,<primary|secondary>,<label>,<od>,<wall>,<E>,<G>,<yield>,<density>
//   node,<id>,<x>,<y>,<z>[,<named point>]     car coordinates, in; the rules' named point (AL, BR, …) if it is one
//   pickup,<id>,<front|rear>,<point>,<left|right>[,<named point>][,<node id>]   the node: on a rigid bracket to it
//   member,<id>,<node id>,<node id>,<primary|secondary>,<group>[,<role>]   role: the rules' member (RRH, RHO, …)
// Lines starting with # and blank lines are skipped.
const TYPE_COLS = ['od', 'wall', 'E', 'G', 'yield', 'density'];
const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function frameCSV(frame) {
  const rows = [
    ['# Baja SAE frame: tube types, nodes (car coordinates: x forward from the rear axle, y left, z up; in; then the rules\' named point, if any), pickup nodes (at a suspension hardpoint), members (then the rules\' member: RRH, RHO, FBM-up, FBM-low, LFS, SIM, LDB, FAB, ALC, BLC, CLC, DLC, ELC, FLC, GLC, RLC, UST, support, belt or frame). E, G, yield in psi; density in lb/in^3.'],
    ...TUBE_TYPES.map((t) => ['type', t, frame.types[t].label, ...TYPE_COLS.map((k) => frame.types[t][k])]),
    ...frame.nodes.map((n) => (n.pickup ? ['pickup', n.id, n.pickup.axle, n.pickup.point, n.pickup.side, ...(n.point || n.on !== undefined ? [n.point || ''] : []), ...(n.on !== undefined ? [n.on] : [])] : ['node', n.id, n.x, n.y, n.z, ...(n.point ? [n.point] : [])])),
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
    } else if (c[0] === 'pickup') frame.nodes.push({ id: c[1], pickup: { axle: c[2], point: c[3], side: c[4] }, ...(c[5] ? { point: c[5] } : {}), ...(c[6] ? { on: c[6] } : {}) });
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
