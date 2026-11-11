import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutChart } from '../src/lib/chartLayout.js';

const visible = (l) => l.yt.ticks.filter((v) => v >= l.y0 && v <= l.y1);

test('a second y axis: its ticks sit on the left gridlines, in nice steps, and hold its data', () => {
  // an engine: torque about 17 to 19 N·m on the left, power 4.5 to 9.5 hp on the right
  const rpm = [1800, 2600, 3200, 3800];
  const plot = { zero: true, right: { zero: true }, series: [
    { name: 'Torque', pts: rpm.map((r, i) => [r, [17, 18.8, 18.4, 17.5][i]]) },
    { name: 'Power', right: true, pts: rpm.map((r, i) => [r, [4.5, 6.9, 8.3, 9.4][i]]) },
  ] };
  const l = layoutChart({ plot, height: 170, yTitle: true, yTitleR: true }, 600);
  assert.deepEqual(visible(l), [0, 5, 10, 15, 20]);
  assert.deepEqual(l.ytr.ticks, [0, 2.5, 5, 7.5, 10]);
  visible(l).forEach((v, i) => assert.ok(Math.abs(l.Y(v) - l.ytr.Y(l.ytr.ticks[i])) < 1e-9, 'on the gridline'));
  assert.equal(l.ytr.text(2.5), '2.5');
  // each series is drawn on its own scale, inside the plot
  for (const se of plot.series) for (const [, y] of se.pts) {
    const py = l.Yof(se)(y);
    assert.ok(py >= l.T && py <= l.B, `${se.name} ${y} inside the plot`);
  }
  // room for the right labels and title; without a right axis the margin is the usual one
  assert.ok(l.r > 30 && l.yTitleXR > l.R);
  const one = layoutChart({ plot: { ...plot, right: undefined }, height: 170, yTitle: true }, 600);
  assert.equal(one.ytr, null);
  assert.equal(one.r, 12);
});

test('a second y axis grows its step until its data fits, and keeps a negative range', () => {
  const plot = { right: {}, series: [
    { name: 'a', pts: [[0, 0], [1, 10]] },
    { name: 'b', right: true, pts: [[0, -37], [1, 412]] },
  ] };
  const l = layoutChart({ plot, height: 170 }, 500);
  const [lo, hi] = [l.ytr.ticks[0], l.ytr.ticks.at(-1)];
  assert.ok(lo <= -37 && hi >= 412, `${lo} to ${hi}`);
  assert.ok([1, 2, 2.5, 5].some((m) => Math.abs(l.ytr.step / 10 ** Math.floor(Math.log10(l.ytr.step)) - m) < 1e-9));
  assert.equal(l.ytr.ticks.length, visible(l).length);
});
