// The glossary: what each term on the pages means, why it matters on a Baja car, and where it starts to hurt. One
// home for the Resources page's Terms section (features/notes Glossary, with its picture: lib/draw/concepts) and for
// agents (describe_model's glossary). Limits are read from lib/checks, never typed here.
//   GLOSSARY: [{ group, terms: [{ id, term, what, dirt, limits?(car?) -> text, now?(car) -> text, view, ref }] }]
//   view: a lib/draw/concepts CONCEPTS id, or 'cvt', 'gears' or 'frame' (drawn by the drivetrain and frame pages'
//   own drawings); ref: the reference section (lib/assumptions REFERENCE id) with its equations.
//   car (for now): { guides: { front, rear } (lib/checks axleGuides), values: { front, rear } ({ width, sag, steer,
//   drop, rollCamber, toe }: the checks' numbers and the toe at ride height), metrics: { front, rear } (engine/optcore
//   metrics), rollArm, sims, veh, drive: { c, box, perf, landing }, frame: { margin, stiffness } | null (solved) }.
//   Text is plain, as in lib/assumptions.
import { BENDING_MIN, DROP_WARN, FRAME_WARN, guideText, ROLL_CAMBER_OK, ROLL_CAMBER_WARN, SAG_OK, STEER_FAIL, STEER_OK, TOE_SLOPE_FAIL, TOE_SLOPE_OK, unitAfter, GUIDES, WIDTH_MAX } from './checks.js';
import { serverOnly } from './demo.js';

const AX = ['front', 'rear'];
const n = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d).replace('-', '−') : '–');
// "front −0.55°/in, rear −0.44°/in" from a per-axle value
const both = (get, d, u = '') => AX.map((ax) => `${ax} ${n(get(ax), d)}${unitAfter(u)}`).join(', ');
const guide = (id) => (c) => `${GUIDES[id].label} ${guideText(id, c?.veh)}.`;
const guideNow = (id, d = GUIDES[id].dec) => (c) => (GUIDES[id].axles ? `${n(c.guides[GUIDES[id].axles[0]][id][0], d)}${unitAfter(GUIDES[id].unit)}` : both((ax) => c.guides[ax][id][0], d, GUIDES[id].unit));

// the frame's numbers come from the frame solver; without it there are none to show
const frameNow = (show) => (c) => (c.frame ? show(c.frame) : 'Not solved: the frame solver isn\'t running (docker compose up -d frame).');

