import { Bento, Section } from '../../components/layout/Bento.jsx';
import { useCurrents, useRollAxis } from '../../hooks/useSuspension.js';
import { CarView } from './CarView.jsx';
import { Readouts } from './Readouts.jsx';

// Play, pause, ride height and bump/roll are in the floating MotionDock.
export function WholeCar() {
  const cur = useCurrents();
  const ra = useRollAxis(cur);
  return (
    <Section id="sec-car" title="Whole car" hint="Both suspensions on one chassis, with the roll axis and CG. Move each axle with its slider, or use the bar at the bottom of the page to play bump, roll, the drop or the turn. Vehicle weight and CG are in Vehicle setup.">
      <Bento>
        <CarView cur={cur} ra={ra} />
        <Readouts cur={cur} ra={ra} />
      </Bento>
    </Section>
  );
}
