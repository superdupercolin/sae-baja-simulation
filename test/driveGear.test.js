import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultCurve, defaults, gearbox, gearBody, gearMass, SPOKES, windowArea } from '../src/engine/drivetrain.js';
import { ShapeUtils } from 'three';
import { gearGeometry, meshPhase, plateBevel, plateEdges, webEnds, webPlate, webProfile, windowOutline } from '../src/lib/drive3d/gear.js';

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

test('the driven gears weigh what the stress study\'s solid models do, and the mass has no steps', () => {
  const { gears } = gearbox(defaults, defaultCurve);
  const pinions = gears.reduce((s, g) => s + 7850e-9 * Math.PI / 4 * g.dp ** 2 * g.face, 0);
  // the study's CAD masses with teeth, blends and splines: 3.71 kg (48T), 1.98 kg (66T)
  assert.ok(Math.abs(gearMass(gears) - pinions - 5.69) < 0.06, `${gearMass(gears) - pinions} kg`);
  for (const key of ['module1', 'module2', 'face1', 'face2']) {
    let last = 0;
    for (let k = 0.2; k <= 2.5; k += 0.005) {
      const mass = gearMass(gearbox({ ...defaults, [key]: defaults[key] * k }, defaultCurve).gears);
      assert.ok(mass > last && (!last || mass - last < 0.13), `${key} × ${k.toFixed(3)}: ${last} to ${mass} kg`);
      last = mass;
    }
  }
});

test('a gear\'s web and hub stay inside its rim and face, for any gear the tools accept', () => {
  for (const teeth of [8, 12, 20, 48, 66, 240]) for (const module of [0.5, 2, 4, 12]) for (const face of [3, 12, 39, 200]) {
    const body = gearBody(teeth * module, module, face), root = teeth * module / 2 - 1.25 * module;
    assert.ok(0 < body.bore && body.bore < body.hub && body.hub <= body.inner && body.inner < root && body.web <= face);
    assert.equal(body.pocket, body.inner - body.hub > 0.5 && face - body.web > 0.5);
    if (!body.pocket) continue;
    const profile = webProfile(body, face, body.bore);
    assert.ok(profile.every(([r, y]) => Number.isFinite(r) && r >= body.bore - 1e-9 && r <= body.inner + 0.2 + 1e-9 && Math.abs(y) <= face / 2 + 1e-9));
    assert.ok(Math.abs(2 * Math.min(...profile.map(([, y]) => Math.abs(y))) - body.web) < 1e-6, 'the web is as thick as the body says');
    assert.ok(profile[0][1] < 0 && profile.at(-1)[1] > 0, 'drawn from the back face to the front, so its faces point outward');
  }
});

test('the web\'s windows stay on its flat, clear of each other, and open as much as the mass takes off', () => {
  let windows = 0;
  for (const teeth of [8, 12, 20, 33, 44, 48, 52, 66, 240]) for (const module of [0.5, 2, 4, 12]) for (const face of [3, 6, 7, 12, 20, 39, 200]) {
    const body = gearBody(teeth * module, module, face), name = `${teeth}T, module ${module}, ${face} mm`;
    assert.equal(body.open > 0, body.pocket, `${name}: windows are drawn and weighed together`);
    if (!body.pocket) continue;
    windows++;
    const outline = windowOutline(body), polar = outline.map(p => [p.length(), p.angle()]);
    assert.ok(body.hub < body.from && body.from < body.to && body.to < body.inner && body.open > 0 && body.open <= 1, name);
    assert.ok(polar.every(([r]) => r > body.from - 1e-6 && r < body.to + 1e-6), name);
    assert.ok(ShapeUtils.area(outline) < 0, `${name}: a hole runs clockwise`);
    // the spoke left between this window and the next, at every radius
    for (let i = 0; i < 20; i++) {
      const r = body.from + (body.to - body.from) * (i + 0.5) / 20;
      const angles = [];
      for (const [k, p] of outline.entries()) {
        const q = outline[(k + 1) % outline.length], a = p.length(), b = q.length();
        if ((a - r) * (b - r) < 0) { const t = (r - a) / (b - a), x = p.clone().lerp(q, t); angles.push(Math.atan2(x.y, x.x)); }
      }
      const width = Math.abs(angles[0] - angles[1]), open = Math.min(width, 2 * Math.PI - width);
      assert.equal(angles.length, 2, name);
      assert.ok(open < 0.65 * 2 * Math.PI / SPOKES, `${name}: spokes left at ${r}`);
    }
    // a bevel never carries a window's edge across the plate's (a shallow ring: 44T, module 2, 20 mm)
    const edges = plateEdges(body, face), bevel = plateBevel(body, face);
    assert.ok(bevel >= 0 && bevel <= 0.5 && body.from - bevel > edges.hub + bevel && body.to + bevel < edges.rim - bevel, `${name}: bevel ${bevel}`);
    // the flat of the web lies between the hub's and the rim's sides, and meets both
    const plate = webPlate(body, face), radii = [];
    for (let i = 0; i < plate.attributes.position.count; i++) radii.push(Math.hypot(plate.attributes.position.getX(i), plate.attributes.position.getY(i)));
    assert.ok(radii.every(Number.isFinite), name);
    const [hub, rim] = webEnds(body, face, body.bore).map(end => end.map(([r]) => r));
    assert.ok(Math.min(...radii) > body.hub && Math.min(...radii) < Math.max(...hub), name);
    assert.ok(Math.max(...radii) < body.inner && Math.max(...radii) > Math.min(...rim), name);
  }
  assert.ok(windows > 60, `${windows} gears with windows`);
});

test('the mass takes off the area the windows are drawn with, and none where none are drawn', () => {
  const uncut = ({ dp, dg, module, face }) => {
    const { hub, bore, inner, web } = gearBody(dg, module, face);
    return 7850 * Math.PI * ((dp / 2) ** 2 * face + ((dg / 2) ** 2 - inner ** 2 + hub ** 2 - bore ** 2) * face + (inner ** 2 - hub ** 2) * web) * 1e-9;
  };
  const { gears } = gearbox(defaults, defaultCurve);
  const cases = [...gears.map(({ dg, module, face }) => [dg, module, face]), [96, 2, 7], [104, 2, 6.5], [104, 2, 12], [88, 2, 20], [120, 2, 8]];
  for (const [dg, module, face] of cases) {
    const body = gearBody(dg, module, face), name = `${dg} mm, module ${module}, ${face} mm`;
    const gear = { dp: dg / 3, dg, module, face }, drawn = -SPOKES * ShapeUtils.area(windowOutline(body));
    assert.ok(Math.abs(windowArea(body) - drawn) < 0.04 * drawn, `${name}: ${windowArea(body)} against ${drawn} mm²`);
    assert.ok(Math.abs(uncut(gear) - gearMass([gear]) - 7850 * windowArea(body) * body.web * 1e-9) < 1e-12, name);
  }
  // 5.5 mm of face on a 5 mm web has no pocket, so it is drawn solid and weighs solid
  const solid = { dp: 44, dg: 132, module: 2, face: 5.5 };
  assert.equal(gearBody(132, 2, 5.5).pocket, false);
  assert.ok(Math.abs(gearMass([solid]) - uncut(solid)) < 1e-12);
});
