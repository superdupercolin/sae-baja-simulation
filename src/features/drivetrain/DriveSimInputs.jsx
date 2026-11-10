// Test inputs for the drivetrain simulations, one card per scenario, for the Settings drawer's Sims tab. The card
// for the scenario picked in the dock is marked. The landing check takes the suspension drop sim's height, which
// has its one home in the app store, so the same field is shown here.
import { Button } from '../../components/ui/Button.jsx';
import { NumberField } from '../../components/ui/fields.jsx';
import { DRIVE_SCENARIO_HINT, DRIVE_SIM_INPUTS, DRIVE_SIM_LIMITS } from '../../lib/driveSims.js';
import { useStore } from '../../state/store.js';
import { useDriveSims } from '../../state/driveSims.js';
import { SettingGroup } from '../vehicle/SettingGroup.jsx';

function Field({ k, label, unit, step }) {
  const v = useDriveSims((s) => s.inputs[k]);
  const [lo, hi] = DRIVE_SIM_LIMITS[k];
  return <NumberField row id={`drive-sim-${k}`} label={label} unit={unit} step={step} min={lo} max={hi} value={v}
    onCommit={(x) => { if (!(x >= lo && x <= hi)) return `Enter ${lo} to ${hi}.`; useDriveSims.getState().setInput(k, x); return ''; }} />;
}

export function DriveSimInputs({ reset = true }) {
  const scenario = useStore((s) => s.scenario);
  return <>
    {DRIVE_SIM_INPUTS.map((g) => <SettingGroup key={g.id} title={g.title} hint={DRIVE_SCENARIO_HINT[g.id]}
      current={g.id === scenario} tag={g.id === scenario ? 'Selected in the dock' : null}>
      {g.inputs.map(([k, label, unit, step]) => <Field key={k} k={k} label={label} unit={unit} step={step} />)}
    </SettingGroup>)}
    {reset && <div className="vehicle-drawer__foot"><Button size="sm" onClick={() => useDriveSims.getState().resetInputs()}>Reset test inputs</Button></div>}
  </>;
}
