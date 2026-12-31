import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Matrix4, Vector3 } from 'three';
import { JOINT } from '../powertrain.js';
import { mesh, parts, v } from './parts.js';
import { buildWheel, poseWheel } from './wheel.js';

// One rigid sleeve fixed at the top eye. Only the visible length of rod changes.
export function shockPose(upper, lower, shock) {
  const direction = lower.clone().sub(upper);
  const length = Math.min(direction.length(), Math.max(1, shock.ext - shock.stroke - 1.4));
  direction.normalize();
  return t => upper.clone().addScaledVector(direction, length * t);
}

function shock({ tube, ball }, paint, s, spec, ax) {
  const a = v(s.shkU), b = v(s.shkL), at = shockPose(a, b, spec);
  tube(a, at(0.32), 0.96, paint.steel);
  tube(at(0.26), at(0.96), 1.23, paint.seat);
  tube(at(0.57), at(0.64), 1.26, paint.coat);
  tube(at(0.93), at(1), 1.28, paint[ax]);
  tube(at(1), b, 0.42, paint.rim);
  ball(a, 0.86, paint.gold);
  ball(b, 0.76, paint.gold);
}

function wishbones(batch, paint, ax, g, s, hubHeight, output) {
  const { tube, ball } = batch;
  const lower = v(s.lbj), upper = v(s.ubj), hub = v(s.wc);
  const mid = lower.clone().lerp(upper, 0.5);
  for (const [arm, joint, front, rear] of [['lower', lower, s.lcaF, s.lcaR], ['upper', upper, s.ucaF, s.ucaR]]) {
    const a = v(front), b = v(rear);
    for (const p of [a, b]) {
      tube(p, joint, arm === 'lower' ? 0.55 : 0.48, paint.steel);
      ball(p, 0.8, paint.alloy);
    }
    if (arm === g.shockOn) {
      a.lerp(joint, 0.6);
      b.lerp(joint, 0.6);
      tube(a, b, 0.49, paint.steel);
      tube(a.lerp(b, 0.5), v(s.shkL), 0.48, paint.steel);
    }
    ball(joint, 0.94, paint.gold);
  }
  tube(lower, upper, 0.89, paint.alloy);
  tube(mid, hub, 1.34, paint.alloy);
  tube(mid, v(s.tro), 0.6, paint.alloy);
  tube(lower.clone().lerp(upper, 0.66), lower.clone().lerp(upper, 0.88), 1.03, paint[ax]);
  tube(v(s.tri), v(s.tro), 0.33, paint.rim);
  for (const p of [s.tri, s.tro]) ball(v(p), 0.64, paint.gold);
  if (ax === 'rear') {
    const inner = new Vector3(output.ahead, Math.sign(hub.y) * JOINT, hubHeight + output.up);
    tube(inner, hub, 0.5, paint.steel);
    tube(inner, inner.clone().lerp(hub, 0.15), 1.22, paint.rubber);
    tube(hub, hub.clone().lerp(inner, 0.14), 1.22, paint.rubber);
  }
}

// The pivot, two outboard joints and spindle belong to one rigid trailing arm. Build its plate
// once, then carry it in the basis of the two links from the pivot (including the mirrored side).
function trailingPlate(parent, material) {
  let plate, inverse;
  return s => {
    const pivot = v(s.pivot), x = v(s.link1O).sub(pivot).normalize();
    const z = new Vector3().crossVectors(x, v(s.link2O).sub(pivot)).normalize();
    const basis = new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z).setPosition(pivot);
    if (!plate) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute([...s.pivot, ...s.link1O, ...s.wc, ...s.link2O], 3));
      geometry.setIndex([0, 1, 2, 0, 2, 3]);
      geometry.computeVertexNormals();
      material.side = DoubleSide;
      plate = mesh(parent, geometry, material);
      plate.matrixAutoUpdate = false;
      inverse = basis.clone().invert();
    }
    plate.matrix.multiplyMatrices(basis, inverse);
    plate.matrixWorldNeedsUpdate = true;
  };
}

function trailing({ tube, ball }, paint, s) {
  const pivot = v(s.pivot);
  ball(pivot, 0.95, paint.gold);
  for (const { inner, outer } of s.links) {
    tube(pivot, v(outer), 0.69, paint.rear);
    tube(v(outer), v(s.wc), 0.69, paint.rear);
    tube(v(inner), v(outer), 0.52, paint.steel);
    ball(v(outer), 0.82, paint.gold);
    ball(v(inner), 0.82, paint.alloy);
  }
  tube(v(s.shkL), pivot.lerp(v(s.wc), 0.65), 0.48, paint.steel);
}

// output: the gearbox's output shaft ahead of the wheel centers and above them at ride height, in.
export function buildAxle(parent, { ax, g, M, xo }, paint, output = { ahead: 0, up: 0 }) {
  const axle = new Group();
  axle.position.x = xo;
  parent.add(axle);
  const batch = parts(axle, true);
  const sides = ['L', 'R'].map(side => {
    const wheel = buildWheel(g, paint);
    axle.add(wheel);
    const plate = M.arch === 'trailing-links' && trailingPlate(axle, paint[ax]);
    return cur => {
      const s = cur[side];
      poseWheel(wheel, s);
      shock(batch, paint, s, g.shock, ax);
      if (plate) {
        plate(s);
        trailing(batch, paint, s);
      } else wishbones(batch, paint, ax, g, s, M.sw0.s0.wc[2], output);
    };
  });
  return cur => {
    if (ax === 'front') batch.tube(v(cur.L.tri), v(cur.R.tri), 0.73, paint.steel);
    for (const update of sides) update(cur);
    batch.finish();
  };
}
