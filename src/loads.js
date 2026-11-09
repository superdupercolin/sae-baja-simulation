// Static link loads for a double A-arm corner.
// Upright + wheel is one rigid body. Unknowns (6): axial force in each leg of the arm WITHOUT the shock
// (two-force members), tie rod / toe link axial force, and the 3 components of the ball-joint force from
// the arm that CARRIES the shock. Equilibrium (3 forces + 3 moments) gives a 6x6 linear system A f = b.
// Then that arm is solved on its own: moment about its pivot axis gives the shock force; the rest gives
// the two pivot reactions (axial share split evenly between front and rear pivot).
(function (root) {
  function create(K) {
    function solveLinear(A, b) {
      const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
      for (let c = 0; c < n; c++) {
        let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        if (Math.abs(M[p][c]) < 1e-12) return null;
        [M[c], M[p]] = [M[p], M[c]];
        for (let r = 0; r < n; r++) {
          if (r === c) continue;
          const f = M[r][c] / M[c][c];
          for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
        }
      }
      return M.map((r, i) => r[n] / r[i]);
    }
    const dir = (a, b) => K.norm(K.sub(b, a));
    // s: solved corner state (left corner), g: geometry, F: tire force at contact patch [Fx,Fy,Fz] (lb), Wu: unsprung weight (lb)
    function linkLoads(s, g, F, Wu) {
      const P = g.pts, upperShock = g.shockOn === 'upper';
      const two = upperShock ? { bj: s.lbj, f: P.lcaF, r: P.lcaR, name: 'Lower' } : { bj: s.ubj, f: P.ucaF, r: P.ucaR, name: 'Upper' };
      const rig = upperShock ? { bj: s.ubj, f: P.ucaF, r: P.ucaR, name: 'Upper' } : { bj: s.lbj, f: P.lcaF, r: P.lcaR, name: 'Lower' };
      const uF = dir(two.bj, two.f), uR = dir(two.bj, two.r), uT = dir(s.tro, s.tri);
      const cols = [
        uF.concat(K.cross(two.bj, uF)), uR.concat(K.cross(two.bj, uR)), uT.concat(K.cross(s.tro, uT)),
        [1, 0, 0].concat(K.cross(rig.bj, [1, 0, 0])), [0, 1, 0].concat(K.cross(rig.bj, [0, 1, 0])), [0, 0, 1].concat(K.cross(rig.bj, [0, 0, 1])),
      ];
      const A = [0, 1, 2, 3, 4, 5].map(r => cols.map(c => c[r]));
      const Fw = [0, 0, -(Wu || 0)];                       // unsprung weight hangs at the wheel center
      const Fe = K.add(F, Fw), Me = K.add(K.cross(s.cp, F), K.cross(s.wc, Fw));
      const x = solveLinear(A, [-Fe[0], -Fe[1], -Fe[2], -Me[0], -Me[1], -Me[2]]);
      if (!x) return null;
      const B = [x[3], x[4], x[5]];                       // force on the upright at the shock arm's ball joint
      const twoBJ = K.add(K.mul(uF, x[0]), K.mul(uR, x[1]));
      // shock-carrying arm: forces on it are -B at its ball joint, the shock, and two pivot reactions
      const axis = K.norm(K.sub(rig.f, rig.r)), R0 = rig.r;
      const uS = dir(s.shkU, s.shkL);                     // compression pushes the arm along +uS
      const mB = K.cross(K.sub(rig.bj, R0), K.mul(B, -1));
      const mS = K.cross(K.sub(s.shkL, R0), uS);
      const den = K.dot(mS, axis);
      const fS = Math.abs(den) < 1e-9 ? NaN : -K.dot(mB, axis) / den; // + = compression
      const Ftot = K.sub(B, K.mul(uS, fS));               // Pf + Pr
      const MR = K.add(mB, K.mul(mS, fS));                // moment about rear pivot of the known forces
      const d = K.sub(rig.f, R0);
      const T = K.dot(Ftot, axis);
      const Pf = K.add(K.mul(K.cross(d, MR), 1 / K.dot(d, d)), K.mul(axis, T / 2));
      const Pr = K.sub(Ftot, Pf);
      // Every member reports: F (axial, + tension / - compression; or magnitude for joints),
      // vec = force it puts on the part it mounts to at point "at" (frame for mounts, upright for ball joints)
      const members = [
        { key: 'shock', kind: 'axial', F: -fS, vec: K.mul(uS, -fS), at: s.shkU, from: s.shkL, to: s.shkU },
        { key: 'legF', kind: 'axial', F: x[0], vec: K.mul(uF, -x[0]), at: two.f, from: two.bj, to: two.f },
        { key: 'legR', kind: 'axial', F: x[1], vec: K.mul(uR, -x[1]), at: two.r, from: two.bj, to: two.r },
        { key: 'twoBJ', kind: 'joint', F: K.len(twoBJ), vec: twoBJ, at: two.bj },
        { key: 'rigBJ', kind: 'joint', F: K.len(B), vec: B, at: rig.bj },
        { key: 'pivF', kind: 'joint', F: K.len(Pf), vec: K.mul(Pf, -1), at: rig.f },
        { key: 'pivR', kind: 'joint', F: K.len(Pr), vec: K.mul(Pr, -1), at: rig.r },
        { key: 'tie', kind: 'axial', F: x[2], vec: K.mul(uT, -x[2]), at: s.tri, from: s.tro, to: s.tri },
      ];
      return {
        twoName: two.name, rigName: rig.name, members, rig, two,
        legF: x[0], legR: x[1], tie: x[2],
        twoBJ: K.len(twoBJ), rigBJ: K.len(B), shock: fS, pivF: K.len(Pf), pivR: K.len(Pr),
      };
    }
    return { linkLoads, solveLinear };
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Loads = api;
})(typeof window !== 'undefined' ? window : globalThis);
