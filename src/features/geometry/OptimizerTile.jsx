// Target-based hardpoint optimizer for one design.
import { useMemo } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Disclosure, Message, Note, Status } from '../../components/ui/display.jsx';
import { Checkbox, NumberInput } from '../../components/ui/fields.jsx';
import { NAME } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { OPT, useStore } from '../../state/store.js';

function TargetValue({ t, v }) {
  if (v === null || v === undefined || !isFinite(v)) return '–';
  const txt = fmt(v, t.dec, !!t.sign) + t.unit;
  if (!t.on) return txt;
  const ok = t.id === 'toe' ? v <= 0.25 : Math.abs(v - t.goal) <= t.scale;
  return <>{txt}<Status size="sm" state={ok ? 'good' : 'warn'} label={ok ? 'within tolerance' : 'outside tolerance'} /></>;
}

export function OptimizerTile({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const opt = useStore((s) => s.opt[ax]);
  const canUndo = useStore((s) => s.hist[ax].tag === 'optimizer');
  const { setOptTarget, setOptVar, runOptimizer, undoOptimizer, minimizeBumpSteer, setCompare } = useStore.getState();
  const metrics = useMemo(() => OPT.metrics(g), [g]);
  const id = (n) => `${ax}-opt-${n}`;

  return (
    <Tile flush span={12}>
      <Disclosure size="lg" summary={`${NAME[ax]} optimizer`} hint="Moves hardpoints to hit your targets, or just fixes bump steer">
        <div className="split">
          <div>
            <h4>Targets</h4>
            <div className="table-wrap">
              <table className="table table--compact">
                <thead><tr><th /><th>Target</th><th>Goal</th><th className="num hide-narrow">Before</th><th className="num">Now</th></tr></thead>
                <tbody>
                  {opt.targets.map((t) => (
                    <tr key={t.id} className={t.on ? undefined : 'is-off'}>
                      <td><Checkbox id={id(`on-${t.id}`)} checked={t.on} label={`Use ${t.label}`} onChange={(on) => setOptTarget(ax, t.id, { on })} /></td>
                      <td className="table__label"><label htmlFor={id(`on-${t.id}`)}>{t.label}</label></td>
                      <td>
                        {t.id === 'toe'
                          ? <span className="table__text">minimum</span>
                          : <NumberInput size="sm" step={t.id === 'rch' || t.id === 'travel' ? 0.25 : 0.5} value={t.goal} unit={t.unit.trim()} label={`${t.label} goal`} onCommit={(goal) => setOptTarget(ax, t.id, { goal })} />}
                      </td>
                      <td className="num hide-narrow">{opt.before ? fmt(opt.before[t.id], t.dec, !!t.sign) + t.unit : '–'}</td>
                      <td className="num"><TargetValue t={t} v={metrics ? metrics[t.id] : null} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div>
            <h4>Hardpoints it may move</h4>
            <div className="table-wrap">
              <table className="table table--compact">
                <thead><tr><th /><th>Hardpoint</th><th>Range ±</th><th className="num">Moved</th></tr></thead>
                <tbody>
                  {opt.vars.map((v) => {
                    const mv = opt.moved && opt.moved[v.id];
                    return (
                      <tr key={v.id} className={v.on ? undefined : 'is-off'}>
                        <td><Checkbox id={id(`v-${v.id}`)} checked={v.on} label={`Allow moving ${v.label}`} onChange={(on) => setOptVar(ax, v.id, { on })} /></td>
                        <td className="table__label"><label htmlFor={id(`v-${v.id}`)}>{v.label}</label></td>
                        <td><NumberInput size="sm" step={0.25} min={0.25} max={6} value={v.range} unit="in" label={`${v.label} range`} onCommit={(range) => { if (range > 0 && range <= 6) setOptVar(ax, v.id, { range }); }} /></td>
                        <td className="num">{mv ? <>{fmt(mv.d, 2, true)} in{mv.lim && <Status size="sm" state="warn" label="hit its range limit" />}</> : '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Note>Ball joints, wheel center, track and sag stay fixed; the shock's upper eye moves to hold sag. Bump steer is fixed last by moving the inner {ax === 'front' ? 'tie rod' : 'toe link'} end. Runs with the wheels straight ahead.</Note>
          </div>
        </div>
        <div className="actions">
          <Button variant="primary" disabled={opt.running} onClick={() => runOptimizer(ax)}>{opt.running ? 'Running…' : 'Run optimizer'}</Button>
          <Button disabled={!canUndo} onClick={() => undoOptimizer(ax)}>Undo run</Button>
          {canUndo && <Button onClick={() => setCompare(ax, 'optimizer')}>Compare with before</Button>}
          <Button onClick={() => minimizeBumpSteer(ax)}>Fix bump steer only</Button>
          <Message>{opt.msg}</Message>
        </div>
      </Disclosure>
    </Tile>
  );
}
