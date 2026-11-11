// The Optimize tab's words: labels, the hints behind each card's "i", and how a target's value and rule read.
import { fmt } from '../../../lib/format.js';

export const STATE_LABEL = { good: 'pass', warn: 'check', crit: 'fail' };
export const KIND_OPTIONS = { goal: 'Goal', min: 'At least', max: 'At most', minimize: 'Minimize' };
export const PRI_OPTIONS = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
export const NEEDS = { bj: 'ball joints', sv: 'the arm pivot axes to tilt', track: 'the track' };
export const HINT = {
  vars: (ax) => `Each range is how far that point may move either way from where it is now. Sag always holds: the shock's upper eye height refits. Bump steer is fixed last by moving the inner ${ax === 'front' ? 'tie rod' : 'toe link'} end. Runs with the wheels straight ahead. Tilting the arms changes ${ax === 'front' ? 'anti-dive' : 'anti-squat'} and moving ball joints changes scrub, kingpin inclination and caster; add those as targets, or they change freely.`,
  limits: 'Limits come first: a layout that breaks one is never chosen over one that doesn\'t. If none of the layouts tried holds them all, the closest is shown with the limits it breaks. Tolerance is how far past a limit still counts as held.',
  targets: 'Goal aims for the value; at least and at most only count when the value is past the limit; minimize pushes it toward zero, and its tolerance is the value that counts as good enough. Tolerance is how far off still counts as met, and sets how hard a miss is pushed. Priority weighs targets against each other: high counts 4× medium, medium 4× low. Anti-dive assumes outboard front brakes sharing the braking in proportion to the front load at the braking g in Sims; anti-squat assumes inboard rear drive.',
  result: 'Point moves are in inches, result minus current design; the shock\'s upper eye moves to hold sag. Drop, cornering and the roll axis use the result on this axle and the other axle as it is.',
  axis: 'Sets the roll center height goal on both axles from the roll axis you want: its slope (+ = front higher) and the roll moment arm, the CG\'s height above the axis. Then run each axle to reach them.',
};
export const stepOf = (t) => (t.dec >= 3 ? 0.01 : t.dec === 0 ? 5 : t.unit === '°' ? 0.5 : 0.25);
export const unitOf = (t) => (t.unit ? (t.unit === '°' || t.unit === '%' || t.unit === '×' ? t.unit : ` ${t.unit}`) : '');
// a typed number without padding zeros ("6", not "6.00")
const plain = (v, t) => { const s = String(+v.toFixed(Math.max(t.dec, 2))); return fmt(+s, (s.split('.')[1] || '').length, !!t.sign); };
export const valueText = (t, v) => (v === null ? 'n/a' : v === undefined || !isFinite(v) ? '–' : `${fmt(v, t.dec, !!t.sign)}${unitOf(t)}`);
// A target's rule as a phrase: "Goal −6 ± 1°", "At least 3.5 in", "Minimize; 0.25° is good enough"
export function ruleText(t) {
  const u = unitOf(t), pri = t.pri === 'medium' ? '' : `, ${t.pri} priority`;
  if (t.kind === 'minimize') return `Minimize; ${plain(t.tol, { ...t, sign: false })}${u} is good enough${pri}`;
  if (t.kind === 'goal') return `Goal ${plain(t.goal, t)} ± ${plain(t.tol, { ...t, sign: false })}${u}${pri}`;
  return `${KIND_OPTIONS[t.kind]} ${plain(t.goal, t)}${u}${pri}`;
}
