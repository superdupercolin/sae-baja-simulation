import test from 'node:test';
import assert from 'node:assert/strict';
import { gearGeometry, meshPhase } from '../src/lib/drive3d/gear.js';

function outline(teeth, module, face) {
  const geometry = gearGeometry(teeth, module, face);
  const p = geometry.attributes.position;
  const outside = module * (teeth / 2 + 1);
  geometry.computeBoundingBox();
  assert.equal(geometry.boundingBox.max.z, face / 2);
  assert.equal(geometry.boundingBox.min.z, -face / 2);
  const edges = [];
  const index = geometry.index;
  for (let triangle = 0; triangle < index.count; triangle += 3) {
    const i = index.getX(triangle);
    if (p.getZ(index.getX(triangle + 1)) !== p.getZ(i)) continue;
    if (p.getZ(i) >= 0 || p.getZ(index.getX(triangle + 2)) <= 0) continue;
    const x = p.getX(i);
    const y = p.getY(i);
    const radius = Math.hypot(x, y);
    assert.ok(radius <= outside + 0.0001);
    if (radius > module * (teeth / 2 - 1.3)) edges.push([x, y, p.getX(index.getX(triangle + 1)), p.getY(index.getX(triangle + 1))]);
  }
  assert.equal(edges.filter(([x, y]) => Math.abs(Math.hypot(x, y) - outside) < 0.0001).length, teeth * 3);
  assert.ok(edges.some(([x, y]) => x === outside && y === 0));
  return edges;
}

function rotate(edges, angle, center, cutoff) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const result = [];
  for (const [x, y, u, v] of edges) {
    const a = x * c - y * s;
    const b = u * c - v * s;
    if (center ? Math.min(a, b) <= -cutoff : Math.max(a, b) >= cutoff) result.push([a + center, x * s + y * c, b + center, u * s + v * c]);
  }
  return result;
}

function crosses([x, y, u, v], [a, b, c, d]) {
  const side = (px, py) => (u - x) * (py - y) - (v - y) * (px - x);
  const other = (px, py) => (c - a) * (py - b) - (d - b) * (px - a);
  return side(a, b) * side(c, d) < 0 && other(x, y) * other(u, v) < 0;
}

test('driven gear presents a gap on its negative X axis', () => {
  for (const teeth of [8, 17, 48, 67]) {
    assert.ok(Math.abs(Math.cos((Math.PI - meshPhase(teeth)) * teeth) + 1) < 1e-10);
  }
});

for (const [driver, driven, module, face] of [[20, 66, 2, 41], [18, 48, 4, 39], [17, 37, 3, 15], [12, 12, 1.25, 8], [100, 239, 10, 100], [11, 37, 3, 15], [8, 240, 1, 5]]) {
  test(`${driver}:${driven} tooth outlines clear throughout one mesh cycle`, () => {
    const pinion = outline(driver, module, face);
    const gear = outline(driven, module, face);
    const distance = module * (driver + driven) / 2;
    for (let i = 0; i < 80; i++) {
      const turn = i * Math.PI / 40;
      const first = rotate(pinion, turn / driver, 0, module * (driver / 2 - 1));
      const second = rotate(gear, meshPhase(driven) - turn / driven, distance, module * (driven / 2 - 1));
      assert.ok(first.length > 0 && second.length > 0);
      for (const a of first) {
        for (const b of second) assert.ok(!crosses(a, b), `overlap at sample ${i}`);
      }
    }
  });
}
