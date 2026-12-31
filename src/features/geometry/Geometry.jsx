// Geometry: one viewer with the whole car in 3D or one axle's design drawing in 2D, where points can be dragged and
// nudged, picked from its view menu. The travel sliders under it stay for both. Readouts are beside it when the
// workspace is 900 px or wider and under it otherwise. Typed design inputs (hardpoints, shock, wheel) are in the Design
// tab of Settings and the optimizer in its Optimize tab.
// Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z undo and redo design edits while a 2D drawing is shown.
import { useEffect, useState } from 'react';
import { Bento, PageHeader } from '../../components/layout/Bento.jsx';
import { Viewer } from '../../components/viewer/Viewer.jsx';
import { useCurrents, useRollAxis } from '../../hooks/useSuspension.js';
import { ZOOM_RESET } from '../../lib/draw/canvas.js';
import { useStore } from '../../state/store.js';
import { CAR_VIEWS, CarScene, DriverSwitch, ORBIT_HELP, TravelSliders } from '../car/CarView.jsx';
import { Readouts } from '../car/Readouts.jsx';
import { DesignOptions, DesignScene } from './DesignView.jsx';

const flat = (ax, view, label) => ({ value: `${ax}-${view}`, label, name: `${label} in 2D` });
const VIEWS = [
  { label: '3D', options: [...CAR_VIEWS, { value: 'axis', label: 'Roll axis' }] },
  { label: '2D, edit points', options: [flat('front', 'front', 'Front suspension, front'), flat('front', 'side', 'Front suspension, side'), flat('rear', 'front', 'Rear suspension, front'), flat('rear', 'side', 'Rear suspension, side')] },
];

const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function useUndoKeys(ax, on) {
  useEffect(() => {
    if (!on) return undefined;
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || typing(e.target)) return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      const st = useStore.getState(), redo = k === 'y' || e.shiftKey;
      if (redo ? st.redo(ax) : st.undo(ax)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ax, on]);
}

export function Geometry() {
  const { ax, show, view } = useStore((s) => s.edit);
  const carView = useStore((s) => s.carView), carZoom = useStore((s) => s.carZoom);
  const { setEdit, setCarView, setCarZoom } = useStore.getState();
  const trailing = useStore((s) => s.geo[ax].arch === 'trailing-links');
  const cur = useCurrents(), ra = useRollAxis(cur);
  const [zoom, setZoom] = useState(ZOOM_RESET);     // the 2D drawings'
  const car = show === 'car', axis = car && carView === 'axis';
  useUndoKeys(ax, !car);
  const pick = (value) => {
    const [a, v] = value.split('-');
    if (!v) { setCarView(value); setEdit({ show: 'car' }); return; }
    setZoom(ZOOM_RESET);
    setEdit({ show: '2d', ax: a, view: v, ...(a === ax ? {} : { sel: null }) });
  };
  return (
    <>
      <PageHeader title="Suspension" hint="Both suspensions on one chassis. The view menu on the drawing switches between the car in 3D and each axle in 2D, where its points can be dragged; Settings (the gear in the navigation bar) has the same points to type, the shock and the wheel, saved designs, and an optimizer. Undo and redo cover every design change (Cmd or Ctrl+Z, Shift for redo). Run vehicle tests on Simulation." />
      <section id="sec-geo" className="section" aria-label="Geometry">
        <h2 className="visually-hidden">Geometry</h2>
        <Bento className="viewer-grid geo-main" style={{ '--axle': `var(--${ax})` }}>
          <Viewer label={car ? 'Whole car' : `${ax === 'front' ? 'Front' : 'Rear'} suspension`} className={car ? 'car-view' : 'design-view'} data-focus={`geo-${car ? 'car' : ax}`}
            views={VIEWS} view={car ? carView : `${ax}-${view}`} onView={pick}
            zoom={car ? carZoom : zoom} onZoom={car ? setCarZoom : setZoom}
            settings={car ? <DriverSwitch /> : <DesignOptions ax={ax} />}
            help={car ? (axis ? 'Front on the left, with the roll centers, roll axis and CG. Drag to pan, scroll or pinch to zoom.' : `${ORBIT_HELP} The dashed line is the roll axis. Axes as in ISO 8855: X forward, Y left, Z up.`)
              : `${trailing ? 'Trailing arm with two lateral links: the arm and carrier are one rigid body on a spherical front joint. ' : ''}Drag a point to move it (0.05 in steps, hold Alt for 0.01), or click it and use the arrow keys (Shift 0.25). The front view grabs both pivots of an arm together, the side view each on its own. Editing puts this axle at ride height with the wheels straight. Drag elsewhere to pan, scroll or pinch to zoom.`}
            foot={<TravelSliders cur={cur} />}>
            {car ? <CarScene cur={cur} ra={ra} axis={axis} /> : <DesignScene key={`${ax}-${view}`} ax={ax} cur={cur[ax]} zoom={zoom} onZoom={setZoom} />}
          </Viewer>
          <Readouts />
        </Bento>
      </section>
    </>
  );
}
