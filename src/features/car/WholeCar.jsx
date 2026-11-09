import { Bento, Section } from '../../components/layout/Bento.jsx';
import { IconButton } from '../../components/ui/Button.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { useCurrents, useRollAxis } from '../../hooks/useSuspension.js';
import { useStore } from '../../state/store.js';
import { CarView } from './CarView.jsx';
import { Readouts } from './Readouts.jsx';
import { VehicleTile } from './VehicleTile.jsx';

const MODES = [
  { value: 'heave', label: 'Bump', title: 'Left and right wheels move together' },
  { value: 'roll', label: 'Roll', title: 'Left and right wheels move opposite each other' },
];

export function WholeCar() {
  const mode = useStore((s) => s.mode);
  const playing = useStore((s) => s.playing);
  const { setMode, togglePlay, toRideHeight } = useStore.getState();
  const cur = useCurrents();
  const ra = useRollAxis(cur);

  return (
    <Section
      id="sec-car"
      title="Whole car"
      hint="Both suspensions on one chassis. Move each axle with its slider, or play both."
      actions={
        <>
          <Segmented label="Wheel motion" options={MODES} value={mode} onChange={setMode} />
          <IconButton variant="primary" icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} onClick={togglePlay} />
          <IconButton icon="reset" label="Back to ride height" onClick={toRideHeight} />
        </>
      }
    >
      <Bento>
        <CarView cur={cur} ra={ra} />
        <Readouts cur={cur} ra={ra} />
        <VehicleTile />
      </Bento>
    </Section>
  );
}
