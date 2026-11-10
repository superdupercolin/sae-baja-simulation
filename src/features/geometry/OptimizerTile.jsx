// Target-based hardpoint optimizer for one design. A run's result is previewed (dashed in the drawing and the travel
// curves, with its target values, point moves and design checks here) until it is applied or discarded.
import { Fragment, useMemo, useState } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Disclosure, Message, Note, Status } from '../../components/ui/display.jsx';
import { Checkbox, NumberField, NumberInput, Select, Switch } from '../../components/ui/fields.jsx';
import { axleChecks } from '../../lib/checks.js';
import { AXES, HARDPOINTS, NAME } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { heightsForRollAxis, rollAxisFromHeights } from '../../lib/geometry.js';
import { OPT, activeVars, canChange, optContext, useStore } from '../../state/store.js';

const STATE_LABEL = { good: 'pass', warn: 'check', crit: 'fail' };
const KIND_OPTIONS = { goal: 'Goal', min: 'At least', max: 'At most', minimize: 'Minimize' };
const PRI_OPTIONS = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const NEEDS = { bj: 'ball joints', sv: 'the arm pivot axes to tilt', track: 'the track' };
const stepOf = (t) => (t.dec >= 3 ? 0.01 : t.dec === 0 ? 5 : t.unit === '°' ? 0.5 : 0.25);

// A target's value with its status: pass, outside a soft target (check) or breaking a hard limit (fail)
function TargetValue({ t, v }) {
  if (v === null) return <span className="table__text">n/a</span>;
  if (v === undefined || !isFinite(v)) return '–';
  const txt = `${fmt(v, t.dec, !!t.sign)}${t.unit ? (t.unit === '°' || t.unit === '%' || t.unit === '×' ? t.unit : ` ${t.unit}`) : ''}`;
  if (!t.on) return txt;
  const ok = OPT.met(t, v);
  const state = ok ? 'good' : t.hard ? 'crit' : 'warn';
  return <>{txt}<Status size="sm" state={state} label={ok ? 'met' : t.hard ? 'breaks a hard limit' : 'outside tolerance'} /></>;
}

function CheckValue({ row }) {
  return <>{row.value}{row.state !== 'good' && <Status size="sm" state={row.state} label={STATE_LABEL[row.state]} />}</>;
}

// Roll center heights at ride height for both axles, wheels straight: the car-level roll axis comes from these
function useRideRC() {
  const geo = useStore((s) => s.geo);
  const veh = useStore((s) => s.veh);
  const sim = useStore((s) => s.sim);
  return useMemo(() => Object.fromEntries(AXES.map((a) => {
    const m = OPT.metrics(geo[a], optContext(a, veh, sim));
    return [a, m ? m.rch : NaN];
  })), [geo, veh, sim]);
}

// Sets both axles' roll center goals from a roll axis slope and roll moment arm
function RollAxisHelper() {
  const veh = useStore((s) => s.veh);
  const rc = useRideRC();
  const now = useMemo(() => rollAxisFromHeights(rc.front, rc.rear, veh), [rc, veh]);
  const [slope, setSlope] = useState(null);
  const [arm, setArm] = useState(null);
  const [msg, setMsg] = useState('');
  // until edited, the fields follow the current design
  const sl = slope ?? +now.slope.toFixed(2), am = arm ?? +now.arm.toFixed(2);
  const h = heightsForRollAxis(sl, am, veh);
  const apply = () => {
    const { setOptTarget } = useStore.getState();
    setOptTarget('front', 'rch', { goal: +h.rf.toFixed(2), on: true });
    setOptTarget('rear', 'rch', { goal: +h.rr.toFixed(2), on: true });
    setMsg(`Roll center goals set: front ${fmt(h.rf, 2)} in, rear ${fmt(h.rr, 2)} in. Run each axle's optimizer to reach them.`);
  };
  return (
    <Disclosure className="opt-axis" summary="Roll axis helper: both roll center goals from a roll axis">
      <p className="note">
        Now {fmt(now.slope, 2, true)}° slope (+ = front higher) and {fmt(now.arm, 2)} in roll moment arm, from roll centers of {fmt(rc.front, 2)} in front
        and {fmt(rc.rear, 2)} in rear at ride height, a {fmt(veh.cgh, 1)} in CG and {fmt(veh.fpct, 0)}% front weight on a {fmt(veh.wb, 0)} in wheelbase.
      </p>
      <div className="opt-axis__row">
        <NumberField label="Roll axis slope" unit="°" step={0.25} value={sl} onCommit={(v) => { setSlope(v); setMsg(''); }} />
        <NumberField label="Roll moment arm" unit="in" step={0.25} value={am} onCommit={(v) => { setArm(v); setMsg(''); }} />
        <span className="opt-axis__out">Needs front <b>{fmt(h.rf, 2)} in</b>, rear <b>{fmt(h.rr, 2)} in</b></span>
        <Button size="sm" onClick={apply}>Set both roll center goals</Button>
      </div>
      <Message>{msg}</Message>
    </Disclosure>
  );
}

