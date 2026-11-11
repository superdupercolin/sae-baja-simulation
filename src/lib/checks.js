// Design-check rules (pass / warn / fail), shared by Readouts and the optimizer's
// before / after comparison. Each per-axle rule returns [value, state]; state is 'good' | 'warn' | 'crit'.
import { axleWidth, strokeUsedPct, toeNearRide } from './geometry.js';

export const RANK = { good: 0, warn: 1, crit: 2 };
export const worst = (...states) => states.filter(Boolean).reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'good');

export const WIDTH_MAX = 64; // in, Baja SAE overall width rule
export const STEER_OK = 0.5;   // deg of toe swing, droop to bump, that passes the bump steer check
export const STEER_FAIL = 1.5; // deg of toe swing that fails it
export const SAG_OK = [18, 45]; // % of stroke used at ride height that passes the sag check
export const DROP_WARN = 90;    // % of stroke used in the drop (or any test) that warns (past full stroke fails)
export const BOTTOM_TOL = 0.005; // in of shock compression past full stroke that counts as bottoming out

export const checkWidth = (g, M) => { const W = axleWidth(g, M); return [W, W <= WIDTH_MAX ? 'good' : 'crit']; };
export const checkSag = (g, M) => {
  const s = strokeUsedPct(g, M.S.shockStatic);
  return [s, s < 0 || s > 100 ? 'crit' : s < SAG_OK[0] || s > SAG_OK[1] ? 'warn' : 'good'];
};
// The ends of travel where the linkage stops before the shock does: [{ end: 'droop' | 'bump', why }]. why is
// 'geometry' (the links can't reach any further) or 'angle' (the arm swings right round without the shock getting there).
export const limitFaults = (M) => ['droop', 'bump']
  .filter((end) => M.sw.lim[end].limited !== 'shock')
  .map((end) => ({ end, why: M.sw.lim[end].limited }));
export const checkLimit = (g, M) => {
  const linkage = limitFaults(M).length > 0;
  return [linkage ? 'linkage' : 'shock', linkage ? 'warn' : 'good'];
};
// One fault in words, e.g. "in droop the links run out of reach before the shock is fully extended"
export const limitText = ({ end, why }) => {
  const full = end === 'bump' ? 'fully compressed' : 'fully extended';
  const reasons = { 'search-bound': 'the configured travel search ends', singular: 'the linkage loses an independent constraint', 'travel-turning-point': 'wheel height reaches a turning point', 'branch-lost': 'the solver cannot continue the same assembly branch', nonconvergent: 'the solver cannot converge', unreachable: 'the wheel cannot reach the requested height', 'wheel-orientation': 'the tire contact point becomes undefined' };
  if (reasons[why]) return `in ${end} ${reasons[why]} before the shock is ${full}`;
  return why === 'geometry'
    ? `in ${end} the links run out of reach before the shock is ${full}`
    : `in ${end} the shock is never ${full}, however far the arm swings`;
};
export const checkSteer = (g, M) => [M.toeRange, M.toeRange < STEER_OK ? 'good' : M.toeRange < STEER_FAIL ? 'warn' : 'crit'];

// Toe near ride height (lib/geometry toeNearRide, within TOE_SPAN in each way): the steepest toe change per inch of
// travel passes under TOE_SLOPE_OK and fails from TOE_SLOPE_FAIL. The whole-travel bump steer check misses a curve
// that is steep where the car spends its time. The rear warns if it toes out going into bump faster than
// REAR_TOE_OUT: the outside rear wheel then steers the rear out of the turn (roll oversteer) and on landings.
// Rules of thumb for a dirt car on knobby tires, not rule requirements.
export const TOE_SLOPE_OK = 0.1;    // °/in
export const TOE_SLOPE_FAIL = 0.25; // °/in
export const REAR_TOE_OUT = 0.02;   // °/in of toe-out going into bump that warns on the rear
export const checkToeSlope = (ax, M) => {
  const t = toeNearRide(M);
  if (!t) return [null, 'warn'];
  const state = t.slope >= TOE_SLOPE_FAIL ? 'crit' : t.slope >= TOE_SLOPE_OK || (ax === 'rear' && t.bump < -REAR_TOE_OUT) ? 'warn' : 'good';
  return [t.slope, state];
};
// The rear toes out going into bump (°/in past REAR_TOE_OUT), for the check's words
export const rearToesOut = (M) => { const t = toeNearRide(M); return Boolean(t && t.bump < -REAR_TOE_OUT); };

