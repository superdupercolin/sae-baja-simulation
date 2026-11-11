// Forces at every joint of the front and rear left corners for the selected test (Simulation page only), each with a 3D
// force diagram and each load's (min, max) over the run. Both axles share the highlighted member and the diagrams' camera,
// so the same joint can be compared front and rear.
import { useMemo, useRef } from 'react';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Legend, Note, Swatch } from '../../components/ui/display.jsx';
import { useCanvas, useOrbit } from '../../hooks/useCanvas.js';
import { usePalette } from '../../hooks/useTheme.js';
import { NAME } from '../../lib/constants.js';
import { drawLoadsDiagram } from '../../lib/draw/loadsDiagram.js';
import { fmt } from '../../lib/format.js';
import { memberName, scenarioLoad, scenarioLoadRanges } from '../../lib/sims.js';
import { SCENARIOS } from '../../lib/scenarios.js';
import { useStore } from '../../state/store.js';

const AXLES = ['front', 'rear'];

export function LinkLoads() {
  return (
    <Section
      id="sec-loads"
      title="Link loads"
      hint="Forces at every joint of the left corner, in lb, from static equilibrium. Plus is tension, minus is compression. Loads follow the playback time: member forces use instantaneous equilibrium at the simulated wheel position and tire load; member inertia is omitted."
    >
      <Bento className="loads-grid">
        {AXLES.flatMap((axle) => [<LoadsDiagram key={`${axle}-diagram`} axle={axle} />, <LoadsTable key={`${axle}-table`} axle={axle} />])}
      </Bento>
    </Section>
  );
}

function useLoadCase(axle) {
  const sims = useStore((s) => s.sims);
  const scenario = useStore((s) => s.scenario);
  const pb = useStore((s) => s.pb);
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const sim = useStore((s) => s.sim);
  const t = pb.on ? pb.t : sims.scenarios?.[scenario]?.t[0] ?? 0;
  return useMemo(() => scenarioLoad(scenario, t, sims, geo, models, sim, axle), [scenario, t, sims, geo, models, sim, axle]);
}

function LoadsDiagram({ axle }) {
  const c = useLoadCase(axle);
  const { hi, pin, cam } = useStore((s) => s.loads);
  const g = useStore((s) => s.geo[axle]);
  const setLoads = useStore((s) => s.setLoads);
  const C = usePalette(axle);
  const badges = useRef([]);
  const active = hi || pin;

  const ref = useCanvas((cv) => { badges.current = drawLoadsDiagram(cv, { c, g, axle, active, cam, C }); }, [c, g, axle, active, cam, C]);
  const hit = (e) => {
    const r = ref.current.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 16;
    badges.current.forEach((b) => { const d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = b.key; } });
    return best;
  };
  useOrbit(ref, cam, (next) => setLoads({ cam: next }), {
    minPitch: -20,
    onHover: (e) => {
      const k = e ? hit(e) : null;
      if (e) ref.current.style.cursor = k ? 'pointer' : 'grab';
      if (useStore.getState().loads.hi !== k) setLoads({ hi: k });
    },
    onTap: (e) => { const k = hit(e); const cur = useStore.getState().loads.pin; setLoads({ pin: k && cur !== k ? k : null, hi: k }); },
  });

  return (
    <Tile span={6} as="figure" data-focus={`loads-${axle}-diagram`} title={<h3><Swatch color={`var(--${axle})`} />{NAME[axle]} force diagram</h3>} infoLabel={`${NAME[axle]} force diagram`} hint="Hover or tap a number, or a table row, to see where that load acts on both corners. Drag to orbit both diagrams.">
      <div className="viewport loads-view">
        <canvas ref={ref} className="drawing drawing--orbit" role="img" aria-label={`${NAME[axle]} left corner with numbered links, force arrows and tire force`} />
      </div>
      <Legend
        small
        label="Diagram key"
        items={[
          { kind: 'line', color: 'var(--ten)', weight: 3, label: 'tension (+)' },
          { kind: 'line', color: 'var(--com)', weight: 3, label: 'compression (−)' },
          { kind: 'ring', label: 'joint load' },
          { kind: 'arrow', label: 'force on frame or upright' },
        ]}
      />
    </Tile>
  );
}

