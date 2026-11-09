// Camber, toe, motion ratio and roll center through travel, front and rear overlaid. Drag a chart to move both axles.
import { useMemo } from 'react';
import { PanelChart } from '../../components/charts/PanelChart.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Legend, Swatch } from '../../components/ui/display.jsx';
import { CURVES, NAME } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { interp, rcOf, seriesOf } from '../../lib/geometry.js';
import { useCurrents } from '../../hooks/useSuspension.js';
import { usePalette } from '../../hooks/useTheme.js';
import { useStore } from '../../state/store.js';

const one = () => 1;
const height = () => 132;
const tipX = (x) => `${fmt(x, 2, true)} in wheel travel`;

function currentValue(key, M, cur) {
  if (key === 'mr') return interp(seriesOf(M, 'mr'), cur.L.travel);
  if (key === 'rch') { const r = rcOf(cur); return r ? r[1] : null; }
  return cur.L[key];
}

export function TravelCurves() {
  const models = useStore((s) => s.models);
  const scrubTravel = useStore((s) => s.scrubTravel);
  const cur = useCurrents();
  const C = usePalette();

  const series = useMemo(() => Object.fromEntries(CURVES.map((c) => [c.key,
    ['rear', 'front'].map((ax) => ({ name: NAME[ax], color: C[ax], pts: seriesOf(models[ax], c.key) }))])), [models, C]);

  return (
    <Section
      id="sec-travel"
      label="Front and rear kinematics through travel"
      title="Travel curves"
      hint="Camber, toe, motion ratio and roll center from full droop to full bump. Drag across a chart to move both suspensions."
      actions={<Legend items={[{ kind: 'line', color: 'var(--front)', label: 'Front corner' }, { kind: 'line', color: 'var(--rear)', label: 'Rear corner' }, { kind: 'dot', label: 'Current position' }]} />}
    >
      <Bento>
        {CURVES.map((c) => {
          const marks = ['rear', 'front'].map((ax) => ({ x: cur[ax].L.travel, y: currentValue(c.key, models[ax], cur[ax]), color: C[ax] })).filter((m) => m.y !== null);
          const now = ['front', 'rear'].map((ax) => fmt(currentValue(c.key, models[ax], cur[ax]), c.dec, c.sign) + c.sfx);
          return (
            <Tile key={c.key} span={3} spanMd={6} title={c.title} hint={c.unit} actions={<span className="tile__value" aria-label="Current front and rear values"><span><Swatch color="var(--front)" />{now[0]}</span><span><Swatch color="var(--rear)" />{now[1]}</span></span>}>
              <PanelChart
                label={`${c.title} versus wheel travel, front and rear`}
                panels={[{ ...c, title: c.title, series: series[c.key], marks }]}
                colColors={[C.front, C.rear]}
                xUnit="in"
                xZero
                colsFor={one}
                ph={height}
                noTitle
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
