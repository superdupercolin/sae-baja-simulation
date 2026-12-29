import { ZOOM_MAX, ZOOM_MIN, ZOOM_RESET, zoomAbout } from '../../hooks/useCanvas.js';
import { IconButton } from './Button.jsx';

// Button zoom always keeps the center fixed. Pointer zoom uses the same
// transform about the pointer instead.
export function ZoomTools({ zoom, onZoom }) {
  const by = factor => onZoom(zoomAbout(zoom, factor, 0, 0, 0, 0));
  return <div className="viewport__tools glass" role="group" aria-label="Zoom">
    <IconButton size="sm" icon="plus" label="Zoom in" disabled={zoom.z >= ZOOM_MAX} onClick={() => by(1.25)} />
    <IconButton size="sm" icon="minus" label="Zoom out" disabled={zoom.z <= ZOOM_MIN} onClick={() => by(0.8)} />
    <IconButton size="sm" icon="fit" label="Reset zoom" disabled={zoom.z === 1 && !zoom.px && !zoom.py} onClick={() => onZoom(ZOOM_RESET)} />
  </div>;
}
