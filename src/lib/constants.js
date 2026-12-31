// Fixed data shared across the app: shock presets, default designs, default vehicle and sim settings.
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
export const AXES = ['front', 'rear'];
export const NAME = { front: 'Front', rear: 'Rear' };

export const SHOCKS = {
  'f3-156': { label: 'Float 3 Evol R, 15.6 × 4.3 in', ext: 15.6, stroke: 4.3 },
  'f3-165': { label: 'Float 3 Evol R, 16.5 × 4.7 in', ext: 16.5, stroke: 4.7 },
  'f3-1824': { label: 'Float 3 Evol R, 18.24 × 5.35 in', ext: 18.24, stroke: 5.35 },
  f3rc2: { label: 'Float 3 Evol RC2, 20.06 × 5.65 in', ext: 20.06, stroke: 5.65 },
  custom: { label: 'Custom length and stroke' },
};

export const DEFAULTS = {
  front: {
    pts: {
      lcaF: [6, 6.5, 11], lcaR: [-4.25, 6.5, 11], ucaF: [8.75, 9, 18.1], ucaR: [-3.25, 9, 18.1],
      lbj: [0, 24.6, 8], ubj: [-0.95, 23, 17], tri: [-3.5, 7.5, 14.2], tro: [-3.5, 23.4, 12.2],
      shkL: [-0.75, 16, 9.8], shkU: [-0.75, 10, 23.65],
    },
    wc: [0, 27.5, 11.5], tireDia: 23, tireW: 7, rimDia: 10, staticCamber: -1, staticToe: 0,
    shockId: 'f3-165', shock: { ext: 16.5, stroke: 4.7 }, shockOn: 'lower', sagTarget: 30, prog: 1.7, zetaC: 0.3, zetaR: 0.6, // 1.7: the 2 ft drop uses under 90% of stroke
  },
  rear: {
    pts: {
      // the front pivots on the rear roll hoop's side legs (lib/frame), the rear ones on the rear vertical
      lcaF: [13.07, 15, 10.2], lcaR: [-5, 7, 10.2], ucaF: [10.56, 15, 17.9], ucaR: [-4.5, 9.5, 17.9],
      lbj: [0, 23.6, 7.8], ubj: [0, 22.6, 16.8], tri: [-4.5, 9.88, 14.07], tro: [-4.5, 22.9, 12.4],
      shkL: [3.5, 17.65, 9.6], shkU: [3.5, 13.15, 25.62],
    },
    wc: [0, 27, 11.5], tireDia: 23, tireW: 8, rimDia: 10, staticCamber: -1, staticToe: 0.5,
    shockId: 'f3-1824', shock: { ext: 18.24, stroke: 5.35 }, shockOn: 'lower', sagTarget: 30, prog: 1.6, zetaC: 0.3, zetaR: 0.6,
  },
};

// Hardpoint table rows, in display order.
export const HARDPOINTS = (ax) => [
  ['lcaF', 'Lower arm, front pivot'], ['lcaR', 'Lower arm, rear pivot'],
  ['ucaF', 'Upper arm, front pivot'], ['ucaR', 'Upper arm, rear pivot'],
  ['lbj', 'Lower ball joint'], ['ubj', 'Upper ball joint'],
  ['tri', ax === 'front' ? 'Tie rod, inner (rack end)' : 'Toe link, inner (frame)'],
  ['tro', ax === 'front' ? 'Tie rod, outer (steering arm)' : 'Toe link, outer (upright)'],
  ['shkL', 'Shock, lower eye (on arm)'], ['shkU', 'Shock, upper eye (frame)'],
  ['wc', 'Wheel center'],
];

