// Powertrain response on Simulation: four plots against the shared scenario clock for every test (lib/sims
// `powertrain`: the full-throttle runs, and lib/driveSims powertrainTraces for the rest), with one crosshair and the
// dock's playback cursor across them. A plot the test doesn't model is empty with a line saying why.
import { useMemo, useState } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Legend, Message, Note } from '../../components/ui/display.jsx';
import { fmt } from '../../lib/format.js';
import { DRIVE_SCENARIOS, HILL_TIME, POWERTRAIN_HINT } from '../../lib/driveSims.js';
import { SCENARIOS } from '../../lib/scenarios.js';
import { useStore } from '../../state/store.js';
import { useDriveSims } from '../../state/driveSims.js';
import { comparedSeries, SIM_PLOT_MIN } from './DrivePlots.jsx';
import { useDrive } from './DriveWorkspace.jsx';

const xFmt = (t) => `${fmt(t, 2)} s`;
const WHEEL = { fl: 'front left', fr: 'front right', rl: 'rear left', rr: 'rear right' };
const LIMIT = { grip: 'the driven tires run out of grip', engine: 'the engine can\'t put enough force on the tires' };
const NO_RUN = { error: 'Vehicle response unavailable. Check the suspension and vehicle settings.' };
const METRICS = [
  { key: 'mph', focus: 'sim-speed', title: 'Speed', unit: 'mph', dec: 1, sfx: ' mph', minSpan: 5 },
  { key: 'feet', focus: 'sim-distance', title: 'Distance', unit: 'ft', dec: 0, sfx: ' ft', minSpan: 20 },
  { key: 'force', focus: 'sim-tire-force', title: 'Tire force', unit: 'N, driven tires together', dec: 0, sfx: ' N', minSpan: 100,
    hint: 'The force the driven tires put on the ground, and the most their grip allows (dashed). Where the two meet the tires are the limit: more torque or reduction would only spin them. Grip follows the load on the driven tires from the suspension response. An open differential limits both sides to the weaker tire’s grip. Static, full throttle and hill climb use equal loads on both sides, so the lock makes no difference there or in braking. In Brake it is the braking force of all four tires; in Drop, the landing shock the slipping tires drive back into the gearbox.' },
  { key: 'rpm', focus: 'sim-engine-speed', title: 'Engine speed', unit: 'rpm', dec: 0, sfx: ' rpm', minSpan: 500,
    hint: 'At full throttle: flat at the engagement RPM while the clutch slips, rising in the lowest ratio, flat at the target shift RPM while the CVT shifts, then rising again once it is shifted out. At a held speed, where the shift law puts it at that speed.' },
];
// How each test's plots read where they differ from a full-throttle run's: the series' names, the tire force's unit,
// and why a plot the test doesn't model is empty.
const DRIVE_VIEW = { force: 'Tire force', grip: 'Grip limit' };
const HELD = { force: 'Force to hold speed', grip: 'Grip limit' };
const VIEW = {
  static: { ...DRIVE_VIEW, empty: { rpm: 'At rest the clutch is open; idle isn\'t modeled' } },
  heave: HELD,
  roll: HELD,
  corner: { ...HELD, grip: 'Grip left for drive' },
  brake: { force: 'Braking force', grip: 'Grip limit', unit: 'N, all four tires', empty: { rpm: 'Throttle closed; engine braking isn\'t modeled' } },
  drop: { force: 'Landing shock', empty: { mph: 'A vertical drop: no forward speed is modeled', feet: 'A vertical drop: no forward travel is modeled', rpm: 'No engine speed is modeled in a drop' } },
};
const viewOf = (scenario) => VIEW[scenario] || DRIVE_VIEW;

// Marks on the distance plot: the timed distances, where the car stopped, or where it came to rest braking.
function distanceMarks(scenario, run) {
  if (run.stall) return [{ x: run.stall.time, y: run.stall.feet, color: 'var(--crit)', label: `Stops after ${fmt(run.stall.feet, 0)} ft` }];
  if (run.stop) return [{ x: run.stop.time, y: run.stop.feet, color: 'var(--front)', label: `Stopped in ${fmt(run.stop.feet, 0)} ft`, below: true }];
  return run.splits.filter((s) => s.time !== null).map((s) => ({
    x: s.time, y: s.feet, color: 'var(--front)', below: true,
    label: scenario === 'hill' ? `Top in ${fmt(s.time, 2)} s at ${fmt(s.mph, 1)} mph` : `${s.feet} ft in ${fmt(s.time, 2)} s`,
  }));
}
// The drop's landing shock at its peak, against the gearbox landing check (lib/driveSims landingCheck).
function forceMarks(scenario, run, landing) {
  if (scenario !== 'drop') return [];
  const peak = run.rows.reduce((best, r) => (r.force > best.force ? r : best), run.rows[0]);
  return [{ x: peak.time, y: peak.force, color: 'var(--crit)', label: landing ? `Peak ${fmt(peak.force, 0)} N: ${fmt(landing.ratio, 1)}× full-throttle gearbox torque` : `Peak ${fmt(peak.force, 0)} N` }];
}
const modeled = (run, key) => run.rows.some((r) => r[key] !== null && r[key] !== undefined);

