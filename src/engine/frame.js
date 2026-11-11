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

  return { tube, section, memberForces, stress };
})();
