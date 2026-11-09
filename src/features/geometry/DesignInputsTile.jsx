import { VehicleSetupButton } from '../vehicle/VehicleSetup.jsx';
// Every input of one design: shock, wheel, steering or toe link, hardpoints, plus setup import/export.
import { useMemo, useState } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { Button, IconButton } from '../../components/ui/Button.jsx';
import { Disclosure, KeyValues, Message, Note } from '../../components/ui/display.jsx';
import { NumberField, NumberInput, RangeField, SelectField } from '../../components/ui/fields.jsx';
import { HARDPOINTS, NAME, SHOCKS } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { derivedValues, sweepCsv } from '../../lib/geometry.js';
import { useStore } from '../../state/store.js';

const SHOCK_OPTIONS = Object.entries(SHOCKS).map(([k, v]) => [k, v.label]);
const ARM_OPTIONS = [['lower', 'Lower arm'], ['upper', 'Upper arm']];

export function DesignInputsTile({ ax }) {
  const fr = ax === 'front';
  const [copyMsg, setCopyMsg] = useState('');
  const [loadOpen, setLoadOpen] = useState(false);
  const [loadText, setLoadText] = useState('');
  const [loadMsg, setLoadMsg] = useState('');
  const [msgs, setMsgs] = useState({ shock: '', bump: '' });
  const g = useStore((s) => s.geo[ax]);
  const { resetDesign, loadSetup } = useStore.getState();

  const copy = async (text, ok) => {
    try { await navigator.clipboard.writeText(text); setCopyMsg(ok); }
    catch { setLoadText(text); setLoadOpen(true); setCopyMsg('Clipboard is blocked here. The text is in the box below; select and copy it.'); }
  };

  return (
    <Tile flush>
      <Disclosure size="lg" summary={`${NAME[ax]} design inputs`} hint={`Shock, wheel, ${fr ? 'steering' : 'toe link'}, hardpoints`}>
        <div className="cards">
          <ShockCard ax={ax} msg={msgs.shock} setMsg={(shock) => setMsgs((m) => ({ ...m, shock }))} />
          <WheelCard ax={ax} />
          <SteeringCard ax={ax} msg={msgs.bump} setMsg={(bump) => setMsgs((m) => ({ ...m, bump }))} />
        </div>
        <div>
          <h4>Derived at ride height</h4>
          <Derived ax={ax} />
        </div>
        <div>
          <h4>Hardpoints, left corner</h4>
          <Note>X forward, Y outboard from centerline, Z up from ground at ride height. Origin on this axle's centerline. The right corner mirrors these.</Note>
          <HardpointTable ax={ax} />
        </div>
        <div className="actions">
          <IconButton size="sm" icon="reset" label={`Reset ${ax} design`} onClick={() => { resetDesign(ax); setMsgs({ shock: '', bump: '' }); }} />
          <Button size="sm" onClick={() => copy(JSON.stringify({ design: ax, ...g }, null, 1), `Copied the ${ax} setup.`)}>Copy setup JSON</Button>
          <Button size="sm" onClick={() => { const M = useStore.getState().models[ax]; copy(sweepCsv(M), `Copied ${M.sw.pts.length} rows for the ${ax} design.`); }}>Copy sweep CSV</Button>
          <Message>{copyMsg}</Message>
        </div>
        <Disclosure summary="Load setup JSON" open={loadOpen} onToggle={setLoadOpen}>
          <textarea className="ctl ctl--text" value={loadText} onChange={(e) => setLoadText(e.target.value)} placeholder='Paste JSON copied from "Copy setup JSON"' aria-label={`${NAME[ax]} setup JSON`} />
          <div className="actions">
            <Button size="sm" onClick={() => setLoadMsg(loadSetup(ax, loadText))}>Load into {ax} design</Button>
            <Message>{loadMsg}</Message>
          </div>
        </Disclosure>
        <Disclosure summary="Sweep table">
          <SweepTable ax={ax} />
        </Disclosure>
      </Disclosure>
    </Tile>
  );
}

function Card({ title, children }) {
  return <div className="card"><h4>{title}</h4>{children}</div>;
}

