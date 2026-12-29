// A wheel's axle is local +Y, pointing outboard on both sides. Keep its tread clocked to
// chassis vertical as the spindle steers (a shortest rotation flips near the right wheel's -Y).
import { BoxGeometry, Group, LatheGeometry, Matrix4, TorusGeometry, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { instances, mesh, parts, v } from './parts.js';

const turn = Math.PI * 2;
const lathe = profile => new LatheGeometry(profile.map(p => new Vector2(...p)), 48);
const radial = (t, r, y) => new Vector3(r * Math.cos(t), y, r * Math.sin(t));

function tire(wheel, R, w, rim, rubber) {
  // Independent size controls can briefly put a larger rim inside a smaller tire.
  // Keep the entered rim and outer diameter visible even in that impossible fit.
  rim = Math.min(rim, R * 0.98);
  const depth = Math.min(R * 0.085, (R - rim) * 0.4, w * 0.45);
  const crown = R - depth, wall = crown - rim;
  const side = [[rim, 0.82 * w], [rim + wall * 0.1, 0.93 * w], [rim + wall * 0.38, 0.97 * w],
    [rim + wall * 0.65, 0.94 * w], [crown - depth * 0.55, 0.8 * w], [crown - depth * 0.12, 0.56 * w]];
  mesh(wheel, lathe([...side.map(([x, y]) => [x, -y]), [crown, 0], ...side.reverse()]), rubber);

  // Stagger the chevrons, then wrap the two shoulder rows down onto the sidewalls.
  const rows = 22, block = instances(wheel, new RoundedBoxGeometry(1, 1, 1, 1, 0.12), rubber, rows * 5);
  const ribs = instances(wheel, new BoxGeometry(), rubber, rows * 4);
  const m = new Matrix4(), tilt = new Matrix4();
  for (let i = 0; i < rows; i++) {
    for (let j = -2; j <= 2; j++) {
      const shoulder = Math.abs(j) === 2;
      m.makeRotationY(turn * (i + (Math.abs(j) % 2) / 2) / rows)
        .multiply(tilt.makeTranslation(crown + depth * (shoulder ? -0.34 : 0.3), j * w * 0.38, 0))
        .multiply(shoulder ? tilt.makeRotationZ(j * 0.31) : tilt.makeRotationX(j * 0.36))
        .scale(new Vector3(depth * 1.34, w * 0.4, R * (j ? 0.139 : 0.165)));
      block.setMatrixAt(i * 5 + j + 2, m);
    }
    for (let k = 0; k < 4; k++) {
      m.makeRotationY((i * 2 + (k % 2)) * turn / (rows * 2))
        .multiply(tilt.makeTranslation(rim + 0.61 * wall, (k < 2 ? -1 : 1) * w * 0.94, 0))
        .scale(new Vector3(0.31 * wall, w * 0.12, 0.045 * R));
      ribs.setMatrixAt(i * 4 + k, m);
    }
  }
}

export function buildWheel({ tireDia, tireW, rimDia }, paint) {
  const wheel = new Group();
  const r = rimDia / 2, h = tireW * 0.42;
  tire(wheel, tireDia / 2, tireW / 2, r, paint.rubber);
  const lip = [[0.93, -1], [1.04, -1], [1.04, -0.91], [0.94, -0.74], [0.89, 0],
    [0.94, 0.74], [1.04, 0.91], [1.04, 1], [0.93, 1], [0.82, 0], [0.93, -1]];
  mesh(wheel, lathe(lip.map(([x, y]) => [x * r, y * h])), paint.rim);
  const ring = mesh(wheel, new TorusGeometry(r, 0.055 * r, 8, 48), paint.coat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = h;
  const { tube, finish } = parts(wheel);
  const hub = y => new Vector3(0, h * y, 0);
  tube(hub(-0.57), hub(-0.5), r * 0.75, paint.steel);
  tube(hub(-0.51), hub(0.65), r * 0.44, paint.rim);
  tube(hub(0.65), hub(0.89), r * 0.22, paint.coat);
  for (let i = 0; i < 8; i++) {
    const t = turn * i / 8;
    tube(radial(t, r * 0.36, h * 0.5), radial(t + 0.14, r * 0.93, h * 0.3), r * 0.105, paint.rim);
    if (!(i % 2)) tube(radial(t, r * 0.33, h * 0.65), radial(t, r * 0.33, h * 0.8), r * 0.055, paint.alloy);
  }
  for (let i = 0; i < 20; i++) {
    const bolt = y => radial(turn * i / 20, r, h + y);
    tube(bolt(0), bolt(r * 0.09), r * 0.033, paint.alloy);
  }
  finish();
  return wheel;
}

export function poseWheel(wheel, { wc, axis }) {
  const y = v(axis).normalize();
  const x = new Vector3().crossVectors(y, new Vector3(0, 0, 1));
  if (x.lengthSq() < 1e-10) x.set(1, 0, 0);
  x.normalize();
  wheel.position.fromArray(wc);
  wheel.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)));
}
