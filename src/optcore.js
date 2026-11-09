// Target-based hardpoint optimizer (stage 1: Nelder-Mead over arm/shock points; stage 2: tie rod grid for bump steer)
(function (root) {
  function create(K, H) {
    const { rollCenter, mirrorState, fitShock, clone } = H;
    const D2R = Math.PI / 180;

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
          if (!isFinite(l)) return { theta: prev, geo: true };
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
        return { theta: prev, geo: true };
      }
      const bump = scan(1, comp), droop = scan(-1, ext);
      return { bump: bump.theta, droop: droop.theta, geoLim: bump.geo || droop.geo };
    }

    function metrics(g) {
      const S = K.prepare(g);
      const lim = quickLimits(S, 0);
      if (!lim) return null;
      const s0 = K.solve(S, 0, 0), sd = K.solve(S, lim.droop, 0), sb = K.solve(S, lim.bump, 0);
      if (!s0 || !sd || !sb) return null;
      const rc = rollCenter(s0, mirrorState(s0));
      let tmin = Infinity, tmax = -Infinity;
      for (let i = 0; i <= 10; i++) {
        const s = K.solve(S, lim.droop + (lim.bump - lim.droop) * i / 10, 0);
        if (!s) return null;
        tmin = Math.min(tmin, s.toe); tmax = Math.max(tmax, s.toe);
      }
      return {
        camB: sb.camber, camD: sd.camber,
        rch: rc && rc.rc ? rc.rc[1] : NaN,
        travel: sb.wc[2] - sd.wc[2],
        toe: tmax - tmin, geoLim: lim.geoLim,
      };
    }

    const VARS = [
      { id: 'uz', label: 'Upper arm inboard pivots, height (Z)', range: 2 },
      { id: 'uy', label: 'Upper arm inboard pivots, width (Y)', range: 2 },
      { id: 'lz', label: 'Lower arm inboard pivots, height (Z)', range: 1.5 },
      { id: 'sy', label: 'Shock lower eye, position along arm', range: 3 },
    ];
    const TARGETS = [
      { id: 'camB', label: 'Camber at full bump', unit: '°', scale: 1, dec: 2, sign: true },
      { id: 'camD', label: 'Camber at full droop', unit: '°', scale: 1, dec: 2, sign: true },
      { id: 'rch', label: 'Roll center height at ride height', unit: ' in', scale: 0.5, dec: 2 },
      { id: 'travel', label: 'Total wheel travel', unit: ' in', scale: 0.3, dec: 2 },
      { id: 'toe', label: 'Bump steer (toe swing)', unit: '°', scale: 0.1, dec: 2, stage2: true },
    ];

    // Front-view line of an arm: inboard mid (y,z) -> ball joint (y,z)
    function armLine(g, which) {
      const P = g.pts;
      const a = which === 'upper' ? [P.ucaF, P.ucaR, P.ubj] : [P.lcaF, P.lcaR, P.lbj];
      const iy = (a[0][1] + a[1][1]) / 2, iz = (a[0][2] + a[1][2]) / 2;
      const by = a[2][1], bz = a[2][2];
      return (y) => iz + (bz - iz) * (y - iy) / ((by - iy) || 1e-9);
    }

    function applyVars(base, active, u) {
      const g = clone(base), P = g.pts;
      const val = (id) => { const k = active.findIndex(v => v.id === id); return k < 0 ? 0 : Math.max(-1, Math.min(1, u[k])) * active[k].range; };
      const uz = val('uz'), uy = val('uy'), lz = val('lz'), sy = val('sy');
      P.ucaF[2] += uz; P.ucaR[2] += uz;
      P.ucaF[1] += uy; P.ucaR[1] += uy;
      P.lcaF[2] += lz; P.lcaR[2] += lz;
      // shock lower eye stays the same height above its arm, slid by sy along the arm
      const which = g.shockOn === 'upper' ? 'upper' : 'lower';
      const off = base.pts.shkL[2] - armLine(base, which)(base.pts.shkL[1]);
      const ny = base.pts.shkL[1] + sy;
      P.shkL = [base.pts.shkL[0], ny, armLine(g, which)(ny) + off];
      if (!fitShock(g)) return null;
      return g;
    }

    function cost(m, targets, u) {
      if (!m) return 1e9;
      let c = 0;
      targets.forEach(t => {
        if (t.stage2) return;
        const v = m[t.id];
        if (!isFinite(v)) { c += 1e4; return; }
        c += t.weight * Math.pow((v - t.goal) / t.scale, 2);
      });
      if (m.geoLim) c += 25;
      u.forEach(x => { const o = Math.abs(x) - 1; if (o > 0) c += 100 * o * o; });
      return c;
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

    // Stage 2: grid search the inner tie rod / toe link end for least toe swing
    function minimizeToe(g, rack) {
      const S0 = K.prepare(g);
      const lim = quickLimits(S0, rack || 0);
      if (!lim) return null;
      const ths = Array.from({ length: 13 }, (_, i) => lim.droop + (lim.bump - lim.droop) * i / 12);
      const x = g.pts.tri[0];
      const swing = (y, z) => {
        const gg = clone(g); gg.pts.tri = [x, y, z];
        let S; try { S = K.prepare(gg); } catch (e) { return Infinity; }
        let mn = Infinity, mx = -Infinity;
        for (const t of ths) { const s = K.solve(S, t, rack || 0); if (!s) return Infinity; mn = Math.min(mn, s.toe); mx = Math.max(mx, s.toe); }
        return mx - mn;
      };
      const before = swing(g.pts.tri[1], g.pts.tri[2]);
      let best = { c: before, y: g.pts.tri[1], z: g.pts.tri[2] };
      const y0 = best.y, z0 = best.z;
      for (let y = Math.max(1, y0 - 3); y <= y0 + 3; y += 0.25) for (let z = z0 - 4; z <= z0 + 4; z += 0.25) { const c = swing(y, z); if (c < best.c) best = { c, y, z }; }
      const yb = best.y, zb = best.z;
      for (let y = yb - 0.3; y <= yb + 0.3; y += 0.02) for (let z = zb - 0.3; z <= zb + 0.3; z += 0.02) { if (y < 1) continue; const c = swing(y, z); if (c < best.c) best = { c, y, z }; }
      return { before, after: best.c, y: +best.y.toFixed(2), z: +best.z.toFixed(2) };
    }

    // Runner: calls tick() repeatedly until done; each tick does a time-boxed chunk
    function runner(base, active, targets, opts) {
      opts = opts || {};
      const f = (u) => cost(metrics0(u), targets, u);
      const cache = new Map();
      function metrics0(u) {
        const key = u.map(v => v.toFixed(4)).join(',');
        if (cache.has(key)) return cache.get(key);
        const g = applyVars(base, active, u);
        const m = g ? metrics(g) : null;
        cache.set(key, m);
        return m;
      }
      const n = active.length;
      const state = { phase: n ? 'nm' : 'toe', restarts: 0, done: false, result: null, nm: null, maxEvals: opts.maxEvals || 700 };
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
              if (state.restarts < 2 && total < state.maxEvals) { state.restarts++; state.nm = NM(f, b.x, 0.15 / state.restarts); }
              else { state.bestU = b.x; state.phase = 'apply'; }
            }
          } else if (state.phase === 'apply' || state.phase === 'toe') {
            const u = state.bestU || [];
            let g = n ? applyVars(base, active, u) : clone(base);
            if (!g) g = clone(base);
            const toeT = targets.find(t => t.id === 'toe' && t.on);
            let toeRes = null;
            if (toeT) { toeRes = minimizeToe(g, 0); if (toeRes) g.pts.tri = [g.pts.tri[0], toeRes.y, toeRes.z]; }
            state.result = { g, u, toeRes, metrics: metrics(g), cost: n ? f(u) : 0 };
            state.done = true;
          }
        }
        const b = state.nm ? state.nm.best() : { f: 0 };
        return { done: state.done, evals: total + (state.nm && state.phase === 'nm' ? state.nm.evals : 0), cost: b.f, phase: state.phase };
      };
      return state;
    }

    return { VARS, TARGETS, metrics, applyVars, runner, minimizeToe, quickLimits };
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Opt = api;
})(typeof window !== 'undefined' ? window : globalThis);
