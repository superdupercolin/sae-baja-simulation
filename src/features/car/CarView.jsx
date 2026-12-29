// Whole-car viewport: zoomable 3D orbit view or roll-axis side view, per-axle travel sliders and the steering rack.
// Rack + moves the rack toward the car's left, which steers right with this rear-steer layout.
// Motion and sim playback controls live in the floating MotionDock.
import { useMemo, useRef } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { IconButton } from '../../components/ui/Button.jsx';
import { RangeField } from '../../components/ui/fields.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_RESET, useCanvas, useOrbit, zoomAbout } from '../../hooks/useCanvas.js';
import { usePalette } from '../../hooks/useTheme.js';
import { usePlaybackFrame } from '../../hooks/useSuspension.js';
import { DEMO } from '../../lib/demo.js';
import { CarViewport } from './CarViewport.jsx';
import { drawSideView } from '../../lib/draw/sideView.js';
import { fmt } from '../../lib/format.js';
import { fracForTravel } from '../../lib/geometry.js';
import { sameGeometry } from '../../lib/designs.js';
import { Legend } from '../../components/ui/display.jsx';
import { useBaseline } from '../../hooks/useBaseline.js';
import { useStore } from '../../state/store.js';
import { useDriver } from '../../state/driver.js';
import { seatedDriver } from '../../lib/driver.js';
import { FrameLine } from '../frame/FrameLine.jsx';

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

  const frame = usePlaybackFrame();
  // the compared designs (as in the 2D drawing), dashed at ride height on their own wheelbase (carried with the body
  // during playback)
  const baseF = useBaseline('front'), baseR = useBaseline('rear');
  const bases = [baseF, baseR].filter(Boolean);
  // an axle the compared car shares with this one (same layout and points) has nothing to show: it is left out
  const differs = (base, ax) => base && !sameGeometry(base.g, geo[ax]);
  const ghosts = [differs(baseR, 'rear') && { ax: 'rear', g: baseR.g, M: baseR.M, xo: 0 }, differs(baseF, 'front') && { ax: 'front', g: baseF.g, M: baseF.M, xo: baseF.wb ?? veh.wb }].filter(Boolean);

  const sceneRef = useRef(null);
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

  // Suspension adds the roll axis camera and the switch to the 2D editor.
  const views = <Segmented label="View" className="car-view__cameras glass" options={simulation ? VIEWS.filter(v => v.value !== 'axis') : VIEWS} value={carView} onChange={setCarView} />;
  const legend = bases.length > 0 && !axisView && <Legend small items={[{ kind: 'dash', label: bases.every((b) => b.candidate) ? 'Optimizer result' : 'Comparison', title: [...new Set(bases.map((b) => b.label))].join(', ') }]} />;

  // On Suspension the help follows the pickers it is drawn after, so it comes after them in tab order too.
  const hint = axisView ? 'Side view, front on the left, with roll centers, roll axis and CG.' : 'Drag to orbit, scroll or pinch to zoom, shift-drag to pan. The dashed line is the roll axis. Axes as in ISO 8855: X forward, Y left, Z up.';
  const info = <InfoTip label={axisView ? 'Roll axis view' : '3D view'}>{hint}</InfoTip>;

  return (
    <Tile
      span={8}
      className="car-view tile--open"
      data-focus={simulation ? 'sim-car' : 'geo-car'}
      as="figure"
      title={simulation ? 'Whole car' : <h3 className="visually-hidden">Whole car</h3>}
      actions={<>{simulation && !DEMO && <FrameLine />}{legend}{views}{!simulation && viewControls}{!simulation && info}</>}
      infoLabel={axisView ? 'Roll axis view' : '3D view'}
      hint={simulation ? hint : undefined}
    >
      <div className="viewport viewport--fill" hidden={axisView}>
        <CarViewport ref={sceneRef} geo={geo} veh={veh} models={models} cur={cur} frame={frame} driver={driver}
          ghosts={ghosts} cam={carCam} zoom={carZoom} ra={ra} C={C} hidden={axisView} />
        <div className="viewport__tools glass" role="group" aria-label="Zoom">
          <IconButton size="sm" icon="plus" label="Zoom in" disabled={carZoom.z >= ZOOM_MAX} onClick={() => zoomBy(1.25)} />
          <IconButton size="sm" icon="minus" label="Zoom out" disabled={carZoom.z <= ZOOM_MIN} onClick={() => zoomBy(0.8)} />
          <IconButton size="sm" icon="fit" label="Reset zoom" disabled={!zoomed} onClick={() => setCarZoom(ZOOM_RESET)} />
        </div>
      </div>
      <div className="viewport viewport--fill" hidden={!axisView}>
        <canvas ref={sideRef} className="drawing" role="img" aria-label="Side view of front and rear roll centers, roll axis and CG" aria-description={driver ? `Seated driver in side view, the ${driver.size.label.toLowerCase()}, with estimated driver CG and whole-car CG.` : undefined} />
      </div>
      {!simulation && <div className="travel-sliders glass">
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
