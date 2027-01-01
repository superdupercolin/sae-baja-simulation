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

// Rules of thumb for a Baja car on dirt: long travel (10 to 12 in), knobby tires at low pressure, no power steering,
// under 40 mph. Not rule requirements, and a team may tune them. Each is a list of one-sided levels: a value past a
// level takes its state, and the worst level crossed wins. They are checks like the others (Design summary, Compare,
// the car's status; a 'crit' level is a broken limit to the optimizers), the dashed lines on the charts, and the
// glossary (lib/glossary) quotes them. A level's `at` may be a function of the vehicle (veh) for limits that scale with
// the car. `of`: where the value comes from (engine/optcore metrics unless said). `axles`: front only where it is about
// steering. `tol`: a rough tolerance, the optimizer's penalty scale past a 'crit' level.
export const GUIDES = {
  camGain: {
    label: 'Camber gain at ride height', unit: '°/in', dec: 2, tol: 0.1,
    levels: [{ above: 0.2, state: 'crit' }, { above: -0.2, state: 'warn' }, { below: -1, state: 'warn' }],
    why: 'With little gain, the outside tire leans out with the body in a turn. With positive gain it leans out further as it moves into bump. Steeper than −1°/in, 10 in of travel puts the tire on its shoulder well before full bump.',
  },
  camB: {
    label: 'Camber at full bump', unit: '°', dec: 1, tol: 1,
    levels: [{ below: -10, state: 'warn' }],
    why: 'Past −10° the tire lands on its inside shoulder at full bump, with a small contact patch and a side load on the rim.',
  },
  caster: {
    label: 'Caster', unit: '°', dec: 1, tol: 0.5, axles: ['front'],
    levels: [{ below: 0, state: 'crit' }, { below: 2, state: 'warn' }, { above: 12, state: 'warn' }],
    why: 'Caster centers the steering. Under 2° it wanders over ruts; negative, it steers away from center. Over 12° the unassisted steering gets heavy.',
  },
  trail: {
    label: 'Mechanical trail', unit: 'in', dec: 2, tol: 0.1, axles: ['front'],
    levels: [{ below: 0, state: 'crit' }, { below: 0.25, state: 'warn' }, { above: 2, state: 'warn' }],
    why: 'Trail is the lever the tire uses to straighten the wheels. Negative, the wheel pulls away from straight; over 2 in, the steering is heavy.',
  },
  scrub: {
    label: 'Scrub radius', unit: 'in', dec: 2, tol: 0.25, axles: ['front'],
    levels: [{ above: 3, state: 'warn' }],
    why: 'A rock or rut under one tire twists the steering by its force times the scrub radius. Over 3 in the wheel kicks hard in the driver\'s hands.',
  },
  kpi: {
    label: 'Kingpin inclination', unit: '°', dec: 1, tol: 1, axles: ['front'],
    levels: [{ above: 12, state: 'warn' }],
    why: 'Kingpin inclination lifts the car as the wheels steer and tips the outside tire positive. Over 12° the steering is heavy and the outside tire loses camber at full lock.',
  },
  mr: {
    label: 'Motion ratio at ride height', unit: '', dec: 2, tol: 0.02,
    levels: [{ below: 0.35, state: 'warn' }],
    why: 'Shock force is the wheel load over the motion ratio. Under 0.35 the air shock needs high pressure, and its mounts carry nearly three times the wheel load.',
  },
  mrProg: {
    label: 'Motion ratio progression', unit: '×', dec: 2, tol: 0.02,
    levels: [{ below: 0.95, state: 'warn' }],
    why: 'Under 1 the linkage softens the spring toward full bump (a falling rate), so a hard landing reaches the bump stop sooner.',
  },
  halfTrack: {
    label: 'Half-track change', unit: 'in', dec: 2, tol: 0.25,
    levels: [{ above: 2.5, state: 'warn' }],
    why: 'Every bump drags the tire sideways by this much. Over 2.5 in through the travel, whoops scrub speed and kick the car sideways.',
  },
  clearance: {
    label: 'Ground clearance at full bump', unit: 'in', dec: 1, tol: 0.25,
    levels: [{ below: 0, state: 'crit' }, { below: 1, state: 'warn' }],
    why: 'At full bump the arms must still clear the ground the tire sits on. Under 1 in a rock catches them; under 0 they hit before the shock bottoms.',
  },
  rch: {
    label: 'Roll center height', unit: 'in', dec: 1, tol: 0.5,
    levels: [{ below: 0, state: 'warn' }, { above: (veh) => veh.cgh / 2, state: 'warn', text: 'half the CG height' }],
    why: 'Below the ground the body rolls on a long lever. Above half the CG height, side forces jack the body up and the roll center swings far as the wheels move.',
  },
  freq: {
    label: 'Ride frequency', unit: 'Hz', dec: 2, tol: 0.1, of: 'engine/simcore axleModel',
    levels: [{ below: 1.2, state: 'warn' }, { above: 2.5, state: 'warn' }],
    why: 'Under 1.2 Hz the body wallows and runs out of travel in G-outs. Over 2.5 Hz the tires skip over whoops and the driver takes the hits.',
  },
  rollGrad: {
    label: 'Roll gradient', unit: '°/g', dec: 2, tol: 0.25, car: true, of: 'engine/simcore corner',
    levels: [{ above: 6, state: 'warn' }],
    why: 'Degrees of body roll per g. Over 6°/g the body leans far enough to slow turn-in and lift an inside wheel early.',
  },
};
// The axle-level guides (GUIDE_AXLE) and the one for the whole car
export const GUIDE_AXLE = Object.keys(GUIDES).filter((k) => !GUIDES[k].car);
export const guideOn = (id, ax) => !GUIDES[id].axles || GUIDES[id].axles.includes(ax);
// A guide's levels with their values for this vehicle: [{ at, side: 'above' | 'below', state, text? }]
// (a level set by the vehicle has at: null without one)
export const guideLevels = (id, veh) => GUIDES[id].levels.map((l) => {
  const side = 'above' in l ? 'above' : 'below', v = l[side];
  return { at: typeof v === 'function' ? (veh ? v(veh) : null) : v, side, state: l.state, ...(l.text ? { text: l.text } : {}) };
});
// [value, state]: the worst level the value is past; [null, null] when there is no value (a guide that doesn't apply)
export const judgeGuide = (id, v, veh) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return [null, null];
  const past = guideLevels(id, veh).filter((l) => l.at !== null && (l.side === 'above' ? v > l.at : v < l.at));
  return [v, worst(...past.map((l) => l.state))];
};
// How far past its 'crit' levels a value is, in tolerances (positive = failing, negative = inside); null without one
export const guideExcess = (id, v, veh) => {
  const crit = guideLevels(id, veh).filter((l) => l.state === 'crit' && l.at !== null);
  if (!crit.length || v === null || !Number.isFinite(v)) return null;
  return Math.max(...crit.map((l) => (l.side === 'above' ? v - l.at : l.at - v))) / GUIDES[id].tol;
};
// A limit as text: as few decimals as it needs, a true minus, its unit ("−10°", "0.35", "2.5 in")
export const unitAfter = (u) => (!u || /^[°×]/.test(u) ? u : ` ${u}`);
export const limitValue = (id, v) => `${String(+v.toFixed(2)).replace('-', '−')}${unitAfter(GUIDES[id].unit)}`;
// A level's limit in words, "0°", "10 in (half the CG height)", or "half the CG height" without the vehicle
const limitWords = (id, l) => (l.at === null ? l.text : `${limitValue(id, l.at)}${l.text ? ` (${l.text})` : ''}`);
// One level in words, "fails under 0°", "warns over 10 in (half the CG height)"
export const levelText = (id, l) => `${l.state === 'crit' ? 'fails' : 'warns'} ${l.side === 'above' ? 'over' : 'under'} ${limitWords(id, l)}`;
// All of a guide's levels in one line for people and agents, e.g. "warns under 1.2 Hz or over 2.5 Hz"
export const guideText = (id, veh) => {
  const ls = guideLevels(id, veh);
  return ['crit', 'warn'].map((st) => {
    const these = ls.filter((l) => l.state === st);
    if (!these.length) return '';
    return `${st === 'crit' ? 'fails' : 'warns'} ${these.map((l) => `${l.side === 'above' ? 'over' : 'under'} ${limitWords(id, l)}`).join(' or ')}`;
  }).filter(Boolean).join(', ');
};
// Every guide of one axle from the optimizer's metrics of its design (engine/optcore metrics or lib/geometry
// trailingMetrics), its ride frequency (simcore axleModel) and the vehicle: { id: [value, state] }
export function axleGuides(ax, geoMetrics, freq, veh) {
  const m = geoMetrics || {};
  return Object.fromEntries(GUIDE_AXLE.map((id) => [id, guideOn(id, ax) ? judgeGuide(id, id === 'freq' ? freq : m[id], veh) : [null, null]]));
}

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
// How the landing torque (N·m) compares with the load tested on the CAD differential.
export const DIFF_TEST_TORQUE = 2400;
export function checkDiff(c, torque) {
  if (c.axle !== 'locking' || torque == null) return [null, null];
  const margin = DIFF_TEST_TORQUE / torque;
  return [margin, margin < 1 ? 'warn' : 'good'];
}
export const checkLanding = (margin) => (margin === null ? [null, 'warn'] : [margin, margin < BENDING_MIN ? 'warn' : 'good']);

