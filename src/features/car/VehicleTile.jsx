import { Tile } from '../../components/layout/Bento.jsx';
import { IconButton } from '../../components/ui/Button.jsx';
import { Note } from '../../components/ui/display.jsx';
import { NumberField } from '../../components/ui/fields.jsx';
import { VEH_LIMITS } from '../../lib/constants.js';
import { useStore } from '../../state/store.js';

const FIELDS = [
  ['wb', 'Wheelbase', 'in', 0.5], ['weight', 'Weight with driver', 'lb', 5],
  ['cgh', 'CG height', 'in', 0.5], ['fpct', 'Front weight', '%', 0.5],
];

export function VehicleTile() {
  const veh = useStore((s) => s.veh);
  const { setVeh, resetVeh } = useStore.getState();
  return (
    <Tile span={4} spanMd={6} title="Vehicle weight and CG" actions={<IconButton size="sm" icon="reset" label="Reset vehicle values" onClick={resetVeh} />}>
      <div className="field-grid">
        {FIELDS.map(([k, label, unit, step]) => (
          <NumberField key={k} id={`veh-${k}`} label={label} unit={unit} step={step} min={VEH_LIMITS[k][0]} max={VEH_LIMITS[k][1]} value={veh[k]} onCommit={(v) => setVeh(k, v)} />
        ))}
      </div>
      <Note>Starting values are estimates from published Baja reports: CG 18 to 25 in high, 40 to 46% of weight on the front. Replace them with your car's measured numbers.</Note>
    </Tile>
  );
}
