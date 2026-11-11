// Whole-car viewport: zoomable 3D orbit view or roll-axis side view, per-axle travel sliders and the steering rack.
// Rack + moves the rack toward the car's left, which steers right with this rear-steer layout.
// Motion and sim playback controls live in the floating MotionDock.
import { useMemo } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { Button, IconButton } from '../../components/ui/Button.jsx';
import { RangeField, Switch } from '../../components/ui/fields.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_RESET, useCanvas, useOrbit, zoomAbout } from '../../hooks/useCanvas.js';
import { usePalette } from '../../hooks/useTheme.js';
import { usePlaybackFrame } from '../../hooks/useSuspension.js';
import { renderScene } from '../../lib/draw/scene3d.js';
import { drawSideView } from '../../lib/draw/sideView.js';
import { fmt } from '../../lib/format.js';
import { fracForTravel } from '../../lib/geometry.js';
import { Legend } from '../../components/ui/display.jsx';
import { useBaseline } from '../../hooks/useBaseline.js';
import { useStore } from '../../state/store.js';
import { useDriver } from '../../state/driver.js';
import { useSettingsDrawer } from '../../state/settingsDrawer.js';
import { seatedDriver } from '../../lib/driver.js';
import { showDriver } from './DriverSettings.jsx';

const VIEWS = [
  { value: 'iso', label: 'Iso' }, { value: 'front', label: 'Front' }, { value: 'side', label: 'Side' },
  { value: 'top', label: 'Top' }, { value: 'axis', label: 'Roll axis' },
];

