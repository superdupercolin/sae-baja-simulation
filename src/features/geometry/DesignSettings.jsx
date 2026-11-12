// Design inputs that aren't points, for the Design tab of Settings: the shock (model, mounting, length, sag target),
// its spring and damping (with the rates they give) and the wheel alignment. Rows of label / control (row fields).
import { useState } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { KeyValues, Message } from '../../components/ui/display.jsx';
import { NumberField, SelectField } from '../../components/ui/fields.jsx';
import { SHOCKS, TUNING_LIMITS } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { useStore } from '../../state/store.js';

const SHOCK_OPTIONS = Object.entries(SHOCKS).map(([k, v]) => [k, v.label]);
const ARM_OPTIONS = [['lower', 'Lower arm'], ['upper', 'Upper arm']];
const TUNING = [['prog', 'Spring progression', '×', 0.1], ['zetaC', 'Compression damping', 'ζ', 0.05], ['zetaR', 'Rebound damping', 'ζ', 0.05]];

export const SHOCK_HINT = 'Choosing a preset or moving the lower eye to the other arm also moves the upper eye to hold the sag target; the message says where. Undo reverses it.';
export const TUNING_HINT = "Progression is the air spring's force at full stroke compared with a straight line through its ride-height force (volume spacers raise it). Damping is a ratio (ζ) of critical damping at ride height. Both are estimates; replace them with shock dyno data when you have it.";
export const WHEEL_HINT = 'Static camber and toe at ride height. Tire sizes are on the Vehicle tab; a new diameter raises or lowers the whole suspension with the tire.';

export function ShockFields({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const [msg, setMsg] = useState('');
  const { editGeo, selectShock, setShockArm, fitSag } = useStore.getState();
  const custom = (key, ok) => (v) => { if (!ok(v, g)) return 'Out of range'; editGeo(ax, (gg) => { gg.shock[key] = v; gg.shockId = 'custom'; }, { tag: `shock-${key}` }); return null; };
  return <>
      <SelectField row id={`${ax}-shockSel`} label="Model" value={g.shockId in SHOCKS ? g.shockId : 'custom'} options={SHOCK_OPTIONS} onChange={(id) => setMsg(selectShock(ax, id))} />
      {g.arch !== 'trailing-links' && <SelectField row id={`${ax}-shOn`} label="Lower eye on" value={g.shockOn} options={ARM_OPTIONS} onChange={(arm) => setMsg(setShockArm(ax, arm))} />}
      <NumberField row id={`${ax}-shExt`} label="Extended length" unit="in" step={0.01} value={g.shock.ext} onCommit={custom('ext', (v) => v > 4)} />
      <NumberField row id={`${ax}-shStroke`} label="Stroke" unit="in" step={0.01} value={g.shock.stroke} onCommit={custom('stroke', (v, gg) => v > 0.5 && v < gg.shock.ext - 2)} />
      <NumberField row id={`${ax}-sagT`} label="Sag target" unit="%" step={1} min={5} max={60} value={g.sagTarget} onCommit={(v) => { editGeo(ax, (gg) => { gg.sagTarget = Math.max(5, Math.min(60, v)); }, { tag: 'sag' }); }} />
      <div className="setting-group__action"><Button size="sm" onClick={() => setMsg(fitSag(ax))}>Move upper eye to hit sag</Button></div>
    <Message>{msg}</Message>
  </>;
}

// Spring progression and damping, with the rates they give at ride height.
export function TuningFields({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const A = useStore((s) => s.sims.ax?.[ax]);
  return <>
      {TUNING.map(([k, label, unit, step]) => (
        <NumberField row key={k} id={`${ax}-${k}`} label={label} unit={unit} step={step} min={TUNING_LIMITS[k][0]} max={TUNING_LIMITS[k][1]} value={g[k]} onCommit={(v) => useStore.getState().setTuning(ax, k, v)} />
      ))}
    {A && <KeyValues items={[
      ['Wheel rate', `${fmt(A.kw, 1)} lb/in`], ['Ride frequency', `${fmt(A.freq, 2)} Hz`], ['Shock force at sag', `${fmt(A.Fsag, 0)} lb`],
      ['Compression coefficient', `${fmt(A.cComp, 1)} lb·s/in`], ['Rebound coefficient', `${fmt(A.cReb, 1)} lb·s/in`],
    ]} />}
  </>;
}

export function AlignmentFields({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const set = (k) => (v) => { useStore.getState().editGeo(ax, (gg) => { gg[k] = v; }, { tag: k }); };
  return (
    <>
      <NumberField row id={`${ax}-staticCamber`} label="Static camber" unit="°" step={0.1} value={g.staticCamber} onCommit={set('staticCamber')} />
      <NumberField row id={`${ax}-staticToe`} label="Static toe, + in" unit="°" step={0.05} value={g.staticToe} onCommit={set('staticToe')} />
    </>
  );
}