// All checks for one axle, as rows for a table: { id, label, value, state }. `value` is display-ready text.
// guides: { metrics (engine/optcore metrics of this design), veh } adds the rules of thumb that apply to the axle.
export function axleChecks(ax, g, M, sims, fmt, guides) {
  const base = coreChecks(ax, g, M, sims, fmt);
  if (!guides) return base;
  const judged = axleGuides(ax, guides.metrics, sims?.ax?.[ax]?.freq ?? null, guides.veh);
  return [...base, ...GUIDE_AXLE.filter((id) => guideOn(id, ax)).map((id) => {
    const [v, state] = judged[id], G = GUIDES[id];
    return { id, label: G.label, value: v === null ? '–' : `${fmt(v, G.dec)}${unitAfter(G.unit)}`, state: state ?? 'warn', guide: true };
  })];
}
function coreChecks(ax, g, M, sims, fmt) {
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

// A guide's levels as chart thresholds (charts/Chart limits): [{ y, side, state, label, x0?, x1? }], e.g. "Warn under 0.35"
export const guideLimits = (id, veh, extent = {}) => guideLevels(id, veh).filter((l) => l.at !== null).map((l) => ({
  y: l.at, side: l.side, state: l.state, ...extent,
  label: `${l.state === 'crit' ? 'Fail' : 'Warn'} ${l.side === 'above' ? 'over' : 'under'} ${limitValue(id, l.at)}`,
}));
// Camber in the corner's limits (ROLL_CAMBER_OK, ROLL_CAMBER_WARN) as chart thresholds. Four lines share a small
// plot, so only the failures are labeled; the warnings are their amber bands.
export const rollCamberLimits = (extent = {}) => [
  [ROLL_CAMBER_WARN[0], 'below', 'crit'], [ROLL_CAMBER_OK[0], 'below', 'warn'], [ROLL_CAMBER_OK[1], 'above', 'warn'], [ROLL_CAMBER_WARN[1], 'above', 'crit'],
].map(([y, side, state]) => ({ y, side, state, ...extent, ...(state === 'crit' ? { label: `Fail ${side === 'above' ? 'over +' : 'under '}${String(y).replace('-', '−')}°` } : {}) }));
