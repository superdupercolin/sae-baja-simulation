// Front-vs-rear numbers at the current travel, design checks and whole-car roll figures.
import { Tile } from '../../components/layout/Bento.jsx';
import { CompareTable, Group, Row, Txt } from '../../components/ui/CompareTable.jsx';
import { Status } from '../../components/ui/display.jsx';
import { AXES } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { axleWidth, interp, rcOf, seriesOf } from '../../lib/geometry.js';
import { useStore } from '../../state/store.js';

export function Readouts({ cur, ra }) {
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const mode = useStore((s) => s.mode);
  const rack = useStore((s) => s.rack);
  const veh = useStore((s) => s.veh);
  const roll = mode === 'roll';

  // one cell per axle: fn(ax, cur, geo, model)
  const row = (label, fn) => {
    const [front, rear] = AXES.map((ax) => fn(ax, cur[ax], geo[ax], models[ax]));
    return <Row label={label} front={front} rear={rear} />;
  };
  // left / right values when the two sides differ (roll, or the front steered)
  const lr = (ax, a, b, dec) => (roll || (ax === 'front' && Math.abs(rack) > 1e-6) ? `${fmt(a, 1, true)} / ${fmt(b, 1, true)}` : fmt(a, dec, true));
  const strokeUsed = (c, g) => (g.shock.ext - c.L.shockLen) / g.shock.stroke * 100;
  const Wf = veh.weight * veh.fpct / 100;

  return (
    <Tile span={4} spanMd={6} title="Readouts" flush>
      <CompareTable>
        <Group>{roll ? 'At current travel, left / right' : 'At current travel'}</Group>
        {row('Camber (°)', (ax, c) => lr(ax, c.L.camber, c.Rraw.camber, 2))}
        {row('Toe (°)', (ax, c) => lr(ax, c.L.toe, c.Rraw.toe, 2))}
        {row('Shock stroke used', (ax, c, g) => { const p = strokeUsed(c, g); return <>{p > 90 && <Status state={p > 100 ? 'crit' : 'warn'} />}{fmt(p, 0)}%</>; })}
        {row('Motion ratio', (ax, c, g, M) => fmt(interp(seriesOf(M, 'mr'), c.L.travel), 3))}
        {row('Roll center (in)', (ax, c) => { const r = rcOf(c); return r ? fmt(r[1], 1) : '–'; })}
        {row('Ground clearance (in)', (ax, c, g) => fmt(Math.min(g.pts.lcaF[2], g.pts.lcaR[2]) - Math.min(c.L.cp[2], c.R.cp[2]), 1))}
        {row('Half-track change (in)', (ax, c, g, M) => fmt(c.L.cp[1] - M.sw.s0.cp[1], 2, true))}

        <Group>Design checks</Group>
        {row('Width, 64 in max', (ax, c, g, M) => { const W = axleWidth(g, M); return <><Status state={W <= 64 ? 'good' : 'crit'} />{fmt(W, 1)}</>; })}
        {row('Sag at ride height', (ax, c, g, M) => {
          const sg = (g.shock.ext - M.S.shockStatic) / g.shock.stroke * 100;
          return <><Status state={sg < 0 || sg > 100 ? 'crit' : sg < 18 || sg > 45 ? 'warn' : 'good'} />{fmt(sg, 0)}%</>;
        })}
        {row('Travel limited by', (ax, c, g, M) => {
          const linkage = M.sw.lim.bump.limited !== 'shock' || M.sw.lim.droop.limited !== 'shock';
          return <><Status state={linkage ? 'warn' : 'good'} /><Txt>{linkage ? 'linkage' : 'shock'}</Txt></>;
        })}
        {row('Bump steer (°)', (ax, c, g, M) => <><Status state={M.toeRange < 0.5 ? 'good' : M.toeRange < 1.5 ? 'warn' : 'crit'} />{fmt(M.toeRange, 2)}</>)}

        <Group>Whole car</Group>
        <Row label="Roll axis slope" wide={ra ? <>{fmt(ra.slope, 1, true)}° <Txt>{ra.rf[1] >= ra.rr[1] ? 'front up' : 'rear up'}</Txt></> : '–'} />
        <Row label="Roll moment arm" wide={ra ? `${fmt(ra.arm, 1)} in` : '–'} />
        <Row label="Roll moment at 1 g" wide={ra ? `${fmt(veh.weight * ra.arm / 12, 0)} lb·ft` : '–'} />
        <Row label="Axle loads, front / rear" wide={`${fmt(Wf, 0)} / ${fmt(veh.weight - Wf, 0)} lb`} />
      </CompareTable>
    </Tile>
  );
}
