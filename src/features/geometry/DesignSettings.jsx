// Design settings that aren't points: the shock and the wheel alignment. Tire sizes live in Vehicle setup.
import { useState } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { KeyValues, Message } from '../../components/ui/display.jsx';
import { NumberField, SelectField } from '../../components/ui/fields.jsx';
import { SHOCKS } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { useStore } from '../../state/store.js';
import { VehicleSetupButton } from '../vehicle/VehicleSetup.jsx';

const SHOCK_OPTIONS = Object.entries(SHOCKS).map(([k, v]) => [k, v.label]);
const ARM_OPTIONS = [['lower', 'Lower arm'], ['upper', 'Upper arm']];

export function ShockTile({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const [msg, setMsg] = useState('');
  const { editGeo, selectShock, setShockArm, fitSag } = useStore.getState();
  const custom = (key, ok) => (v) => { if (!ok(v, g)) return 'Out of range'; editGeo(ax, (gg) => { gg.shock[key] = v; gg.shockId = 'custom'; }, { tag: `shock-${key}` }); return null; };
  return (
    <Tile span={7} spanMd={12} title="Shock" hint="Choosing a preset or moving the lower eye to the other arm also moves the upper eye to hold the sag target; the message says where. Undo reverses it.">
      <div className="field-grid">
        <SelectField id={`${ax}-shockSel`} label="Model" value={g.shockId in SHOCKS ? g.shockId : 'custom'} options={SHOCK_OPTIONS} onChange={(id) => setMsg(selectShock(ax, id))} />
        <SelectField id={`${ax}-shOn`} label="Lower eye on" value={g.shockOn} options={ARM_OPTIONS} onChange={(arm) => setMsg(setShockArm(ax, arm))} />
        <NumberField id={`${ax}-shExt`} label="Extended length" unit="in" step={0.01} value={g.shock.ext} onCommit={custom('ext', (v) => v > 4)} />
        <NumberField id={`${ax}-shStroke`} label="Stroke" unit="in" step={0.01} value={g.shock.stroke} onCommit={custom('stroke', (v, gg) => v > 0.5 && v < gg.shock.ext - 2)} />
        <NumberField id={`${ax}-sagT`} label="Sag target" unit="%" step={1} min={5} max={60} value={g.sagTarget} onCommit={(v) => { editGeo(ax, (gg) => { gg.sagTarget = Math.max(5, Math.min(60, v)); }, { tag: 'sag' }); }} />
        <div className="field field--action"><Button size="sm" onClick={() => setMsg(fitSag(ax))}>Move upper eye to hit sag</Button></div>
      </div>
      <Message>{msg}</Message>
    </Tile>
  );
}

export function AlignmentTile({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const editGeo = useStore((s) => s.editGeo);
  const set = (k) => (v) => { editGeo(ax, (gg) => { gg[k] = v; }, { tag: k }); };
  return (
    <Tile span={5} spanMd={12} title="Wheel" hint="Static camber and toe at ride height. Tire sizes are shared with the drivetrain page, so they're edited in Vehicle setup; a new diameter raises or lowers the whole suspension with the tire." actions={<VehicleSetupButton section="tires">Edit tires</VehicleSetupButton>}>
      <div className="field-grid">
        <NumberField id={`${ax}-staticCamber`} label="Static camber" unit="°" step={0.1} value={g.staticCamber} onCommit={set('staticCamber')} />
        <NumberField id={`${ax}-staticToe`} label="Static toe, + in" unit="°" step={0.05} value={g.staticToe} onCommit={set('staticToe')} />
      </div>
      <KeyValues items={[['Tire', `${fmt(g.tireDia, 1)} × ${fmt(g.tireW, 1)} in`], ['Rim diameter', `${fmt(g.rimDia, 0)} in`]]} />
    </Tile>
  );
}
