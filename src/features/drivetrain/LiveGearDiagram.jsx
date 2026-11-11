import { rowAt } from '../../lib/driveSims.js';
import { useStore } from '../../state/store.js';
import { GearDiagram } from './GearDiagram.jsx';

// The shaft layout with its CVT at the ratio of the selected run at the dock's playback time, or at its launch ratio
// in a test without one (always one ratio, so the drawing keeps its size from test to test).
export function LiveGearDiagram(props) {
  const t = useStore(s => s.pb.t);
  const run = useStore(s => s.sims.powertrain?.[s.scenario]);
  return <GearDiagram {...props} ratio={rowAt(run, t)?.cvt ?? props.c.low} />;
}
