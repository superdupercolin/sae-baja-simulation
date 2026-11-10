import { useMemo } from 'react';
import { PanelChart } from '../../components/charts/PanelChart.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Legend, Message, Note } from '../../components/ui/display.jsx';
import { usePalette } from '../../hooks/useTheme.js';
import { fmt } from '../../lib/format.js';
import { WHEELS } from '../../lib/scenarioResults.js';
import { SCENARIO_HINT, SCENARIOS } from '../../lib/scenarios.js';
import { useStore } from '../../state/store.js';

const one = () => 1;
const height = () => 145;
const METRICS = [
  { key: 'camber', title: 'Camber', unit: 'deg to ground, top in is −', short: '°', dec: 2, sfx: '°', sign: true, minSpan: 4 },
  { key: 'tireLoad', title: 'Tire load', unit: 'lb per tire, vertical', short: 'lb', dec: 0, sfx: ' lb', minSpan: 100,
    hint: 'The red dashed line is 0 lb: a tire that reaches it has left the ground. In the corner sweep, that is the inside wheel lifting.' },
  { key: 'wheelTravel', title: 'Wheel travel', unit: 'in, + is bump', short: 'in', dec: 2, sfx: ' in', sign: true, minSpan: 4,
    hint: 'The dashed lines are each axle\'s full bump, where the shock bottoms out (100% of stroke). A wheel that reaches its line in the drop has used all its travel.' },
  { key: 'chassisLoad', title: 'Chassis load', unit: 'g felt by the driver', short: 'g', dec: 2, sfx: ' g', minSpan: 2 },
];
const NAMES = ['Front left', 'Front right', 'Rear left', 'Rear right'];

export function Simulations() {
  const scenario = useStore(s => s.scenario);
  const error = useStore(s => s.sims.error);
  const name = SCENARIOS.find(s => s.value === scenario)?.label;
  return <Section id="sec-sims" title="Simulations"
    hint={`The same four response plots for every scenario; pick and play one in the bottom dock, which moves the car, readouts and chart cursors together. ${name}: ${SCENARIO_HINT[scenario]} Chassis load is the resultant support acceleration in g; static is 1 g. Test inputs (drop height, turn radius, road bump, braking) are in Settings (the gear in the bottom bar) under Sims, unsprung weight and tire rate under Vehicle and Tires; spring progression and damping are per axle in the Shock tile under Geometry.`}
    actions={<Legend small items={[
      { kind: 'line', color: 'var(--front)', label: 'Front left' }, { kind: 'dash', color: 'var(--front)', label: 'Front right' },
      { kind: 'line', color: 'var(--rear)', label: 'Rear left' }, { kind: 'dash', color: 'var(--rear)', label: 'Rear right' },
    ]} />}>
    <Bento className="simulation-grid">
      {METRICS.map(metric => <ResponseChart key={metric.key} metric={metric} />)}
    </Bento>
    {error && <Message>{error}</Message>}
  </Section>;
}

function ResponseChart({ metric }) {
  const result = useStore(s => s.sims.scenarios?.[s.scenario]);
  const A = useStore(s => s.sims.ax);
  const pb = useStore(s => s.pb);
  const { pbSeek, pbStart } = useStore.getState();
  const scenario = useStore(s => s.scenario);
  const C = usePalette();
  const panels = useMemo(() => {
    if (!result) return [];
    const series = metric.key === 'chassisLoad'
      ? [{ name: 'Car', color: C.ink, pts: result.t.map((t, i) => [t, result.chassisLoad[i]]) }]
      : WHEELS.map((k, n) => ({ name: NAMES[n], color: n < 2 ? C.front : C.rear, dash: n % 2 === 1,
        pts: result.t.map((t, i) => [t, result[metric.key][k][i]]) }));
    // the limits the old design checks judged: full bump (drop bottom-out) and 0 lb (wheel lift)
    const refs = metric.key === 'wheelTravel' && A ? [
      { y: A.front.sMax, color: C.front, label: 'Front full bump' },
      { y: A.rear.sMax, color: C.rear, label: 'Rear full bump', end: true },
    ] : metric.key === 'tireLoad' ? [{ y: 0, color: C.crit, label: 'Wheel lift', end: true }] : [];
    return [{ ...metric, zero: true, series, refs }];
  }, [result, metric, C, A]);
  const scrub = t => { if (!pb.on) pbStart(scenario, false); pbSeek(t); };
  return <Tile span={6} spanMd={6} className="response-chart" title={metric.title} unit={metric.unit} hint={metric.hint}>
    {result ? <PanelChart label={`${metric.title} versus time`} panels={panels} xUnit="s" noTitle
      fixedX={[result.t[0], result.t.at(-1)]} colsFor={one} ph={height} fill
      cols={metric.key === 'chassisLoad' ? ['Car'] : NAMES} colColors={metric.key === 'chassisLoad' ? [C.ink] : [C.front, C.front, C.rear, C.rear]}
      tipX={t => `${fmt(t, 2)} s`} cursorX={pb.on ? pb.t : null} onScrub={scrub} />
      : <Note>Response unavailable. Check the simulation settings.</Note>}
  </Tile>;
}
