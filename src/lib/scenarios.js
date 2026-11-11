import { DRIVE_SCENARIOS, DRIVE_SCENARIO_HINT } from './driveSims.js';

// One global selection for every response plot and playback.
export const SCENARIOS = [
  { value: 'static', label: 'Static', title: 'Ride height and static equilibrium' },
  { value: 'heave', label: 'Bump', title: 'Suspension response to a road bump' },
  { value: 'roll', label: 'Roll', title: 'Body roll response to opposite road inputs' },
  { value: 'drop', label: 'Drop', title: 'Free fall, touchdown and recovery' },
  { value: 'corner', label: 'Corner', title: 'Steady cornering speed sweep' },
  { value: 'brake', label: 'Brake', title: 'Braking load transfer and pitch response' },
  ...DRIVE_SCENARIOS,
];

// What each scenario does, for its info tips.
export const SCENARIO_HINT = {
  ...DRIVE_SCENARIO_HINT,
  static: 'Steady equilibrium at ride height, played on the same timeline as the other scenarios.',
  heave: 'Both sides cross a smooth road bump; the rear axle follows after the wheelbase delay.',
  roll: 'Left wheels cross a smooth rise while right wheels cross an equal dip, exciting body roll.',
  drop: 'Free fall followed by touchdown and suspension recovery.',
  corner: 'Steady-state cornering swept over 3 seconds from rest to the final speed or first wheel lift. This is a speed sweep, not a transient steering maneuver.',
  brake: 'Braking ramps up and holds, transferring load forward and pitching the body.',
};

// Test inputs (sim settings keys) in groups for the Settings drawer: [key, label, unit, step]. Bump and roll share the road.
export const SCENARIO_INPUTS = [
  { id: 'drop', title: 'Drop', for: ['drop'], inputs: [['H', 'Drop height', 'ft', 0.5], ['pitch0', 'Nose-up pitch', '°', 0.5]] },
  { id: 'road', title: 'Bump and roll', for: ['heave', 'roll'], inputs: [['roadHeight', 'Road height', 'in', 0.25], ['roadDuration', 'Bump duration', 's', 0.1], ['roadSpeed', 'Speed', 'mph', 1]] },
  { id: 'corner', title: 'Corner', for: ['corner'], inputs: [['R', 'Turn radius', 'ft', 5], ['V', 'Final speed', 'mph', 1]] },
  { id: 'brake', title: 'Brake', for: ['brake'], inputs: [['brakeSpeed', 'Initial speed', 'mph', 1], ['brake', 'Braking', 'g', 0.05], ['brakeRise', 'Apply over', 's', 0.1]] },
];
