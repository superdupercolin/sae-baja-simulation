// Number formatting and small utilities.

// Fixed decimals, true minus sign, optional leading +. Non-finite values show as an en dash.
export function fmt(v, d, sign) {
  if (v === null || v === undefined || !isFinite(v)) return '–';
  const p = Math.pow(10, d);
  let r = Math.round(v * p) / p;
  if (Object.is(r, -0) || Math.abs(r) < 0.5 / p) r = 0;
  const s = Math.abs(r).toFixed(d);
  if (r < 0) return '−' + s;
  return (sign && r > 0 ? '+' : '') + s;
}

// Plain fixed decimals (the drivetrain's readouts), an em dash when there is no number.
export const fixed = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');

export const clone = (o) => JSON.parse(JSON.stringify(o));
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// class names: the truthy ones, space separated (cx('btn', on && 'is-on'))
export const cx = (...c) => c.filter(Boolean).join(' ');
// "1 target", "3 targets"
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function niceTicks(lo, hi, n) {
  const raw = (hi - lo) / Math.max(1, n);
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1))), nm = raw / mag;
  const step = (nm < 1.5 ? 1 : nm < 3 ? 2 : nm < 7 ? 5 : 10) * mag;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) ticks.push(+v.toFixed(10));
  return { ticks, step };
}

export const tickFmt = (v, step) => fmt(v, step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3, false);

export function loadJSON(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
export function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}
