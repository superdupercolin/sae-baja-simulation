// Does this design work? Fixed numbers for the design as drawn, which don't follow the travel slider: the checks that
// are single numbers at ride height (width, sag, what limits travel), what the wheel does over its whole travel, and
// the roll axis at ride height. Values at the current travel (camber, toe, motion ratio, roll center) are on the
// travel-curve tiles. The other checks are drawn on charts: bump steer as a band on the toe curve, drop bottom-out and
// wheel lift as lines on the sim charts. Inputs (weight, wheelbase, CG) are in Settings, not echoed here.
import { Tile } from '../../components/layout/Bento.jsx';
import { CompareTable, Group, Remark, Row, Txt } from '../../components/ui/CompareTable.jsx';
import { Status } from '../../components/ui/display.jsx';
import { AXES } from '../../lib/constants.js';
import { checkLimit, checkSag, checkWidth, limitFaults, limitText, WIDTH_MAX } from '../../lib/checks.js';
import { fmt } from '../../lib/format.js';
import { bumpClearance, halfTrackSpan, travelSplit, wheelTravel } from '../../lib/geometry.js';
import { useRideRollAxis } from '../../hooks/useSuspension.js';
import { useStore } from '../../state/store.js';

const NAME = { front: 'Front', rear: 'Rear' };

export function Readouts() {
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const ra = useRideRollAxis();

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
        {row('Clearance at full bump (in)', (g, M) => fmt(bumpClearance(g, M.sw0.pts.at(-1)), 1))}
        {row('Half-track change (in)', (g, M) => fmt(halfTrackSpan(M), 2))}

        <Group>Roll axis at ride height</Group>
        <Row label="Slope" wide={ra ? <>{fmt(Math.abs(ra.slope), 1)}° <Txt>{ra.rf[1] >= ra.rr[1] ? 'front up' : 'rear up'}</Txt></> : '–'} />
        <Row label="Roll moment arm" wide={ra ? `${fmt(ra.arm, 1)} in` : '–'} />
      </CompareTable>
    </Tile>
  );
}
