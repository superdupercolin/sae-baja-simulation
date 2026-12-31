// The stress colors: dark blue through teal to pale yellow. Each step is lighter than the last by about the same
// amount, so the order reads in gray and to a color-blind reader; none of it is the app's accent or a status color.
import { niceTicks } from '../format.js';

const STOPS = ['#33509c', '#2f70ab', '#2f91a8', '#4fb098', '#92cc80', '#d5e06f', '#fff3a0'].map((hex) => toLab([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)));

// sRGB (0..1) to OKLab and back: colors halfway between two stops look halfway between them
function toLab(rgb) {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function toRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((c) => Math.round(255 * Math.max(0, Math.min(1, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))));
}

// The color [r, g, b] (0..255) at a share of the scale; past its ends, the end's own.
export function rampColor(share) {
  const x = Math.max(0, Math.min(1, share)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x));
  return toRgb(STOPS[i].map((v, k) => v + (x - i) * (STOPS[i + 1][k] - v)));
}

export const RAMP_CSS = `linear-gradient(90deg, ${Array.from({ length: 25 }, (_, i) => `rgb(${rampColor(i / 24).join(' ')})`).join(', ')})`;

// The scale's end and its round ticks, from 0 to the first tick at or over the largest peak. over: some of the surface
// is past the end (a corner whose number isn't used), so the last tick reads as "and more".
export function stressScale(peaks, highest = 0) {
  const most = Math.max(...peaks), { step } = niceTicks(0, most, 4), n = Math.max(1, Math.ceil(most / step - 1e-9)), top = n * step;
  return { top, ticks: Array.from({ length: n + 1 }, (_, i) => +(i * step).toFixed(6)), over: highest > top * 1.005 };
}