export function CarView({ cur, ra, viewControls, simulation = false }) {
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const veh = useStore((s) => s.veh);
  const f = useStore((s) => s.f);
  const rack = useStore((s) => s.rack);
  const carView = useStore((s) => s.carView);
  const carCam = useStore((s) => s.carCam);
  const carZoom = useStore((s) => s.carZoom);
  const { setCarView, orbitCar, setTravel, setCarZoom, setRack } = useStore.getState();
  const C = usePalette();
  const axisView = !simulation && carView === 'axis';
  const driverSettings = useDriver(s => s.settings);
  const driver = useMemo(() => driverSettings.show ? seatedDriver(driverSettings) : null, [driverSettings]);
  const editDriver = () => {
    const setup = useSettingsDrawer.getState();
    setup.setSection('vehicle', 'driver-illustration'); setup.setOpen(true);
  };

  const frame = usePlaybackFrame();
  // the compared designs (as in the 2D drawing), dashed at ride height on their own wheelbase (carried with the body
  // during playback)
  const baseF = useBaseline('front'), baseR = useBaseline('rear');
  const bases = [baseF, baseR].filter(Boolean);
  const ghosts = [baseR && { ax: 'rear', g: baseR.g, M: baseR.M, xo: 0 }, baseF && { ax: 'front', g: baseF.g, M: baseF.M, xo: baseF.wb ?? veh.wb }].filter(Boolean);

  const sceneRef = useCanvas((cv) => {
    const item = (ax, c, xo) => ({ ax, g: geo[ax], M: models[ax], cur: c, xo });
    const ratio = Math.min(0.56, 360 / Math.max(1, cv.clientWidth));
    const driverOptions = { driver, vehicleCG: [veh.wb * veh.fpct / 100, 0, veh.cgh] };
    if (frame) {
      renderScene(cv, carCam, [item('rear', frame.cur.rear, 0), item('front', frame.cur.front, veh.wb)], C, ratio, 0.8, { xform: frame.xform, zExtra: frame.zExtra, hud: frame.hud, zoom: carZoom, ghosts, ...driverOptions });
    } else {
      renderScene(cv, carCam, [item('rear', cur.rear, 0), item('front', cur.front, veh.wb)], C, ratio, 0.8, { ra, wb: veh.wb, cgh: veh.cgh, zoom: carZoom, ghosts, ...driverOptions });
    }
  }, [frame, cur, ra, geo, models, veh, carCam, carZoom, C, axisView, baseF, baseR, driver]);
  useOrbit(sceneRef, carCam, orbitCar, { minPitch: -10, view: carZoom, onZoom: setCarZoom });
  // buttons zoom about the canvas center
  const zoomBy = (factor) => { const cv = sceneRef.current; setCarZoom(zoomAbout(carZoom, factor, cv.clientWidth / 2, cv.clientHeight / 2, cv.clientWidth, cv.clientHeight)); };
  const zoomed = carZoom.z !== 1 || carZoom.px !== 0 || carZoom.py !== 0;

  const sideRef = useCanvas((cv) => { if (axisView) drawSideView(cv, { ra, veh, geo, cur, C, driver }); }, [axisView, ra, veh, geo, cur, C, driver]);

  const travel = (ax) => (
    <RangeField
      label={ax === 'front' ? 'Front travel' : 'Rear travel'}
      swatch={`var(--${ax})`}
      color={`var(--${ax})`}
      min={0}
      max={1000}
      value={Math.round((frame ? fracForTravel(models[ax], cur[ax].L.travel) : f[ax]) * 1000)}
      onChange={(v) => setTravel(ax, v / 1000)}
      output={`${fmt(cur[ax].L.travel, 2, true)} in`}
    />
  );

  // On Simulation the view picker sits in the title row (its right side is free there); on Suspension that holds the
  // Geometry 3D / 2D switch, so the picker has a row of its own under it.
  const views = <Segmented label="View" options={simulation ? VIEWS.filter(v => v.value !== 'axis') : VIEWS} value={carView} onChange={setCarView} />;
  const legend = bases.length > 0 && !axisView && <Legend small items={[{ kind: 'dash', label: bases.every((b) => b.candidate) ? 'Optimizer result' : 'Comparison', title: [...new Set(bases.map((b) => b.label))].join(', ') }]} />;

  return (
    <Tile
      span={8}
      className="car-view"
      as="figure"
      title="Whole car"
      actions={simulation ? <>{legend}{views}</> : viewControls}
      infoLabel={axisView ? 'Roll axis view' : '3D view'}
      hint={axisView ? 'Side view, front on the left, with roll centers, roll axis and CG.' : 'Drag to orbit, scroll or pinch to zoom, shift-drag to pan. The dashed line is the roll axis.'}
    >
      <div className="geometry-toolbar">
        {!simulation && <>{views}{legend}</>}
        <Switch checked={driverSettings.show} onChange={showDriver}>Show driver</Switch>
        {driver && <Button size="sm" onClick={editDriver}>Driver position</Button>}
      </div>
      <div className="viewport viewport--fill" hidden={axisView}>
        <canvas ref={sceneRef} className="drawing drawing--orbit" role="img" aria-label="Whole car in 3D with roll axis and CG" aria-description={driver ? 'Seated driver silhouette. Gold diamond: estimated driver CG. Quartered circle: whole-car CG. Illustration only.' : undefined} />
        <div className="viewport__tools glass" role="group" aria-label="Zoom">
          <IconButton size="sm" icon="plus" label="Zoom in" disabled={carZoom.z >= ZOOM_MAX} onClick={() => zoomBy(1.25)} />
          <IconButton size="sm" icon="minus" label="Zoom out" disabled={carZoom.z <= ZOOM_MIN} onClick={() => zoomBy(0.8)} />
          <IconButton size="sm" icon="fit" label="Reset zoom" disabled={!zoomed} onClick={() => setCarZoom(ZOOM_RESET)} />
        </div>
      </div>
      <div className="viewport viewport--fill" hidden={!axisView}>
        <canvas ref={sideRef} className="drawing" role="img" aria-label="Side view of front and rear roll centers, roll axis and CG" aria-description={driver ? 'Seated driver silhouette with estimated driver CG and whole-car CG.' : undefined} />
      </div>
      {!simulation && <div className="travel-sliders">
        {travel('front')}
        {travel('rear')}
        <RangeField
          label="Steering"
          min={-200}
          max={200}
          value={Math.round(rack * 100)}
          onChange={(v) => setRack(v / 100)}
          output={`${fmt(rack, 2, true)} in rack`}
        />
      </div>}
    </Tile>
  );
}