export const GLOSSARY = [
  { group: 'Wheel alignment', terms: [
    { id: 'camber', term: 'Camber', view: 'camber', ref: 'linkage',
      what: 'How far the wheel leans in, seen from the front. Negative means the top leans in toward the car.',
      dirt: 'A tire grips best flat on the ground. In a turn the body rolls the outside wheel outward, so a little negative camber there helps.',
      limits: guide('camB'), now: (c) => `At full bump: ${both((ax) => c.metrics[ax]?.camB, 1, '°')}.` },
    { id: 'camberGain', term: 'Camber gain', view: 'camber', ref: 'rollcenter',
      what: 'How much camber changes per inch of wheel travel near ride height.',
      dirt: 'Negative gain tips the outside tire back upright as the body rolls. Too much, and 10 in of travel puts the tire on its shoulder at either end.',
      limits: guide('camGain'), now: guideNow('camGain') },
    { id: 'rollCamber', term: 'Camber in roll', view: 'rollCamber', ref: 'cornering',
      what: 'The tire\'s camber to the ground while the body rolls in a turn.',
      dirt: 'The tire runs this camber in a corner. Body roll adds positive camber to the outside tire, and camber gain takes some back.',
      limits: () => `Outside tire in the Corner test: passes ${ROLL_CAMBER_OK[0]}° to +${ROLL_CAMBER_OK[1]}°, fails past ${ROLL_CAMBER_WARN[0]}° or +${ROLL_CAMBER_WARN[1]}°.`.replace(/-/g, '−'),
      now: (c) => `Corner test: ${both((ax) => c.values[ax].rollCamber, 1, '°')}.` },
    { id: 'toe', term: 'Toe', view: 'toe', ref: 'conventions',
      what: 'Which way the wheel points, seen from above. Toe-in means the fronts of the tires point toward each other.',
      dirt: 'A little toe-in steadies the car on loose ground. Toe-out turns in quicker but wanders.',
      now: (c) => `At ride height: ${both((ax) => c.values[ax].toe, 2, '°')}.` },
    { id: 'bumpSteer', term: 'Bump steer', view: 'bumpSteer', ref: 'linkage',
      what: 'Toe that changes as the wheel moves up and down with the steering held still.',
      dirt: 'Every rut and landing then steers the car for the driver. The tie rod\'s inner end sets it.',
      limits: () => `Over the whole travel: passes under ${STEER_OK}°, fails from ${STEER_FAIL}°. Near ride height: passes under ${TOE_SLOPE_OK}°/in, fails from ${TOE_SLOPE_FAIL}°/in.`,
      now: (c) => `Toe swing: ${both((ax) => c.values[ax].steer, 2, '°')}.` },
    { id: 'halfTrack', term: 'Half-track change', view: 'halfTrack', ref: 'linkage',
      what: 'How far the contact patch slides sideways as the wheel moves through its travel. Also called scrub.',
      dirt: 'The tire drags sideways over every bump, which costs speed in whoops and pushes the car off line.',
      limits: guide('halfTrack'), now: guideNow('halfTrack') },
  ] },
  { group: 'Steering axis', terms: [
    { id: 'kpi', term: 'Kingpin inclination', view: 'kpi', ref: 'rollcenter',
      what: 'The inward lean of the steering axis, the line through the two ball joints, seen from the front.',
      dirt: 'It brings the axis closer to the tire to cut scrub radius, but lifts the car as the wheels steer, so the steering gets heavier.',
      limits: guide('kpi'), now: guideNow('kpi') },
    { id: 'scrub', term: 'Scrub radius', view: 'scrub', ref: 'rollcenter',
      what: 'The distance on the ground from where the steering axis lands to the middle of the tire, seen from the front.',
      dirt: 'A rock under one tire twists the steering by its force times this distance. Baja cars have no power steering to soak that up.',
      limits: guide('scrub'), now: guideNow('scrub') },
    { id: 'caster', term: 'Caster', view: 'caster', ref: 'rollcenter',
      what: 'The rearward lean of the steering axis, seen from the side.',
      dirt: 'Caster pulls the wheels back to straight, and tips the outside wheel negative as the driver steers.',
      limits: guide('caster'), now: guideNow('caster') },
    { id: 'trail', term: 'Mechanical trail', view: 'trail', ref: 'rollcenter',
      what: 'How far behind the steering axis the tire touches the ground, seen from the side.',
      dirt: 'Trail is the lever the ground uses to straighten the wheels. It is what the driver feels through the wheel.',
      limits: guide('trail'), now: guideNow('trail') },
  ] },
  { group: 'Springs and dampers', terms: [
    { id: 'travel', term: 'Wheel travel', view: 'travel', ref: 'linkage',
      what: 'How far the wheel moves from full droop to full bump, and how that splits about ride height.',
      dirt: 'Bump travel takes landings and rocks. Droop keeps the tire on the ground over holes.',
      now: (c) => `Total: ${both((ax) => c.metrics[ax]?.travel, 1, 'in')}.` },
    { id: 'motionRatio', term: 'Motion ratio', view: 'motionRatio', ref: 'linkage',
      what: 'Inches of shock travel per inch of wheel travel.',
      dirt: 'A low ratio puts more force through the shock, so it needs more air pressure and loads its mounts harder. Ideally the ratio rises a little toward full bump.',
      limits: () => `${GUIDES.mr.label} ${guideText('mr')}. Its progression, full bump over ride height, ${guideText('mrProg')}.`, now: guideNow('mr') },
    { id: 'sag', term: 'Sag', view: 'sag', ref: 'shock',
      what: 'How much of the shock\'s stroke is used with the car sitting still.',
      dirt: 'Sag splits the travel: more sag leaves more droop for holes and less bump for landings.',
      limits: () => `Passes from ${SAG_OK[0]} to ${SAG_OK[1]}% of stroke.`, now: (c) => `${both((ax) => c.values[ax].sag, 0, '%')}.` },
    { id: 'stroke', term: 'Stroke used and bottoming out', view: 'stroke', ref: 'drop',
      what: 'The share of the shock\'s stroke a test uses. At 100% the shock hits its bump stop.',
      dirt: 'Drops of 2 to 3 ft are routine in Baja. Bottoming out sends the hit straight into the frame and the driver.',
      limits: () => `Warns over ${DROP_WARN}%, fails past 100%.`, now: (c) => `Drop test: ${both((ax) => c.values[ax].drop, 0, '%')}.` },
    { id: 'wheelRate', term: 'Wheel rate', view: 'motionRatio', ref: 'shock',
      what: 'Spring force at the wheel per inch of travel: the air spring seen through the motion ratio.',
      dirt: 'An air shock\'s rate climbs steeply near full bump, which keeps a hard landing off the bump stop.',
      now: (c) => `At ride height: ${both((ax) => c.sims?.ax?.[ax]?.kw, 0, 'lb/in')}.` },
    { id: 'rideFreq', term: 'Ride frequency', view: 'heave', ref: 'shock',
      what: 'How fast the body bobs on its springs after a push.',
      dirt: 'Off-road cars run soft. Too soft and the body wallows into dips; too stiff and the tires skip across whoops.',
      limits: guide('freq'), now: guideNow('freq') },
  ] },
  { group: 'Roll and weight transfer', terms: [
    { id: 'rollCenter', term: 'Roll center', view: 'rollCenter', ref: 'rollcenter',
      what: 'The point one axle rolls about, found from where the arms\' lines meet, seen from the front.',
      dirt: 'A higher roll center rolls less but jacks more: side force lifts the body, and the roll center wanders as the wheels move.',
      limits: guide('rch'), now: guideNow('rch') },
    { id: 'rollAxis', term: 'Roll axis and moment arm', view: 'rollAxis', ref: 'rollcenter',
      what: 'The line through the front and rear roll centers. The moment arm is the CG\'s height above it.',
      dirt: 'Side force acts at the CG, so a longer arm rolls the body further for the same turn.',
      now: (c) => (c.rollArm === null ? null : `Moment arm ${n(c.rollArm, 1)} in.`) },
    { id: 'rollGradient', term: 'Roll gradient', view: 'bodyRoll', ref: 'cornering',
      what: 'Degrees of body roll per g of cornering.',
      dirt: 'Soft, long-travel springs roll a lot. Too much makes the car slow to turn in and quick to lift an inside wheel.',
      limits: guide('rollGrad'), now: (c) => (Number.isFinite(c.sims?.corner?.rollGrad) ? `${n(c.sims.corner.rollGrad, 2)}°/g.` : null) },
    { id: 'loadTransfer', term: 'Load transfer', view: 'bodyRoll', ref: 'cornering',
      what: 'The weight that shifts to the outside tires in a turn, and the share of it the front axle carries.',
      dirt: 'The axle that carries more of it runs out of grip first: more at the front and the car pushes wide, more at the rear and the back steps out.',
      now: (c) => { const r = c.sims?.corner?.rows?.at(-1); return r ? `Front share ${n(r.lltdF, 0)}% against ${n(c.veh.fpct, 0)}% of the weight on the front.` : null; } },
    { id: 'anti', term: 'Anti-dive and anti-squat', view: 'anti', ref: 'rollcenter',
      what: 'How much of the weight shift under braking (front) or power (rear) the arms carry instead of the springs.',
      dirt: 'A little keeps the nose up under braking and the tail down under power. A lot stiffens the ride over bumps while braking or accelerating.',
      now: (c) => `Anti-dive ${n(c.metrics.front?.anti, 0)}%, anti-squat ${n(c.metrics.rear?.anti, 0)}%.` },
  ] },
  { group: 'Car', terms: [
    { id: 'track', term: 'Track and width', view: 'track', ref: 'conventions',
      what: 'Track is the distance between the left and right contact patches. Width is over the outside of the tires.',
      dirt: 'A wider car is harder to roll over, and the rules cap it.',
      limits: () => `Overall width fails over ${WIDTH_MAX} in (Baja SAE rules).`, now: (c) => `Width ${both((ax) => c.values[ax].width, 1, 'in')}.` },
    { id: 'cg', term: 'CG height and wheelbase', view: 'dims', ref: 'vehicle',
      what: 'How high the car\'s center of gravity sits, and the distance between the axles.',
      dirt: 'A high CG rolls more and tips sooner. A long wheelbase is steadier over rough ground; a short one turns tighter.',
      now: (c) => `CG ${n(c.veh.cgh, 1)} in, wheelbase ${n(c.veh.wb, 1)} in.` },
    { id: 'clearance', term: 'Ground clearance at full bump', view: 'clearance', ref: 'linkage',
      what: 'The lowest arm point\'s height above the ground the tire sits on, with the suspension fully compressed.',
      dirt: 'Over a rock or a rut the suspension compresses, and this is what keeps the arms off the ground.',
      limits: guide('clearance'), now: guideNow('clearance') },
  ] },
  { group: 'Drivetrain', terms: [
    { id: 'cvt', term: 'CVT', view: 'cvt', ref: 'powertrain',
      what: 'A belt drive that changes its own ratio, from a low ratio to pull away to a high one for top speed.',
      dirt: 'It holds the engine near its best speed from a standstill to top speed with no shifting.',
      now: (c) => (c.drive ? `${n(c.drive.c.low, 1)} to ${n(c.drive.c.high, 2)}:1, shifts at ${n(c.drive.c.shift, 0)} rpm.` : null) },
    { id: 'reduction', term: 'Gear reduction', view: 'gears', ref: 'gears',
      what: 'The gearbox\'s fixed ratio after the CVT: turns in per turn out.',
      dirt: 'More reduction pulls harder up hills and out of mud, and lowers top speed.',
      now: (c) => (c.drive ? `${n(c.drive.box.ratio, 2)}:1, top speed ${n(c.drive.perf.top, 1)} mph.` : null) },
    { id: 'bending', term: 'Gear bending margin', view: 'gears', ref: 'gears',
      what: 'The allowable bending stress in a gear tooth over the stress full engine torque puts on it (Lewis).',
      dirt: 'Under 1 the teeth are overstressed in ordinary driving.',
      limits: () => `Fails under ${BENDING_MIN}×.`, now: (c) => (c.drive ? `${n(Math.min(...c.drive.box.gears.map((g) => g.safety)), 2)}×.` : null) },
    { id: 'landing', term: 'Landing shock margin', view: 'gears', ref: 'gears',
      what: 'The same margin when a landing spins the tires up and drives the gears backward.',
      dirt: 'A hard landing can load the gearbox more than the engine ever does.',
      limits: () => `Warns under ${BENDING_MIN}×.`, now: (c) => (c.drive?.landing ? `${n(Math.min(...c.drive.landing.stages.map((s) => s.safety)), 2)}×.` : null) },
  ] },
  ...serverOnly({ group: 'Frame', terms: [
    { id: 'yield', term: 'Margin to yield', view: 'frame', ref: 'frame',
      what: 'A tube\'s yield stress over the highest stress it sees in any test. The Frame page colors each tube by it.',
      dirt: 'Under 1 the tube bends for good. Landings repeat all day, so leave room above the minimum.',
      limits: () => `Fails under 1×, warns under ${FRAME_WARN}×.`, now: frameNow((f) => `Least ${n(f.margin, 2)}× (the Frame page says where).`) },
    { id: 'stiffness', term: 'Torsional stiffness', view: 'frame', ref: 'frame',
      what: 'The torque it takes to twist the frame one degree between the front and rear suspension mounts.',
      dirt: 'A frame that twists adds a spring with no damper between the axles, so the car rolls and balances differently from its suspension setup.',
      now: frameNow((f) => (f.stiffness === null ? null : `${n(f.stiffness, 0)} lb·ft/°.`)) },
  ] }),
];

export const TERMS = GLOSSARY.flatMap((g) => g.terms.map((t) => ({ ...t, group: g.group })));

// Where the rules of thumb come from (the Terms section's sources and describe_model's)
export const GLOSSARY_SOURCES = [
  'Vehicle dynamics texts: W. F. Milliken and D. L. Milliken, Race Car Vehicle Dynamics (SAE, 1995); T. D. Gillespie, Fundamentals of Vehicle Dynamics (SAE, 1992). The limits adjust that guidance for a long-travel car on dirt, and the app\'s default car passes all of them.',
  'Kingpin inclination of 5 to 10° and a scrub radius near zero: [NAU Baja Team 19 engineering analysis](https://sce.nau.edu/capstone/projects/ME/2014/SAE-MiniBaja/team_19/team_19-engineering-analysis-report.pdf).',
  'About 9° of camber change over the travel on a Baja car: [University of Cincinnati Baja thesis](https://scholar.uc.edu/downloads/bc388257f).',
];

// The glossary as plain data for agents: each term with its limits in words
export const glossaryText = () => TERMS.map((t) => ({ id: t.id, group: t.group, term: t.term, what: t.what, dirt: t.dirt, ...(t.limits ? { limits: t.limits() } : {}), reference: t.ref }));
