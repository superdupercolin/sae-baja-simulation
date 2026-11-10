// The Optimize tab of Settings: a target-based hardpoint search for one axle (the same choice as the drawing in
// Geometry). It reads top to bottom as the question a run answers: which points may move, which limits it must hold,
// which targets it aims for. Only targets in use are listed, each as one line (rule and current value) that opens to
// edit; the rest are added from a menu. OptimizerActions is the drawer's footer on this tab: one line on what a run
// will do or did, with run / apply / discard always in reach. A result is previewed (dashed in the 2D drawing and
// the travel curves, and as the Result card at the top) until it is applied or discarded.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Disclosure, KeyValues, Message, Note, Status } from '../../components/ui/display.jsx';
import { Checkbox, NumberField, NumberInput, Select, SelectField, Switch } from '../../components/ui/fields.jsx';
import { axleChecks } from '../../lib/checks.js';
import { AXES, HARDPOINTS } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { heightsForRollAxis, rollAxisFromHeights } from '../../lib/geometry.js';
import { OPT, activeVars, canChange, optContext, useStore } from '../../state/store.js';
import { SettingGroup } from '../vehicle/SettingGroup.jsx';
import { AXLES } from './DesignPanel.jsx';

const STATE_LABEL = { good: 'pass', warn: 'check', crit: 'fail' };
const KIND_OPTIONS = { goal: 'Goal', min: 'At least', max: 'At most', minimize: 'Minimize' };
const PRI_OPTIONS = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const NEEDS = { bj: 'ball joints', sv: 'the arm pivot axes to tilt', track: 'the track' };
const HINT = {
  vars: (ax) => `Each range is how far that point may move either way from where it is now. Sag always holds: the shock's upper eye height refits. Bump steer is fixed last by moving the inner ${ax === 'front' ? 'tie rod' : 'toe link'} end. Runs with the wheels straight ahead. Tilting the arms changes ${ax === 'front' ? 'anti-dive' : 'anti-squat'} and moving ball joints changes scrub, kingpin inclination and caster; add those as targets, or they change freely.`,
  limits: 'Limits come first: a layout that breaks one is never chosen over one that doesn\'t. If none of the layouts tried holds them all, the closest is shown with the limits it breaks. Tolerance is how far past a limit still counts as held.',
  targets: 'Goal aims for the value; at least and at most only count when the value is past the limit; minimize pushes it toward zero, and its tolerance is the value that counts as good enough. Tolerance is how far off still counts as met, and sets how hard a miss is pushed. Priority weighs targets against each other: high counts 4× medium, medium 4× low. Anti-dive assumes outboard front brakes sharing the braking in proportion to the front load at the braking g in Sims; anti-squat assumes inboard rear drive.',
  result: 'Point moves are in inches, result minus current design; the shock\'s upper eye moves to hold sag. Drop, cornering and the roll axis use the result on this axle and the other axle as it is.',
  axis: 'Sets the roll center height goal on both axles from the roll axis you want: its slope (+ = front higher) and the roll moment arm, the CG\'s height above the axis. Then run each axle to reach them.',
};
const cx = (...c) => c.filter(Boolean).join(' ');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const stepOf = (t) => (t.dec >= 3 ? 0.01 : t.dec === 0 ? 5 : t.unit === '°' ? 0.5 : 0.25);
const unitOf = (t) => (t.unit ? (t.unit === '°' || t.unit === '%' || t.unit === '×' ? t.unit : ` ${t.unit}`) : '');
// a typed number without padding zeros ("6", not "6.00")
const plain = (v, t) => { const s = String(+v.toFixed(Math.max(t.dec, 2))); return fmt(+s, (s.split('.')[1] || '').length, !!t.sign); };
const valueText = (t, v) => (v === null ? 'n/a' : v === undefined || !isFinite(v) ? '–' : `${fmt(v, t.dec, !!t.sign)}${unitOf(t)}`);
// A target's rule as a phrase: "Goal −6 ± 1°", "At least 3.5 in", "Minimize; 0.25° is good enough"
function ruleText(t) {
  const u = unitOf(t), pri = t.pri === 'medium' ? '' : `, ${t.pri} priority`;
  if (t.kind === 'minimize') return `Minimize; ${plain(t.tol, { ...t, sign: false })}${u} is good enough${pri}`;
  if (t.kind === 'goal') return `Goal ${plain(t.goal, t)} ± ${plain(t.tol, { ...t, sign: false })}${u}${pri}`;
  return `${KIND_OPTIONS[t.kind]} ${plain(t.goal, t)}${u}${pri}`;
}

