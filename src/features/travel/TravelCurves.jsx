// Camber, toe, motion ratio and roll center through travel, front and rear overlaid. Drag a chart to move both axles.
import { useMemo, useState } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Legend } from '../../components/ui/display.jsx';
import { STEER_FAIL, STEER_OK } from '../../lib/checks.js';
import { CURVES, NAME } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { interp, rcOf, seriesOf } from '../../lib/geometry.js';
import { useBaseline } from '../../hooks/useBaseline.js';
import { useCurrents } from '../../hooks/useSuspension.js';
import { usePalette } from '../../hooks/useTheme.js';
import { useStore } from '../../state/store.js';

const xFmt = (x) => `${fmt(x, 2, true)} in`;

// Bump steer allowance: a STEER_OK-tall band centered on the axle's toe curve. The curve stays inside it exactly when
// its swing from droop to bump is within the limit.
function steerBand(M, color) {
  const ys = seriesOf(M, 'toe').map((p) => p[1]).filter(Number.isFinite);
  if (!ys.length) return null;
  const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { y0: mid - STEER_OK / 2, y1: mid + STEER_OK / 2, color };
}
const TOE_HINT = `The shaded bands are the bump steer allowance: ${STEER_OK}° of toe swing from droop to bump, centered on each axle's curve. A curve that runs out of its band swings more than that; over ${STEER_FAIL}° fails.`;

function currentValue(key, M, cur, side = 'L') {
  const s = side === 'L' ? cur.L : cur.Rraw;
  if (key === 'mr') return interp(seriesOf(M, 'mr'), s.travel);
  if (key === 'rch') { const r = rcOf(cur); return r ? r[1] : null; }
  return s[key];
}

export function TravelCurves() {
  const models = useStore((s) => s.models);
  const scrubTravel = useStore((s) => s.scrubTravel);
  const cur = useCurrents();
  const C = usePalette();
  const baseF = useBaseline('front'), baseR = useBaseline('rear');
  const [hoverX, setHoverX] = useState(null); // one crosshair across the four charts

  // baselines (Compare in Geometry) draw dashed under the current curves
  const series = useMemo(() => {
    const base = { front: baseF, rear: baseR };
    return Object.fromEntries(CURVES.map((c) => [c.key, [
      ...['front', 'rear'].filter((ax) => base[ax]).map((ax) => ({ name: `${NAME[ax]}: ${base[ax].label}`, color: C[ax], base: true, pts: seriesOf(base[ax].M, c.key) })),
      ...['front', 'rear'].map((ax) => ({ name: NAME[ax], color: C[ax], pts: seriesOf(models[ax], c.key) })),
    ]]));
  }, [models, C, baseF, baseR]);
  // the plots only change with the design or the position, not with the crosshair
  const plots = useMemo(() => CURVES.map((c) => ({
    ...c,
    series: series[c.key],
    marks: ['front', 'rear'].map((ax) => ({ x: cur[ax].L.travel, y: currentValue(c.key, models[ax], cur[ax]), color: C[ax] })).filter((m) => m.y !== null),
    bands: c.key === 'toe' ? ['front', 'rear'].map((ax) => steerBand(models[ax], C[ax])).filter(Boolean) : undefined,
  })), [series, models, cur, C]);
  const comparing = baseF || baseR;
  const bases = [baseF, baseR].filter(Boolean);
  const dashLabel = bases.every((b) => b.candidate) ? 'Optimizer result' : bases.some((b) => b.candidate) ? 'Optimizer result or comparison' : 'Comparison';
  const dashTitle = [...new Set(bases.filter((b) => !b.candidate).map((b) => b.label))].join(', ');

  return (
    <Section
      id="sec-travel"
      label="Front and rear kinematics through travel"
      title="Travel curves"
      hint="Camber, toe, motion ratio and roll center from full droop to full bump, front and rear. The dots are the current position. Point at a chart to read all four at that wheel travel; drag across one to move both suspensions."
      actions={<Legend items={[{ kind: 'line', color: 'var(--front)', label: 'Front corner' }, { kind: 'line', color: 'var(--rear)', label: 'Rear corner' }, { kind: 'dot', label: 'Current position' }, ...(comparing ? [{ kind: 'dash', label: dashLabel, title: dashTitle }] : [])]} />}
    >
      <Bento>
        {plots.map((c) => (
          <Tile key={c.key} span={3} spanMd={6} className="curve-tile" title={c.title} unit={c.unit} hint={c.key === 'toe' ? TOE_HINT : undefined}>
            <Chart
              label={`${c.title} versus wheel travel, front and rear`}
              plot={c}
              xLabel="Wheel travel"
              xUnit="in"
              xZero
              fill
              xFmt={xFmt}
              onScrub={scrubTravel}
              hoverX={hoverX}
              onHoverX={setHoverX}
            />
          </Tile>
        ))}
      </Bento>
    </Section>
  );
}
