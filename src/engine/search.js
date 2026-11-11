// Bounded multistart Nelder-Mead: the search behind both optimizers (engine/optcore's hardpoint runner, one axle's
// geometry; lib/carOptimizer, a whole car against an objective). Variables are scaled so each lies in [-1, 1].
//   NM(f, x0, step): one Nelder-Mead simplex, stepped so the caller can run it in chunks.
//   multistart(n, { cost, breaks, rank, maxEvals, hard, seed, start, patience }): step() until settled (or finish() to
//     stop). patience: settle once that many runs in a row haven't bettered the best (none: only maxEvals ends it). cost(u, hardW) is the
//     cost at the current hard-limit weight; breaks(u) whether u breaks a hard limit; rank(u) -> { over, c } (how far
//     past the hard limits, then cost at the starting weight) or null if u is not a design. Restarts from the best
//     point while that helps, raising the hard-limit weight 10x while the best point still breaks one (any fixed weight
//     settles slightly past the boundary), then new runs from random points or near the best while the budget allows.
//     Seeded, so a run is repeatable.
export default (function () {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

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

  // seeded random numbers (mulberry32)
  function random(seed) {
    return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function multistart(n, { cost, breaks, rank, maxEvals = 700, hard = 1000, seed = 1, start, patience = Infinity }) {
    let hardW = hard;
    const f = (u) => cost(u, hardW);
    const rnd = random(seed);
    const s = { settled: false, restarts: 0, runs: 0, best: null, lastF: Infinity, nm: null, bestU: null, total: 0, maxEvals, stale: 0 };
    // the cost at the weight the search has reached
    s.f = f;
    // keep u if it's the best settled point so far: least hard-limit overshoot first, then cost at the starting weight
    const consider = (u) => {
      const r = rank(u);
      if (!r) return;
      const c = { u: u.slice(), over: r.over, c: r.c }, b = s.best;
      // a run counts as bettering the best only by more than rounding (Nelder-Mead lands a hair apart each time)
      if (!b || c.over < b.over - 1e-9 || (Math.abs(c.over - b.over) <= 1e-9 && c.c < b.c - 1e-6 * Math.max(1, Math.abs(b.c)))) { s.best = c; s.stale = 0; }
      else { s.stale++; if (Math.abs(c.over - b.over) <= 1e-9 && c.c < b.c) s.best = c; }
    };
    if (n) s.nm = NM(f, start ? start.slice() : new Array(n).fill(0), 0.35);
    else s.settled = true;
    // one simplex step and its restart bookkeeping
    s.step = () => {
      if (s.settled) return;
      s.nm.step();
      if (!(s.nm.spread() < 1e-6 || s.nm.iter > 220 || s.total + s.nm.evals > s.maxEvals)) return;
      s.total += s.nm.evals;
      const b = s.nm.best();
      // restart from the best point while restarts keep helping: a fresh simplex gets Nelder-Mead off the steep
      // walls hard limits make, where it otherwise stalls short of the boundary
      const gain = s.lastF - b.f;
      s.lastF = b.f;
      if (s.total < s.maxEvals && hardW < 1e7 && breaks(b.x)) {
        hardW *= 10; s.lastF = Infinity;
        s.nm = NM(f, b.x, 0.05);
      } else if (s.total < s.maxEvals && s.restarts < 12 && (s.restarts < 2 || gain > 1e-6 * Math.max(1, Math.abs(b.f)))) {
        s.restarts++;
        s.nm = NM(f, b.x, [0.3, 0.12, 0.05][s.restarts % 3]);
      } else {
        // this run has settled: keep it if it's the best so far, then start another from a random point or from
        // near the best one while the budget allows (more variables, more local minima)
        consider(b.x);
        if (s.total + 30 * (n + 1) < s.maxEvals && s.stale < patience) {
          s.runs++;
          const x0 = s.runs % 2 && s.best
            ? s.best.u.map(x => clamp(x + (rnd() - 0.5) * 0.8, -1, 1))
            : Array.from({ length: n }, () => (rnd() * 2 - 1) * 0.8);
          hardW = hard; s.lastF = Infinity; s.restarts = 0;
          s.nm = NM(f, x0, 0.3);
        } else { s.bestU = s.best ? s.best.u : b.x; s.settled = true; }
      }
    };
    // stop now (a time budget ran out): the best settled point, or the current simplex's best
    s.finish = () => {
      if (s.settled) return;
      s.total += s.nm.evals;
      consider(s.nm.best().x);
      s.bestU = s.best ? s.best.u : s.nm.best().x;
      s.settled = true;
    };
    s.evals = () => s.total + (s.nm && !s.settled ? s.nm.evals : 0);
    s.cost = () => (s.nm ? s.nm.best().f : 0);
    return s;
  }

  return { NM, multistart, random, clamp };
})();
