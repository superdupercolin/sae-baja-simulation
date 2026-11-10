import { useMemo, useState } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Legend, Message, Note } from '../../components/ui/display.jsx';
import { usePalette } from '../../hooks/useTheme.js';
import { fmt } from '../../lib/format.js';
import { WHEELS } from '../../lib/scenarioResults.js';
import { SCENARIO_HINT, SCENARIOS } from '../../lib/scenarios.js';
import { useOverlayCar } from '../../state/overlay.js';
import { useStore } from '../../state/store.js';

const xFmt = (t) => `${fmt(t, 2)} s`;
const METRICS = [
  { key: 'camber', title: 'Camber', unit: 'deg to ground, top in is −', short: '°', dec: 2, sfx: '°', sign: true, minSpan: 4 },
  { key: 'tireLoad', title: 'Tire load', unit: 'lb per tire, vertical', short: 'lb', dec: 0, sfx: ' lb', minSpan: 100,
    hint: 'The red dashed line is 0 lb: a tire that reaches it has left the ground. In the corner sweep, that is the inside wheel lifting.' },
  { key: 'wheelTravel', title: 'Wheel travel', unit: 'in, + is bump', short: 'in', dec: 2, sfx: ' in', sign: true, minSpan: 4,
    hint: 'The dashed lines are each axle\'s full bump, where the shock bottoms out (100% of stroke). A wheel that reaches its line in the drop has used all its travel.' },
  { key: 'chassisLoad', title: 'Chassis load', unit: 'g felt by the driver', short: 'g', dec: 2, sfx: ' g', minSpan: 2 },
];
const NAMES = ['Front left', 'Front right', 'Rear left', 'Rear right'];
// the compared profile's lines (state/overlay): dotted, under the car's own, and left out of the hover readout
const DOTS = '2 3';

export function Simulations() {
  const scenario = useStore(s => s.scenario);
  const error = useStore(s => s.sims.error);
  const name = SCENARIOS.find(s => s.value === scenario)?.label;
  const [hoverX, setHoverX] = useState(null); // one crosshair across the four charts
  const overlay = useOverlayCar();
  const compared = overlay && overlay.sims && !overlay.sims.error ? overlay.name : null;
  return <Section id="sec-sims" title="Simulations"
    hint={`The same four response plots for every scenario; pick and play one in the bottom dock, which moves the car, readouts and chart cursors together. Point at a chart to read all four at that time; drag to scrub. ${name}: ${SCENARIO_HINT[scenario]} Chassis load is the resultant support acceleration in g; static is 1 g. Test inputs (drop height, turn radius, road bump, braking) are in Settings (the gear in the bottom bar) under Sims, unsprung weight and tire rate under Vehicle and Tires; spring progression and damping are per axle in the Shock tile under Geometry.`}
    actions={<Legend small items={[
      { kind: 'line', color: 'var(--front)', label: 'Front left' }, { kind: 'dash', color: 'var(--front)', label: 'Front right' },
      { kind: 'line', color: 'var(--rear)', label: 'Rear left' }, { kind: 'dash', color: 'var(--rear)', label: 'Rear right' },
      ...(compared ? [{ kind: 'dots', label: `Compared: ${compared}` }] : []),
    ]} />}>
    <Bento className="simulation-grid">
      {METRICS.map(metric => <ResponseChart key={metric.key} metric={metric} hoverX={hoverX} onHoverX={setHoverX} />)}
    </Bento>
    {error && <Message>{error}</Message>}
  </Section>;
}

function ResponseChart({ metric, hoverX, onHoverX }) {
  const result = useStore(s => s.sims.scenarios?.[s.scenario]);
  const A = useStore(s => s.sims.ax);
  const pb = useStore(s => s.pb);
  const { pbSeek, pbStart } = useStore.getState();
  const scenario = useStore(s => s.scenario);
  const C = usePalette();
  const overlay = useOverlayCar();
  const other = overlay?.sims?.scenarios?.[scenario];
  const plot = useMemo(() => {
    if (!result) return null;
    const lines = (r, extra) => (metric.key === 'chassisLoad'
      ? [{ name: 'Car', color: C.ink, pts: r.t.map((t, i) => [t, r.chassisLoad[i]]), ...extra(0) }]
      : WHEELS.map((k, n) => ({ name: NAMES[n], color: n < 2 ? C.front : C.rear, dash: n % 2 === 1,
        pts: r.t.map((t, i) => [t, r[metric.key][k][i]]), ...extra(n) })));
    const series = [
      ...(other ? lines(other, (n) => ({ name: `${overlay.name}: ${metric.key === 'chassisLoad' ? 'car' : NAMES[n].toLowerCase()}`, base: true, dash: DOTS })) : []),
      ...lines(result, () => ({})),
    ];
    // the limits the old design checks judged: full bump (drop bottom-out) and 0 lb (wheel lift)
    const refs = metric.key === 'wheelTravel' && A ? [
      { y: A.front.sMax, color: C.front, label: 'Front full bump' },
      { y: A.rear.sMax, color: C.rear, label: 'Rear full bump', end: true },
    ] : metric.key === 'tireLoad' ? [{ y: 0, color: C.crit, label: 'Wheel lift', end: true }] : [];
    return { ...metric, zero: true, series, refs };
  }, [result, metric, C, A, other, overlay]);
  const fixedX = useMemo(() => (result ? [result.t[0], result.t.at(-1)] : undefined), [result]);
  const scrub = t => { if (!pb.on) pbStart(scenario, false); pbSeek(t); };
  return <Tile span={6} spanMd={6} className="response-chart" title={metric.title} unit={metric.unit} hint={metric.hint}>
    {result ? <Chart label={`${metric.title} versus time`} plot={plot} xUnit="s" fill
      fixedX={fixedX} xFmt={xFmt} cursorX={pb.on ? pb.t : null} onScrub={scrub} hoverX={hoverX} onHoverX={onHoverX} />
      : <Note>Response unavailable. Check the simulation settings.</Note>}
  </Tile>;
}
