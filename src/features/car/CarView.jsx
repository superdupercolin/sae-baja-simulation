// What a viewer (components/viewer) shows of the whole car: the 3D orbit view, or the roll axis from the side. Used on
// Suspension (features/geometry) and Simulation, whose dock drives it.
import { useMemo, useRef } from 'react';
import { ViewerCorner } from '../../components/viewer/Viewer.jsx';
import { Legend } from '../../components/ui/display.jsx';
import { RangeField, Switch } from '../../components/ui/fields.jsx';
import { useBaseline } from '../../hooks/useBaseline.js';
import { useCanvas, useOrbit } from '../../hooks/useCanvas.js';
import { usePlaybackFrame } from '../../hooks/useSuspension.js';
import { usePalette } from '../../hooks/useTheme.js';
import { sameGeometry } from '../../lib/designs.js';
import { drawSideView } from '../../lib/draw/sideView.js';
import { seatedDriver } from '../../lib/driver.js';
import { fmt } from '../../lib/format.js';
import { fracForTravel } from '../../lib/geometry.js';
import { useDriver } from '../../state/driver.js';
import { useStore } from '../../state/store.js';
import { CarViewport } from './CarViewport.jsx';

export const CAR_VIEWS = [{ value: 'iso', label: 'Iso' }, { value: 'front', label: 'Front' }, { value: 'side', label: 'Side' }, { value: 'top', label: 'Top' }];
export const ORBIT_HELP = 'Drag to orbit, scroll or pinch to zoom, Shift-drag to pan, double-click to reset.';

export function CarScene({ cur, ra, axis = false, children }) {
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const veh = useStore((s) => s.veh);
  const cam = useStore((s) => s.carCam);
  const zoom = useStore((s) => s.carZoom);
  const { orbitCar, setCarZoom } = useStore.getState();
  const C = usePalette();
  const driverSettings = useDriver((s) => s.settings);
  const driver = useMemo(() => (driverSettings.show ? seatedDriver(driverSettings) : null), [driverSettings]);
  const frame = usePlaybackFrame();

  // the compared designs (as in the 2D drawing), dashed at ride height on their own wheelbase (carried with the body
  // during playback)
  const baseF = useBaseline('front'), baseR = useBaseline('rear');
  const bases = [baseF, baseR].filter(Boolean);
  // an axle the compared car shares with this one (same layout and points) has nothing to show: it is left out
  const differs = (base, ax) => base && !sameGeometry(base.g, geo[ax]);
  const ghosts = [differs(baseR, 'rear') && { ax: 'rear', g: baseR.g, M: baseR.M, xo: 0 }, differs(baseF, 'front') && { ax: 'front', g: baseF.g, M: baseF.M, xo: baseF.wb ?? veh.wb }].filter(Boolean);

  const sceneRef = useRef(null);
  useOrbit(sceneRef, cam, orbitCar, { minPitch: -10, view: zoom, onZoom: setCarZoom });
  const sideRef = useCanvas((cv) => { if (axis) drawSideView(cv, { ra, veh, geo, cur, C, driver, zoom }); }, [axis, ra, veh, geo, cur, C, driver, zoom]);
  useOrbit(sideRef, null, null, { view: zoom, onZoom: setCarZoom });

  return <>
    <div className="viewer__drawing" hidden={axis}>
      <CarViewport ref={sceneRef} geo={geo} veh={veh} models={models} cur={cur} frame={frame} driver={driver}
        ghosts={ghosts} cam={cam} zoom={zoom} ra={ra} C={C} hidden={axis} />
    </div>
    <div className="viewer__drawing" hidden={!axis}>
      <canvas ref={sideRef} tabIndex={0} className="drawing drawing--pan" role="img" aria-label="Side view of front and rear roll centers, roll axis and CG" aria-description={driver ? `Seated driver in side view, the ${driver.size.label.toLowerCase()}, with estimated driver CG and whole-car CG.` : undefined} />
    </div>
    <ViewerCorner>
      {children}
      {bases.length > 0 && !axis && <Legend small items={[{ kind: 'dash', label: bases.every((b) => b.candidate) ? 'Optimizer result' : 'Comparison', title: [...new Set(bases.map((b) => b.label))].join(', ') }]} />}
    </ViewerCorner>
  </>;
}

export function DriverSwitch() {
  const show = useDriver((s) => s.settings.show);
  return <Switch checked={show} onChange={(on) => useDriver.getState().update({ show: on })}>Show driver</Switch>;
}

// Both axles' travel and the steering rack, under the drawing. Rack + moves the rack toward the car's left, which steers
// right with this rear-steer layout.
export function TravelSliders({ cur }) {
  const models = useStore((s) => s.models), f = useStore((s) => s.f), rack = useStore((s) => s.rack);
  const { setTravel, setRack } = useStore.getState();
  const frame = usePlaybackFrame();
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
  return (
    <div className="travel-sliders glass">
      {travel('front')}
      {travel('rear')}
      <RangeField label="Steering" min={-200} max={200} value={Math.round(rack * 100)} onChange={(v) => setRack(v / 100)} output={`${fmt(rack, 2, true)} in rack`} />
    </div>
  );
}