// What the previewed result changes: the points it moves and the design checks before and after.
function CandidateDetails({ ax, cand }) {
  const g = useStore((s) => s.geo[ax]);
  const M = useStore((s) => s.models[ax]);
  const sims = useStore((s) => s.sims);
  const names = useMemo(() => Object.fromEntries(HARDPOINTS(ax)), [ax]);
  const now = useMemo(() => axleChecks(ax, g, M, sims, fmt), [ax, g, M, sims]);
  const after = useMemo(() => axleChecks(ax, cand.g, cand.M, cand.sims, fmt), [ax, cand]);
  // whole car: the roll axis with this axle's result and the other axle as it is
  const veh = useStore((s) => s.veh);
  const rc = useRideRC();
  const car = useMemo(() => {
    const a = rollAxisFromHeights(rc.front, rc.rear, veh);
    const r = { ...rc, [ax]: cand.metrics ? cand.metrics.rch : NaN };
    const b = rollAxisFromHeights(r.front, r.rear, veh);
    return [
      ['slope', 'Roll axis slope (+ = front higher)', `${fmt(a.slope, 2, true)}°`, `${fmt(b.slope, 2, true)}°`],
      ['arm', 'Roll moment arm', `${fmt(a.arm, 2)} in`, `${fmt(b.arm, 2)} in`],
    ];
  }, [rc, veh, cand, ax]);

  return (
    <div className="split opt-result">
      <div>
        <h4>Points the result moves</h4>
        <div className="table-wrap">
          <table className="table table--compact">
            <thead><tr><th>Point</th><th className="num">ΔX</th><th className="num">ΔY</th><th className="num">ΔZ</th></tr></thead>
            <tbody>
              {cand.moves.map((p) => (
                <tr key={p.key}>
                  <td className="table__label">
                    {names[p.key]}
                    {p.lim && <Status size="sm" state="warn" label="at its range limit" />}
                  </td>
                  {p.d.map((v, i) => <td key={i} className="num">{Math.abs(v) >= 0.005 ? fmt(v, 2, true) : '–'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note>Inches, result minus current design. The shock's upper eye moves to hold sag.</Note>
      </div>
      <div>
        <h4>Design checks</h4>
        <div className="table-wrap">
          <table className="table table--compact">
            <thead><tr><th>Check</th><th className="num">Now</th><th className="num">Result</th></tr></thead>
            <tbody>
              {now.map((r, i) => (
                <tr key={r.id}>
                  <td className="table__label">{r.label}</td>
                  <td className="num"><CheckValue row={r} /></td>
                  <td className="num"><CheckValue row={after[i]} /></td>
                </tr>
              ))}
              <tr className="table__group"><th colSpan={3} scope="colgroup">Whole car</th></tr>
              {car.map(([key, label, a, b]) => (
                <tr key={key}><td className="table__label">{label}</td><td className="num">{a}</td><td className="num">{b}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note>Drop, cornering and the roll axis use the result on this axle and the other axle as it is.</Note>
      </div>
    </div>
  );
}

// What the search may move: presets, then the variables by part. Each arm's "pivots move together" switch hides
// or shows its pivot-axis tilts.
function VarsTable({ ax, opt, cand }) {
  const { setOptVar, setOptPair, setOptPreset } = useStore.getState();
  const id = (n) => `${ax}-opt-${n}`;
  const parts = useMemo(() => {
    const out = [];
    opt.vars.forEach((v) => { const last = out[out.length - 1]; if (last && last.part === v.part) last.rows.push(v); else out.push({ part: v.part, rows: [v] }); });
    return out;
  }, [opt.vars]);
  const preset = OPT.PRESETS.find((p) => opt.vars.every((v) => v.on === p.on.includes(v.id)) && opt.pairs.upper === p.pair && opt.pairs.lower === p.pair);
  const cols = cand ? 4 : 3;
  return (
    <>
      <h4>Hardpoints it may move</h4>
      <div className="opt-presets" role="group" aria-label="Presets">
        {OPT.PRESETS.map((p) => (
          <Button key={p.id} size="sm" variant={preset && preset.id === p.id ? 'primary' : undefined} aria-pressed={!!preset && preset.id === p.id} onClick={() => setOptPreset(ax, p.id)}>{p.label}</Button>
        ))}
      </div>
      <div className="table-wrap">
        <table className="table table--compact">
          <thead><tr><th aria-label="Allow" /><th>Hardpoint</th><th>Range ±</th>{cand && <th className="num">Result</th>}</tr></thead>
          <tbody>
            {parts.map(({ part, rows }) => {
              const arm = part === 'upper' || part === 'lower';
              return (
                <Fragment key={part}>
                  <tr className="table__group">
                    <th colSpan={cols} scope="colgroup">
                      <span className="opt-vars__part">
                        {OPT.VAR_PARTS[part]}
                        {arm && <Switch checked={opt.pairs[part]} onChange={(on) => setOptPair(ax, part, on)}>Pivots move together</Switch>}
                      </span>
                    </th>
                  </tr>
                  {rows.filter((v) => !(v.tilt && opt.pairs[part])).map((v) => {
                    const mv = cand && cand.varMoves[v.id], deg = v.unit === '°';
                    const name = `${OPT.VAR_PARTS[part]}: ${v.label}`;
                    return (
                      <tr key={v.id} className={v.on ? undefined : 'is-off'}>
                        <td><Checkbox id={id(`v-${v.id}`)} checked={v.on} label={`Allow moving ${name}`} onChange={(on) => setOptVar(ax, v.id, { on })} /></td>
                        <td className="table__label"><label htmlFor={id(`v-${v.id}`)}>{v.label}</label></td>
                        <td>
                          <NumberInput
                            size="sm"
                            step={deg ? 1 : 0.25}
                            min={deg ? 1 : 0.25}
                            max={deg ? 20 : 6}
                            value={v.range}
                            unit={v.unit}
                            label={`${name}, range`}
                            onCommit={(range) => { if (!(range > 0 && range <= (deg ? 20 : 6))) return `Between 0 and ${deg ? '20°' : '6 in'}`; setOptVar(ax, v.id, { range }); return null; }}
                          />
                        </td>
                        {cand && <td className="num">{mv ? <>{fmt(mv.d, deg ? 1 : 2, true)}{deg ? '°' : ' in'}{mv.lim && <Status size="sm" state="warn" label="hit its range limit" />}</> : '–'}</td>}
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        Sag always holds: the shock's upper eye height refits. Bump steer is fixed last by moving the inner {ax === 'front' ? 'tie rod' : 'toe link'} end. Runs with the wheels straight ahead.
        Tilting the arms changes {ax === 'front' ? 'anti-dive' : 'anti-squat'} and moving ball joints changes scrub, kingpin inclination and caster; turn those targets on, or they change freely.
      </Note>
    </>
  );
}

function TargetRow({ ax, t, fixed, now, result, showResult }) {
  const { setOptTarget } = useStore.getState();
  const id = `${ax}-opt-${t.id}`;
  const set = (patch) => setOptTarget(ax, t.id, patch);
  const unit = t.unit === '' ? undefined : t.unit;
  const off = !t.on || fixed;
  return (
    <tr className={off ? 'is-off' : undefined}>
      <td>
        <Checkbox
          id={id}
          checked={t.on && !fixed}
          disabled={fixed}
          title={fixed ? `Can't change until ${NEEDS[t.needs]} may move` : undefined}
          label={`Use ${t.label}`}
          onChange={(on) => set({ on })}
        />
      </td>
      <td className="table__label">
        <label htmlFor={id}>{t.label}</label>
        {fixed && <span className="opt-targets__fixed">Fixed until {NEEDS[t.needs]} may move</span>}
      </td>
      <td>
        {t.kinds.length > 1
          ? <Select size="sm" value={t.kind} options={t.kinds.map((k) => [k, KIND_OPTIONS[k]])} label={`${t.label}: kind`} onChange={(kind) => set({ kind })} />
          : <span className="table__text">{KIND_OPTIONS[t.kind]}</span>}
      </td>
      <td>
        {t.kind === 'minimize'
          ? <span className="table__text">–</span>
          : <NumberInput size="sm" step={stepOf(t)} value={t.goal} unit={unit} label={`${t.label}: ${KIND_OPTIONS[t.kind].toLowerCase()}`} onCommit={(goal) => set({ goal })} />}
      </td>
      <td>
        <NumberInput
          size="sm"
          step={stepOf(t) / 2}
          min={0}
          value={t.tol}
          unit={unit}
          label={`${t.label}: ${t.kind === 'minimize' ? 'good enough at' : 'tolerance'}`}
          onCommit={(tol) => { if (!(tol > 0)) return 'Must be more than 0'; set({ tol }); return null; }}
        />
      </td>
      <td><Select size="sm" value={t.pri} options={PRI_OPTIONS} label={`${t.label}: priority`} onChange={(pri) => set({ pri })} /></td>
      <td className="opt-targets__hard">
        {t.stage2 ? <span className="table__text">–</span> : <Checkbox checked={t.hard} label={`${t.label}: hard limit`} onChange={(hard) => set({ hard })} />}
      </td>
      <td className="num"><TargetValue t={{ ...t, on: !off }} v={now} /></td>
      {showResult && <td className="num"><TargetValue t={{ ...t, on: !off }} v={result} /></td>}
    </tr>
  );
}

export function OptimizerTile({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const veh = useStore((s) => s.veh);
  const sim = useStore((s) => s.sim);
  const opt = useStore((s) => s.opt[ax]);
  const canUndo = useStore((s) => s.hist[ax].tag === 'optimizer');
  const { runOptimizer, undoOptimizer, applyCandidate, discardCandidate, minimizeBumpSteer, setCompare } = useStore.getState();
  const metrics = useMemo(() => OPT.metrics(g, optContext(ax, veh, sim)), [g, ax, veh, sim]);
  const cand = opt.candidate;
  const active = useMemo(() => activeVars(opt), [opt]);
  const groups = useMemo(() => {
    const out = [];
    opt.targets.forEach((t) => { const last = out[out.length - 1]; if (last && last.name === t.group) last.rows.push(t); else out.push({ name: t.group, rows: [t] }); });
    return out;
  }, [opt.targets]);
  const cols = cand ? 9 : 8;

  return (
    <Tile flush span={12}>
      <Disclosure size="lg" summary={`${NAME[ax]} optimizer`} hint="Searches for hardpoints that hit your targets within your hard limits, and shows the result to apply or discard">
        <h4>Targets and limits</h4>
        <div className="table-wrap">
          <table className="table table--compact opt-targets">
            <thead>
              <tr>
                <th aria-label="Use" /><th>Target</th><th>Kind</th><th>Goal or limit</th><th>Tolerance</th><th>Priority</th><th>Hard</th>
                <th className="num">Now</th>{cand && <th className="num">Result</th>}
              </tr>
            </thead>
            <tbody>
              {groups.map((gr) => (
                <Fragment key={gr.name}>
                  <tr className="table__group"><th colSpan={cols} scope="colgroup">{gr.name}</th></tr>
                  {gr.rows.map((t) => (
                    <TargetRow
                      key={t.id}
                      ax={ax}
                      t={t}
                      fixed={!canChange(t, active)}
                      now={metrics ? metrics[t.id] : undefined}
                      result={cand && cand.metrics ? cand.metrics[t.id] : undefined}
                      showResult={!!cand}
                    />
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <RollAxisHelper />
        <div className="split opt-lower">
          <div>
            <VarsTable ax={ax} opt={opt} cand={cand} />
          </div>
          <div>
            <h4>How targets work</h4>
            <ul className="opt-help">
              <li><b>Goal</b> aims for the value; <b>at least</b> and <b>at most</b> only count when the value is past the limit; <b>minimize</b> pushes it toward zero, and its tolerance is the value that counts as good enough.</li>
              <li><b>Tolerance</b> is how far off still counts as met, and sets how hard a miss is pushed. <b>Priority</b> weighs targets against each other: high counts 4× medium, medium 4× low.</li>
              <li><b>Hard</b> limits come first: a layout that breaks one is never chosen over one that doesn't. If none of the layouts tried meets them all, the closest is shown with the limits it breaks.</li>
              <li>Anti-dive assumes outboard front brakes sharing the braking in proportion to the front load at the braking g in Simulations; anti-squat assumes inboard rear drive.</li>
            </ul>
          </div>
        </div>
        {cand && <CandidateDetails ax={ax} cand={cand} />}
        <div className="actions">
          {cand ? (
            <>
              <Button variant="primary" onClick={() => applyCandidate(ax)}>{cand.broken.length ? 'Apply anyway' : 'Apply result'}</Button>
              <Button onClick={() => discardCandidate(ax)}>Discard</Button>
              <Button disabled={opt.running} onClick={() => runOptimizer(ax)}>Run again</Button>
            </>
          ) : (
            <>
              <Button variant="primary" disabled={opt.running} onClick={() => runOptimizer(ax)}>{opt.running ? 'Running…' : 'Run optimizer'}</Button>
              <Button disabled={!canUndo} onClick={() => undoOptimizer(ax)}>Undo run</Button>
              {canUndo && <Button onClick={() => setCompare(ax, 'optimizer')}>Compare with before</Button>}
              <Button disabled={opt.running} onClick={() => minimizeBumpSteer(ax)}>Fix bump steer only</Button>
            </>
          )}
          <Message>{opt.msg}</Message>
        </div>
      </Disclosure>
    </Tile>
  );
}
