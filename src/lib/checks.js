// Design-check rules (pass / warn / fail), shared by the checks row at the top of the page and the optimizer's
// before / after comparison. Each per-axle rule returns [value, state]; state is 'good' | 'warn' | 'crit'.
import { axleWidth } from './geometry.js';

export const RANK = { good: 0, warn: 1, crit: 2 };
export const worst = (...states) => states.filter(Boolean).reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'good');

export const WIDTH_MAX = 64; // in, Baja SAE overall width rule

export const checkWidth = (g, M) => { const W = axleWidth(g, M); return [W, W <= WIDTH_MAX ? 'good' : 'crit']; };
export const checkSag = (g, M) => {
  const s = (g.shock.ext - M.S.shockStatic) / g.shock.stroke * 100;
  return [s, s < 0 || s > 100 ? 'crit' : s < 18 || s > 45 ? 'warn' : 'good'];
};
export const checkLimit = (g, M) => {
  const linkage = M.sw.lim.bump.limited !== 'shock' || M.sw.lim.droop.limited !== 'shock';
  return [linkage ? 'linkage' : 'shock', linkage ? 'warn' : 'good'];
};
export const checkSteer = (g, M) => [M.toeRange, M.toeRange < 0.5 ? 'good' : M.toeRange < 1.5 ? 'warn' : 'crit'];
// Peak stroke used in the drop sim, % (null without a drop result)
export const checkDrop = (sims, ax) => {
  const d = sims && sims.drop && sims.drop[ax];
  return d ? [d.xMaxPct, d.overtravel > 0.005 ? 'crit' : d.xMaxPct > 90 ? 'warn' : 'good'] : [null, 'warn'];
};
// Whether this axle's inside wheel lifts in the steady turn (null without a cornering result)
export const checkLift = (sims, ax) => {
  const c = sims && sims.corner && sims.corner.rows.length ? sims.corner : null;
  if (!c) return [null, 'warn'];
  const lifts = c.lift[ax] !== null;
  return [lifts, lifts ? 'crit' : 'good'];
};

// All checks for one axle, as rows for a table: { id, label, value, state }. `value` is display-ready text.
export function axleChecks(ax, g, M, sims, fmt) {
  const pct = (v) => (v === null ? '–' : `${fmt(Math.min(v, 999), 0)}%`);
  const rows = [
    ['width', 'Width', checkWidth(g, M), (v) => `${fmt(v, 1)} in`],
    ['sag', 'Sag', checkSag(g, M), (v) => `${fmt(v, 0)}%`],
    ['limit', 'Travel limit', checkLimit(g, M), (v) => v],
    ['steer', 'Bump steer', checkSteer(g, M), (v) => `${fmt(v, 2)}°`],
    ['drop', 'Drop, stroke used', checkDrop(sims, ax), pct],
    ['lift', 'Cornering', checkLift(sims, ax), (v) => (v === null ? '–' : v ? 'Inside wheel lifts' : 'No wheel lift')],
  ];
  return rows.map(([id, label, [v, state], show]) => ({ id, label, value: show(v), state }));
}
