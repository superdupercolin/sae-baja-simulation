// The suspension's characteristic curves, front and rear overlaid, in two sections: Travel curves (the wheel's
// alignment: camber, toe, half-track change and caster through wheel travel) and Ride and roll (motion ratio, wheel
// rate and roll center through travel, and camber against body roll). The charts against wheel travel share one
// crosshair; drag one to move both axles.
import { useMemo, useState } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Legend } from '../../components/ui/display.jsx';
import { GUIDES, guideLimits, guideText, rollCamberLimits, STEER_FAIL, STEER_OK } from '../../lib/checks.js';
import { CURVES, NAME } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { interp, rcOf, rollCamber, rollCamberSeries, rollOf, seriesOf } from '../../lib/geometry.js';
import { axleModelOf, wheelRateSeries } from '../../lib/sims.js';
import { useBaseline } from '../../hooks/useBaseline.js';
import { useCurrents } from '../../hooks/useSuspension.js';
import { usePalette } from '../../hooks/useTheme.js';
import { useStore } from '../../state/store.js';
import { TRAVEL_FOCUS } from '../../lib/focus.js';

const AXES = ['front', 'rear'];
const xFmt = (x) => `${fmt(x, 2, true)} in`;
const rollFmt = (x) => `${fmt(x, 1, true)}°`;

// An allowance band: `span` tall, centered on the axle's curve, so the curve stays inside it exactly when its swing
// from droop to bump is within span. Bump steer on toe (STEER_OK), tire scrub on half-track change (lib/checks GUIDES).
function allowance(M, key, span, color) {
  const ys = seriesOf(M, key).map((p) => p[1]).filter(Number.isFinite);
  if (!ys.length) return null;
  const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { y0: mid - span / 2, y1: mid + span / 2, color };
}
const SCRUB_SPAN = GUIDES.halfTrack.levels[0].above;
// The thresholds drawn on each plot (lib/checks: one home for the numbers). Camber in roll's are the corner check's,
// on the outside wheel's half (+ roll) only.
const limitsOf = (key, veh) => ({
  camber: guideLimits('camB'),
  mr: guideLimits('mr'),
  rch: guideLimits('rch', veh),
  rollCamber: rollCamberLimits({ x0: 0 }),
})[key];
const HINTS = {
  camber: `Tilt of the wheel seen from the front: − is the top leaning in. The amber line is the full-bump limit for a dirt car: past −10° the tire lands on its shoulder. Camber gain near ride height ${guideText('camGain')} (Design summary).`,
  toe: `The shaded bands are the bump steer allowance: ${STEER_OK}° of toe swing from droop to bump, centered on each axle's curve. A curve that runs out of its band swings more than that; over ${STEER_FAIL}° fails.`,
  mr: 'Shock travel per inch of wheel travel. Under the amber line the air shock needs high pressure and its mounts carry nearly three times the wheel load. Ideally it rises a little toward bump.',
  rate: 'Spring force change per inch of wheel travel: the air spring, set for the design sag and its progression, through the motion ratio. Damping and the tire are left out. The steep rise toward full bump is the air spring ramping up.',
  rch: 'Height of the roll center above the ground. The amber lines are warnings for a dirt car: below the ground the body rolls on a long lever; above half the CG height side forces jack the body up.',
  rollCamber: 'Camber of the left wheel to the ground as the body rolls about the axle\'s centerline, with no heave: + roll leans the body toward this wheel, so the right half is the outside wheel in a turn and the left half the inside wheel. The roll runs until one wheel reaches the end of its travel. The dashed line is the Corner test\'s steady roll angle (Sims tab in Settings); on the right half, the outside tire, amber is the Corner check\'s warning and red its failure. The dots show in roll mode.',
  halfTrack: `Sideways move of the contact patch from ride height (tire scrub): + is outboard. The shaded bands are the scrub allowance for a dirt car: ${SCRUB_SPAN} in from droop to bump, centered on each axle's curve. A curve that leaves its band scrubs more than that.`,
  caster: 'Side-view lean of the axis through the ball joints: + is the top rearward. On the rear it is the upright\'s axis, which doesn\'t steer. Front caster under 2° warns and under 0° fails (Design summary).',
};

// One axle's points for a plot: model M (and its spring model A for wheel rate)
function pointsOf(c, M, A) {
  if (c.src === 'rate') return A ? wheelRateSeries(A) : [];
  if (c.src === 'roll') return rollCamberSeries(M);
  return seriesOf(M, c.key);
}

// The dot at the current position: [x, y] or null
function markOf(c, M, cur, rate, mode) {
  const s = cur.L;
  if (c.src === 'roll') {
    if (mode !== 'roll') return null;
    const phi = rollOf(M, s.travel, cur.Rraw.travel);
    return [phi, rollCamber(M, phi)];
  }
  if (c.key === 'rch') { const r = rcOf(cur); return [s.travel, r ? r[1] : null]; }
  if (c.src === 'rate') return [s.travel, interp(rate, s.travel)];
  if (c.key === 'camber' || c.key === 'toe') return [s.travel, s[c.key]];
  return [s.travel, interp(seriesOf(M, c.key), s.travel)];
}

