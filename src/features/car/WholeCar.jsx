import { Bento } from '../../components/layout/Bento.jsx';
import { useCurrents, useRollAxis } from '../../hooks/useSuspension.js';
import { CarView } from './CarView.jsx';
import { Readouts } from './Readouts.jsx';

// Play, pause, ride height and bump/roll are in the floating MotionDock.
export function WholeCar({ viewControls }) {
  const cur = useCurrents();
  const ra = useRollAxis(cur);
  return (
    <Bento className="geo-main whole-car" aria-label="Whole car geometry">
      <CarView cur={cur} ra={ra} viewControls={viewControls} />
      <Readouts />
    </Bento>
  );
}
