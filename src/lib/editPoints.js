// Which points the design drawing lets you grab, and how a selection maps to hardpoints.
// A selection is a point key ('lbj', 'wc', …) or an arm's pivot pair ('lca' or 'uca'), which the front view
// shows as one handle because the two pivots usually share Y and Z.
export const PAIRS = { lca: ['lcaF', 'lcaR'], uca: ['ucaF', 'ucaR'] };
export const FRONT_HANDLES = ['lca', 'uca', 'tri', 'shkU', 'lbj', 'ubj', 'tro', 'shkL', 'wc'];
export const SIDE_HANDLES = ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'tri', 'shkU', 'lbj', 'ubj', 'tro', 'shkL', 'wc'];
// a trailing arm's points, each its own handle in both views
export const TRAILING_HANDLES = ['pivot', 'link1I', 'link1O', 'link2I', 'link2O', 'shkU', 'shkL', 'wc'];
// the handles of a corner state's layout (s.arch) in a view
export const handlesFor = (s, side) => (s && s.arch === 'trailing-links' ? TRAILING_HANDLES : side ? SIDE_HANDLES : FRONT_HANDLES);

export const keysOf = (sel) => (sel ? PAIRS[sel] || [sel] : []);
export const overlaps = (a, b) => { const kb = keysOf(b); return keysOf(a).some((k) => kb.includes(k)); };

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
// Point of a corner state (or of a design's pts, with the wheel center from g.wc) for a key or pair.
export function pointIn(src, key) {
  if (PAIRS[key]) return mid(src[PAIRS[key][0]], src[PAIRS[key][1]]);
  return src[key];
}
export const designPoint = (g, key) => pointIn({ ...g.pts, wc: g.wc }, key);

// Hardpoint updates for moving a selection by d = [dx, dy, dz] from the design `g0` (the design when the drag
// started). The wheel center's height is set by the tire, so it only moves in X and Y.
export function movedBy(g0, sel, d, snap = 0) {
  const r = (v) => (snap ? Math.round(v / snap) * snap : v);
  const dd = d.map(r), out = {};
  keysOf(sel).forEach((k) => {
    const p = k === 'wc' ? g0.wc : g0.pts[k];
    out[k] = [p[0] + dd[0], p[1] + dd[1], k === 'wc' ? p[2] : p[2] + dd[2]];
  });
  return out;
}