// What a run uses: the free variables, and the targets in use that those variables can change, split into hard
// limits and soft targets.
function usePlan(ax) {
  const opt = useStore((s) => s.opt[ax]);
  return useMemo(() => {
    const active = activeVars(opt);
    const live = opt.targets.filter((t) => t.on && canChange(t, active));
    return { opt, active, limits: live.filter((t) => t.hard).length, targets: live.filter((t) => !t.hard).length };
  }, [opt]);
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

function CheckValue({ row }) {
  return <>{row.value}{row.state !== 'good' && <Status size="sm" state={row.state} label={STATE_LABEL[row.state]} />}</>;
}

// The previewed result: the points it moves and the design checks before and after.
function ResultCard({ ax, cand }) {
  const g = useStore((s) => s.geo[ax]);
  const M = useStore((s) => s.models[ax]);
  const sims = useStore((s) => s.sims);
  const show = useStore((s) => s.edit.show);
  const veh = useStore((s) => s.veh);
  const rc = useRideRC();
  const names = useMemo(() => Object.fromEntries(HARDPOINTS(ax)), [ax]);
  const now = useMemo(() => axleChecks(ax, g, M, sims, fmt), [ax, g, M, sims]);
  const after = useMemo(() => axleChecks(ax, cand.g, cand.M, cand.sims, fmt), [ax, cand]);
  // whole car: the roll axis with this axle's result and the other axle as it is
  const car = useMemo(() => {
    const a = rollAxisFromHeights(rc.front, rc.rear, veh);
    const r = { ...rc, [ax]: cand.metrics ? cand.metrics.rch : NaN };
    const b = rollAxisFromHeights(r.front, r.rear, veh);
    return [
      ['slope', 'Roll axis slope', `${fmt(a.slope, 2, true)}°`, `${fmt(b.slope, 2, true)}°`],
      ['arm', 'Roll moment arm', `${fmt(a.arm, 2)} in`, `${fmt(b.arm, 2)} in`],
    ];
  }, [rc, veh, cand, ax]);
  const showInDrawing = () => {
    useStore.getState().setEdit({ show: '2d' });
    document.getElementById('sec-geo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <SettingGroup title="Result" hint={HINT.result} current tag="Not applied yet">
      <div className="opt-result__where">
        <Note>Drawn dashed in the 2D drawing and the travel curves.</Note>
        {show !== '2d' && <Button size="sm" onClick={showInDrawing}>Show in drawing</Button>}
      </div>
      <h4>Points it moves</h4>
      <table className="table table--compact opt-table">
        <thead><tr><th>Point</th><th className="num">ΔX</th><th className="num">ΔY</th><th className="num">ΔZ</th></tr></thead>
        <tbody>
          {cand.moves.map((p) => (
            <tr key={p.key}>
              <td className="table__label">{names[p.key]}{p.lim && <Status size="sm" state="warn" label="at its range limit" />}</td>
              {p.d.map((v, i) => <td key={i} className="num">{Math.abs(v) >= 0.005 ? fmt(v, 2, true) : '–'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <h4>Design checks</h4>
      <table className="table table--compact opt-table">
        <thead><tr><th>Check</th><th className="num">Now</th><th className="num">Result</th></tr></thead>
        <tbody>
          {now.map((r, i) => (
            <tr key={r.id}>
              <td className="table__label">{r.label}</td>
              <td className="num"><CheckValue row={r} /></td>
              <td className="num"><CheckValue row={after[i]} /></td>
            </tr>
          ))}
          {car.map(([key, label, a, b]) => (
            <tr key={key}><td className="table__label">{label}</td><td className="num">{a}</td><td className="num">{b}</td></tr>
          ))}
        </tbody>
      </table>
    </SettingGroup>
  );
}

// What the search may move: a preset, or each variable and its range by part. An arm's "pivots move together"
// switch hides or shows its pivot-axis tilts.
function MoveCard({ ax, opt, active, cand }) {
  const { setOptVar, setOptPair, setOptPreset } = useStore.getState();
  const id = (n) => `${ax}-opt-${n}`;
  const parts = useMemo(() => {
    const out = [];
    opt.vars.forEach((v) => { const last = out[out.length - 1]; if (last && last.part === v.part) last.rows.push(v); else out.push({ part: v.part, rows: [v] }); });
    return out;
  }, [opt.vars]);
  const preset = OPT.PRESETS.find((p) => opt.vars.every((v) => v.on === p.on.includes(v.id)) && opt.pairs.upper === p.pair && opt.pairs.lower === p.pair);
  return (
    <SettingGroup title="Points it may move" hint={HINT.vars(ax)} tag={`${plural(active.length, 'variable')} free`}>
      <SelectField
        row
        label="Preset"
        value={preset ? preset.id : 'custom'}
        options={[...OPT.PRESETS.map((p) => [p.id, p.label]), ...(preset ? [] : [['custom', 'Custom']])]}
        onChange={(v) => { if (v !== 'custom') setOptPreset(ax, v); }}
      />
      <Disclosure className="opt-vars" summary="Choose each point and its range">
        {parts.map(({ part, rows }) => {
          const arm = part === 'upper' || part === 'lower';
          return (
            <div key={part} className="opt-vars__part" role="group" aria-label={OPT.VAR_PARTS[part]}>
              <div className="opt-vars__head">
                <h4>{OPT.VAR_PARTS[part]}</h4>
                {arm && <Switch checked={opt.pairs[part]} onChange={(on) => setOptPair(ax, part, on)}>Pivots move together</Switch>}
              </div>
              {rows.filter((v) => !(v.tilt && opt.pairs[part])).map((v) => {
                const mv = cand && cand.varMoves[v.id], deg = v.unit === '°';
                const name = `${OPT.VAR_PARTS[part]}: ${v.label}`;
                return (
                  <div key={v.id} className={cx('opt-var', !v.on && 'is-off')}>
                    <Checkbox id={id(`v-${v.id}`)} checked={v.on} label={`Allow moving ${name}`} onChange={(on) => setOptVar(ax, v.id, { on })} />
                    <label htmlFor={id(`v-${v.id}`)}>
                      {v.label}
                      {mv && <span className="opt-var__moved">Result {fmt(mv.d, deg ? 1 : 2, true)}{deg ? '°' : ' in'}{mv.lim && <Status size="sm" state="warn" label="hit its range limit" />}</span>}
                    </label>
                    <NumberInput
                      size="sm"
                      step={deg ? 1 : 0.25}
                      min={deg ? 1 : 0.25}
                      max={deg ? 20 : 6}
                      value={v.range}
                      unit={`± ${v.unit}`}
                      label={`${name}, range`}
                      onCommit={(range) => { if (!(range > 0 && range <= (deg ? 20 : 6))) return `Between 0 and ${deg ? '20°' : '6 in'}`; setOptVar(ax, v.id, { range }); return null; }}
                    />
                  </div>
                );
              })}
            </div>
          );
        })}
      </Disclosure>
    </SettingGroup>
  );
}

// One target in use: its name and current value (and the result's, with a result), its rule under them. Opens to edit.
function TargetItem({ ax, t, fixed, now, result, hasResult, open, onToggle }) {
  const set = (patch) => useStore.getState().setOptTarget(ax, t.id, patch);
  const unit = t.unit === '' ? undefined : t.unit;
  const shown = hasResult ? result : now;
  const ok = !fixed && shown !== null && shown !== undefined && isFinite(shown) ? OPT.met(t, shown) : null;
  const panel = `${ax}-opt-${t.id}`;
  return (
    <li className={cx('opt-item', open && 'is-open', fixed && 'is-fixed')}>
      <button type="button" className="opt-item__head" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
        <span className="opt-item__name">{t.label}</span>
        <span className="opt-item__val">
          <span>{hasResult && !fixed ? `${valueText(t, now)} → ${valueText(t, result)}` : valueText(t, now)}</span>
          {ok !== null && <Status size="sm" state={ok ? 'good' : t.hard ? 'crit' : 'warn'} label={ok ? 'met' : t.hard ? 'breaks this limit' : 'outside tolerance'} />}
        </span>
        <span className="opt-item__rule">{fixed ? `Can't change until ${NEEDS[t.needs]} may move` : ruleText(t)}</span>
      </button>
      {open && (
        <div className="opt-item__edit" id={panel}>
          {t.kinds.length > 1 && <SelectField row label="Kind" value={t.kind} options={t.kinds.map((k) => [k, KIND_OPTIONS[k]])} onChange={(kind) => set({ kind })} />}
          {t.kind !== 'minimize' && <NumberField row label={t.kind === 'goal' ? 'Goal' : 'Limit'} step={stepOf(t)} value={t.goal} unit={unit} onCommit={(goal) => set({ goal })} />}
          <NumberField
            row
            label={t.kind === 'minimize' ? 'Good enough at' : 'Tolerance'}
            step={stepOf(t) / 2}
            min={0}
            value={t.tol}
            unit={unit}
            onCommit={(tol) => { if (!(tol > 0)) return 'Must be more than 0'; set({ tol }); return null; }}
          />
          <SelectField row label="Priority" value={t.pri} options={PRI_OPTIONS} onChange={(pri) => set({ pri })} />
          {!t.stage2 && <Switch checked={t.hard} onChange={(hard) => set({ hard })}>Hard limit</Switch>}
          <div className="opt-item__foot"><Button size="sm" onClick={() => set({ on: false })}>Remove</Button></div>
        </div>
      )}
    </li>
  );
}

// The targets in use that are hard limits, or the ones that are soft targets, with a menu to add another.
function TargetsCard({ ax, hard, opt, active, metrics, cand, openId, setOpenId }) {
  const rows = opt.targets.filter((t) => t.on && !!t.hard === hard);
  const off = opt.targets.filter((t) => !t.on && !(hard && t.stage2));
  const word = hard ? 'limit' : 'target';
  // the count is what a run uses, as in the footer; the ones the free variables can't change are named apart
  const fixed = rows.filter((t) => !canChange(t, active)).length;
  const tag = rows.length ? `${plural(rows.length - fixed, word)}${fixed ? `, ${fixed} fixed` : ''}` : null;
  const add = (id) => {
    if (!id) return;
    useStore.getState().setOptTarget(ax, id, { on: true, hard });
    setOpenId(id);
  };
  return (
    <SettingGroup title={hard ? 'Limits it must hold' : 'Targets to aim for'} hint={hard ? HINT.limits : HINT.targets} tag={tag}>
      {rows.length ? (
        <ul className="opt-list">
          {rows.map((t) => (
            <TargetItem
              key={t.id}
              ax={ax}
              t={t}
              fixed={!canChange(t, active)}
              now={metrics ? metrics[t.id] : undefined}
              result={cand && cand.metrics ? cand.metrics[t.id] : undefined}
              hasResult={!!cand}
              open={openId === t.id}
              onToggle={() => setOpenId(openId === t.id ? null : t.id)}
            />
          ))}
        </ul>
      ) : <Note>{hard ? 'No limits yet. Add one below, or turn on Hard limit on a target.' : 'No targets yet. Add one below.'}</Note>}
      {off.length > 0 && (
        <div className="opt-add">
          <Select
            value=""
            label={`Add a ${word}`}
            options={[['', `Add a ${word}…`], ...off.map((t) => [t.id, canChange(t, active) ? t.label : `${t.label} (fixed until ${NEEDS[t.needs]} may move)`])]}
            onChange={add}
          />
        </div>
      )}
    </SettingGroup>
  );
}

// Sets both axles' roll center goals from a roll axis slope and roll moment arm
function RollAxisCard() {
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
    setMsg(`Roll center goals set: front ${fmt(h.rf, 2)} in, rear ${fmt(h.rr, 2)} in. Run each axle to reach them.`);
  };
  return (
    <SettingGroup title="Roll axis, both axles" hint={HINT.axis}>
      <NumberField row label="Roll axis slope" unit="°" step={0.25} value={sl} onCommit={(v) => { setSlope(v); setMsg(''); }} />
      <NumberField row label="Roll moment arm" unit="in" step={0.25} value={am} onCommit={(v) => { setArm(v); setMsg(''); }} />
      <KeyValues items={[
        ['The car now', `${fmt(now.slope, 2, true)}° and ${fmt(now.arm, 2)} in`],
        ['Front roll center needed', `${fmt(h.rf, 2)} in (now ${fmt(rc.front, 2)})`],
        ['Rear roll center needed', `${fmt(h.rr, 2)} in (now ${fmt(rc.rear, 2)})`],
      ]} />
      <div className="opt-item__foot"><Button size="sm" onClick={apply}>Set both roll center goals</Button></div>
      <Message>{msg}</Message>
    </SettingGroup>
  );
}

export function OptimizerPanel() {
  const ax = useStore((s) => s.edit.ax);
  const g = useStore((s) => s.geo[ax]);
  const veh = useStore((s) => s.veh);
  const sim = useStore((s) => s.sim);
  const { opt, active } = usePlan(ax);
  const [openId, setOpenId] = useState(null);
  const metrics = useMemo(() => OPT.metrics(g, optContext(ax, veh, sim)), [g, ax, veh, sim]);
  const cand = opt.candidate;
  // a new result is shown at the top: bring it into view
  const top = useRef(null), had = useRef(!!cand);
  useEffect(() => {
    if (cand && !had.current) top.current?.parentElement?.scrollTo({ top: 0 });
    had.current = !!cand;
  }, [cand]);
  const lists = { ax, opt, active, metrics, cand, openId, setOpenId };
  return (
    <div className="design-panel opt-panel" style={{ '--axle': `var(--${ax})` }} ref={top}>
      <div className="design-panel__bar">
        <Segmented label="Design to optimize" options={AXLES} value={ax} onChange={(v) => useStore.getState().setEdit({ ax: v, sel: null })} />
      </div>
      {cand && <ResultCard ax={ax} cand={cand} />}
      <MoveCard ax={ax} opt={opt} active={active} cand={cand} />
      <TargetsCard hard {...lists} />
      <TargetsCard hard={false} {...lists} />
      <RollAxisCard />
    </div>
  );
}

// The drawer's footer on the Optimize tab: what a run will do (or what the last one did), and the actions.
export function OptimizerActions() {
  const ax = useStore((s) => s.edit.ax);
  const canUndo = useStore((s) => s.hist[ax].tag === 'optimizer');
  const { opt, active, limits, targets } = usePlan(ax);
  const { runOptimizer, undoOptimizer, applyCandidate, discardCandidate, minimizeBumpSteer, setCompare } = useStore.getState();
  const cand = opt.candidate;
  const plan = `A run moves ${plural(active.length, 'variable')} to hold ${plural(limits, 'limit')} and aim for ${plural(targets, 'target')}.`;
  return (
    <footer className="vehicle-drawer__actions">
      <p className="opt-status" aria-live="polite">{opt.running || cand ? opt.msg || (cand ? 'The result is drawn dashed until you apply or discard it.' : 'Searching…') : plan}</p>
      {!opt.running && !cand && <Message>{opt.msg}</Message>}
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
            <Button disabled={opt.running} onClick={() => minimizeBumpSteer(ax)}>Fix bump steer only</Button>
            {canUndo && <Button onClick={() => undoOptimizer(ax)}>Undo run</Button>}
            {canUndo && <Button onClick={() => setCompare(ax, 'optimizer')}>Compare with before</Button>}
          </>
        )}
      </div>
    </footer>
  );
}