// The outside tire's camber to the ground in the corner test at its end speed (engine/simcore corner camO: the
// body's roll plus the camber at the outside wheel's travel in the steady turn). Passes from ROLL_CAMBER_OK[0] to [1]°; warns out to ROLL_CAMBER_WARN; fails
// beyond. Positive (the tire leaning out of the turn) runs the tread onto its outside shoulder; much negative onto its
// inside one. Knobby tires at low pressure forgive a degree or so either way. Rules of thumb, not rule requirements.
export const ROLL_CAMBER_OK = [-3, 1.5];   // °
export const ROLL_CAMBER_WARN = [-5, 3];   // °
export const checkRollCamber = (sims, ax) => {
  const c = sims && sims.corner && sims.corner.rows.length ? sims.corner.rows.at(-1)[ax]?.camO ?? null : null;
  if (c === null || !Number.isFinite(c)) return [null, 'warn'];
  return [c, c >= ROLL_CAMBER_OK[0] && c <= ROLL_CAMBER_OK[1] ? 'good' : c >= ROLL_CAMBER_WARN[0] && c <= ROLL_CAMBER_WARN[1] ? 'warn' : 'crit'];
};

// Peak stroke used in the drop sim, % (null without a drop result)
export const checkDrop = (sims, ax) => {
  const d = sims && sims.drop && sims.drop[ax];
  return d ? [d.xMaxPct, d.overtravel > BOTTOM_TOL ? 'crit' : d.xMaxPct > DROP_WARN ? 'warn' : 'good'] : [null, 'warn'];
};
// Whether this axle's inside wheel lifts in the steady turn (null without a cornering result)
export const checkLift = (sims, ax) => {
  const c = sims && sims.corner && sims.corner.rows.length ? sims.corner : null;
  if (!c) return [null, 'warn'];
  const lifts = c.lift[ax] !== null;
  return [lifts, lifts ? 'crit' : 'good'];
};

// The worst of every test (lib/sims axleEnvelope), [value, state]; [null, null] when the tests weren't run (a
// profileMetrics `need` that leaves them out), so a check that wasn't made counts for nothing.
// Most stroke used in any test, %: warns over DROP_WARN, fails when the shock bottoms out (stroke in in).
export const checkBottom = (env, stroke) => {
  if (!env) return [null, null];
  const v = env.stroke.value;
  return [v, (v - 100) / 100 * stroke > BOTTOM_TOL ? 'crit' : v > DROP_WARN ? 'warn' : 'good'];
};
// Least tire load in every test but the drop, lb: a tire at 0 lb has left the ground. A warning, not a failure: a
// wheel may lift over a bump or in a launch; a lifting inside wheel in the test turn fails its own check (checkLift).
export const checkWheelLift = (env) => (!env?.tire ? [null, null] : [env.tire.value, env.tire.value <= 0 ? 'warn' : 'good']);

// Gear strength (drivetrain page, design summary): a margin is the allowable bending stress over the Lewis stress.
// Under BENDING_MIN at the engine's peak torque fails; under it for the drop's landing shock is a warning (a rare,
// short load the gears may survive). The landing margin is null without a drop result.
export const BENDING_MIN = 1;
export const checkBending = (margin) => [margin, margin < BENDING_MIN ? 'crit' : 'good'];
export const checkLanding = (margin) => (margin === null ? [null, 'warn'] : [margin, margin < BENDING_MIN ? 'warn' : 'good']);

// All checks for one axle, as rows for a table: { id, label, value, state }. `value` is display-ready text.
export function axleChecks(ax, g, M, sims, fmt) {
  const pct = (v) => (v === null ? '–' : `${fmt(Math.min(v, 999), 0)}%`);
  const rows = [
    ['width', 'Width', checkWidth(g, M), (v) => `${fmt(v, 1)} in`],
    ['sag', 'Sag', checkSag(g, M), (v) => `${fmt(v, 0)}%`],
    ['limit', 'Travel limit', checkLimit(g, M), (v) => v],
    ['steer', 'Bump steer', checkSteer(g, M), (v) => `${fmt(v, 2)}°`],
    ['toeSlope', 'Toe near ride height', checkToeSlope(ax, M), (v) => (v === null ? '–' : `${fmt(v, 2)}°/in${ax === 'rear' && rearToesOut(M) ? ', toes out in bump' : ''}`)],
    ['drop', 'Drop, stroke used', checkDrop(sims, ax), pct],
    ['rollCamber', 'Camber in the corner', checkRollCamber(sims, ax), (v) => (v === null ? '–' : `${fmt(v, 1)}° outside tire`)],
    ['lift', 'Cornering', checkLift(sims, ax), (v) => (v === null ? '–' : v ? 'Inside wheel lifts' : 'No wheel lift')],
  ];
  return rows.map(([id, label, [v, state], show]) => ({ id, label, value: show(v), state }));
}

// Frame tubes: the margin to yield (yield over the peak von Mises stress, lib/frame testStress). Under 1 the tube
// yields and fails; under FRAME_WARN warns.
export const FRAME_WARN = 1.5;
export const checkFrame = (margin) => (margin === null || margin === undefined ? [null, 'warn'] : [margin, margin < 1 ? 'crit' : margin < FRAME_WARN ? 'warn' : 'good']);