function LoadsTable({ axle }) {
  const c = useLoadCase(axle);
  const { hi, pin } = useStore((s) => s.loads);
  const scenario = useStore((s) => s.scenario);
  const sims = useStore(s => s.sims), geo = useStore(s => s.geo), models = useStore(s => s.models), sim = useStore(s => s.sim);
  const extrema = useMemo(() => scenarioLoadRanges(scenario, sims, geo, models, sim, axle), [scenario, sims, geo, models, sim, axle]);
  const setLoads = useStore((s) => s.setLoads);
  const active = hi || pin;
  const L = c && c.L;
  const sg = (x) => (Math.abs(x) < 0.5 ? '0' : fmt(x, 0, true));
  const big = L ? Math.max(...L.members.map((m) => Math.abs(m.F))) : 0;
  const value = (key, column, current, signed = true) => {
    const range = extrema?.ranges[key]?.[column];
    const format = signed ? sg : x => fmt(x, 0);
    return <>{format(current)}{range && <small className="load-range" aria-label={`Minimum ${format(range[0])}, maximum ${format(range[1])} pounds`}>({format(range[0])}, {format(range[1])})</small>}</>;
  };
  const rowProps = (key) => ({
    className: active === key ? 'is-active' : undefined,
    onPointerOver: () => setLoads({ hi: key }),
    onClick: () => setLoads({ pin: pin === key ? null : key, hi: key }),
  });

  return (
    <Tile span={6} data-focus={`loads-${axle}-table`} title={<h3><Swatch color={`var(--${axle})`} />{NAME[axle]} corner, {SCENARIOS.find(s => s.value === scenario)?.label}</h3>} flush>
      <div className="table-wrap">
        <table className="table table--readout table--loads" aria-label={`${NAME[axle]} link loads`} aria-live="polite" onPointerLeave={() => setLoads({ hi: null })}>
          {!L ? (
            <tbody><tr><td>{c ? 'The linkage does not solve in this position.' : 'Waiting for the sims.'}</td></tr></tbody>
          ) : (
            <>
              <thead><tr><th className="n" scope="col">#</th><th scope="col">Member</th><th scope="col">F</th><th scope="col">Fx</th><th scope="col">Fy</th><th scope="col">Fz</th></tr></thead>
              <tbody>
                <tr {...rowProps('tire')} data-k="tire" className={['is-tire', active === 'tire' && 'is-active'].filter(Boolean).join(' ')}>
                  <td className="n"><span className="badge">T</span></td>
                  <th scope="row">Tire, from the ground</th>
                  <td>{value('tire', 0, Math.hypot(...c.F), false)}</td>{c.F.map((f, i) => <td key={i}>{value('tire', i + 1, f)}</td>)}
                </tr>
                {L.members.map((m, i) => (
                  <tr key={m.key} data-k={m.key} {...rowProps(m.key)}>
                    <td className="n"><span className="badge">{i + 1}</span></td>
                    <th scope="row">{memberName(axle, m.key, L)}</th>
                    <td className={Math.abs(m.F) === big ? 'is-max' : undefined}>{value(m.key, 0, m.F, m.kind === 'axial')}</td>
                    {m.vec.map((f, i) => <td key={i}>{value(m.key, i + 1, f)}</td>)}
                  </tr>
                ))}
              </tbody>
            </>
          )}
        </table>
      </div>
      {extrema && <Note className="tile__foot">Current load with (min, max) over the full selected simulation, in lb.{extrema.solved < extrema.samples ? ' Member ranges exclude positions where the linkage does not solve.' : ''}</Note>}
      <Note className="tile__foot">Fx forward, Fy outboard, Fz up. Components are the force on the frame at chassis mounts and on the upright at ball joints. For ball joints and pivots, F is the size of the load.</Note>
    </Tile>
  );
}
