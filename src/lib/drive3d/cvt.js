import { BoxGeometry, Group, LatheGeometry, Object3D, Vector2, Vector3 } from 'three';
import { instances, mesh, parts } from '../car3d/parts.js';
import { beltRadii } from '../driveSims.js';

// Dimensions here are fractions of the shaft spacing. The belt's wedge
// and the inside faces have the same slope. Contact at a larger radius
// means a smaller axial offset for each half of that pulley.
const SLOPE = 0.12, HALF = 0.068;
export function beltPose(ratio) {
  const { primary, secondary, lean } = beltRadii(ratio);
  return { primary, secondary, lean, primaryGap: HALF - SLOPE * primary, secondaryGap: HALF - SLOPE * secondary };
}

function pulley(parent, radius, paint) {
  const halves = [-1, 1].map(sign => {
    const half = new Group();
    parent.add(half);
    const rim = SLOPE * radius;
    const profile = [[0.037, SLOPE * 0.037], [radius, rim], [radius, rim + 0.014],
      [radius * 0.94, rim + 0.02], [radius * 0.4, rim + 0.038], [0.037, rim + 0.046], [0.037, SLOPE * 0.037]];
    mesh(half, new LatheGeometry(profile.map(p => new Vector2(...p)), 64), sign > 0 ? paint.alloy : paint.steel);
    const { tube, finish } = parts(half);
    tube(new Vector3(0, rim + 0.028, 0), new Vector3(0, rim + 0.057, 0), radius * 0.29, paint.steel);
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3, x = radius * 0.7 * Math.cos(angle), z = radius * 0.7 * Math.sin(angle);
      tube(new Vector3(x, rim + 0.021, z), new Vector3(x, rim + 0.04, z), 0.016, paint.shock);
    }
    finish();
    half.scale.y = sign;
    return half;
  });
  return gap => { halves[0].position.y = -gap; halves[1].position.y = gap; };
}

// Fixed batches of belt sections. Local X follows the tangent, Z points
// out of the loop. Adjacent sections lap slightly around the bend.
function beltLoop(parent, material) {
  const n = 64, depth = 0.037;
  const geometry = new BoxGeometry();
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 2 * (HALF + p.getZ(i) * depth * SLOPE));
  geometry.computeVertexNormals();
  const batch = instances(parent, geometry, material, 2 * n + 2, true);
  const part = new Object3D();
  return ({ primary, secondary, lean }) => {
    let i = 0;
    function section(x, z, angle, length) {
      part.position.set(x, 0, z);
      part.rotation.y = Math.PI / 2 - angle;
      part.scale.set(length, 1, depth);
      part.updateMatrix();
      batch.setMatrixAt(i++, part.matrix);
    }
    function wrap(x, r, start, arc) {
      const step = arc / n;
      for (let j = 0; j < n; j++) {
        const angle = start + (j + 0.5) * step;
        section(x + r * Math.cos(angle), r * Math.sin(angle), angle, (r + depth) * step);
      }
    }
    const a = Math.PI / 2 + lean;
    wrap(0, secondary, -a, 2 * a);
    wrap(-1, primary, a, 2 * (Math.PI - a));
    const mean = (primary + secondary) / 2;
    for (const t of [a, -a]) section(-0.5 + mean * Math.cos(t), mean * Math.sin(t), t, Math.cos(lean) + 0.004);
    batch.instanceMatrix.needsUpdate = true;
  };
}

export function buildCVT(body, { span, y, a, b }, paint) {
  const unit = new Group(), primary = new Group(), secondary = new Group();
  body.add(unit);
  unit.position.y = y;
  unit.scale.setScalar(span);
  unit.add(primary, secondary);
  primary.position.x = -1;
  const moveA = pulley(primary, a / span, paint), moveB = pulley(secondary, b / span, paint);
  const loop = beltLoop(unit, paint.shock);
  let last;
  return (ratio, input, engine) => {
    primary.rotation.y = engine;
    secondary.rotation.y = input;
    if (ratio === last) return;
    const pose = beltPose(ratio);
    moveA(pose.primaryGap);
    moveB(pose.secondaryGap);
    loop(pose);
    last = ratio;
  };
}
