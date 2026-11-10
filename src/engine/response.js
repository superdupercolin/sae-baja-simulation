// Seven vertical degrees of freedom: body heave, pitch, roll and four unsprung
// masses. RK4; nonlinear springs/dampers and unilateral tire contact. Pitch and
// roll inertias use a point-mass estimate from wheelbase and track dimensions.
import Sim from './simcore.js';

export const START = 0.3; // s of rest before the road input or the brakes begin
// Braking deceleration (g) at time t: ramps from 0 at START to p.brake over p.brakeRise seconds, then holds.
export const brakeLevel = (p, t) => p.brake * Math.min(1, Math.max(0, (t - START) / p.brakeRise));

export function response(kind, v, ax, p, dt = 0.0005) {
  const G = Sim.G, axes = ['front', 'front', 'rear', 'rear'];
  const yy = [p.track.front / 2, -p.track.front / 2, p.track.rear / 2, -p.track.rear / 2];
  const sm = Sim.sprung(v, p.Wu);
  const wu = axes.map(a => p.Wu[a]), ws = sm.Ws, mass = ws / G;
  const x = [sm.a, sm.a, -sm.b, -sm.b];
  const ip = mass * sm.a * sm.b, ir = mass * ((p.track.front + p.track.rear) / 4) ** 2;
  const weight = axes.map(a => v.W * (a === 'front' ? v.fpct / 100 : 1 - v.fpct / 100) / 2);
  const ct = wu.map(w => Sim.tireDamping(p.kt, w));
  const delay = v.wb / (p.roadSpeed * 17.6);
  const duration = kind === 'heave' || kind === 'roll' ? Math.max(3, START + delay + p.roadDuration + 2) : 3;
  const road = (t, i) => {
    if (kind !== 'heave' && kind !== 'roll') return [0, 0];
    const u = (t - START - (i > 1 ? delay : 0)) / p.roadDuration;
    if (u <= 0 || u >= 1) return [0, 0];
    const h = p.roadHeight * (kind === 'roll' && i % 2 ? -1 : 1);
    return [h * Math.sin(Math.PI * u) ** 2, h * Math.PI / p.roadDuration * Math.sin(2 * Math.PI * u)];
  };
  const deriv = (q, t) => {
    const braking = kind === 'brake' ? brakeLevel(p, t) : 0;
    const travel = [], tire = [], force = [];
    for (let i = 0; i < 4; i++) {
      const z = q[0] + x[i] * q[1] + yy[i] * q[2];
      const zd = q[7] + x[i] * q[8] + yy[i] * q[9];
      travel[i] = q[3 + i] - z;
      force[i] = ax[axes[i]].wheelForce(travel[i], q[10 + i] - zd).Fw;
      const [r, rd] = road(t, i);
      tire[i] = Math.max(0, weight[i] + p.kt * (r - q[3 + i]) + ct[i] * (rd - q[10 + i]));
    }
    const sum = force.reduce((a, b) => a + b, 0);
    const d = q.slice(7);
    d.push(sum / mass - G,
      (force.reduce((a, f, i) => a + x[i] * f, 0) - v.W * v.cgh * braking) / ip,
      force.reduce((a, f, i) => a + yy[i] * f, 0) / ir);
    for (let i = 0; i < 4; i++) d.push((tire[i] - force[i]) / (wu[i] / G) - G);
    return { d, travel, tire, nz: Math.hypot(sum / ws, braking) };
  };
  let q = Array(14).fill(0);
  const samples = [], stride = Math.max(1, Math.round(0.01 / dt)), steps = Math.ceil(duration / dt);
  const add = (d, h) => q.map((v, i) => v + d[i] * h);
  for (let i = 0; i <= steps; i++) {
    const t = i * dt, a = deriv(q, t);
    if (i % stride === 0 || i === steps) samples.push({ t, travel: a.travel, tire: a.tire, nz: a.nz, z: q[0], pitch: q[1], roll: q[2] });
    const b = deriv(add(a.d, dt / 2), t + dt / 2), c = deriv(add(b.d, dt / 2), t + dt / 2), d = deriv(add(c.d, dt), t + dt);
    q = q.map((v, j) => v + dt / 6 * (a.d[j] + 2 * b.d[j] + 2 * c.d[j] + d.d[j]));
  }
  return samples;
}
