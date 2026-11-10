// Drop (pitch-plane half car, time domain) and steady cornering (quasi-static roll) simulations
export default (function () {
  const G = 386.09; // in/s^2

  // ---- per-axle model built from a kinematic sweep table ----
  // tab: array of {s (wheel travel, in), L (shock length), mr, camber, toe} sorted by s
  function axleModel(o) {
    const tab = o.tab, n = tab.length;
    const S = o.stroke, ext = o.ext;
    function seg(s) {
      if (s <= tab[0].s) return [0, 1];
      if (s >= tab[n - 1].s) return [n - 2, n - 1];
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m].s <= s) lo = m; else hi = m; }
      return [lo, hi];
    }
    function at(s, key, extrap) {
      const [i, j] = seg(s), a = tab[i], b = tab[j];
      let u = (s - a.s) / ((b.s - a.s) || 1e-9);
      if (!extrap) u = Math.max(0, Math.min(1, u));
      return a[key] + u * (b[key] - a[key]);
    }
    const xAt = (s) => ext - at(s, 'L', true);      // shock compression, extrapolated past the ends
    const mrAt = (s) => at(s, 'mr', false);
    // spring: cubic through (x_sag, F_sag) with full-stroke force = prog x linear extrapolation
    const mr0 = mrAt(0), xs = xAt(0);
    const Fsag = o.sprungCorner / mr0;
    const k0 = Fsag / xs;
    const b = (o.prog - 1) * k0 / (S * S - xs * xs), a = k0 - b * xs * xs;
    const KH = 6000; // lb/in at the shock past full compression or extension (metal-to-metal, top-out)
    function shockSpring(x) {
      if (x < 0) return KH * x;                     // top-out pulls back
      const xc = Math.min(x, S);
      let F = a * xc + b * xc * xc * xc;
      if (x > S) F += KH * (x - S);
      return F;
    }
    const wheelSpring = (s) => shockSpring(xAt(s)) * mrAt(s);
    // static wheel rate and damping coefficients from damping ratios
    const hh = 0.02, kw = (wheelSpring(hh) - wheelSpring(-hh)) / (2 * hh);
    const mc = o.sprungCorner / G;
    const ccrit = 2 * Math.sqrt(Math.max(kw, 1e-6) * mc);
    const cComp = o.zetaC * ccrit / (mr0 * mr0), cReb = o.zetaR * ccrit / (mr0 * mr0);
    const VK = 10; // in/s knee
    const HSC = o.hsComp == null ? 0.6 : o.hsComp, HSR = o.hsReb == null ? 0.9 : o.hsReb;
    function shockDamper(v, x) {
      const c = v > 0 ? cComp : cReb, av = Math.abs(v);
      let F = c * Math.min(av, VK) + (v > 0 ? HSC : HSR) * c * Math.max(0, av - VK); // slope above the knee: compression digressive, rebound near-linear
      if (v > 0 && x > 0.75 * S) { const r = Math.min(1, (x - 0.75 * S) / (0.25 * S)); F *= 1 + 5 * r * r; } // bottom-out cup
      return Math.sign(v) * F;
    }
    function wheelForce(s, sd) {
      const x = xAt(s), mr = mrAt(s);
      const Fsh = shockSpring(x) + shockDamper(mr * sd, x);
      return { Fw: Fsh * mr, Fsh, x };
    }
    return {
      o, at, xAt, mrAt, wheelSpring, wheelForce, shockSpring, kw, Fsag, xs, mr0,
      freq: Math.sqrt(Math.max(kw, 0) / mc) / (2 * Math.PI),
      sMin: tab[0].s, sMax: tab[n - 1].s, cComp, cReb,
    };
  }

  // ---- sprung mass: weight and where its CG sits between the axles ----
  // v: {W, fpct, wb}, Wu: {front, rear} unsprung weight per corner. The sprung CG is not the whole car's CG: taking
  // the unsprung weights off the axles moves it. a, b: sprung CG to the front / rear axle (in). The one place this
  // is worked out; the drop, the seven-degree-of-freedom response and the playback all use it.
  function sprung(v, Wu) {
    const Wf = v.W * v.fpct / 100;
    const Ws = v.W - 2 * Wu.front - 2 * Wu.rear, WsF = Wf - 2 * Wu.front;
    const frontShare = WsF / Ws;
    return { Ws, WsF, WsR: Ws - WsF, frontShare, a: v.wb * (1 - frontShare), b: v.wb * frontShare };
  }

  // Tire damping coefficient (lb·s/in) for one tire: 5% of critical on its unsprung mass.
  const tireDamping = (kt, wu) => 2 * 0.05 * Math.sqrt(kt * wu / G);

  // ---- drop test: pitch-plane half car, RK4 ----
  // v: {W, fpct, wb, cgh}, ax: {front, rear} axle models, p: {H (in), pitch0 (deg, nose up +), kt, Wu:{front,rear}, T}
  function drop(v, ax, p) {
    const Wf = v.W * v.fpct / 100, Wr = v.W - Wf;
    const Wuf = 2 * p.Wu.front, Wur = 2 * p.Wu.rear;
    const sm = sprung(v, p.Wu);
    const ms = sm.Ws / G, muf = Wuf / G, mur = Wur / G;
    const a = sm.a, b = sm.b; // sprung CG to front / rear axle, so the car sits level at rest
    const I = ms * a * b; // dynamic index 1
    const kt = p.kt, ctf = tireDamping(kt, p.Wu.front), ctr = tireDamping(kt, p.Wu.rear);
    const d0f = (Wf / 2) / kt, d0r = (Wr / 2) / kt;
    const F = ax.front, R = ax.rear;
    // state: zc, vz, th, w, zuf, vuf, zur, vur  (displacements from static ride height on flat ground)
    const th0 = (p.pitch0 || 0) * Math.PI / 180;
    const zuf0 = (z) => z + a * th0 + F.sMin, zur0 = (z) => z - b * th0 + R.sMin;
    // start at first touchdown: the axle whose tire reaches the ground first sets the body height
    const cf = d0f - (a * th0 + F.sMin), cr = d0r - (-b * th0 + R.sMin);
    const zc = Math.max(cf, cr);
    const v0 = Math.sqrt(2 * G * Math.max(0, p.H));
    let y = [zc, -v0, th0, 0, zuf0(zc), -v0, zur0(zc), -v0];
    function deriv(y, out) {
      const [zc, vz, th, w, zf, vf, zr, vr] = y;
      const bf = zc + a * th, br = zc - b * th, vbf = vz + a * w, vbr = vz - b * w;
      const sf = zf - bf, sr = zr - br, sdf = vf - vbf, sdr = vr - vbr;
      const ff = F.wheelForce(sf, sdf), fr = R.wheelForce(sr, sdr);
      const Ff = 2 * ff.Fw, Fr = 2 * fr.Fw;
      const Tf = 2 * Math.max(0, kt * (d0f - zf) - ctf * vf), Tr = 2 * Math.max(0, kt * (d0r - zr) - ctr * vr);
      out.d = [vz, (Ff + Fr) / ms - G, w, (a * Ff - b * Fr) / I, vf, (Tf - Ff) / muf - G, vr, (Tr - Fr) / mur - G];
      out.m = { sf, sr, Ff, Fr, Tf, Tr, xf: ff.x, xr: fr.x, Fshf: ff.Fsh, Fshr: fr.Fsh, nz: (Ff + Fr) / (ms * G), th };
      return out;
    }
    const dt = 1e-4, T = p.T || 1.2, every = 20;
    const rec = { t: [], sf: [], sr: [], nz: [], Tf: [], Tr: [], th: [], xf: [], xr: [], Fshf: [], Fshr: [], zc: [] };
    const k1 = {}, k2 = {}, k3 = {}, k4 = {};
    const add = (y, d, h) => y.map((v, i) => v + h * d[i]);
    for (let i = 0, t = 0; t <= T + 1e-9; i++, t += dt) {
      deriv(y, k1);
      if (i % every === 0) {
        const m = k1.m;
        rec.t.push(t); rec.sf.push(m.sf); rec.sr.push(m.sr); rec.nz.push(m.nz); rec.Tf.push(m.Tf / 2); rec.Tr.push(m.Tr / 2);
        rec.th.push(m.th * 180 / Math.PI); rec.xf.push(m.xf); rec.xr.push(m.xr); rec.Fshf.push(m.Fshf); rec.Fshr.push(m.Fshr); rec.zc.push(y[0]);
      }
      deriv(add(y, k1.d, dt / 2), k2); deriv(add(y, k2.d, dt / 2), k3); deriv(add(y, k3.d, dt), k4);
      y = y.map((v, j) => v + dt / 6 * (k1.d[j] + 2 * k2.d[j] + 2 * k3.d[j] + k4.d[j]));
    }
    // extremes
    const ext = (arr) => { let mi = 0, ma = 0; arr.forEach((v, i) => { if (v < arr[mi]) mi = i; if (v > arr[ma]) ma = i; }); return { min: arr[mi], tmin: rec.t[mi], max: arr[ma], tmax: rec.t[ma], imin: mi, imax: ma }; };
    function axleSummary(key, x, T, Fsh, model, S) {
      const e = ext(rec[key]);
      const after = rec[key].slice(e.imax), afterT = rec.t.slice(e.imax);
      let rmin = Infinity, trmin = 0; after.forEach((v, i) => { if (v < rmin) { rmin = v; trmin = afterT[i]; } });
      const xe = ext(rec[x]), te = ext(rec[T]), fe = ext(rec[Fsh]);
      // airborne time after first landing (tire load 0)
      let air = 0, landed = false; rec[T].forEach((v, i) => { if (v > 1) landed = true; else if (landed && i > 0) air += rec.t[i] - rec.t[i - 1]; });
      return {
        sMax: e.max, tsMax: e.tmax, sMin: rmin, tsMin: trmin,
        overtravel: Math.max(0, xe.max - S), xMaxPct: xe.max / S * 100,
        tireMax: te.max, tireMin: te.min, air,
        shockMax: fe.max,
        camber: model.at(Math.min(e.max, model.sMax), 'camber'), toe: model.at(Math.min(e.max, model.sMax), 'toe'),
      };
    }
    return {
      rec, v0,
      front: axleSummary('sf', 'xf', 'Tf', 'Fshf', F, F.o.stroke),
      rear: axleSummary('sr', 'xr', 'Tr', 'Fshr', R, R.o.stroke),
      nz: ext(rec.nz), pitch: ext(rec.th),
    };
  }

  // ---- steady cornering, quasi-static roll ----
  // rcAt(axle, sOut, sIn) -> roll center height above ground (in)
  function corner(v, ax, p, rcAt) {
    const Wf = v.W * v.fpct / 100, Wr = v.W - Wf;
    const axles = {
      front: { m: ax.front, t: p.track.front, Ws: Wf - 2 * p.Wu.front, Wu: p.Wu.front, W: Wf },
      rear: { m: ax.rear, t: p.track.rear, Ws: Wr - 2 * p.Wu.rear, Wu: p.Wu.rear, W: Wr },
    };
    const Ws = axles.front.Ws + axles.rear.Ws;
    const xcg = v.wb * v.fpct / 100; // ahead of rear axle
    const rt = p.tireR;
    function heave(A, c) { // solve F(h+c)+F(h-c) = Ws
      let lo = -20, hi = 20;
      for (let i = 0; i < 34; i++) { const h = (lo + hi) / 2; const f = A.m.wheelSpring(h + c) + A.m.wheelSpring(h - c) - A.Ws; if (f > 0) hi = h; else lo = h; }
      return (lo + hi) / 2;
    }
    function state(phi, ay, rc) {
      const out = {}; let Msp = 0;
      for (const k of ['front', 'rear']) {
        const A = axles[k], c = A.t / 2 * Math.tan(phi), h = heave(A, c);
        const so = h + c, si = h - c, Fo = A.m.wheelSpring(so), Fi = A.m.wheelSpring(si);
        Msp += (Fo - Fi) * A.t / 2;
        out[k] = { so, si, Fo, Fi, h };
      }
      const hra = rc.rear + (rc.front - rc.rear) * xcg / v.wb;
      const Mroll = Ws * (ay * Math.cos(phi) + Math.sin(phi)) * (v.cgh - hra);
      return { out, res: Msp - Mroll, hra };
    }
    const list = p.ays || (() => { const n = Math.max(2, Math.round(p.ayMax / 0.025)); return Array.from({ length: n + 1 }, (_, i) => p.ayMax * i / n); })();
    const rows = [];
    let rc = { front: rcAt('front', 0, 0), rear: rcAt('rear', 0, 0) };
    let lift = { front: null, rear: null };
    for (let i = 0; i < list.length; i++) {
      const ay = list[i];
      let phi = 0, st = null;
      for (let it = 0; it < 2; it++) {
        let lo = -0.05, hi = 0.7;
        for (let j = 0; j < 30; j++) { const m = (lo + hi) / 2; const s = state(m, ay, rc); if (s.res > 0) hi = m; else lo = m; }
        phi = (lo + hi) / 2; st = state(phi, ay, rc);
        rc = { front: rcAt('front', st.out.front.so, st.out.front.si), rear: rcAt('rear', st.out.rear.so, st.out.rear.si) };
      }
      const row = { ay, phi: phi * 180 / Math.PI, hra: st.hra };
      let dTot = { front: 0, rear: 0 };
      for (const k of ['front', 'rear']) {
        const A = axles[k], s = st.out[k];
        const Fy = A.Ws * ay;                        // lateral force on the sprung mass carried at this axle
        const dGeo = Fy * rc[k] / A.t, dU = 2 * A.Wu * ay * rt / A.t;
        const out = s.Fo + A.Wu + dGeo + dU, inn = s.Fi + A.Wu - dGeo - dU;
        const deg = row.phi;
        row[k] = {
          so: s.so, si: s.si, out, inn, rc: rc[k],
          camO: A.m.at(s.so, 'camber') + deg, camI: A.m.at(s.si, 'camber') - deg,
          toeO: A.m.at(s.so, 'toe'), toeI: A.m.at(s.si, 'toe'),
          xo: A.m.xAt(s.so), xi: A.m.xAt(s.si),
        };
        dTot[k] = (out - inn) / 2;
        if (inn <= 0 && lift[k] === null) lift[k] = ay;
      }
      row.lltdF = dTot.front / (dTot.front + dTot.rear || 1) * 100;
      rows.push(row);
      if (lift.front !== null || lift.rear !== null) break; // past this point the car is on two wheels
    }
    const ssf = Math.min(axles.front.t, axles.rear.t) / (2 * v.cgh);
    const r05 = rows.find(r => r.ay >= 0.5 - 1e-9) || rows[rows.length - 1];
    return { rows, lift, ssf, rollGrad: r05.ay > 0 ? r05.phi / r05.ay : 0 };
  }

  const api = { axleModel, drop, corner, sprung, tireDamping, G };
  return api;
})();
