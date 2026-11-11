// Powertrain response on Simulation: four plots against the shared scenario clock
// (acceleration run or hill climb; empty for the other tests), with one crosshair and the dock's playback cursor across them.
import { useMemo, useState } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Legend, Message, Note } from '../../components/ui/display.jsx';
import { fmt } from '../../lib/format.js';
import { DRIVE_SCENARIO_HINT, DRIVE_SCENARIOS, HILL_TIME } from '../../lib/driveSims.js';
import { SCENARIOS } from '../../lib/scenarios.js';
import { useStore } from '../../state/store.js';
import { useDriveSims } from '../../state/driveSims.js';
import { comparedSeries, SIM_PLOT_MIN } from './DrivePlots.jsx';
import { useDrive } from './DriveWorkspace.jsx';

const xFmt = (t) => `${fmt(t, 2)} s`;
const LIMIT = { grip: 'the driven tires run out of grip', engine: 'the engine can\'t put enough force on the tires' };
const METRICS = [
  { key: 'mph', title: 'Speed', unit: 'mph', dec: 1, sfx: ' mph', minSpan: 5 },
  { key: 'feet', title: 'Distance', unit: 'ft', dec: 0, sfx: ' ft', minSpan: 20 },
  { key: 'force', title: 'Tire force', unit: 'N, driven tires together', dec: 0, sfx: ' N', minSpan: 100,
    hint: 'The force the driven tires put on the ground, and the most their grip allows (dashed). Where the two meet the tires are the limit: more torque or reduction would only spin them. Grip follows the load on the driven tires, so with rear drive it rises as the car accelerates or climbs.' },
  { key: 'rpm', title: 'Engine speed', unit: 'rpm', dec: 0, sfx: ' rpm', minSpan: 500,
    hint: 'Flat at the engagement RPM while the clutch slips, rising in the lowest ratio, flat at the target shift RPM while the CVT shifts, then rising again once it is shifted out.' },
];

// Marks on the distance plot: the timed distances, or where the car stopped.
function distanceMarks(scenario, run) {
  if (run.stall) return [{ x: run.stall.time, y: run.stall.feet, color: 'var(--crit)', label: `Stops after ${fmt(run.stall.feet, 0)} ft` }];
  return run.splits.filter((s) => s.time !== null).map((s) => ({
    x: s.time, y: s.feet, color: 'var(--front)', below: true,
    label: scenario === 'hill' ? `Top in ${fmt(s.time, 2)} s at ${fmt(s.mph, 1)} mph` : `${s.feet} ft in ${fmt(s.time, 2)} s`,
  }));
}

