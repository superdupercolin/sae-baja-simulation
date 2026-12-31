// Where the case is on screen. The drawing's axes are the shaft layout's (lib/drive3d/layout): x across, y along the
// shafts toward the eye in the Side view, z up. The study's are x from the input shaft to the output shaft, y up and z
// along the shafts away from the CVT, so standing it up is a half turn, never a mirror.
export const ALONG = 1, UP = 2;
export const stand = ([x, y, z]) => [-x, z, y];

// The way to the eye (lib/car3d/viewport aimCamera).
export const eyeOf = ({ yaw, pitch }) => [Math.cos(yaw) * Math.cos(pitch), -Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)];

// How far each half slides at the slider's end, as a share of the case's depth along the shafts.
export const APART = 0.55;
export const shiftOf = (part, apart, surface) => part.way * apart * APART * (surface.max[ALONG] - surface.min[ALONG]);

// Where a shaft's name stands off the case: past its end on the eye's side, or past a cut across the shafts there. way: 1
// toward the front, -1 toward the CVT.
export function outerEnd(surface, { cut, apart }, eye) {
  const way = eye[ALONG] < 0 ? -1 : 1, across = cut?.axis === ALONG && cut.side === way ? cut.at : null;
  const ends = surface.parts.filter((p) => across === null || way * (across - p.ends[way > 0 ? 0 : 1]) > 0)
    .map((p) => { const end = way * p.ends[way > 0 ? 1 : 0]; return (across === null ? end : Math.min(end, way * across)) + way * shiftOf(p, apart, surface); });
  return { way, at: way * Math.max(...ends) };
}

// room: px kept clear of the case { left, right, top, bottom } (the key, the rail).
export function projectCase(surface, { cam, zoom, width: w, height: h, apart = 0, room }) {
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  const raw = ([x, y, z]) => [x * sy + y * cy, (x * cy - y * sy) * sp - z * cp];
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const part of surface.parts) {
    const shift = shiftOf(part, apart, surface);
    for (const [x, y, z] of part.hull) {
      const [a, b] = raw([x, y + shift, z]);
      left = Math.min(left, a); right = Math.max(right, a); top = Math.min(top, b); bottom = Math.max(bottom, b);
    }
  }
  const wide = Math.max(40, w - room.left - room.right), tall = Math.max(40, h - room.top - room.bottom);
  const fit = Math.min(wide / (right - left), tall / (bottom - top)), sc = fit * zoom.z;
  const ox = w / 2 + (room.left + wide / 2 - w / 2 - (left + right) / 2 * fit) * zoom.z + zoom.px;
  const oy = h / 2 + (room.top + tall / 2 - h / 2 - (top + bottom) / 2 * fit) * zoom.z + zoom.py;
  return { w, h, sc, cam, Pw: (p) => { const [a, b] = raw(p); return [ox + a * sc, oy + b * sc]; } };
}