function ShockCard({ ax, msg, setMsg }) {
  const g = useStore((s) => s.geo[ax]);
  const { editGeo, selectShock, setShockArm, fitSag } = useStore.getState();
  const custom = (apply) => (v) => { editGeo(ax, (gg) => { if (apply(gg, v) === false) return false; gg.shockId = 'custom'; }); };
  return (
    <Card title="Shock">
      <SelectField id={`${ax}-shockSel`} label="Model" value={g.shockId in SHOCKS ? g.shockId : 'custom'} options={SHOCK_OPTIONS} onChange={(id) => setMsg(selectShock(ax, id))} />
      <div className="field-grid field-grid--narrow">
        <NumberField id={`${ax}-shExt`} label="Extended length" unit="in" step={0.01} value={g.shock.ext} onCommit={custom((gg, v) => { if (!(v > 4)) return false; gg.shock.ext = v; })} />
        <NumberField id={`${ax}-shStroke`} label="Stroke" unit="in" step={0.01} value={g.shock.stroke} onCommit={custom((gg, v) => { if (!(v > 0.5 && v < gg.shock.ext - 2)) return false; gg.shock.stroke = v; })} />
        <SelectField id={`${ax}-shOn`} label="Lower eye on" value={g.shockOn} options={ARM_OPTIONS} onChange={(arm) => setMsg(setShockArm(ax, arm))} />
        <NumberField id={`${ax}-sagT`} label="Sag target" unit="%" step={1} min={5} max={60} value={g.sagTarget} onCommit={(v) => { editGeo(ax, (gg) => { gg.sagTarget = Math.max(5, Math.min(60, v)); }); }} />
      </div>
      <div><Button size="sm" onClick={() => setMsg(fitSag(ax))}>Move upper eye to hit sag</Button></div>
      <Message>{msg}</Message>
    </Card>
  );
}

const WHEEL = [
  ['staticCamber', 'Static camber', '°', 0.1, () => true],
  ['staticToe', 'Static toe, + in', '°', 0.05, () => true],
];

function WheelCard({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const editGeo = useStore((s) => s.editGeo);
  return (
    <Card title="Wheel">
      <KeyValues items={[['Tire diameter', `${fmt(g.tireDia, 1)} in`], ['Tire width', `${fmt(g.tireW, 1)} in`], ['Rim diameter', `${fmt(g.rimDia, 0)} in`]]} />
      <div><VehicleSetupButton section="tires">Edit tires in vehicle setup</VehicleSetupButton></div>
      <div className="field-grid field-grid--narrow">
        {WHEEL.map(([k, label, unit, step, ok]) => (
          <NumberField key={k} id={`${ax}-${k}`} label={label} unit={unit} step={step} value={g[k]} onCommit={(v) => { if (ok(v)) editGeo(ax, (gg) => { gg[k] = v; }); }} />
        ))}
      </div>
    </Card>
  );
}

function SteeringCard({ ax, msg, setMsg }) {
  const fr = ax === 'front';
  const rack = useStore((s) => s.rack);
  const { setRack, minimizeBumpSteer } = useStore.getState();
  return (
    <Card title={fr ? 'Steering' : 'Toe link'}>
      {fr ? (
        <>
          <RangeField label="Rack travel" min={-200} max={200} value={Math.round(rack * 100)} onChange={(v) => setRack(v / 100)} output={`${fmt(rack, 2, true)} in`} />
          <Note>+ moves the rack toward the car's left, which steers right with this rear-steer layout.</Note>
        </>
      ) : (
        <Note>The toe link's inner end is fixed to the frame, so its position alone sets how toe changes with travel.</Note>
      )}
      <div><Button size="sm" onClick={() => setMsg(minimizeBumpSteer(ax))}>{fr ? 'Minimize bump steer' : 'Minimize toe change'}</Button></div>
      <Message>{msg}</Message>
    </Card>
  );
}

function Derived({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const M = useStore((s) => s.models[ax]);
  const items = useMemo(() => derivedValues(ax, g, M), [ax, g, M]);
  return <KeyValues items={items} />;
}

function HardpointTable({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const setHardpoint = useStore((s) => s.setHardpoint);
  return (
    <div className="table-wrap">
      <table className="table table--inputs">
        <thead><tr><th>Point</th><th>X</th><th>Y</th><th>Z</th></tr></thead>
        <tbody>
          {HARDPOINTS(ax).map(([k, label]) => {
            const p = k === 'wc' ? g.wc : g.pts[k];
            return (
              <tr key={k}>
                <td className="table__label">{label}</td>
                {[0, 1, 2].map((i) => (
                  <td key={i}>
                    <NumberInput solo id={`${ax}-hp-${k}-${i}`} step={0.05} value={+p[i].toFixed(3)} label={`${label} ${'XYZ'[i]}`} onCommit={(v) => setHardpoint(ax, k, i, v)} />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SweepTable({ ax }) {
  const M = useStore((s) => s.models[ax]);
  const p = M.sw.pts, c0 = M.sw.s0.cp[1];
  const step = Math.max(1, Math.round(p.length / 24));
  const rows = p.filter((_, i) => i % step === 0 || i === p.length - 1);
  return (
    <div className="table-wrap">
      <table className="table table--numeric">
        <thead><tr><th>Travel (in)</th><th>Camber (°)</th><th>Toe (°)</th><th>Shock (in)</th><th>Motion ratio</th><th>Half-track Δ (in)</th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.travel}>
              <td>{fmt(s.travel, 2, true)}</td><td>{fmt(s.camber, 2, true)}</td><td>{fmt(s.toe, 3, true)}</td>
              <td>{fmt(s.shockLen, 2)}</td><td>{fmt(s.mr, 3)}</td><td>{fmt(s.cp[1] - c0, 2, true)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
