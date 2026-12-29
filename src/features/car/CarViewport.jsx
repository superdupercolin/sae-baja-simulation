import { useLayoutEffect, useMemo } from 'react';
import { ORBIT_KEYS, useSolidViewport } from '../../hooks/useSolidViewport.js';
import { renderScene } from '../../lib/draw/scene3d.js';
import { placeFrame } from '../../lib/frame.js';
import { useFrame } from '../../state/frame.js';

export function CarViewport({ ref, geo, veh, models, cur, frame, driver, ghosts, cam, zoom, ra, C, hidden }) {
  const { view, size } = useSolidViewport(ref);
  const design = useFrame(s => s.frame);
  const chassis = useMemo(() => {
    const placed = placeFrame(design, geo, veh.wb);
    if (placed.error) return null;
    return { placed, xyz: placed.nodes.map(n => n.xyz), members: placed.members.map(m => [m.i, m.j, m.type === 'primary']) };
  }, [design, geo, veh.wb]);
  useLayoutEffect(() => {
    if (hidden || !size.width) return;
    const cv = ref.current;
    const items = ['rear', 'front'].map(ax => ({
      ax, g: geo[ax], M: models[ax], cur: (frame?.cur ?? cur)[ax], xo: ax === 'front' ? veh.wb : 0,
    }));
    // An incompatible frame still gets the wireframe's pickup-to-pickup outline.
    if (!chassis) view?.hide();
    renderScene(cv, cam, items, C, Math.min(0.56, 360 / size.width), 0.8, {
      solid: chassis && view, frame: chassis, driver, ghosts, zoom, vehicleCG: [veh.wb * veh.fpct / 100, 0, veh.cgh],
      ...(frame ? { xform: frame.xform, zExtra: frame.zExtra } : { ra, wb: veh.wb, cgh: veh.cgh }),
    });
  }, [ref, size, view, hidden, geo, veh, models, cur, frame, driver, ghosts, cam, zoom, ra, C, chassis]);
  const description = driver
    ? `Seated driver in 3D, the ${driver.size.label.toLowerCase()} (${driver.size.stature} in) in a helmet. Diamond: estimated driver CG. Quartered circle: whole-car CG. Illustration only.`
    : '';
  return <canvas ref={ref} tabIndex={0} className="drawing drawing--orbit" role="img"
    aria-label="Whole car in 3D with roll axis and CG" aria-description={`${description} ${ORBIT_KEYS}`.trim()} />;
}
