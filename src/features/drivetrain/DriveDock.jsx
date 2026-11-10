// The drivetrain page's dock: the same bar as the suspension page's (components/layout/Dock), for its own scenarios.
// Pick the acceleration run or the hill climb, play it as a cursor on the Simulations charts, and open Settings.
import { useEffect } from 'react';
import { Dock, DockPlayback } from '../../components/layout/Dock.jsx';
import { fmt } from '../../lib/format.js';
import { DRIVE_SCENARIOS } from '../../lib/driveSims.js';
import { useDriveSims } from '../../state/driveSims.js';
import { SettingsButton } from '../vehicle/VehicleSetup.jsx';
import { useDrive } from './DriveWorkspace.jsx';

const SPEEDS = [{ value: 1, label: '1×' }, { value: 2, label: '2×' }, { value: 5, label: '5×' }];

export function DriveDock() {
  const scenario = useDriveSims((s) => s.scenario);
  const playing = useDriveSims((s) => s.pb.playing);
  const { setScenario, togglePlay, toStart, setEnd } = useDriveSims.getState();
  const run = useDrive().sims[scenario];
  const end = run.error ? 0 : run.final.time;
  // a new run (design, vehicle, test inputs or scenario changed): playback stops inside it
  useEffect(() => { setEnd(end); }, [run, end, setEnd]);

  return (
    <Dock scenarios={DRIVE_SCENARIOS} scenario={scenario} onScenario={setScenario} running={playing} onPlay={togglePlay}
      resetLabel="Back to the start" onReset={toStart} settings={<SettingsButton className="dock__settings" />}>
      {end > 0 && <Playback end={end} />}
    </Dock>
  );
}

function Playback({ end }) {
  const pb = useDriveSims((s) => s.pb);
  const { seek, setSpeed } = useDriveSims.getState();
  return <DockPlayback range={[0, end]} t={pb.t} onSeek={seek} readout={`${fmt(pb.t, 2)} s`} speeds={SPEEDS} speed={pb.speed} onSpeed={setSpeed} />;
}