// The four tiles are always there, so the page keeps its layout from test to test: a plot the test doesn't model (or
// a run that failed) is empty with a line saying why.
export function DriveSimulations() {
  const scenario = useStore((s) => s.scenario);
  const inputs = useDriveSims((s) => s.inputs);
  const { base: c, compared } = useDrive();
  const all = useStore(s => s.sims.powertrain);
  const landing = useStore(s => s.sims.landing);
  const powered = DRIVE_SCENARIOS.some((s) => s.value === scenario);
  const run = all?.[scenario] || NO_RUN;
  const view = viewOf(scenario);
  const name = SCENARIOS.find((s) => s.value === scenario)?.label;
  const [hoverX, setHoverX] = useState(null); // one crosshair across the four charts
  const fixedX = useMemo(() => (run.error ? undefined : [run.rows[0].time, run.final.time]), [run]);
  const still = powered && !run.error && run.final.time === 0; // never pulled away
  const why = run.stall && LIMIT[run.stall.limit];
  const problem = run.error || (still && `The car can't pull away${scenario === 'hill' ? ` on a ${fmt(inputs.grade, 0)}% grade` : ''}: ${why}.`);
  const unit = (metric) => (metric.key === 'feet' && scenario === 'hill' ? `ft up a ${fmt(inputs.grade, 0)}% grade` : metric.key === 'force' && view.unit) || metric.unit;
  return <Section id="drive-sims" title="Speed and powertrain" actions={compared && <Legend small items={[{ kind: 'dots', label: 'Comparison', title: compared.name }]} />}
    hint={`${name}: ${POWERTRAIN_HINT[scenario] ?? ''} ${powered
      ? 'The drivetrain and seven-degree-of-freedom suspension advance together: suspension tire loads limit grip, and acceleration drives body pitch. Rotating inertia, road resistance and grade are included. The ideal CVT omits belt slip, engine spool-up and wheelspin dynamics.'
      : 'The suspension response sets the tire loads, so grip follows the test. Part-throttle shifting, cornering drag and wheelspin aren\'t modeled.'} All response plots and the CVT share the playback clock. Test conditions are in Settings under Tests.`}
>
    <Bento className="drive-sim-grid">
      {METRICS.map((metric) => {
        const empty = problem ? 'No run' : !modeled(run, metric.key) ? view.empty?.[metric.key] || 'Not modeled in this test' : null;
        return <RunChart key={metric.key} metric={metric} view={view} run={empty ? null : run} empty={empty} scenario={scenario} c={c} landing={landing}
          fixedX={fixedX} hoverX={hoverX} onHoverX={setHoverX} unit={unit(metric)} />;
      })}
    </Bento>
    {/* one row of the Simulation page's grid (simulation.css), however many messages there are */}
    <div className="sim-notes">
      {problem && <Message>{problem}</Message>}
      {!problem && run.stall && <Message>The car stops {fmt(run.stall.feet, 0)} ft up the hill after {fmt(run.stall.time, 1)} s: {why}.</Message>}
      {!problem && scenario === 'hill' && run.reason === 'duration' && <Message>The car has not reached the top after {HILL_TIME} s.</Message>}
      {!problem && run.reason === 'engine-data-limit' && <Message>The run stopped at the end of the engine data. Extend the torque curve to simulate further.</Message>}
      {!problem && run.short && <Message>The drivetrain can't hold {fmt(run.short.mph, 0)} mph: road load there is more than it can put on the tires.</Message>}
      {!problem && run.spin && <Message>{scenario === 'corner'
        ? `From ${fmt(run.spin.mph, 1)} mph the lateral g leaves the driven tires less grip than holding speed needs: they would spin.`
        : `At ${fmt(run.spin.time, 2)} s the driven tires have less grip than holding speed needs: they would spin.`}
        {run.spin.limitingWheels && ` Grip is limited by the ${run.spin.limitingWheels.map(k => WHEEL[k]).join(' and ')} ${run.spin.limitingWheels.length === 1 ? 'tire' : 'tires'}.`}
      </Message>}
    </div>
  </Section>;
}

// The compared profile's run of the same scenario (DriveWorkspace `compared`) is dotted under the design's.
const runSeries = (metric, run, view) => {
  const pts = (key) => run.rows.filter((p) => p[key] !== null && p[key] !== undefined).map((p) => [p.time, p[key]]);
  return metric.key === 'force'
    ? [{ name: view.force, color: 'var(--front)', pts: pts('force') },
      ...(modeled(run, 'grip') ? [{ name: view.grip, color: 'var(--muted)', dash: true, pts: pts('grip') }] : [])]
    : [{ name: metric.title, color: 'var(--front)', pts: pts(metric.key) }];
};
function RunChart({ metric, view, unit, run, empty, scenario, c, landing, fixedX, hoverX, onHoverX }) {
  const t = useStore((s) => s.pb.t);
  const compared = useDrive().compared;
  const other = compared?.sims?.[scenario];
  const plot = useMemo(() => {
    if (!run) return null;
    const own = runSeries(metric, run, view);
    const series = [...(other && !other.error && modeled(other, metric.key) ? comparedSeries(compared.name, own, runSeries(metric, other, view)) : []), ...own];
    const refs = metric.key === 'rpm' ? [
      { y: c.shift, color: 'var(--muted)', label: 'Target shift', end: true },
      { y: c.engagement, color: 'var(--muted)', label: 'Engagement', end: true },
    ] : [];
    const marks = metric.key === 'feet' ? distanceMarks(scenario, run) : metric.key === 'force' ? forceMarks(scenario, run, landing) : [];
    return { ...metric, zero: true, series, refs, marks };
  }, [metric, view, run, scenario, c.shift, c.engagement, other, compared, landing]);
  return <Tile span={6} className="drive-chart-tile drive-sim-chart" data-focus={metric.focus} title={metric.title} unit={unit} hint={metric.hint}>
    {plot ? <Chart fill height={SIM_PLOT_MIN} label={`${metric.title} versus time`} plot={plot} xLabel="Time" xUnit="s" fixedX={fixedX} xFmt={xFmt}
      cursorX={t} onScrub={useStore.getState().pbSeek} hoverX={hoverX} onHoverX={onHoverX} />
      : <div className="chart-empty"><Note>{empty}</Note></div>}
  </Tile>;
}
