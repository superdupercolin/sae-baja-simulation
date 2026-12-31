// What an agent can point the user at (show_on_screen focus): one chart or view, by id, or one row of the Compare
// drawer, by its metric id (lib/compare COMPARE_GROUPS). Each chart says the page it is on and its section, so pointing
// at it opens them. The element carries data-focus="<id>" and the page marks it with a short accent pulse (state/live
// focusOn). The server checks ids against this list (server/screen readView); a chart added to a page gets an entry.
// edit: the Geometry section's view it needs (store edit: whole car or the 2D drawing of one axle), set before it is
// looked for.
import { COMPARE_GROUPS } from './compare.js';

// the travel curves (lib/constants CURVES), by key
export const TRAVEL_FOCUS = {
  camber: 'travel-camber', toe: 'travel-toe', halfTrack: 'travel-half-track', caster: 'travel-caster',
  mr: 'travel-motion-ratio', rate: 'travel-wheel-rate', rch: 'travel-roll-center', rollCamber: 'travel-roll-camber',
};

export const FOCUS = [
  { id: 'travel-camber', page: 'suspension', section: 'sec-travel', label: 'Travel curves: camber against wheel travel' },
  { id: 'travel-toe', page: 'suspension', section: 'sec-travel', label: 'Travel curves: toe (bump steer) against wheel travel, with the pass band' },
  { id: 'travel-half-track', page: 'suspension', section: 'sec-travel', label: 'Travel curves: half-track change (scrub) against wheel travel' },
  { id: 'travel-caster', page: 'suspension', section: 'sec-travel', label: 'Travel curves: caster against wheel travel' },
  { id: 'travel-motion-ratio', page: 'suspension', section: 'sec-travel', label: 'Travel curves: motion ratio against wheel travel' },
  { id: 'travel-wheel-rate', page: 'suspension', section: 'sec-travel', label: 'Travel curves: wheel rate against wheel travel' },
  { id: 'travel-roll-center', page: 'suspension', section: 'sec-travel', label: 'Travel curves: roll center height against wheel travel' },
  { id: 'travel-roll-camber', page: 'suspension', section: 'sec-travel', label: 'Travel curves: camber in roll, against body roll (the corner test marked)' },
  { id: 'geo-car', page: 'suspension', section: 'sec-geo', edit: { show: 'car' }, label: 'Geometry: the whole car in 3D, with the roll axis' },
  { id: 'geo-front', page: 'suspension', section: 'sec-geo', edit: { show: '2d', ax: 'front' }, label: 'Geometry: the front suspension drawing (front and side views)' },
  { id: 'geo-rear', page: 'suspension', section: 'sec-geo', edit: { show: '2d', ax: 'rear' }, label: 'Geometry: the rear suspension drawing (front and side views)' },
  { id: 'geo-summary', page: 'suspension', section: 'sec-geo', label: 'Geometry: design summary (checks at ride height, travel, clearance, roll axis)' },
  { id: 'sim-car', page: 'simulation', label: 'Whole car, animated in the selected test' },
  { id: 'sim-powertrain', page: 'simulation', label: 'Powertrain: CVT belt and gears in the selected test' },
  { id: 'sim-camber', page: 'simulation', section: 'sec-sims', label: 'Suspension response: camber against time, each wheel' },
  { id: 'sim-tire-load', page: 'simulation', section: 'sec-sims', label: 'Suspension response: tire load against time (0 lb = wheel lift)' },
  { id: 'sim-wheel-travel', page: 'simulation', section: 'sec-sims', label: 'Suspension response: wheel travel against time, with each axle\'s full bump' },
  { id: 'sim-chassis-load', page: 'simulation', section: 'sec-sims', label: 'Suspension response: chassis load (g) against time' },
  { id: 'sim-speed', page: 'simulation', section: 'drive-sims', label: 'Speed and powertrain: speed against time' },
  { id: 'sim-distance', page: 'simulation', section: 'drive-sims', label: 'Speed and powertrain: distance against time' },
  { id: 'sim-tire-force', page: 'simulation', section: 'drive-sims', label: 'Speed and powertrain: driven tire force against grip, against time' },
  { id: 'sim-engine-speed', page: 'simulation', section: 'drive-sims', label: 'Speed and powertrain: engine speed against time' },
  { id: 'loads-front-diagram', page: 'simulation', section: 'sec-loads', label: 'Link loads: front force diagram' },
  { id: 'loads-front-table', page: 'simulation', section: 'sec-loads', label: 'Link loads: front table (now, min, max)' },
  { id: 'loads-rear-diagram', page: 'simulation', section: 'sec-loads', label: 'Link loads: rear force diagram' },
  { id: 'loads-rear-table', page: 'simulation', section: 'sec-loads', label: 'Link loads: rear table (now, min, max)' },
  { id: 'drive-shaft-layout', page: 'drivetrain', section: 'drive-gears', label: 'Gearbox: shaft layout drawing' },
  { id: 'drive-tooth-loads-1', page: 'drivetrain', section: 'drive-gears', label: 'Gearbox: stage 1 tooth loads' },
  { id: 'drive-tooth-loads-2', page: 'drivetrain', section: 'drive-gears', label: 'Gearbox: stage 2 tooth loads' },
  { id: 'drive-summary', page: 'drivetrain', section: 'drive-gears', label: 'Gearbox: design summary (margins, packaging, performance)' },
  { id: 'drive-case-stress', page: 'drivetrain', section: 'drive-case', label: 'Case stress: the gearbox case colored by its saved stress study, with each load case\'s peak, factor and movement' },
  { id: 'drive-force', page: 'drivetrain', section: 'drive-performance', label: 'Performance: tractive force against speed' },
  { id: 'drive-engine', page: 'drivetrain', section: 'drive-performance', label: 'Performance: engine torque and power' },
  { id: 'drive-cvt', page: 'drivetrain', section: 'drive-performance', label: 'Performance: CVT ratio against speed' },
  { id: 'drive-reduction', page: 'drivetrain', section: 'drive-performance', label: 'Performance: acceleration time against reduction' },
  { id: 'drive-shaft-rpm', page: 'drivetrain', section: 'drive-shafts', label: 'Shaft comparison: shaft RPM and torque' },
  { id: 'drive-diameter-sweep', page: 'drivetrain', section: 'drive-tradeoffs', label: 'Tradeoffs: rolling diameter sweep' },
  { id: 'drive-gear-sensitivity', page: 'drivetrain', section: 'drive-tradeoffs', label: 'Tradeoffs: gear sizing sensitivity' },
];

export const FOCUS_BY_ID = Object.fromEntries(FOCUS.map((f) => [f.id, f]));
// the Compare drawer's rows, by metric id
export const FOCUS_ROWS = new Set(COMPARE_GROUPS.flatMap((g) => g.rows.map((r) => r.id)));
