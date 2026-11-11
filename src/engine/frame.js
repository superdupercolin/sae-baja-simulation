// The frame's tubes: section properties going in to the solver (frame/solver.py, OpenSees in the `frame` container)
// and member forces and stresses coming out. Units: in, lb, psi; moments lb*in.
//
// A member result from the solver is its local end forces, the forces the nodes put on the member:
//   [Ni, Vyi, Vzi, Ti, Myi, Mzi, Nj, Vyj, Vzj, Tj, Myj, Mzj]
// so Nj is the axial force (+ tension), Tj the torque, and the bending moment at an end the vector sum of My and Mz
// there. Loads only act at nodes, so N, T and the shear are constant along a member and each moment component varies
// linearly: the largest bending moment is at an end.
export default (function () {
  // A round tube from its outside diameter and wall: area, second moment of area (the same about every axis) and the
  // polar moment, J = 2 I (exact for a circular tube).
  function tube(od, wall) {
    if (!(od > 0) || !(wall > 0) || 2 * wall > od) throw new Error('A tube needs an outside diameter and a wall thinner than its radius.');
    const id = od - 2 * wall;
    const I = Math.PI * (od ** 4 - id ** 4) / 64;
    return { od, wall, A: Math.PI * (od ** 2 - id ** 2) / 4, I, J: 2 * I, c: od / 2 };
  }

  // A member's section and material as the solver takes them. material: { E, G } in psi.
  function section(t, material) {
    return { A: t.A, Iy: t.I, Iz: t.I, J: t.J, E: material.E, G: material.G };
  }

  // The forces in a member from its local end forces.
  function memberForces(f) {
    return {
      axial: f[6],                                   // + tension
      torque: f[9],
      shear: Math.hypot(f[7], f[8]),
      moment: Math.max(Math.hypot(f[4], f[5]), Math.hypot(f[10], f[11])),   // the larger end
    };
  }

  // Stress in a round tube at its worst outer fiber: the axial and bending stresses add, sigma = |N|/A + M c / I, and
  // torsion gives tau = T c / J; von Mises sqrt(sigma^2 + 3 tau^2). The transverse shear stress (largest at the
  // neutral axis, about 2V/A, where bending stress is zero) is given apart, not combined.
  function stress(f, t) {
    const m = memberForces(f);
    const sigma = Math.abs(m.axial) / t.A + m.moment * t.c / t.I;
    const tau = Math.abs(m.torque) * t.c / t.J;
    return { ...m, sigma, tau, shearStress: 2 * m.shear / t.A, vonMises: Math.sqrt(sigma ** 2 + 3 * tau ** 2) };
  }

  // Von Mises stress at stations along a member, at t = 0, 1/n, ..., 1 from end i to end j: with loads only at nodes N
  // and T are constant and the bending moment is linear between the ends. The moment the rest of the member puts on the
  // part from end i to the cut at t is (1 - t)(-M_i) + t M_j, each of its local y and z components: the end moments as
  // stress() reads them at t = 0 and 1. Returns a Float64Array of n + 1 stresses (psi).
  function stressAlong(f, t, n) {
    const out = new Float64Array(n + 1), sa = Math.abs(f[6]) / t.A, tau = Math.abs(f[9]) * t.c / t.J;
    for (let k = 0; k <= n; k++) {
      const s = k / n, my = -(1 - s) * f[4] + s * f[10], mz = -(1 - s) * f[5] + s * f[11];
      const sigma = sa + Math.hypot(my, mz) * t.c / t.I;
      out[k] = Math.sqrt(sigma * sigma + 3 * tau * tau);
    }
    return out;
  }

  // ---- the frame as a free body ----
  // The frame is never held still on the car: the pickup loads accelerate the sprung body. Inertia relief puts that
  // back as loads: a rigid-body acceleration a_i = a0 + alpha x r_i of every node, from
  //   sum m_i a_i = F   and   sum r_i x m_i a_i = M        (F, M: the applied loads' net force and moment about the origin)
  // and at each node the inertial load -m_i a_i, so the loads with it are in equilibrium and the supports carry nothing.
  // Gravity drops out: it accelerates every node alike, so its inertial load cancels it. m_i in lb (weight); the
  // accelerations come back in g. xyz: node positions; loads: [{ node, F: [3], M?: [3] }]. Returns [[Fx, Fy, Fz]] per node.
  function inertiaRelief(xyz, masses, loads) {
    const F = [0, 0, 0], M = [0, 0, 0];
    for (const l of loads) {
      const r = xyz[l.node], f = l.F, m = l.M || [0, 0, 0];
      for (let d = 0; d < 3; d++) F[d] += f[d];
      M[0] += r[1] * f[2] - r[2] * f[1] + m[0]; M[1] += r[2] * f[0] - r[0] * f[2] + m[1]; M[2] += r[0] * f[1] - r[1] * f[0] + m[2];
    }
    // sum m_i (a0 + alpha x r_i) and sum r_i x m_i (a0 + alpha x r_i), as a 6x6 system in (a0, alpha)
    const A = Array.from({ length: 6 }, () => Array(6).fill(0));
    xyz.forEach((r, i) => {
      const m = masses[i];
      if (!m) return;
      const [x, y, z] = r;
      // alpha x r = R alpha, with R the skew matrix of -r; r x v = S v, with S the skew matrix of r
      const R = [[0, z, -y], [-z, 0, x], [y, -x, 0]], S = [[0, -z, y], [z, 0, -x], [-y, x, 0]];
      for (let a = 0; a < 3; a++) {
        A[a][a] += m;
        for (let b = 0; b < 3; b++) {
          A[a][3 + b] += m * R[a][b];
          A[3 + a][b] += m * S[a][b];
          let sr = 0;
          for (let k = 0; k < 3; k++) sr += S[a][k] * R[k][b];
          A[3 + a][3 + b] += m * sr;
        }
      }
    });
    const u = solve(A, [...F, ...M]);
    if (!u) throw new Error('Inertia relief: the node masses don\'t define a rigid body (fewer than three nodes carry mass, or they lie on a line).');
    return xyz.map((r, i) => {
      const m = masses[i] || 0, [x, y, z] = r;
      const acc = [u[0] + u[4] * z - u[5] * y, u[1] + u[5] * x - u[3] * z, u[2] + u[3] * y - u[4] * x];
      return acc.map((v) => -m * v);
    });
  }

  // Gaussian elimination with partial pivoting; null if singular.
  function solve(A0, b0) {
    const n = b0.length, A = A0.map((r, i) => [...r, b0[i]]);
    const scale = Math.max(...A0.flat().map(Math.abs)) || 1;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12 * scale) return null;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k];
      }
    }
    return A.map((r, i) => r[n] / r[i]);
  }

  // Where the sprung weight is, given the whole car's: the unsprung weights (per corner, at their wheel centers) taken
  // off. car: { W, fpct, wb, cgh }, Wu: { front, rear } per corner, zwc: { front, rear } wheel center heights. Rear axle
  // at x = 0, front at x = wb. The fore-aft split is Sim.sprung's; this adds the height.
  function sprungCG(car, Wu, zwc, sprung) {
    const s = sprung(car, Wu);
    const z = (car.W * car.cgh - 2 * Wu.front * zwc.front - 2 * Wu.rear * zwc.rear) / s.Ws;
    return { W: s.Ws, at: [s.b, 0, z] };
  }

  // The sprung weight spread over the frame's nodes, so their total is the sprung weight and their center its CG. Each
  // tube's own weight goes half to each end; the rest (the payload: engine, driver, body, everything not frame) is
  // shared as evenly as it can be while putting the CG in place: equal shares plus the smallest change, a linear
  // function of position, that moves their center to the CG. tubeAt: per node, its tubes' weight; cg: { W, at }.
  // Returns per node weights, or throws when the payload is negative or a node would need a negative share (the CG is
  // outside the frame).
  function nodeMasses(xyz, tubeAt, cg) {
    const n = xyz.length, frameW = tubeAt.reduce((a, b) => a + b, 0), Wp = cg.W - frameW;
    if (Wp < 0) throw new Error(`The frame (${frameW.toFixed(1)} lb) weighs more than the sprung weight (${cg.W.toFixed(1)} lb).`);
    const d = xyz.map((r) => r.map((v, k) => v - cg.at[k]));
    // payload_i = u + l0 + l . d_i, with sum payload = Wp and sum (payload_i + tube_i) d_i = 0
    const u = Wp / n, S1 = [0, 1, 2].map((k) => d.reduce((a, r) => a + r[k], 0));
    const T = [0, 1, 2].map((k) => d.reduce((a, r, i) => a + tubeAt[i] * r[k], 0));
    const D = [0, 1, 2].map((a) => [0, 1, 2].map((b) => d.reduce((s, r) => s + r[a] * r[b], 0)));
    const A = [[n, ...S1], ...[0, 1, 2].map((a) => [S1[a], ...D[a]])];
    const x = solve(A, [0, ...[0, 1, 2].map((a) => -T[a] - u * S1[a])]);
    if (!x) throw new Error('The frame\'s nodes lie in a plane or on a line: they can\'t carry the car\'s CG.');
    const pay = d.map((r) => u + x[0] + x[1] * r[0] + x[2] * r[1] + x[3] * r[2]);
    if (pay.some((p) => p < 0)) throw new Error('The sprung CG is too far from the middle of the frame for its nodes to carry it with positive weights.');
    return pay.map((p, i) => p + tubeAt[i]);
  }

  // Torsional stiffness from a twist test: torque T (lb*in) and the twist angle, from the vertical movements uL, uR
  // (in) of points a lateral distance span (in) apart. Returns lb*ft per degree.
  const torsionalStiffness = (T, uL, uR, span) => (T / 12) / (Math.atan2(uL - uR, span) * 180 / Math.PI);

  return { tube, section, memberForces, stress, stressAlong, inertiaRelief, sprungCG, nodeMasses, torsionalStiffness, solve };
})();
