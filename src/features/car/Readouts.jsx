// Does this design work? Fixed numbers for the design as drawn, which don't follow the travel slider: the checks that
// are single numbers at ride height (width, sag, what limits travel), what the wheel does over its whole travel, the
// rules of thumb for a dirt car (lib/checks GUIDES) and the roll axis at ride height. Values at the current travel
// (camber, toe, motion ratio, roll center) are on the travel-curve tiles. The other checks are drawn on charts: bump
// steer as a band on the toe curve, drop bottom-out and wheel lift as lines on the sim charts. Inputs (weight,
// wheelbase, CG) are in Settings, not echoed here.
import { useState } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { CompareTable, Group, Remark, Row, Txt } from '../../components/ui/CompareTable.jsx';
import { Status } from '../../components/ui/display.jsx';
import { AXES } from '../../lib/constants.js';
import { axleGuides, checkLimit, checkSag, checkWidth, GUIDES, guideText, judgeGuide, limitFaults, limitText, unitAfter, WIDTH_MAX } from '../../lib/checks.js';
import { fmt } from '../../lib/format.js';
import { travelSplit, wheelTravel } from '../../lib/geometry.js';
import { useOptMetrics, useRideRollAxis } from '../../hooks/useSuspension.js';
import { useStore } from '../../state/store.js';

const NAME = { front: 'Front', rear: 'Rear' };
// a judged value: the number, then its pass / warn / fail mark (none where it doesn't apply)
const judged = (id, [v, st]) => (v === null ? '–' : <span title={`${GUIDES[id].label} ${guideText(id)}.`}>{fmt(v, GUIDES[id].dec)}{st && <Status size="sm" state={st} />}</span>);

export function Readouts() {
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const ra = useRideRollAxis();
  const veh = useStore((s) => s.veh);
  const springs = useStore((s) => s.sims.ax);
  const rollGrad = useStore((s) => s.sims.corner?.rollGrad ?? null);
  const metF = useOptMetrics('front'), metR = useOptMetrics('rear');
  // the rules of thumb, judged per axle: { front: { id: [value, state] }, rear }
  const guides = { front: axleGuides('front', metF, springs?.front?.freq ?? null, veh), rear: axleGuides('rear', metR, springs?.rear?.freq ?? null, veh) };
  const guide = (id, label) => <Row label={label} front={judged(id, guides.front[id])} rear={judged(id, guides.rear[id])} />;
  // the rules of thumb: those that warn or fail always shown, the rest behind Show (so the summary stays the height of
  // the drawing beside it)
  const [all, setAll] = useState(false);
  const rules = [
    ['camGain', `Camber gain (${unitAfter(GUIDES.camGain.unit).trim()})`], ['camB', 'Camber at full bump (°)'], ['mr', 'Motion ratio'],
    ['mrProg', 'Motion ratio, bump ÷ ride'], ['rch', 'Roll center (in)'], ['freq', 'Ride frequency (Hz)'],
    ['caster', 'Front caster (°)', true], ['trail', 'Front trail (in)', true], ['scrub', 'Front scrub radius (in)', true], ['kpi', 'Front kingpin inclination (°)', true],
  ].map(([id, label, wide]) => ({ id, label, wide, cells: wide ? [guides.front[id]] : [guides.front[id], guides.rear[id]] }))
    .concat([{ id: 'rollGrad', label: 'Roll gradient (°/g)', wide: true, cells: [judgeGuide('rollGrad', rollGrad, veh)] }])
    .map((r) => ({ ...r, flagged: r.cells.some(([, st]) => st === 'warn' || st === 'crit') }));
  const flagged = rules.filter((r) => r.flagged).length;

  // one cell per axle: fn(geo, model)
  const row = (label, fn) => {
    const [front, rear] = AXES.map((ax) => fn(geo[ax], models[ax]));
    return <Row label={label} front={front} rear={rear} />;
  };
  // a design check: value then its pass / warn / fail mark
  const check = (label, rule, show) => row(label, (g, M) => { const [v, st] = rule(g, M); return <>{show(v)}<Status size="sm" state={st} /></>; });
  // why an axle's travel is not shock limited, one line per end of travel
  const faults = AXES.flatMap((ax) => limitFaults(models[ax]).map((f) => ({ ax, ...f })));

  return (
    <Tile span={4} spanMd={12} title="Design summary" data-focus="geo-summary" flush>
      <CompareTable>
        <Group>Checks at ride height</Group>
        {check(`Width (in), ${WIDTH_MAX} max`, checkWidth, (v) => fmt(v, 1))}
        {check('Sag (%), 18–45', checkSag, (v) => fmt(v, 0))}
        {check('Travel limited by', checkLimit, (v) => v)}
        {faults.map((f) => <Remark key={f.ax + f.end}>{NAME[f.ax]}: {limitText(f)}.</Remark>)}

        <Group>Over the whole travel</Group>
        {row('Total wheel travel (in)', (g, M) => fmt(wheelTravel(M), 1))}
        {row('Bump travel (in)', (g, M) => fmt(travelSplit(M).bump, 1))}
        {row('Droop travel (in)', (g, M) => fmt(travelSplit(M).droop, 1))}
        {guide('clearance', 'Clearance at full bump (in)')}
        {guide('halfTrack', 'Half-track change (in)')}

        <Group>Rules of thumb on dirt</Group>
        {rules.filter((r) => all || r.flagged).map((r) => (r.wide ? <Row key={r.id} label={r.label} wide={judged(r.id, r.cells[0])} /> : <Row key={r.id} label={r.label} front={judged(r.id, r.cells[0])} rear={judged(r.id, r.cells[1])} />))}
        <Row
          label={flagged ? `${rules.length - flagged} of ${rules.length} more in range` : `All ${rules.length} in range`}
          wide={<span className="summary-more">{!flagged && <Status size="sm" state="good" />}<Button size="sm" className="btn--quiet" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Hide' : 'Show'}</Button></span>}
        />

        <Group>Roll</Group>
        <Row label="Roll axis slope" wide={ra ? <>{fmt(Math.abs(ra.slope), 1)}° <Txt>{ra.rf[1] >= ra.rr[1] ? 'front up' : 'rear up'}</Txt></> : '–'} />
        <Row label="Roll moment arm" wide={ra ? `${fmt(ra.arm, 1)} in` : '–'} />
      </CompareTable>
    </Tile>
  );
}
