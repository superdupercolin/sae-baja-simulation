// Whole-car viewport: 3D orbit view or roll-axis side view, per-axle travel sliders, and sim playback controls.
import { useMemo } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { RangeField } from '../../components/ui/fields.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { useCanvas, useOrbit } from '../../hooks/useCanvas.js';
import { usePalette } from '../../hooks/useTheme.js';
import { renderScene } from '../../lib/draw/scene3d.js';
import { drawSideView } from '../../lib/draw/sideView.js';
import { fmt } from '../../lib/format.js';
import { playbackFrame } from '../../lib/sims.js';
import { useStore } from '../../state/store.js';
import { PlaybackBar } from './PlaybackBar.jsx';

const VIEWS = [
  { value: 'iso', label: 'Iso' }, { value: 'front', label: 'Front' }, { value: 'side', label: 'Side' },
  { value: 'top', label: 'Top' }, { value: 'axis', label: 'Roll axis' },
];

export function CarView({ cur, ra }) {
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const veh = useStore((s) => s.veh);
  const f = useStore((s) => s.f);
  const carView = useStore((s) => s.carView);
  const carCam = useStore((s) => s.carCam);
  const pb = useStore((s) => s.pb);
  const sims = useStore((s) => s.sims);
  const sim = useStore((s) => s.sim);
  const { setCarView, orbitCar, setTravel } = useStore.getState();
  const C = usePalette();
  const axisView = carView === 'axis';

  const frame = useMemo(
    () => (pb.on ? playbackFrame(pb.kind, pb.t, sims, geo, models, veh, sim) : null),
    [pb.on, pb.kind, pb.t, sims, geo, models, veh, sim],
  );

  const sceneRef = useCanvas((cv) => {
    const item = (ax, c, xo) => ({ ax, g: geo[ax], M: models[ax], cur: c, xo });
    if (frame) {
      renderScene(cv, carCam, [item('rear', frame.cur.rear, 0), item('front', frame.cur.front, veh.wb)], C, 0.56, 0.8, { xform: frame.xform, zExtra: frame.zExtra, hud: frame.hud });
    } else {
      renderScene(cv, carCam, [item('rear', cur.rear, 0), item('front', cur.front, veh.wb)], C, 0.56, 0.8, { ra, wb: veh.wb, cgh: veh.cgh });
    }
  }, [frame, cur, ra, geo, models, veh, carCam, C, axisView]);
  useOrbit(sceneRef, carCam, orbitCar, { minPitch: -10 });

  const sideRef = useCanvas((cv) => { if (axisView) drawSideView(cv, { ra, veh, geo, cur, C }); }, [axisView, ra, veh, geo, cur, C]);

  const travel = (ax) => (
    <RangeField
      label={ax === 'front' ? 'Front travel' : 'Rear travel'}
      swatch={`var(--${ax})`}
      color={`var(--${ax})`}
      min={0}
      max={1000}
      value={Math.round(f[ax] * 1000)}
      onChange={(v) => setTravel(ax, v / 1000)}
      output={`${fmt(cur[ax].L.travel, 2, true)} in`}
    />
  );

  return (
    <Tile
      span={8}
      rows={2}
      className="car-view"
      as="figure"
      title={<Segmented label="View" options={VIEWS} value={carView} onChange={setCarView} />}
      hint={axisView ? 'Side view, front on the left, with roll centers, roll axis and CG.' : 'Drag to orbit. The dashed line is the roll axis.'}
    >
      <canvas ref={sceneRef} className="drawing drawing--orbit" hidden={axisView} role="img" aria-label="Whole car in 3D with roll axis and CG" />
      <canvas ref={sideRef} className="drawing" hidden={!axisView} role="img" aria-label="Side view of front and rear roll centers, roll axis and CG" />
      <div className="travel-sliders">
        {travel('front')}
        {travel('rear')}
      </div>
      {pb.on && <PlaybackBar />}
    </Tile>
  );
}
