// Target-based hardpoint optimizer.
//   metrics(g, ctx): every target's value for one design, wheels straight ahead (null if it doesn't assemble or the
//     shock can't sit at ride height). ctx: { ax, wb, cgh, fpct, brake, sprungCorner } for the vehicle-based targets.
//   Stage 1: Nelder-Mead over the active variables. Cost = soft targets + a penalty that grows with how far a hard
//     limit is broken. Stage 2: grid search of the inner tie rod / toe link end for bump steer.
export default (function () {
  function create(K, H) {
    const { rollCenter, mirrorState, fitShock, kingpinFacts, tieRodSearch, tireRect, clone } = H;
    const D2R = Math.PI / 180, R2D = 180 / Math.PI;
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

    // Priority weights; a high-priority error counts like 4 tolerances' worth of a low-priority one.
    const PRI = { low: 1, medium: 4, high: 16 };
    const HARD = 1000; // starting weight of a hard limit's penalty, per (violation / tolerance)²; raised 10× while the
    // best layout still breaks a limit, since any fixed weight settles slightly past the boundary
    const SLACK = 0.02; // a hard limit counts as met within 2% of its tolerance (results are rounded to 0.01 in)
    const KINDS = ['goal', 'min', 'max', 'minimize'];
    const MOVE = 0.01; // cost per (move / range)²: the smallest change that hits the targets wins, and moves that do nothing stay put

    // Shock-limited travel: arm angles where the shock reaches full compression (bump) and extension (droop).
    // `unused` is the shock stroke (in) the linkage stops short of when it runs out first.
    function quickLimits(S, rack) {
      const g = S.g, ext = g.shock.ext, comp = g.shock.ext - g.shock.stroke;
      const L = (t) => { const s = K.solve(S, t, rack); return s ? s.shockLen : NaN; };
      const step = 1 * D2R, maxA = 75 * D2R;
      const l0 = L(0);
      if (!isFinite(l0) || l0 > ext + 1e-6 || l0 < comp - 1e-6) return null; // shock cannot sit at ride height
      function scan(dir, target) {
        let prev = 0, prevL = l0;
        for (let t = step; t <= maxA + 1e-9; t += step) {
          const cur = dir * t, l = L(cur);
          if (!isFinite(l)) return { theta: prev, geo: true, len: prevL };
          if ((prevL - target) * (l - target) <= 0) {
            let a = prev, b = cur, la = prevL;
            for (let i = 0; i < 28; i++) {
              const m = (a + b) / 2, lm = L(m);
              if (!isFinite(lm)) { b = m; continue; }
              if ((la - target) * (lm - target) <= 0) b = m; else { a = m; la = lm; }
            }
            return { theta: (a + b) / 2, geo: false };
          }
          prev = cur; prevL = l;
        }
        return { theta: prev, geo: true, len: prevL };
      }
      const bump = scan(1, comp), droop = scan(-1, ext);
      const unused = (bump.geo ? Math.max(0, bump.len - comp) : 0) + (droop.geo ? Math.max(0, ext - droop.len) : 0);
      return { bump: bump.theta, droop: droop.theta, geoLim: bump.geo || droop.geo, unused };
    }

    // Arm angle for wheel travel t (in, + = bump) from ride height; the nearest end outside the travel.
    function thetaAt(S, t, lim, z0) {
      const z = (th) => { const s = K.solve(S, th, 0); return s ? s.wc[2] - z0 - t : NaN; };
      let a = t >= 0 ? 0 : lim.droop, b = t >= 0 ? lim.bump : 0, fa = z(a), fb = z(b);
      if (!isFinite(fa) || !isFinite(fb)) return null;
      if (fa * fb > 0) return Math.abs(fa) < Math.abs(fb) ? a : b;
      let side = 0; // Illinois false position
      for (let i = 0; i < 40; i++) {
        const c = (a * fb - b * fa) / (fb - fa), fc = z(c);
        if (!isFinite(fc)) return null;
        if (Math.abs(fc) < 1e-5) return c;
        if (fc * fb > 0) { b = c; fb = fc; if (side === -1) fa /= 2; side = -1; } else { a = c; fa = fc; if (side === 1) fb /= 2; side = 1; }
      }
      return (a + b) / 2;
    }

    // Shortest distance between segments p1-q1 and p2-q2
    function segDist(p1, q1, p2, q2) {
      const d1 = K.sub(q1, p1), d2 = K.sub(q2, p2), r = K.sub(p1, p2);
      const a = K.dot(d1, d1), e = K.dot(d2, d2), f = K.dot(d2, r);
      const c01 = (x) => clamp(x, 0, 1);
      let s, t;
      if (a <= 1e-12 && e <= 1e-12) return K.len(r);
      if (a <= 1e-12) { s = 0; t = c01(f / e); } else {
        const c = K.dot(d1, r);
        if (e <= 1e-12) { t = 0; s = c01(-c / a); } else {
          const b = K.dot(d1, d2), den = a * e - b * b;
          s = den > 1e-12 ? c01((b * f - c * e) / den) : 0;
          t = (b * s + f) / e;
          if (t < 0) { t = 0; s = c01(-c / a); } else if (t > 1) { t = 1; s = c01((b - c) / a); }
        }
      }
      return K.len(K.sub(K.add(p1, K.mul(d1, s)), K.add(p2, K.mul(d2, t))));
    }

    // Front view: smallest vertical gap between the upper and lower arm lines (inboard pivot midpoint -> ball joint)
    // where they overlap in Y. Negative when the arms cross.
    function armGap(s) {
      const seg = (F, R, bj) => [[(F[1] + R[1]) / 2, (F[2] + R[2]) / 2], [bj[1], bj[2]]];
      const lo = seg(s.lcaF, s.lcaR, s.lbj), up = seg(s.ucaF, s.ucaR, s.ubj);
      const zAt = (sg, y) => sg[0][1] + (sg[1][1] - sg[0][1]) * (y - sg[0][0]) / ((sg[1][0] - sg[0][0]) || 1e-9);
      const y0 = Math.max(Math.min(lo[0][0], lo[1][0]), Math.min(up[0][0], up[1][0]));
      const y1 = Math.min(Math.max(lo[0][0], lo[1][0]), Math.max(up[0][0], up[1][0]));
      if (y1 < y0) return 99;
      return Math.min(zAt(up, y0) - zAt(lo, y0), zAt(up, y1) - zAt(lo, y1));
    }

    const casterOf = (s) => Math.atan2(-(s.ubj[0] - s.lbj[0]), s.ubj[2] - s.lbj[2]) * R2D;

    function metrics(g, ctx = {}) {
      let S;
      try { S = K.prepare(g); } catch { return null; }
      const lim = quickLimits(S, 0);
      if (!lim) return null;
      const sol = (th) => K.solve(S, th, 0);
      const s0 = sol(0), sd = sol(lim.droop), sb = sol(lim.bump);
      if (!s0 || !sd || !sb) return null;
      const z0 = s0.wc[2];
      const at = (t) => { const th = thetaAt(S, t, lim, z0); return th === null ? null : sol(th); };
      const rchOf = (s) => { const r = rollCenter(s, mirrorState(s)); return r && r.rc ? r.rc[1] : NaN; };

      // through travel: toe swing, half-track change, arm gap, shock clearance to the upper arm (shock on the lower arm)
      const lowerShock = g.shockOn !== 'upper';
      let tMin = Infinity, tMax = -Infinity, yMin = Infinity, yMax = -Infinity, gap = Infinity, clear = Infinity;
      for (let i = 0; i <= 12; i++) {
        const s = sol(lim.droop + (lim.bump - lim.droop) * i / 12);
        if (!s) return null;
        tMin = Math.min(tMin, s.toe); tMax = Math.max(tMax, s.toe);
        yMin = Math.min(yMin, s.cp[1]); yMax = Math.max(yMax, s.cp[1]);
        gap = Math.min(gap, armGap(s));
        if (lowerShock) clear = Math.min(clear, segDist(s.shkL, s.shkU, s.ucaF, s.ubj), segDist(s.shkL, s.shkU, s.ucaR, s.ubj));
      }

      // camber gain over ±1 in; roll center movement over ±2 in heave
      const p1 = at(1), m1 = at(-1), p2 = at(2), m2 = at(-2);
      if (!p1 || !m1 || !p2 || !m2) return null;
      const rcs = [m2, m1, s0, p1, p2].map(rchOf);

      // roll center with the body rolled 2°: left wheel up and right wheel down by half-track × tan 2°
      const dr = s0.cp[1] * Math.tan(2 * D2R), rl = at(dr), rr = at(-dr);
      const rcRoll = rl && rr ? rollCenter(rl, mirrorState(rr)) : null;

      // motion ratio (−d shock / d wheel) at ride and at full bump
      const dth = 0.25 * D2R, ra = sol(-dth), rb = sol(dth), bb = sol(lim.bump - dth);
      if (!ra || !rb || !bb) return null;
      const mrOf = (a, b) => -(b.shockLen - a.shockLen) / (b.wc[2] - a.wc[2]);
      const mr = mrOf(ra, rb);

      // side view, over ±0.5 in: anti-dive (front, outboard brakes: the contact patch as a point on the upright,
      // brake share = front load share while braking) or anti-squat (rear, inboard drive: the wheel center)
      let anti = NaN;
      const h1 = at(0.5), h0 = at(-0.5);
      if (h1 && h0 && ctx.wb > 0 && ctx.cgh > 0) {
        if (ctx.ax === 'rear') {
          anti = -(h1.wc[0] - h0.wc[0]) / (h1.wc[2] - h0.wc[2]) * ctx.wb / ctx.cgh * 100;
        } else {
          const c1 = K.carry(S, h1, s0.cp), c0 = K.carry(S, h0, s0.cp);
          const share = clamp(ctx.fpct / 100 + ctx.cgh * (ctx.brake || 0) / ctx.wb, 0, 1);
          anti = (c1[0] - c0[0]) / (c1[2] - c0[2]) * ctx.wb / ctx.cgh * share * 100;
        }
      }

      // ground clearance at full bump: lowest arm point above the ground, which has risen by the bump travel
      const P = g.pts;
      const lowest = Math.min(P.lcaF[2], P.lcaR[2], P.ucaF[2], P.ucaR[2], sb.lbj[2], sb.ubj[2]);

      // overall width over the tires at ride height, wheels straight (as the width check)
      const width = 2 * Math.max(...tireRect(s0.wc, s0.axis, g.tireDia, g.tireW).map((c) => c[0]));
      // ball joints within the rim's width (taken as the tire width, centered on the wheel): room between each joint
      // center and the rim, measured from the spin axis. null when neither joint is inside the rim.
      const spin = K.norm(s0.axis);
      let bjRim = null;
      for (const p of [s0.lbj, s0.ubj]) {
        const v = K.sub(p, s0.wc), along = K.dot(v, spin);
        if (Math.abs(along) > g.tireW / 2) continue;
        const room = g.rimDia / 2 - K.len(K.sub(v, K.mul(spin, along)));
        bjRim = bjRim === null ? room : Math.min(bjRim, room);
      }

      return {
        camB: sb.camber, camD: sd.camber,
        camGain: (p1.camber - m1.camber) / (p1.wc[2] - m1.wc[2]),
        rch: rchOf(s0), rcMove: Math.max(...rcs) - Math.min(...rcs),
        rcLat: rcRoll && rcRoll.rc ? Math.abs(rcRoll.rc[0]) : NaN,
        travel: sb.wc[2] - sd.wc[2],
        mr, mrProg: mrOf(bb, sb) / mr,
        shockForce: ctx.sprungCorner > 0 ? ctx.sprungCorner / mr : NaN,
        unused: lim.unused,
        toe: tMax - tMin, halfTrack: yMax - yMin,
        ...kingpinFacts(s0.lbj, s0.ubj, s0.cp),
        anti, casterChange: casterOf(sb) - casterOf(sd),
        clearance: lowest - sb.cp[2],
        shockEye: P.shkU[2],
        shockClear: lowerShock ? clear : null, // null: does not apply
        armGap: gap,
        width, bjRim,
      };
    }

    // Variables, by part. range: ± inches, or degrees for angles. pts: the points it moves (flagged when it ends at
    // its range limit). provides: target needs it meets ('bj', 'sv', 'track'). tilt: active only while the arm's two
    // pivots don't move together.
    const pv = (arm) => (arm === 'upper' ? ['ucaF', 'ucaR'] : ['lcaF', 'lcaR']);
    const VARS = [
      { id: 'uy', part: 'upper', label: 'Pivots, width (Y)', unit: 'in', range: 2, pts: pv('upper') },
      { id: 'uz', part: 'upper', label: 'Pivots, height (Z)', unit: 'in', range: 2, pts: pv('upper') },
      { id: 'uSide', part: 'upper', label: 'Pivot axis, side-view tilt (+ = front pivot up)', unit: '°', range: 8, pts: pv('upper'), provides: ['sv'], tilt: true },
      { id: 'uTop', part: 'upper', label: 'Pivot axis, top-view angle (+ = front pivot out)', unit: '°', range: 8, pts: pv('upper'), provides: ['sv'], tilt: true },
      { id: 'ly', part: 'lower', label: 'Pivots, width (Y)', unit: 'in', range: 1.5, pts: pv('lower') },
      { id: 'lz', part: 'lower', label: 'Pivots, height (Z)', unit: 'in', range: 1.5, pts: pv('lower') },
      { id: 'lSide', part: 'lower', label: 'Pivot axis, side-view tilt (+ = front pivot up)', unit: '°', range: 8, pts: pv('lower'), provides: ['sv'], tilt: true },
      { id: 'lTop', part: 'lower', label: 'Pivot axis, top-view angle (+ = front pivot out)', unit: '°', range: 8, pts: pv('lower'), provides: ['sv'], tilt: true },
      { id: 'lbjY', part: 'bj', label: 'Lower ball joint, Y', unit: 'in', range: 0.75, pts: ['lbj'], provides: ['bj'] },
      { id: 'lbjZ', part: 'bj', label: 'Lower ball joint, Z', unit: 'in', range: 0.75, pts: ['lbj'], provides: ['bj'] },
      { id: 'ubjY', part: 'bj', label: 'Upper ball joint, Y', unit: 'in', range: 0.75, pts: ['ubj'], provides: ['bj'] },
      { id: 'ubjZ', part: 'bj', label: 'Upper ball joint, Z', unit: 'in', range: 0.75, pts: ['ubj'], provides: ['bj'] },
      { id: 'caster', part: 'bj', label: 'Caster (upper joint about the lower, side view)', unit: '°', range: 4, pts: ['ubj'], provides: ['bj'] },
      { id: 'sy', part: 'shock', label: 'Lower eye, position along the arm', unit: 'in', range: 3, pts: ['shkL'] },
      { id: 'slx', part: 'shock', label: 'Lower eye, fore-aft (X)', unit: 'in', range: 2, pts: ['shkL'] },
      { id: 'sux', part: 'shock', label: 'Upper eye, fore-aft (X)', unit: 'in', range: 2, pts: ['shkU'] },
      { id: 'suy', part: 'shock', label: 'Upper eye, width (Y)', unit: 'in', range: 2, pts: ['shkU'] },
      { id: 'track', part: 'wheel', label: 'Track: upright and wheel out (Y)', unit: 'in', range: 1, pts: ['lbj', 'ubj', 'tro', 'wc'], provides: ['track'] },
    ];
    const VAR_PARTS = { upper: 'Upper arm', lower: 'Lower arm', bj: 'Ball joints', shock: 'Shock', wheel: 'Wheel' };
    // Presets: which variables are on, and whether each arm's pivots move together (`pair`)
    const ANGLES = ['uy', 'uz', 'uSide', 'uTop', 'ly', 'lz', 'lSide', 'lTop', 'sy'];
    const PRESETS = [
      { id: 'basic', label: 'Arm heights and width', on: ['uy', 'uz', 'lz', 'sy'], pair: true },
      { id: 'angles', label: 'All arm angles', on: ANGLES, pair: false },
      { id: 'bj', label: 'Ball joints too', on: [...ANGLES, 'lbjY', 'lbjZ', 'ubjY', 'ubjZ', 'caster'], pair: false },
      { id: 'shock', label: 'Shock mounts', on: ['sy', 'slx', 'sux', 'suy'], pair: true },
    ];

    // Targets, in table order. Defaults: kind, tol (tolerance), pri, hard, on; goals per axle come from the caller.
    //   kinds: the kinds offered; needs: 'bj' (ball joints may move), 'sv' (pivot axes may tilt) or 'track': the value can't
    //   change until a variable provides it; stage2: set by the tie-rod search after stage 1; floor: 0 is the best
    //   possible value, so sitting on a limit of 0 isn't reported as binding.
    const ALL = KINDS;
    const T = (id, group, label, unit, dec, d, extra = {}) => ({ id, group, label, unit, dec, kinds: ALL, ...d, ...extra });
    const TARGETS = [
      T('camB', 'Camber', 'Camber at full bump', '°', 2, { kind: 'goal', tol: 1, pri: 'medium', hard: false, on: true }, { sign: true }),
      T('camD', 'Camber', 'Camber at full droop', '°', 2, { kind: 'goal', tol: 1, pri: 'medium', hard: false, on: true }, { sign: true }),
      T('camGain', 'Camber', 'Camber gain at ride height', '°/in', 2, { kind: 'goal', tol: 0.25, pri: 'medium', hard: false, on: false }, { sign: true }),
      T('rch', 'Roll center', 'Roll center height at ride height', 'in', 2, { kind: 'goal', tol: 0.5, pri: 'medium', hard: false, on: true }),
      T('rcMove', 'Roll center', 'Roll center movement over ±2 in heave', 'in', 2, { kind: 'minimize', tol: 1, pri: 'medium', hard: false, on: false }),
      T('rcLat', 'Roll center', 'Roll center sideways shift at 2° roll', 'in', 2, { kind: 'minimize', tol: 2, pri: 'medium', hard: false, on: false }),
      T('travel', 'Travel and shock', 'Total wheel travel', 'in', 2, { kind: 'goal', tol: 0.3, pri: 'medium', hard: false, on: true }),
      T('mr', 'Travel and shock', 'Motion ratio at ride height', '', 3, { kind: 'goal', tol: 0.03, pri: 'medium', hard: false, on: false }),
      T('mrProg', 'Travel and shock', 'Motion ratio progression (full bump ÷ ride)', '×', 2, { kind: 'min', tol: 0.05, pri: 'medium', hard: false, on: false }),
      T('shockForce', 'Travel and shock', 'Shock force at ride height', 'lb', 0, { kind: 'max', tol: 15, pri: 'medium', hard: false, on: false }),
      T('unused', 'Travel and shock', 'Shock stroke the linkage stops short of', 'in', 2, { kind: 'max', tol: 0.05, pri: 'medium', hard: true, on: true }, { kinds: ['max'], floor: true }),
      T('toe', 'Steering and track', 'Bump steer (toe swing)', '°', 2, { kind: 'minimize', tol: 0.25, pri: 'medium', hard: false, on: true }, { kinds: ['minimize'], stage2: true }),
      T('halfTrack', 'Steering and track', 'Half-track change over travel', 'in', 2, { kind: 'minimize', tol: 1, pri: 'medium', hard: false, on: false }),
      T('scrub', 'Steering and track', 'Scrub radius', 'in', 2, { kind: 'goal', tol: 0.5, pri: 'medium', hard: false, on: false }, { sign: true, needs: 'bj' }),
      T('kpi', 'Steering and track', 'Kingpin inclination', '°', 1, { kind: 'goal', tol: 1, pri: 'medium', hard: false, on: false }, { needs: 'bj' }),
      T('caster', 'Steering and track', 'Caster', '°', 1, { kind: 'goal', tol: 1, pri: 'medium', hard: false, on: false }, { needs: 'bj' }),
      T('trail', 'Steering and track', 'Mechanical trail', 'in', 2, { kind: 'goal', tol: 0.25, pri: 'medium', hard: false, on: false }, { sign: true, needs: 'bj' }),
      T('anti', 'Side view', 'Anti-dive', '%', 0, { kind: 'goal', tol: 10, pri: 'medium', hard: false, on: false }, { rearLabel: 'Anti-squat', needs: 'sv' }),
      T('casterChange', 'Side view', 'Caster change, droop to bump', '°', 2, { kind: 'minimize', tol: 1, pri: 'medium', hard: false, on: false }, { sign: true, needs: 'sv' }),
      T('clearance', 'Packaging', 'Ground clearance at full bump (lowest arm point)', 'in', 2, { kind: 'min', tol: 0.25, pri: 'medium', hard: true, on: true }),
      T('shockEye', 'Packaging', 'Shock upper eye height', 'in', 2, { kind: 'max', tol: 0.25, pri: 'medium', hard: true, on: true }),
      T('shockClear', 'Packaging', 'Shock clearance to the upper arm', 'in', 2, { kind: 'min', tol: 0.1, pri: 'medium', hard: true, on: true }),
      T('armGap', 'Packaging', 'Smallest gap between the arms through travel', 'in', 2, { kind: 'min', tol: 0.1, pri: 'medium', hard: true, on: true }),
      T('bjRim', 'Packaging', 'Ball joint room inside the rim', 'in', 2, { kind: 'min', tol: 0.1, pri: 'medium', hard: true, on: true }, { needs: 'bj' }),
      T('width', 'Packaging', 'Overall width (Baja rule: 64 in)', 'in', 2, { kind: 'max', tol: 0.25, pri: 'medium', hard: true, on: true }, { needs: 'track' }),
    ];
    const labelOf = (t, ax) => (ax === 'rear' && t.rearLabel ? t.rearLabel : t.label);

    // How far a value is outside what its target allows (0 when met)
    function violation(t, v) {
      switch (t.kind) {
        case 'min': return Math.max(0, t.goal - v);
        case 'max': return Math.max(0, v - t.goal);
        case 'minimize': return Math.max(0, v - t.tol);
        default: return Math.max(0, Math.abs(v - t.goal) - t.tol);
      }
    }
    // How far inside the allowed range a value sits (negative when outside)
    function margin(t, v) {
      switch (t.kind) {
        case 'min': return v - t.goal;
        case 'max': return t.goal - v;
        case 'minimize': return t.tol - v;
        default: return t.tol - Math.abs(v - t.goal);
      }
    }
    // Whether a target's value is good enough. A value that doesn't apply (null) counts as met.
    const met = (t, v) => v === null || (isFinite(v) && violation(t, v) <= SLACK * t.tol);

    // The search aims 10% of the tolerance inside each hard limit, so rounding the result to 0.01 in doesn't push it out
    const INSIDE = 0.1;
    const tighten = (t) => (t.kind === 'min' ? { ...t, goal: t.goal + INSIDE * t.tol }
      : t.kind === 'max' ? { ...t, goal: t.goal - INSIDE * t.tol } : { ...t, tol: (1 - INSIDE) * t.tol });

    function softCost(t, v) {
      const e = t.kind === 'goal' ? (v - t.goal) / t.tol : t.kind === 'minimize' ? v / t.tol : violation(t, v) / t.tol;
      return (PRI[t.pri] || PRI.medium) * e * e;
    }

    function cost(m, targets, u, hardW = HARD) {
      if (!m) return 1e9;
      let c = 0;
      for (const t of targets) {
        if (t.stage2) continue;
        const v = m[t.id];
        if (v === null) continue;
        if (!isFinite(v)) { c += 1e4; continue; }
        c += softCost(t, v);
        if (t.hard) { const x = violation(t.aim || tighten(t), v) / t.tol; c += hardW * x * x; }
      }
      u.forEach(x => { const o = Math.abs(x) - 1; if (o > 0) c += 100 * o * o; c += MOVE * x * x; });
      return c;
    }

    // Which targets a design meets, which hard limits it breaks and which hard limits it sits on
    function assess(m, targets) {
      const out = { met: [], broken: [], binding: [] };
      if (!m) return out;
      for (const t of targets) {
        const v = m[t.id], ok = met(t, v);
        if (ok) out.met.push(t.id);
        if (!t.hard || v === null) continue;
        if (!ok) out.broken.push(t.id);
        else if (t.kind !== 'minimize' && !(t.floor && v <= 0) && margin(t, v) <= 0.05 * t.tol) out.binding.push(t.id);
      }
      return out;
    }

    // Front-view line of an arm: inboard mid (y,z) -> ball joint (y,z)
    function armLine(g, which) {
      const P = g.pts;
      const a = which === 'upper' ? [P.ucaF, P.ucaR, P.ubj] : [P.lcaF, P.lcaR, P.lbj];
      const iy = (a[0][1] + a[1][1]) / 2, iz = (a[0][2] + a[1][2]) / 2;
      const by = a[2][1], bz = a[2][2];
      return (y) => iz + (bz - iz) * (y - iy) / ((by - iy) || 1e-9);
    }

    // A design with the active variables at u (each in [−1, 1] × its range). null if the shock can't reach.
    function applyVars(base, active, u) {
      const g = clone(base), P = g.pts;
      const val = (id) => { const k = active.findIndex(v => v.id === id); return k < 0 ? 0 : Math.max(-1, Math.min(1, u[k])) * active[k].range; };
      // arms: move both pivots, then tilt the pivot axis about its midpoint (side view: Z; top view: Y)
      for (const [F, R, y, z, side, top] of [['ucaF', 'ucaR', 'uy', 'uz', 'uSide', 'uTop'], ['lcaF', 'lcaR', 'ly', 'lz', 'lSide', 'lTop']]) {
        const dy = val(y), dz = val(z), half = (P[F][0] - P[R][0]) / 2;
        const ts = Math.tan(val(side) * D2R) * half, tt = Math.tan(val(top) * D2R) * half;
        P[F][1] += dy + tt; P[R][1] += dy - tt;
        P[F][2] += dz + ts; P[R][2] += dz - ts;
      }
      // ball joints; caster swings the upper joint about the lower one in side view (+ = more caster)
      P.lbj[1] += val('lbjY'); P.lbj[2] += val('lbjZ');
      P.ubj[1] += val('ubjY'); P.ubj[2] += val('ubjZ');
      const ca = val('caster') * D2R;
      if (ca) {
        const dx = P.ubj[0] - P.lbj[0], dz = P.ubj[2] - P.lbj[2], c = Math.cos(ca), s = Math.sin(ca);
        P.ubj[0] = P.lbj[0] + dx * c - dz * s; P.ubj[2] = P.lbj[2] + dx * s + dz * c;
      }
      // track: the whole upright and wheel move out together
      const tr = val('track');
      if (tr) { P.lbj[1] += tr; P.ubj[1] += tr; P.tro[1] += tr; g.wc = [g.wc[0], g.wc[1] + tr, g.wc[2]]; }
      // shock lower eye stays the same height above its arm, slid along the arm and fore-aft; upper eye in X and Y,
      // its height refit to hold sag
      const which = g.shockOn === 'upper' ? 'upper' : 'lower';
      const off = base.pts.shkL[2] - armLine(base, which)(base.pts.shkL[1]);
      const ny = base.pts.shkL[1] + val('sy');
      P.shkL = [base.pts.shkL[0] + val('slx'), ny, armLine(g, which)(ny) + off];
      P.shkU[0] += val('sux'); P.shkU[1] += val('suy');
      if (!fitShock(g)) return null;
      return g;
    }

    function intersect2(p1, p2, p3, p4) {
      const d1 = [p2[0] - p1[0], p2[1] - p1[1]], d2 = [p4[0] - p3[0], p4[1] - p3[1]];
      const den = d1[0] * d2[1] - d1[1] * d2[0];
      if (Math.abs(den) < 1e-9) return null;
      const t = ((p3[0] - p1[0]) * d2[1] - (p3[1] - p1[1]) * d2[0]) / den;
      return [p1[0] + t * d1[0], p1[1] + t * d1[1]];
    }
    // Inner tie rod / toe link end for about zero bump steer (front view): on the line through the inboard pivot
    // midpoints, with the tie rod pointing at the arms' instant center (parallel to the arms when they are).
    // Mutates g; false if there is no such point.
    function placeTieRod(g) {
      const P = g.pts, mid = (a, b) => [(a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const lIn = mid(P.lcaF, P.lcaR), uIn = mid(P.ucaF, P.ucaR), lbj = [P.lbj[1], P.lbj[2]], tro = [P.tro[1], P.tro[2]];
      const ic = intersect2(lIn, lbj, uIn, [P.ubj[1], P.ubj[2]]);
      const d = ic ? [ic[0] - tro[0], ic[1] - tro[1]] : [lIn[0] - lbj[0], lIn[1] - lbj[1]];
      const p = intersect2(tro, [tro[0] + d[0], tro[1] + d[1]], lIn, uIn);
      if (!p || !(p[0] > 0)) return false;
      P.tri = [P.tri[0], p[0], p[1]];
      return true;
    }

    // Nelder-Mead, stepped so the caller can run it in chunks
    function NM(f, x0, step) {
      const n = x0.length;
      let pts = [x0.slice()];
      for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += step; pts.push(p); }
      let vals = pts.map(f);
      const self = { evals: n + 1, iter: 0 };
      self.best = () => { let k = 0; vals.forEach((v, i) => { if (v < vals[k]) k = i; }); return { x: pts[k].slice(), f: vals[k] }; };
      self.spread = () => Math.max(...vals) - Math.min(...vals);
      self.step = () => {
        const idx = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]);
        pts = idx.map(i => pts[i]); vals = idx.map(i => vals[i]);
        const c = new Array(n).fill(0);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += pts[i][j] / n;
        const w = pts[n];
        const at = (t) => c.map((cj, j) => cj + t * (w[j] - cj));
        const xr = at(-1), fr = f(xr); self.evals++;
        if (fr < vals[0]) {
          const xe = at(-2), fe = f(xe); self.evals++;
          if (fe < fr) { pts[n] = xe; vals[n] = fe; } else { pts[n] = xr; vals[n] = fr; }
        } else if (fr < vals[n - 1]) { pts[n] = xr; vals[n] = fr; }
        else {
          const xc = fr < vals[n] ? at(-0.5) : at(0.5), fc = f(xc); self.evals++;
          if (fc < Math.min(fr, vals[n])) { pts[n] = xc; vals[n] = fc; }
          else {
            for (let i = 1; i <= n; i++) { pts[i] = pts[i].map((v, j) => pts[0][j] + 0.5 * (v - pts[0][j])); vals[i] = f(pts[i]); self.evals++; }
          }
        }
        self.iter++;
      };
      return self;
    }

    // Stage 2: grid search the inner tie rod / toe link end for least toe swing (lib/geometry tieRodSearch)
    function minimizeToe(g, rack) {
      let S0;
      try { S0 = K.prepare(g); } catch { return null; }
      const lim = quickLimits(S0, rack || 0);
      if (!lim) return null;
      const ths = Array.from({ length: 13 }, (_, i) => lim.droop + (lim.bump - lim.droop) * i / 12);
      const r = tieRodSearch(g, ths, rack || 0);
      return { before: r.before, after: r.after, y: r.tri[1], z: r.tri[2] };
    }

    // Runner: calls tick() repeatedly until done; each tick does a time-boxed chunk. opts: { maxEvals, ctx }
    function runner(base, active, targets0, opts) {
      opts = opts || {};
      const targets = targets0.map(t => (t.hard ? { ...t, aim: tighten(t) } : t)); // copies: never touch the caller's
      const ctx = opts.ctx || {};
      // When stage 2 will move the tie rod anyway, each layout is judged with it already placed for about zero bump
      // steer. Left where it was, moved arms give several degrees of toe swing, and steering the wheel through travel
      // (with kingpin inclination and caster) shifts the camber, travel and clearance the search is aiming at.
      const toeOn = targets.some(t => t.id === 'toe' && t.on);
      const layout = (u) => { const g = applyVars(base, active, u); if (g && toeOn) placeTieRod(g); return g; };
      let hardW = HARD;
      const f = (u) => cost(metrics0(u), targets, u, hardW);
      const breaks = (u) => assess(metrics0(u), targets).broken.length > 0;
      // best layout over all runs: least hard-limit overshoot first, then cost at the starting penalty weight
      const over = (m) => targets.reduce((a, t) => a + (t.hard && m[t.id] !== null && isFinite(m[t.id]) ? violation(t.aim, m[t.id]) / t.tol : 0), 0);
      const consider = (u) => {
        const m = metrics0(u);
        if (!m) return;
        const c = { u: u.slice(), over: over(m), c: cost(m, targets, u, HARD) }, b = state.best;
        if (!b || c.over < b.over - 1e-9 || (Math.abs(c.over - b.over) <= 1e-9 && c.c < b.c)) state.best = c;
      };
      // seeded random numbers (mulberry32), so a run is repeatable
      let seed = 1;
      const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const cache = new Map();
      function metrics0(u) {
        const key = u.map(v => v.toFixed(4)).join(',');
        if (cache.has(key)) return cache.get(key);
        const g = layout(u);
        const m = g ? metrics(g, ctx) : null;
        cache.set(key, m);
        return m;
      }
      const n = active.length;
      const state = { phase: n ? 'nm' : 'toe', restarts: 0, runs: 0, best: null, lastF: Infinity, done: false, result: null, nm: null, maxEvals: opts.maxEvals || 700 };
      let total = 0;
      if (n) state.nm = NM(f, new Array(n).fill(0), 0.35);
      state.tick = (budgetMs) => {
        const t0 = Date.now();
        while (!state.done && Date.now() - t0 < budgetMs) {
          if (state.phase === 'nm') {
            state.nm.step();
            if (state.nm.spread() < 1e-6 || state.nm.iter > 220 || total + state.nm.evals > state.maxEvals) {
              total += state.nm.evals;
              const b = state.nm.best();
              // restart from the best point while restarts keep helping: a fresh simplex gets Nelder-Mead off the
              // steep walls hard limits make, where it otherwise stalls short of the boundary
              const gain = state.lastF - b.f;
              state.lastF = b.f;
              if (total < state.maxEvals && hardW < 1e7 && breaks(b.x)) {
                hardW *= 10; state.lastF = Infinity;
                state.nm = NM(f, b.x, 0.05);
              } else if (total < state.maxEvals && state.restarts < 12 && (state.restarts < 2 || gain > 1e-6 * Math.max(1, Math.abs(b.f)))) {
                state.restarts++;
                state.nm = NM(f, b.x, [0.3, 0.12, 0.05][state.restarts % 3]);
              } else {
                // this run has settled: keep it if it's the best so far, then start another from a random layout or
                // from near the best one while the budget allows (more variables, more local minima)
                consider(b.x);
                if (total + 30 * (n + 1) < state.maxEvals) {
                  state.runs++;
                  const x0 = state.runs % 2 && state.best
                    ? state.best.u.map(x => clamp(x + (rnd() - 0.5) * 0.8, -1, 1))
                    : Array.from({ length: n }, () => (rnd() * 2 - 1) * 0.8);
                  hardW = HARD; state.lastF = Infinity; state.restarts = 0;
                  state.nm = NM(f, x0, 0.3);
                } else { state.bestU = state.best ? state.best.u : b.x; state.phase = 'apply'; }
              }
            }
          } else if (state.phase === 'apply' || state.phase === 'toe') {
            // put back any variable whose move barely helps (smallest first): Nelder-Mead leaves hundredths of an
            // inch of noise that would otherwise show up as moved points
            const u = (state.bestU || []).slice();
            const c0 = (x) => cost(metrics0(x), targets, x, HARD);
            let cur = n ? c0(u) : 0;
            u.map((x, k) => k).sort((a, b) => Math.abs(u[a]) - Math.abs(u[b])).forEach((k) => {
              if (!u[k]) return;
              const t = u.slice(); t[k] = 0;
              const c = c0(t);
              if (c <= cur + 1e-4 * Math.max(1, Math.abs(cur))) { u[k] = 0; cur = c; }
            });
            let g = n ? layout(u) : clone(base);
            if (!g) g = clone(base);
            let toeRes = null;
            if (toeOn) {
              // keep the tie rod where it was if bump steer still meets its target there; otherwise refine the
              // placed one with the grid search
              const kept = n ? applyVars(base, active, u) : clone(base), toeT = targets.find(t => t.id === 'toe');
              const mk = kept && metrics(kept, ctx);
              if (mk && met(toeT, mk.toe)) g = kept;
              else { toeRes = minimizeToe(g, 0); if (toeRes) g.pts.tri = [g.pts.tri[0], toeRes.y, toeRes.z]; }
            }
            state.result = { g, u, toeRes, metrics: metrics(g, ctx), cost: n ? f(u) : 0 };
            state.done = true;
          }
        }
        const b = state.nm ? state.nm.best() : { f: 0 };
        return { done: state.done, evals: total + (state.nm && state.phase === 'nm' ? state.nm.evals : 0), cost: b.f, phase: state.phase };
      };
      return state;
    }

    return { VARS, VAR_PARTS, PRESETS, TARGETS, PRI, KINDS, labelOf, metrics, met, violation, assess, applyVars, placeTieRod, runner, minimizeToe, quickLimits };
  }
  const api = { create };
  return api;
})();
