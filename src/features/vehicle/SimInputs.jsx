// Test inputs for the suspension sims (drop height, turn radius, road bump, braking), one card per scenario, for the
// Settings drawer. The card for the scenario picked in the motion dock is marked.
import { Button } from '../../components/ui/Button.jsx';
import { NumberField } from '../../components/ui/fields.jsx';
import { SIM_LIMITS } from '../../lib/constants.js';
import { SCENARIO_HINT, SCENARIO_INPUTS } from '../../lib/scenarios.js';
import { useStore } from '../../state/store.js';
import { SettingGroup } from './SettingGroup.jsx';

export function SimField({ k, label, unit, step }) {
  const v = useStore((s) => s.sim[k]);
  const [lo, hi] = SIM_LIMITS[k];
  return <NumberField row id={`sim-${k}`} label={label} unit={unit} step={step} min={lo} max={hi} value={v}
    onCommit={(x) => { if (!(x >= lo && x <= hi)) return `Enter ${lo} to ${hi}.`; useStore.getState().setSim(k, x); return ''; }} />;
}

export function SimInputs({ reset = true }) {
  const scenario = useStore((s) => s.scenario);
  const keys = SCENARIO_INPUTS.flatMap((g) => g.inputs.map((i) => i[0]));
  return <>
    {SCENARIO_INPUTS.map((g) => {
      const current = g.for.includes(scenario);
      return <SettingGroup key={g.id} title={g.title} hint={g.for.map((v) => SCENARIO_HINT[v]).join(' ')}
        current={current} tag={current ? 'Selected in the dock' : null}>
        {g.inputs.map(([k, label, unit, step]) => <SimField key={k} k={k} label={label} unit={unit} step={step} />)}
      </SettingGroup>;
    })}
    {reset && <div className="vehicle-drawer__foot"><Button size="sm" onClick={() => useStore.getState().resetSim(keys)}>Reset test inputs</Button></div>}
  </>;
}
