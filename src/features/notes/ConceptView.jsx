// The Terms section's picture of one term (lib/glossary view): the car on screen in the Whole car view's renderer,
// framed and posed for the term with its angle, point or path drawn on (lib/draw/concepts), looping. The drivetrain's
// terms show the shaft layout (its CVT sweeping its ratios for the CVT), the frame's the Frame page's drawing. With
// reduced motion each holds one pose.
import { useEffect, useMemo, useRef, useState } from 'react';
import { performance as drivePerformance } from '../../engine/drivetrain.js';
import { useDriveInputs } from '../../hooks/useDriveInputs.js';
import { useElementSize } from '../../hooks/useElementWidth.js';
import { useOptMetrics } from '../../hooks/useSuspension.js';
import { usePalette } from '../../hooks/useTheme.js';
import { CONCEPTS, conceptCar, drawConcept } from '../../lib/draw/concepts.js';
import { renderFrame } from '../../lib/draw/frame3d.js';
import { landingCheck } from '../../lib/driveSims.js';
import { marginsAlong } from '../../lib/frame.js';
import { useDriveStore } from '../../state/drive.js';
import { useStore } from '../../state/store.js';
import { GearDiagram } from '../drivetrain/GearDiagram.jsx';
import { useFrameState } from '../frame/FramePage.jsx';

const PERIOD = 4000; // ms, one loop of a view (the heave view runs in real time: its own)
const STILL = 0.25;  // the phase held with reduced motion: full bump, or the most roll

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The drivetrain as its page builds it: the saved settings on this vehicle, its performance and landing check
export function useDriveModel() {
  const settings = useDriveStore((s) => s.settings), curve = useDriveStore((s) => s.curve);
  const vehicle = useDriveInputs();
  const drop = useStore((s) => s.sims.drop), driveAxle = useStore((s) => s.veh.driveAxle);
  return useMemo(() => {
    const c = { ...settings, ...vehicle }, perf = drivePerformance(c, curve);
    return { c, perf, box: perf.box, landing: drop ? landingCheck(c, perf.box, drop, driveAxle) : null };
  }, [settings, curve, vehicle, drop, driveAxle]);
}

// Runs draw(u) every animation frame while the element is on screen (u: loops since it started), or once with
// reduced motion or a still view; again when its size changes.
function useLoop(ref, draw, { still, period = PERIOD }, deps) {
  const { width, height } = useElementSize(ref);
  const latest = useRef(draw);
  useEffect(() => { latest.current = draw; });
  useEffect(() => {
    const el = ref.current;
    if (!el || width <= 0) return undefined;
    if (still || reducedMotion()) { latest.current(STILL); return undefined; }
    let raf = 0, on = true;
    const t0 = performance.now();
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; });
    io.observe(el);
    const tick = (now) => { if (on) latest.current((now - t0) / period); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [width, height, still, period, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps -- the caller lists what draw reads
}

function CarConcept({ view }) {
  const geo = useStore((s) => s.geo), models = useStore((s) => s.models), veh = useStore((s) => s.veh), sims = useStore((s) => s.sims);
  const metF = useOptMetrics('front'), metR = useOptMetrics('rear');
  const car = useMemo(() => conceptCar({ geo, models, veh, sims, metrics: { front: metF, rear: metR } }), [geo, models, veh, sims, metF, metR]);
  const C = usePalette();
  const ref = useRef(null);
  const v = CONCEPTS[view];
  useLoop(ref, (u) => { if (ref.current && car) drawConcept(ref.current, view, car, u, C); }, { still: v.still, period: v.period }, [view, car, C]);
  return <canvas ref={ref} className="drawing concept__canvas" role="img" aria-label={v.label} />;
}

function FrameConcept() {
  const { placed, summary } = useFrameState();
  const C = usePalette();
  const ref = useRef(null);
  const margins = useMemo(() => (summary && !placed.error ? marginsAlong(placed, summary.members) : null), [placed, summary]);
  // a slow turn about the frame, so it reads in 3D
  useLoop(ref, (u) => { if (ref.current && !placed.error) renderFrame(ref.current, { yaw: (-40 + 25 * Math.sin(2 * Math.PI * u / 2)) * Math.PI / 180, pitch: 0.35 }, placed, margins, C, { ratio: 0.6 }); }, {}, [placed, margins, C]);
  return <canvas ref={ref} className="drawing concept__canvas" role="img" aria-label={margins ? 'The frame in 3D, tubes colored by margin to yield' : 'The frame in 3D'} />;
}

function GearConcept({ sweep }) {
  const d = useDriveModel();
  const [ratio, setRatio] = useState(null);
  // the CVT: its ratio runs from launch to top speed and back, about ten steps a second (an SVG drawing)
  useEffect(() => {
    if (!sweep || reducedMotion()) return undefined;
    const t0 = performance.now(), id = setInterval(() => {
      const u = (1 - Math.cos(2 * Math.PI * (performance.now() - t0) / PERIOD)) / 2;
      setRatio(d.c.low + (d.c.high - d.c.low) * u);
    }, 100);
    return () => clearInterval(id);
  }, [sweep, d.c.low, d.c.high]);
  return <div className="concept__gears"><GearDiagram box={d.box} c={d.c} showDrivetrain ratio={sweep ? ratio ?? d.c.low : undefined} fit /></div>;
}

export function ConceptView({ view }) {
  if (view === 'frame') return <FrameConcept />;
  if (view === 'cvt' || view === 'gears') return <GearConcept sweep={view === 'cvt'} />;
  return <CarConcept view={view} />;
}