// Hardpoints grouped by part for the editor. `pair` points move together when dragged in the front view
// (the arm's two pivots usually share Y and Z).
export const PARTS = (ax) => [
  { id: 'lower', title: 'Lower arm', keys: ['lcaF', 'lcaR', 'lbj'] },
  { id: 'upper', title: 'Upper arm', keys: ['ucaF', 'ucaR', 'ubj'] },
  { id: 'steer', title: ax === 'front' ? 'Steering' : 'Toe link', keys: ['tri', 'tro'] },
  { id: 'shock', title: 'Shock', keys: ['shkL', 'shkU'] },
  { id: 'wheel', title: 'Wheel', keys: ['wc'] },
];
// A trailing arm's parts and labels (rear only; lib/suspensionArchitecture TRAILING_POINTS has the long names)
export const TRAILING_PARTS = [
  { id: 'arm', title: 'Trailing arm', keys: ['pivot'] },
  { id: 'link1', title: 'Lateral link 1', keys: ['link1I', 'link1O'] },
  { id: 'link2', title: 'Lateral link 2', keys: ['link2I', 'link2O'] },
  { id: 'shock', title: 'Shock', keys: ['shkL', 'shkU'] },
  { id: 'wheel', title: 'Wheel', keys: ['wc'] },
];
export const TRAILING_LABEL = {
  pivot: 'Chassis joint', link1I: 'Inner (frame)', link1O: 'Outer (arm)', link2I: 'Inner (frame)', link2O: 'Outer (arm)',
  shkL: 'Lower eye (arm)', shkU: 'Upper eye (frame)', wc: 'Wheel center',
};
export const SHORT_LABEL = (ax) => ({
  lcaF: 'Front pivot', lcaR: 'Rear pivot', lbj: 'Ball joint', ucaF: 'Front pivot', ucaR: 'Rear pivot', ubj: 'Ball joint',
  tri: ax === 'front' ? 'Inner (rack)' : 'Inner (frame)', tro: ax === 'front' ? 'Outer (steering arm)' : 'Outer (upright)',
  shkL: 'Lower eye', shkU: 'Upper eye (frame)', wc: 'Wheel center',
});

// The car, shared by every page: the one home of each vehicle value (store `veh`, saved as `baja-aarm-veh`).
//   wb, weight (with driver), cgh, fpct: whole car. wuF / wuR: unsprung weight per corner. kt: tire vertical rate.
//   mu: tire / surface friction (the drivetrain's traction limit). driveAxle: 'rear' | 'front' | 'all'.
//   crr: rolling resistance coefficient. cdA: drag area (m²).
//   tires: per axle, nominal sizes (in) and the rolling diameter factor. Each axle design carries a copy of the
//   sizes (TIRE_KEYS) for the engines and drawings; the store writes it from here (lib/geometry `fitTires`).
export const TIRE_KEYS = ['tireDia', 'tireW', 'rimDia'];
export const VEH_DEF = {
  wb: 62, weight: 600, cgh: 20, fpct: 42, wuF: 25, wuR: 30, kt: 200, mu: 0.8, driveAxle: 'rear', crr: 0.04, cdA: 1,
  tires: Object.fromEntries(AXES.map((ax) => [ax, { tireDia: DEFAULTS[ax].tireDia, tireW: DEFAULTS[ax].tireW, rimDia: DEFAULTS[ax].rimDia, rollFactor: 1 }])),
};
export const VEH_LIMITS = {
  wb: [30, 120], weight: [200, 1200], cgh: [8, 40], fpct: [20, 70], wuF: [2, 150], wuR: [2, 150], kt: [20, 3000],
  mu: [0.1, 1.5], crr: [0, 0.3], cdA: [0.1, 3],
};
export const TIRE_LIMITS = { tireDia: [10, 40], tireW: [3, 16], rimDia: [5, 25], rollFactor: [0.7, 1.05] };
export const DRIVE_AXLES = ['rear', 'front', 'all'];

// Scenario test inputs for the suspension sims (the car itself is in VEH_DEF).
export const SIM_DEF = { H: 2, pitch0: 0, R: 30, V: 20, brake: 0.8, roadHeight: 2, roadDuration: 0.5, roadSpeed: 20, brakeRise: 1, brakeSpeed: 35 };
export const SIM_LIMITS = {
  roadHeight: [0, 6], roadDuration: [0.2, 2], roadSpeed: [5, 50], brakeRise: [0.2, 2], brakeSpeed: [5, 60],
  H: [0.1, 8], pitch0: [-30, 30], R: [5, 500], V: [1, 60], brake: [0.05, 2],
};
// Shock tuning, per axle on each design: air-spring progression and damping ratios (compression, rebound).
export const TUNING_LIMITS = { prog: [1, 4], zetaC: [0.02, 2], zetaR: [0.02, 2] };