// The four tiles are always there, so the page keeps its layout from test to test: a test that doesn't drive the
// wheels (or a run that failed) leaves them empty with a line saying why.
export function DriveSimulations() {
  const scenario = useStore((s) => s.scenario);
  const inputs = useDriveSims((s) => s.inputs);
  const { base: c, compared } = useDrive();
  const sims = useStore(s => s.sims.runs);
  const powered = DRIVE_SCENARIOS.some((s) => s.value === scenario);
  const run = !powered ? null : sims?.[scenario] || { error: 'Vehicle response unavailable. Check the suspension and vehicle settings.' };
  const name = DRIVE_SCENARIOS.find((s) => s.value === scenario)?.label ?? SCENARIOS.find((s) => s.value === scenario)?.label;
  const [hoverX, setHoverX] = useState(null); // one crosshair across the four charts
  const fixedX = useMemo(() => (!run || run.error ? undefined : [0, run.final.time]), [run]);
  const still = run && !run.error && run.final.time === 0; // never pulled away
  const why = run?.stall && LIMIT[run.stall.limit];
  const problem = run?.error || (still && `The car can't pull away${scenario === 'hill' ? ` on a ${fmt(inputs.grade, 0)}% grade` : ''}: ${why}.`);
  const empty = !powered ? 'Acceleration and Hill climb only' : problem ? 'No run' : null;
  return <Section id="drive-sims" title="Speed and powertrain" actions={compared && <Legend small items={[{ kind: 'dots', label: 'Comparison', title: compared.name }]} />}
    hint={`${powered ? `${name}: ${DRIVE_SCENARIO_HINT[scenario]}` : 'Acceleration and hill climb only; other tests leave these plots empty.'} The drivetrain and seven-degree-of-freedom suspension advance together: suspension tire loads limit grip, and acceleration drives body pitch. Rotating inertia, road resistance and grade are included. The ideal CVT omits belt slip, engine spool-up and wheelspin dynamics. All response plots and the CVT share the playback clock. Test conditions are in Settings under Tests.`}
>
    <Bento className="drive-sim-grid">
      {METRICS.map((metric) => <RunChart key={metric.key} metric={metric} run={empty ? null : run} empty={empty} scenario={scenario} c={c} fixedX={fixedX} hoverX={hoverX} onHoverX={setHoverX}
        unit={metric.key === 'feet' && scenario === 'hill' ? `ft up a ${fmt(inputs.grade, 0)}% grade` : metric.unit} />)}
    </Bento>
    {/* one row of the Simulation page's grid (simulation.css), however many messages there are */}
    <div className="sim-notes">
      {problem && <Message>{problem}</Message>}
      {!problem && run?.stall && <Message>The car stops {fmt(run.stall.feet, 0)} ft up the hill after {fmt(run.stall.time, 1)} s: {why}.</Message>}
      {!problem && scenario === 'hill' && run?.reason === 'duration' && <Message>The car has not reached the top after {HILL_TIME} s.</Message>}
      {!problem && run?.reason === 'engine-data-limit' && <Message>The run stopped at the end of the engine data. Extend the torque curve to simulate further.</Message>}
    </div>
  </Section>;
}

// The compared profile's run of the same scenario (DriveWorkspace `compared`) is dotted under the design's.
const runSeries = (metric, run) => {
  const pts = (key) => run.rows.map((p) => [p.time, p[key]]);
  return metric.key === 'force'
    ? [{ name: 'Tire force', color: 'var(--front)', pts: pts('force') }, { name: 'Grip limit', color: 'var(--muted)', dash: true, pts: pts('grip') }]
    : [{ name: metric.title, color: 'var(--front)', pts: pts(metric.key) }];
};
function RunChart({ metric, unit, run, empty, scenario, c, fixedX, hoverX, onHoverX }) {
  const t = useStore((s) => s.pb.t);
  const compared = useDrive().compared;
  const other = compared?.sims?.[scenario];
  const plot = useMemo(() => {
    if (!run) return null;
    const own = runSeries(metric, run);
    const series = [...(other && !other.error ? comparedSeries(compared.name, own, runSeries(metric, other)) : []), ...own];
    const refs = metric.key === 'rpm' ? [
      { y: c.shift, color: 'var(--muted)', label: 'Target shift', end: true },
      { y: c.engagement, color: 'var(--muted)', label: 'Engagement', end: true },
    ] : [];
    return { ...metric, zero: true, series, refs, marks: metric.key === 'feet' ? distanceMarks(scenario, run) : [] };
  }, [metric, run, scenario, c.shift, c.engagement, other, compared]);
  return <Tile span={6} className="drive-chart-tile drive-sim-chart" title={metric.title} unit={unit} hint={metric.hint}>
    {plot ? <Chart fill height={SIM_PLOT_MIN} label={`${metric.title} versus time`} plot={plot} xLabel="Time" xUnit="s" fixedX={fixedX} xFmt={xFmt}
      cursorX={t} onScrub={useStore.getState().pbSeek} hoverX={hoverX} onHoverX={onHoverX} />
      : <div className="chart-empty"><Note>{empty}</Note></div>}
  </Tile>;
}
