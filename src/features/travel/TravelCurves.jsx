// Camber, toe, motion ratio and roll center through travel, front and rear overlaid. Drag a chart to move both axles.
import { useMemo } from 'react';
import { PanelChart } from '../../components/charts/PanelChart.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Legend, Swatch } from '../../components/ui/display.jsx';
import { STEER_FAIL, STEER_OK } from '../../lib/checks.js';
import { CURVES, NAME } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { interp, rcOf, seriesOf } from '../../lib/geometry.js';
import { useBaseline } from '../../hooks/useBaseline.js';
import { useCurrents } from '../../hooks/useSuspension.js';
import { usePalette } from '../../hooks/useTheme.js';
import { useStore } from '../../state/store.js';

const one = () => 1;
const height = () => 132;
const tipX = (x) => `${fmt(x, 2, true)} in wheel travel`;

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

// Current value for a tile header: left / right when the two sides differ (roll, or the front steered).
function nowText(c, ax, M, cur, mode, rack) {
  const split = c.key !== 'rch' && (mode === 'roll' || (ax === 'front' && Math.abs(rack) > 1e-6));
  if (!split) return fmt(currentValue(c.key, M, cur), c.dec, c.sign) + c.sfx;
  const d = Math.max(1, c.dec - 1);
  return `${fmt(currentValue(c.key, M, cur, 'L'), d, c.sign)} / ${fmt(currentValue(c.key, M, cur, 'R'), d, c.sign)}${c.sfx}`;
}

export function TravelCurves() {
  const models = useStore((s) => s.models);
  const scrubTravel = useStore((s) => s.scrubTravel);
  const mode = useStore((s) => s.scenario === 'corner' ? 'roll' : s.mode);
  const rack = useStore((s) => s.rack);
  const cur = useCurrents();
  const C = usePalette();
  const baseF = useBaseline('front'), baseR = useBaseline('rear');

  // baselines (Compare in Geometry) draw dashed under the current curves
  const series = useMemo(() => {
    const base = { front: baseF, rear: baseR };
    return Object.fromEntries(CURVES.map((c) => [c.key, [
      ...['rear', 'front'].filter((ax) => base[ax]).map((ax) => ({ name: `${NAME[ax]}: ${base[ax].label}`, color: C[ax], dash: true, pts: seriesOf(base[ax].M, c.key) })),
      ...['rear', 'front'].map((ax) => ({ name: NAME[ax], color: C[ax], pts: seriesOf(models[ax], c.key) })),
    ]]));
  }, [models, C, baseF, baseR]);
  const comparing = baseF || baseR;
  const bases = [baseF, baseR].filter(Boolean);
  const dashLabel = bases.every((b) => b.candidate) ? 'Optimizer result' : bases.some((b) => b.candidate) ? 'Optimizer result or compared design' : 'Compared design';

  return (
    <Section
      id="sec-travel"
      label="Front and rear kinematics through travel"
      title="Travel curves"
      hint="Camber, toe, motion ratio and roll center from full droop to full bump, front and rear. The numbers by each title are the current values (left / right wheel in roll or when steered). Drag across a chart to move both suspensions."
      actions={<Legend items={[{ kind: 'line', color: 'var(--front)', label: 'Front corner' }, { kind: 'line', color: 'var(--rear)', label: 'Rear corner' }, { kind: 'dot', label: 'Current position' }, ...(comparing ? [{ kind: 'dash', label: dashLabel }] : [])]} />}
    >
      <Bento>
        {CURVES.map((c) => {
          const marks = ['rear', 'front'].map((ax) => ({ x: cur[ax].L.travel, y: currentValue(c.key, models[ax], cur[ax]), color: C[ax] })).filter((m) => m.y !== null);
          const now = ['front', 'rear'].map((ax) => nowText(c, ax, models[ax], cur[ax], mode, rack));
          const bands = c.key === 'toe' ? ['front', 'rear'].map((ax) => steerBand(models[ax], C[ax])).filter(Boolean) : undefined;
          return (
            <Tile key={c.key} span={3} spanMd={6} className="curve-tile" title={c.title} unit={c.unit} hint={c.key === 'toe' ? TOE_HINT : undefined} actions={<span className="tile__value" aria-label="Current front and rear values"><span><Swatch color="var(--front)" />{now[0]}</span><span><Swatch color="var(--rear)" />{now[1]}</span></span>}>
              <PanelChart
                label={`${c.title} versus wheel travel, front and rear`}
                panels={[{ ...c, title: c.title, series: series[c.key], marks, bands }]}
                colColors={[C.front, C.rear]}
                xUnit="in"
                xZero
                colsFor={one}
                ph={height}
                noTitle
                fill
                tipX={tipX}
                onScrub={scrubTravel}
              />
            </Tile>
          );
        })}
      </Bento>
    </Section>
  );
}