// Optimizer goals (or limits) per axle. Kinds, tolerances, priorities and hard flags default in engine/optcore.js.
export const OPT_DEF = {
  front: {
    goals: {
      camB: -6, camD: 1, camGain: -0.5, rch: 6, rcMove: 0, rcLat: 0, travel: 11, mr: 0.45, mrProg: 1, shockForce: 250,
      unused: 0, toe: 0, halfTrack: 0, scrub: 1.5, kpi: 10, caster: 6, trail: 0.75, anti: 0, casterChange: 0,
      clearance: 3.5, shockEye: 25, shockClear: 1.25, armGap: 0.5, bjRim: 1, width: 64,
    },
  },
  rear: {
    goals: {
      camB: -6, camD: 0, camGain: -0.4, rch: 5, rcMove: 0, rcLat: 0, travel: 12, mr: 0.45, mrProg: 1, shockForce: 350,
      unused: 0, toe: 0, halfTrack: 0, scrub: 2.5, kpi: 6, caster: 0, trail: 0, anti: 0, casterChange: 0,
      clearance: 1.75, shockEye: 27, shockClear: 1.25, armGap: 0.5, bjRim: 1, width: 64,
    },
  },
};

// Camera presets for the whole-car 3D view, in degrees.
export const CAMS = { iso: { yaw: -46, pitch: 12 }, front: { yaw: 0, pitch: 4 }, side: { yaw: -90, pitch: 4 }, top: { yaw: 0, pitch: 89 } };

// Travel-curve plots, in the order of their tiles: group 'travel' (the wheel's alignment, the Travel curves section)
// and 'ride' (Ride and roll). Each is against wheel travel (in) from the kinematic sweep's points (its key), except
// src 'rate' (lib/sims wheelRateSeries, the spring through the motion ratio) and src 'roll' (lib/geometry
// rollCamberSeries, against body roll in deg).
export const CURVES = [
  { key: 'camber', group: 'travel', title: 'Camber', unit: 'deg, top in is −', short: '°', minSpan: 4, dec: 2, sign: true, sfx: '°', zero: true },
  { key: 'toe', group: 'travel', title: 'Toe', unit: 'deg, toe-in is +', short: '°', minSpan: 1, dec: 2, sign: true, sfx: '°', zero: true },
  { key: 'halfTrack', group: 'travel', title: 'Half-track change', unit: 'in, outboard is +', short: 'in', minSpan: 0.5, dec: 2, sign: true, sfx: ' in', zero: true },
  { key: 'caster', group: 'travel', title: 'Caster', unit: 'deg, top rearward is +', short: '°', minSpan: 2, dec: 2, sign: true, sfx: '°' },
  { key: 'mr', group: 'ride', title: 'Motion ratio', unit: 'shock ÷ wheel', yUnit: 'ratio', short: '', minSpan: 0.2, dec: 3, sign: false, sfx: '' },
  { key: 'rate', group: 'ride', src: 'rate', title: 'Wheel rate', unit: 'lb/in, spring at the wheel', yUnit: 'lb/in', short: 'lb/in', minSpan: 20, dec: 0, sign: false, sfx: ' lb/in', zero: true },
  { key: 'rch', group: 'ride', title: 'Roll center', unit: 'in above ground', short: 'in', minSpan: 4, dec: 1, sign: false, sfx: ' in' },
  { key: 'rollCamber', group: 'ride', src: 'roll', title: 'Camber in roll', unit: 'deg to the ground, top in is −', short: '°', minSpan: 4, dec: 2, sign: true, sfx: '°', zero: true },
];

// localStorage keys (kept from the single-file version so saved designs carry over).
export const STORE_KEYS = { geo: 'baja-aarm-kin-v1', veh: 'baja-aarm-veh', sim: 'baja-aarm-sim', opt: 'baja-aarm-opt-v1', designs: 'baja-aarm-designs-v1' };
// Older homes of vehicle values, read once when `baja-aarm-veh` lacks them (lib/vehicle `readVehicle`).
export const LEGACY_VEHICLE_KEYS = { setup: 'baja-vehicle-setup-v1', drive: 'baja-drivetrain-v1' };

export const MPH = 1.46667; // ft/s per mph
export const GFT = 32.174; // ft/s^2
