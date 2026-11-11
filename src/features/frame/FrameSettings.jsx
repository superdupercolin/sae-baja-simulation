// The Settings drawer's Frame tab: the two tube types (size and steel), the nodes (free ones by coordinate; pickup
// nodes follow the suspension), each tube's type, and the frame as a file (CSV for a spreadsheet or CAD, JSON).
import { useRef, useState } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { Disclosure, KeyValues, Message } from '../../components/ui/display.jsx';
import { NumberField, NumberInput, Select } from '../../components/ui/fields.jsx';
import { Table } from '../../components/ui/Table.jsx';
import Frame from '../../engine/frame.js';
import { downloadText } from '../../lib/download.js';
import { fmt } from '../../lib/format.js';
import { TUBE_TYPES, TYPE_LIMITS, frameCSV, readFrameFile } from '../../lib/frame.js';
import { useFrame } from '../../state/frame.js';
import { SettingGroup } from '../vehicle/SettingGroup.jsx';

// [key, label, unit shown, step, scale]: E and G show in Msi, yield in ksi (kept in psi)
const TYPE_FIELDS = [['od', 'Outside diameter', 'in', 0.005, 1], ['wall', 'Wall', 'in', 0.001, 1], ['E', 'Elastic modulus E', 'Msi', 0.1, 1e6], ['G', 'Shear modulus G', 'Msi', 0.1, 1e6], ['yield', 'Yield stress', 'ksi', 0.5, 1e3], ['density', 'Density', 'lb/in³', 0.001, 1]];
const HELP = {
  types: 'Every tube is one of two sizes, as the Baja SAE rules group a frame\'s members. The defaults are 4130 chromoly, normalized: a starting point to check against the current rules and the tube you bought. Yield is the parent metal\'s; the welds\' heat-affected zones are weaker and are not modeled.',
  nodes: 'Free nodes are in car coordinates: x forward from the rear axle, y left, z up from the ground. Pickup nodes are at the suspension\'s hardpoints and move with them: change those in the Suspension design.',
  file: 'CSV, one row per tube type, node, pickup node and member (the download shows the format), for a spreadsheet or an export from CAD; or a JSON frame. Opening a file replaces the frame.',
};

export function FrameSettings() {
  const frame = useFrame((s) => s.frame);
  const { setType, setNode, setMemberType, replaceFrame, resetFrame } = useFrame.getState();
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);
  const open = async (file) => {
    if (!file) return;
    try { const err = replaceFrame(readFrameFile(await file.text())); setMsg(err || `Opened ${file.name}.`); } catch (e) { setMsg(`Can't open ${file.name}: ${e.message}`); }
    fileRef.current.value = '';
  };
  const free = frame.nodes.filter((n) => !n.pickup), picks = frame.nodes.filter((n) => n.pickup);
  return <>
    {TUBE_TYPES.map((t) => {
      const type = frame.types[t];
      let tube = null;
      try { tube = Frame.tube(type.od, type.wall); } catch { /* shown as invalid by the inputs */ }
      return <SettingGroup key={t} title={`${type.label} tubes`} hint={HELP.types}>
        {TYPE_FIELDS.map(([key, label, unit, step, scale]) => <NumberField key={key} row label={label} unit={unit} step={step} value={type[key] / scale} min={TYPE_LIMITS[key][0] / scale} max={TYPE_LIMITS[key][1] / scale} onCommit={(v) => setType(t, key, v * scale)} />)}
        {tube && <KeyValues items={[['Area', `${fmt(tube.A, 4)} in²`], ['Second moment I', `${fmt(tube.I, 5)} in⁴`], ['Weight', `${fmt(tube.A * type.density * 12, 3)} lb/ft`], ['Tubes of this type', String(frame.members.filter((m) => m.type === t).length)]]} />}
      </SettingGroup>;
    })}
    <SettingGroup title="Nodes" hint={HELP.nodes}>
      <Disclosure summary={`Free nodes (${free.length})`}>
        <Table variant="inputs" className="frame-nodes">
          <thead><tr><th scope="col">Node</th><th scope="col">x</th><th scope="col">y</th><th scope="col">z</th></tr></thead>
          <tbody>{free.map((n) => <tr key={n.id}><th scope="row">{n.id}</th>
            {['x', 'y', 'z'].map((a) => <td key={a}><NumberInput size="sm" label={`${n.id} ${a}`} value={n[a]} step={0.25} onCommit={(v) => setNode(n.id, a, v)} /></td>)}
          </tr>)}</tbody>
        </Table>
      </Disclosure>
      <Disclosure summary={`Suspension pickups (${picks.length})`}>
        <Table className="frame-nodes">
          <tbody>{picks.map((n) => <tr key={n.id}><th scope="row">{n.id}</th><td>{n.pickup.axle} {n.pickup.point}, {n.pickup.side}{n.on !== undefined ? `, on a bracket to ${n.on}` : ''}</td></tr>)}</tbody>
        </Table>
      </Disclosure>
    </SettingGroup>
    <SettingGroup title="Tubes" hint="Each tube's size. Add or remove tubes and nodes by opening a frame file.">
      <Disclosure summary={`Tubes (${frame.members.length})`}>
        <Table variant="inputs" className="frame-members">
          <thead><tr><th scope="col">Tube</th><th scope="col">Joins</th><th scope="col">Type</th></tr></thead>
          <tbody>{frame.members.map((m) => <tr key={m.id}><th scope="row" title={m.group}>{m.id}</th><td>{m.i} – {m.j}</td>
            <td><Select size="sm" label={`${m.id} type`} value={m.type} onChange={(v) => setMemberType(m.id, v)} options={TUBE_TYPES.map((t) => [t, frame.types[t].label])} /></td></tr>)}</tbody>
        </Table>
      </Disclosure>
    </SettingGroup>
    <SettingGroup title="Frame file" hint={HELP.file}>
      <div className="frame-file">
        <Button size="sm" onClick={() => fileRef.current.click()}>Open file</Button>
        <Button size="sm" onClick={() => downloadText('baja-frame.csv', frameCSV(frame), 'text/csv')}>Download CSV</Button>
        <Button size="sm" onClick={() => downloadText('baja-frame.json', JSON.stringify({ app: 'baja-design-tools', kind: 'frame', frame }, null, 1), 'application/json')}>Download JSON</Button>
        <Button size="sm" onClick={() => { resetFrame(); setMsg('Back to the default frame.'); }}>Default frame</Button>
        <input ref={fileRef} type="file" accept=".csv,.json,text/csv,application/json" hidden onChange={(e) => open(e.target.files[0])} />
      </div>
      {msg && <Message>{msg}</Message>}
    </SettingGroup>
  </>;
}
