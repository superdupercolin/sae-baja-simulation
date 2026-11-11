// The Settings drawer's Frame tab: the two tube types (size and steel), the nodes (free ones by coordinate; pickup
// nodes follow the suspension), the layout (split a tube at a node, add a tube or a node, remove a tube: both sides at
// once by default, lib/frame), each tube's type, and the frame as a file (CSV for a spreadsheet or CAD, JSON).
import { useRef, useState } from 'react';
import { Button, IconButton } from '../../components/ui/Button.jsx';
import { Disclosure, KeyValues, Message } from '../../components/ui/display.jsx';
import { Field, NumberField, NumberInput, Select, SelectField, Switch } from '../../components/ui/fields.jsx';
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
  layout: 'Change which tubes the frame has. Split a tube at a node to join something to it there (a suspension pivot on the roll hoop, say); add a tube between two nodes; add a free node to start a new tube from. Remove a tube with its row\'s delete button below. With both sides on, each edit is made on the other side too, at the twin node or tube (the same pickup on the other side, or the free node at y mirrored). A tube is drawn straight between its nodes: split it at a node that lies on it.',
  file: 'CSV, one row per tube type, node, pickup node and member (the download shows the format), for a spreadsheet or an export from CAD; or a JSON frame. Opening a file replaces the frame.',
};

// The layout card: split, add a tube, add a node. Its message says what happened or what is wrong.
function LayoutEditor({ frame, both, setBoth, say }) {
  const pick = useFrame((s) => s.pick);
  const { splitTube, addTube, addNode } = useFrame.getState();
  const tubes = frame.members.map((m) => [m.id, `${m.id}, ${m.group || 'tube'}`]);
  const nodes = frame.nodes.filter((n) => n.on === undefined).map((n) => [n.id, n.id]);
  const first = (list, v) => (list.some(([k]) => k === v) ? v : list[0]?.[0] ?? '');
  const [tube, setTube] = useState(null), [at, setAt] = useState(null);
  const [from, setFrom] = useState(null), [to, setTo] = useState(null), [type, setTypeOf] = useState('secondary');
  const [xyz, setXyz] = useState([0, 15, 20]);
  // the tube picked on the Frame page (or in the table) is the one to split, until another is chosen here
  const tubeId = first(tubes, tube ?? pick), atId = first(nodes, at), fromId = first(nodes, from), toId = first(nodes, to ?? nodes[1]?.[0]);
  const done = (err, ok) => say(err || ok);
  return <>
    <Switch checked={both} onChange={setBoth}>Both sides</Switch>
    <SelectField row label="Tube to split" size="sm" value={tubeId} onChange={setTube} options={tubes} />
    <Field row label="At node">
      <span className="frame-edit">
        <Select label="Node to split it at" size="sm" value={atId} onChange={setAt} options={nodes} />
        <Button size="sm" onClick={() => done(splitTube(tubeId, atId, both), `Split ${tubeId} at ${atId}${both ? ', and its twin' : ''}.`)}>Split</Button>
      </span>
    </Field>
    <Field row label="New tube">
      <span className="frame-edit">
        <Select label="From node" size="sm" value={fromId} onChange={setFrom} options={nodes} />
        <Select label="To node" size="sm" value={toId} onChange={setTo} options={nodes} />
      </span>
    </Field>
    <Field row label="Its size">
      <span className="frame-edit">
        <Select label="New tube's type" size="sm" value={type} onChange={setTypeOf} options={TUBE_TYPES.map((t) => [t, frame.types[t].label])} />
        <Button size="sm" onClick={() => done(addTube(fromId, toId, type, both), `Added a tube from ${fromId} to ${toId}${both ? ', and its twin' : ''}.`)}>Add tube</Button>
      </span>
    </Field>
    <Field row label="New node (in)">
      <span className="frame-edit">
        {['x', 'y', 'z'].map((a, k) => <NumberInput key={a} size="sm" label={`New node ${a}`} value={xyz[k]} step={0.25} onCommit={(v) => setXyz(xyz.map((w, i) => (i === k ? v : w)))} />)}
        <Button size="sm" onClick={() => done(addNode(xyz, both), `Added a node at (${xyz.join(', ')}) in${both && xyz[1] ? ' and its twin' : ''}: join it with a tube.`)}>Add</Button>
      </span>
    </Field>
  </>;
}

export function FrameSettings() {
  const frame = useFrame((s) => s.frame);
  const { setType, setNode, setMemberType, replaceFrame, resetFrame, removeTube } = useFrame.getState();
  const [msg, setMsg] = useState(''), [edit, setEdit] = useState(''), [both, setBoth] = useState(true);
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
    <SettingGroup title="Layout" hint={HELP.layout}>
      <LayoutEditor frame={frame} both={both} setBoth={setBoth} say={setEdit} />
      {edit && <Message>{edit}</Message>}
    </SettingGroup>
    <SettingGroup title="Tubes" hint="Each tube's size; the delete button removes a tube (and its twin with both sides on), and any free node it leaves joined to nothing.">
      <Disclosure summary={`Tubes (${frame.members.length})`}>
        <Table variant="inputs" className="frame-members">
          <thead><tr><th scope="col">Tube</th><th scope="col">Joins</th><th scope="col">Type</th><th scope="col"><span className="visually-hidden">Remove</span></th></tr></thead>
          <tbody>{frame.members.map((m) => <tr key={m.id}><th scope="row" title={m.group}>{m.id}</th><td>{m.i} – {m.j}</td>
            <td><Select size="sm" label={`${m.id} type`} value={m.type} onChange={(v) => setMemberType(m.id, v)} options={TUBE_TYPES.map((t) => [t, frame.types[t].label])} /></td>
            <td><IconButton size="sm" icon="trash" label={`Remove ${m.id}${both ? ' and its twin' : ''}`} onClick={() => { const err = removeTube(m.id, both); setEdit(err || `Removed ${m.id}${both ? ' and its twin' : ''}.`); }} /></td></tr>)}</tbody>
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
