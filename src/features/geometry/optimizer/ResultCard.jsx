import { useMemo } from 'react';
import { Button } from '../../../components/ui/Button.jsx';
import { Note, Status } from '../../../components/ui/display.jsx';
import { Table } from '../../../components/ui/Table.jsx';
import { useOptMetrics, useRideRollCenters } from '../../../hooks/useSuspension.js';
import { axleChecks } from '../../../lib/checks.js';
import { HARDPOINTS } from '../../../lib/constants.js';
import { fmt } from '../../../lib/format.js';
import { rollAxisFromHeights } from '../../../lib/geometry.js';
import { useStore } from '../../../state/store.js';
import { SettingGroup } from '../../vehicle/SettingGroup.jsx';
import { HINT, STATE_LABEL } from './text.js';

function CheckValue({ row }) {
  return <>{row.value}{row.state !== 'good' && <Status size="sm" state={row.state} label={STATE_LABEL[row.state]} />}</>;
}

// The previewed result: the points it moves and the design checks before and after.
export function ResultCard({ ax, cand }) {
  const g = useStore((s) => s.geo[ax]);
  const M = useStore((s) => s.models[ax]);
  const sims = useStore((s) => s.sims);
  const show = useStore((s) => s.edit.show);
  const veh = useStore((s) => s.veh);
  const rc = useRideRollCenters();
  const names = useMemo(() => Object.fromEntries(HARDPOINTS(ax)), [ax]);
  const metrics = useOptMetrics(ax);
  // the design checks and the rules of thumb (lib/checks GUIDES) that apply to this axle
  const now = useMemo(() => axleChecks(ax, g, M, sims, fmt, { metrics, veh }), [ax, g, M, sims, metrics, veh]);
  const after = useMemo(() => axleChecks(ax, cand.g, cand.M, cand.sims, fmt, { metrics: cand.metrics, veh }), [ax, cand, veh]);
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
      <Table wrap={false} variant="compact" className="opt-table">
        <thead><tr><th>Point</th><th className="num">ΔX</th><th className="num">ΔY</th><th className="num">ΔZ</th></tr></thead>
        <tbody>
          {cand.moves.map((p) => (
            <tr key={p.key}>
              <td className="table__label">{names[p.key]}{p.lim && <Status size="sm" state="warn" label="at its range limit" />}</td>
              {p.d.map((v, i) => <td key={i} className="num">{Math.abs(v) >= 0.005 ? fmt(v, 2, true) : '–'}</td>)}
            </tr>
          ))}
        </tbody>
      </Table>
      <h4>Design checks</h4>
      <Table wrap={false} variant="compact" className="opt-table">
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
      </Table>
    </SettingGroup>
  );
}
