// Double A-arm kinematic solver (left corner; mirror for right).
// Axes: X forward, Y left (outboard for left corner), Z up. Units: inches. Origin: ground, centerline, axle line.
export default (function () {
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;

  // Rodrigues rotation of point p about axis (o, unit u) by angle a
  function rot(p, o, u, a) {
    const v = sub(p, o), c = Math.cos(a), s = Math.sin(a);
    const t = add(add(mul(v, c), mul(cross(u, v), s)), mul(u, dot(u, v) * (1 - c)));
    return add(o, t);
  }
  // Rotate a direction vector about unit u
  function rotDir(v, u, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return add(add(mul(v, c), mul(cross(u, v), s)), mul(u, dot(u, v) * (1 - c)));
  }

  // Points X on circle (center C, unit axis u, radius r, in-plane basis e1,e2) with |X-P| = d.
  // Returns both solutions [{X, ang}] or null.
  function circleSphere(C, e1, e2, r, P, d) {
    const w = sub(C, P);
    const A = 2 * r * dot(w, e1), B = 2 * r * dot(w, e2);
    const K = d * d - dot(w, w) - r * r;
    const R = Math.hypot(A, B);
    if (R < 1e-12 || Math.abs(K) > R) return null;
    const base = Math.atan2(B, A), dl = Math.acos(K / R);
    return [base + dl, base - dl].map((ang) => ({
      ang,
      X: add(C, add(mul(e1, r * Math.cos(ang)), mul(e2, r * Math.sin(ang)))),
    }));
  }

  // Build a circle (center, basis) for point p0 rotating about line (o, u)
  function circleOf(p0, o, u) {
    const C = add(o, mul(u, dot(sub(p0, o), u)));
    const rv = sub(p0, C), r = len(rv);
    const e1 = norm(rv), e2 = cross(u, e1);
    return { C, r, e1, e2 };
  }

  function frame(L, U, T) {
    const ez = norm(sub(U, L));
    const t = sub(T, L);
    const ex = norm(sub(t, mul(ez, dot(t, ez))));
    const ey = cross(ez, ex);
    return [ex, ey, ez]; // columns
  }
  // R = F * F0^T ; apply to vector v
  function applyFrames(F, F0, v) {
    const c = [dot(F0[0], v), dot(F0[1], v), dot(F0[2], v)];
    return add(add(mul(F[0], c[0]), mul(F[1], c[1])), mul(F[2], c[2]));
  }

  // Spin axis from static camber (deg, neg = top in) and toe (deg, + = toe-in), left wheel
  function spinAxis(camber, toe) {
    const cb = camber * D2R, te = toe * D2R;
    // camber = -asin(az); toe = atan2(ax, ay)
    const az = -Math.sin(cb), h = Math.cos(cb);
    return [h * Math.sin(te), h * Math.cos(te), az];
  }

  function measure(axis) {
    const a = norm(axis);
    return {
      camber: -Math.asin(a[2]) * R2D,
      toe: Math.atan2(a[0], a[1]) * R2D,
    };
  }

  // Contact patch: lowest point of tire circle (radius rt) in the wheel plane
  function contactPoint(WC, axis, rt) {
    const a = norm(axis);
    const down = [0, 0, -1];
    const inPlane = norm(sub(down, mul(a, dot(down, a))));
    return add(WC, mul(inPlane, rt));
  }

  // Prepare static (theta = 0) geometry
  function prepare(g) {
    const P = g.pts;
    const uL = norm(sub(P.lcaF, P.lcaR));
    const uU = norm(sub(P.ucaF, P.ucaR));
    const kpLen = len(sub(P.ubj, P.lbj));
    const trLen = len(sub(P.tro, P.tri));
    const F0 = frame(P.lbj, P.ubj, P.tro);
    const ax0 = spinAxis(g.staticCamber, g.staticToe);
    // decide sign so that +theta lifts LBJ
    const test = rot(P.lbj, P.lcaR, uL, 0.01);
    const sgn = test[2] > P.lbj[2] ? 1 : -1;
    // reference sides for branch selection
    const cu = circleOf(P.ubj, P.ucaR, uU);
    const nU = norm(cross(uU, sub(P.lbj, cu.C)));
    const sideU = Math.sign(dot(sub(P.ubj, cu.C), nU)) || 1;
    const kpU = norm(sub(P.ubj, P.lbj));
    const ct = circleOf(P.tro, P.lbj, kpU);
    const nT = norm(cross(kpU, sub(P.tri, ct.C)));
    const sideT = Math.sign(dot(sub(P.tro, ct.C), nT)) || 1;
    const h = dot(sub(P.tro, P.lbj), kpU);
    const shockStatic = len(sub(P.shkU, P.shkL));
    return { g, uL, uU, kpLen, trLen, F0, ax0, sgn, sideU, sideT, h, rT: ct.r, shockStatic };
  }

  function solve(S, theta, rack) {
    const g = S.g, P = g.pts;
    const th = theta * S.sgn;
    const lbj = rot(P.lbj, P.lcaR, S.uL, th);
    // upper arm
    const cu = circleOf(P.ubj, P.ucaR, S.uU);
    const solsU = circleSphere(cu.C, cu.e1, cu.e2, cu.r, lbj, S.kpLen);
    if (!solsU) return null;
    const nU = norm(cross(S.uU, sub(lbj, cu.C)));
    let su = solsU.find((s) => Math.sign(dot(sub(s.X, cu.C), nU)) === S.sideU) || solsU[0];
    const ubj = su.X, phi = su.ang;
    // tie rod / toe link
    const tri = add(P.tri, [0, rack || 0, 0]);
    const kp = norm(sub(ubj, lbj));
    const C = add(lbj, mul(kp, S.h));
    // basis perpendicular to kp
    let ref = sub(P.tro, C); ref = sub(ref, mul(kp, dot(ref, kp)));
    if (len(ref) < 1e-9) ref = [1, 0, 0];
    const e1 = norm(ref), e2 = cross(kp, e1);
    const solsT = circleSphere(C, e1, e2, S.rT, tri, S.trLen);
    if (!solsT) return null;
    const nT = norm(cross(kp, sub(tri, C)));
    let st = solsT.find((s) => Math.sign(dot(sub(s.X, C), nT)) === S.sideT) || solsT[0];
    const tro = st.X;
    const F = frame(lbj, ubj, tro);
    const wc = add(lbj, applyFrames(F, S.F0, sub(g.wc, P.lbj)));
    const axis = applyFrames(F, S.F0, S.ax0);
    // shock lower mount
    let shkL;
    if (g.shockOn === 'upper') shkL = rot(P.shkL, P.ucaR, S.uU, phi);
    else shkL = rot(P.shkL, P.lcaR, S.uL, th);
    const shockLen = len(sub(P.shkU, shkL));
    const m = measure(axis);
    const cp = contactPoint(wc, axis, g.tireDia / 2);
    // upper arm: inboard points fixed; LBJ/UBJ moving
    return {
      theta, lbj, ubj, tro, tri, wc, axis, shkL, shkU: P.shkU, shockLen, F,
      camber: m.camber, toe: m.toe, cp,
      lcaF: P.lcaF, lcaR: P.lcaR, ucaF: P.ucaF, ucaR: P.ucaR,
    };
  }

  // Front-view instant center and roll center (2D in Y-Z), left side, using arm planes projected
  function rollCenter(s) {
    // Line through inboard-axis projection and ball joint for each arm (front view)
    const lIn = [(s.lcaF[1] + s.lcaR[1]) / 2, (s.lcaF[2] + s.lcaR[2]) / 2];
    const uIn = [(s.ucaF[1] + s.ucaR[1]) / 2, (s.ucaF[2] + s.ucaR[2]) / 2];
    const lOut = [s.lbj[1], s.lbj[2]], uOut = [s.ubj[1], s.ubj[2]];
    const ic = intersect2(lIn, lOut, uIn, uOut);
    if (!ic) return { ic: null, rc: null };
    const cp = [s.cp[1], s.cp[2]];
    // line cp -> ic, find y = 0
    const dy = ic[0] - cp[0];
    if (Math.abs(dy) < 1e-9) return { ic, rc: null };
    const t = (0 - cp[0]) / dy;
    const rc = [0, cp[1] + t * (ic[1] - cp[1])];
    return { ic, rc };
  }
  function intersect2(p1, p2, p3, p4) {
    const d1 = [p2[0] - p1[0], p2[1] - p1[1]], d2 = [p4[0] - p3[0], p4[1] - p3[1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((p3[0] - p1[0]) * d2[1] - (p3[1] - p1[1]) * d2[0]) / den;
    return [p1[0] + t * d1[0], p1[1] + t * d1[1]];
  }

  // Where a point fixed to the upright (given at ride height) is in solved state s
  function carry(S, s, p) {
    return add(s.lbj, applyFrames(s.F, S.F0, sub(p, S.g.pts.lbj)));
  }

  // Find theta limits where shock reaches full extension (droop) and full compression (bump)
  function travelLimits(S, rack) {
    const g = S.g, ext = g.shock.ext, comp = g.shock.ext - g.shock.stroke;
    const L = (t) => { const s = solve(S, t, rack); return s ? s.shockLen : NaN; };
    const step = 0.25 * D2R, maxA = 75 * D2R;
    function scan(dir, target) {
      let prev = 0, prevL = L(0);
      for (let t = step; t <= maxA; t += step) {
        const cur = dir * t, l = L(cur);
        if (!isFinite(l)) return { theta: prev, limited: 'geometry' };
        if ((prevL - target) * (l - target) <= 0) {
          let a = prev, b = cur;
          for (let i = 0; i < 50; i++) {
            const m = (a + b) / 2, lm = L(m);
            if ((L(a) - target) * (lm - target) <= 0) b = m; else a = m;
          }
          return { theta: (a + b) / 2, limited: 'shock' };
        }
        prev = cur; prevL = l;
      }
      return { theta: prev, limited: 'angle' };
    }
    const s0 = L(0);
    const dirBump = L(step) < s0 ? 1 : -1; // bump shortens shock
    const bump = scan(1, comp), droop = scan(-1, ext);
    return { bump, droop, dirBump, staticLen: s0, ext, comp };
  }

  function sweep(S, rack, n) {
    n = n || 121;
    const lim = travelLimits(S, rack);
    const s0 = solve(S, 0, rack);
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = lim.droop.theta + (lim.bump.theta - lim.droop.theta) * (i / (n - 1));
      const s = solve(S, t, rack);
      if (!s) continue;
      s.travel = s.wc[2] - s0.wc[2];
      out.push(s);
    }
    // motion ratio (shock / wheel) by central difference
    for (let i = 0; i < out.length; i++) {
      const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
      const dw = b.travel - a.travel;
      out[i].mr = Math.abs(dw) > 1e-9 ? -(b.shockLen - a.shockLen) / dw : NaN;
    }
    return { pts: out, lim, s0 };
  }

  const api = { add, sub, mul, dot, cross, len, norm, rot, rotDir, prepare, solve, carry, sweep, travelLimits, rollCenter, spinAxis, measure, D2R, R2D };
  return api;
})();