export function TravelCurves() {
  const models = useStore((s) => s.models);
  const veh = useStore((s) => s.veh);
  const springs = useStore((s) => s.sims.ax);
  const corner = useStore((s) => s.sims.corner);
  const mode = useStore((s) => s.mode);
  const scrubTravel = useStore((s) => s.scrubTravel);
  const cur = useCurrents();
  const C = usePalette();
  const baseF = useBaseline('front'), baseR = useBaseline('rear');
  const [hoverX, setHoverX] = useState(null); // one crosshair across the charts against wheel travel

  // baselines (Compare in Geometry) draw dashed under the current curves; each on its own vehicle's spring
  const series = useMemo(() => {
    const base = { front: baseF, rear: baseR };
    const baseSpring = Object.fromEntries(AXES.map((ax) => {
      const b = base[ax];
      return [ax, b ? axleModelOf(ax, b.g, b.M, b.veh || veh) : null];
    }));
    return Object.fromEntries(CURVES.map((c) => [c.key, [
      ...AXES.filter((ax) => base[ax]).map((ax) => ({ name: `${NAME[ax]}: ${base[ax].label}`, color: C[ax], base: true, pts: pointsOf(c, base[ax].M, baseSpring[ax]) })),
      ...AXES.map((ax) => ({ name: NAME[ax], color: C[ax], pts: pointsOf(c, models[ax], springs?.[ax]) })),
    ]]));
  }, [models, springs, veh, C, baseF, baseR]);
  // the steady roll of the Corner test, at its speed and radius
  const cornerRoll = corner?.rows?.length ? corner.rows[corner.rows.length - 1].phi : null;
  // the plots only change with the design or the position, not with the crosshair
  const plots = useMemo(() => CURVES.map((c) => ({
    ...c,
    series: series[c.key],
    marks: AXES.map((ax) => {
      const rate = c.src === 'rate' ? series[c.key].find((se) => !se.base && se.name === NAME[ax])?.pts ?? [] : null;
      const m = markOf(c, models[ax], cur[ax], rate, mode);
      return m && m[1] !== null && Number.isFinite(m[1]) ? { x: m[0], y: m[1], color: C[ax] } : null;
    }).filter(Boolean),
    bands: c.key === 'toe' || c.key === 'halfTrack' ? AXES.map((ax) => allowance(models[ax], c.key, c.key === 'toe' ? STEER_OK : SCRUB_SPAN, C[ax])).filter(Boolean) : undefined,
    limits: limitsOf(c.key, veh),
    xRefs: c.src === 'roll' && Number.isFinite(cornerRoll) ? [{ x: cornerRoll, label: 'Corner test' }] : undefined,
  })), [series, models, cur, mode, cornerRoll, C, veh]);
  const comparing = baseF || baseR;
  const bases = [baseF, baseR].filter(Boolean);
  const dashLabel = bases.every((b) => b.candidate) ? 'Optimizer result' : bases.some((b) => b.candidate) ? 'Optimizer result or comparison' : 'Comparison';
  const dashTitle = [...new Set(bases.filter((b) => !b.candidate).map((b) => b.label))].join(', ');

  const legend = <Legend items={[{ kind: 'line', color: 'var(--front)', label: 'Front corner' }, { kind: 'line', color: 'var(--rear)', label: 'Rear corner' }, { kind: 'dot', label: 'Current position' }, ...(comparing ? [{ kind: 'dash', label: dashLabel, title: dashTitle }] : [])]} />;
  const tiles = (group) => (
    <Bento>
      {plots.filter((c) => c.group === group).map((c) => {
        const roll = c.src === 'roll';
        return (
          <Tile key={c.key} span={3} spanMd={6} className="curve-tile" data-focus={TRAVEL_FOCUS[c.key]} title={c.title} unit={c.unit} hint={HINTS[c.key]}>
            <Chart
              label={roll ? 'Camber against body roll, front and rear' : `${c.title} versus wheel travel, front and rear`}
              plot={c}
              xLabel={roll ? 'Body roll' : 'Wheel travel'}
              xUnit={roll ? 'deg' : 'in'}
              xZero
              fill
              xFmt={roll ? rollFmt : xFmt}
              onScrub={roll ? undefined : scrubTravel}
              hoverX={roll ? undefined : hoverX}
              onHoverX={roll ? undefined : setHoverX}
            />
          </Tile>
        );
      })}
    </Bento>
  );

  return (
    <>
      <Section
        id="sec-travel"
        label="Front and rear wheel alignment through travel"
        title="Travel curves"
        hint="Camber, toe, half-track change and caster from full droop to full bump, front and rear. The dots are the current position. Point at a chart to read it (the charts against wheel travel share the crosshair); drag across one to move both suspensions."
        actions={legend}
      >
        {tiles('travel')}
      </Section>
      <Section
        id="sec-ride"
        label="Front and rear springing and roll"
        title="Ride and roll"
        hint="Motion ratio, wheel rate and roll center from full droop to full bump, and camber as the body rolls, front and rear. The dots are the current position."
        actions={legend}
      >
        {tiles('ride')}
      </Section>
    </>
  );
}
