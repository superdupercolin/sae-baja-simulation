import { BoxGeometry, Group, LatheGeometry, SphereGeometry, Vector2, Vector3 } from 'three';
import { disposeObject, materials, mesh, parts } from '../car3d/parts.js';
import { buildWheel } from '../car3d/wheel.js';
import { buildCase } from './case.js';
import { buildCVT } from './cvt.js';
import { gearGeometry, meshPhase, webEnds, webPlate } from './gear.js';
import { driveStep } from './motion.js';

function ring(parent, y, inner, outer, depth, paint) {
  const h = depth / 2, b = Math.min(h * 0.22, (outer - inner) * 0.24);
  const profile = [[inner, -h], [outer - b, -h], [outer, b - h], [outer, h - b], [outer - b, h], [inner, h], [inner, -h]];
  mesh(parent, new LatheGeometry(profile.map(p => new Vector2(...p)), 48), paint).position.y = y;
}

function shaft(body, { x, r, front, back, grip }, extension, output, paint) {
  const rotor = new Group();
  body.add(rotor);
  rotor.position.x = x;
  const { tube, ball, finish } = parts(rotor);
  const start = extension ?? back - grip * 2.1;
  tube(new Vector3(0, start, 0), new Vector3(0, front + grip * 2.1, 0), r, paint.alloy);
  const y = front + 1.25 * grip;
  ring(rotor, y, r, r * 1.29, grip, paint.alloy);
  ring(rotor, y, r * 1.72, r * 2.04, grip, paint.rim);
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    ball(new Vector3(Math.cos(angle) * r * 1.5, y + grip * 0.22, Math.sin(angle) * r * 1.5), grip * 0.22, paint.rim);
  }
  if (output) {
    ring(rotor, back - grip * 1.2, r, r * 2.6, grip * 0.6, paint.steel);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, point = d => new Vector3(Math.cos(a) * 2 * r, back - grip * d, Math.sin(a) * 2 * r);
      tube(point(1.5), point(1.88), r * 0.23, paint.rim);
    }
  }
  finish();
  return rotor;
}

function engineBlock(body, { x, y, r }, belt, paint) {
  function block(width, depth, height, z, color) {
    mesh(body, new BoxGeometry(width * r, depth * r, height * r), color).position.set(x, y, z * r);
  }
  block(1.4, 1.08, 1, 0, paint.steel);
  block(0.98, 0.87, 0.85, 0.88, paint.alloy);
  for (let i = 0; i < 5; i++) block(1.22, 1, 0.064, 0.63 + i * 0.14, paint.steel);
  block(1.15, 1.02, 0.2, 1.36, paint.alloy);
  const { tube, finish } = parts(body);
  tube(new Vector3(x, y, 0), new Vector3(x, belt ? belt.y + belt.span * 0.2 : y + r, 0), r * 0.16, paint.alloy);
  finish();
}

export function buildDrive({ layout }) {
  const { shafts, wheels, gears, belt, engine, tire } = layout;
  const body = new Group(), paint = materials();
  const rotors = shafts.map((s, i) => shaft(body, s, !i && belt ? belt.y - belt.span * 0.2 : null, i === gears.length, paint));
  if (engine && !belt) {
    const { back, r } = shafts[0];
    ring(rotors[0], back - r, r, r * 1.65, r * 1.75, paint.steel);
    ring(rotors[0], back - r, r * 1.65, r * 1.75, r * 0.38, paint.alloy);
  }
  for (const { stage, i, teeth, module, face, y, d, body: web } of wheels) {
    const open = web?.pocket;
    const pinion = stage === i, rotor = rotors[i];
    const gear = mesh(rotor, gearGeometry(teeth, module, face, open ? web.inner : undefined), pinion ? paint.steel : paint.rim);
    gear.position.y = y;
    gear.rotation.x = Math.PI / 2;
    if (!pinion) gear.rotation.z = meshPhase(teeth);
    if (open) {
      for (const end of webEnds(web, face, web.bore)) mesh(rotor, new LatheGeometry(end.map(p => new Vector2(...p)), 96), paint.rim).position.y = y;
      const plate = mesh(rotor, webPlate(web, face), paint.rim);
      plate.position.y = y;
      plate.rotation.x = Math.PI / 2;
    }
    const root = d / 2 - 1.25 * module, bore = web ? web.bore : shafts[i].r;
    // a gear's spline is wider than a shaft that its bearing or pinion keeps thin: the shaft steps up to it inside the gear
    if (bore > shafts[i].r) {
      const { tube, finish } = parts(rotor);
      tube(new Vector3(0, y - face / 2, 0), new Vector3(0, y + face / 2, 0), bore, paint.alloy);
      finish();
    }
    const hub = web ? Math.min(web.hub * 0.92, Math.max(shafts[i].r * 1.8, bore * 1.15)) : Math.min(root * 0.8, shafts[i].r * 1.8);
    // the stage's color: a line on the rim, midway between the teeth and the opening
    const line = open ? (root + web.inner) / 2 : root * 0.95;
    const color = stage ? paint.rear : paint.front;
    for (const sign of [-1, 1]) {
      ring(rotor, y + sign * (face / 2 + 0.22 * module), bore, hub, 0.44 * module, color);
      ring(rotor, y + sign * (face / 2 + 0.02 * module), line - root * 0.02, line + root * 0.02, 0.04 * module, color);
    }
  }
  if (layout.differential) {
    const { housing, collar } = layout.differential;
    const rotor = rotors.at(-1), shaft = shafts.at(-1);
    mesh(rotor, new SphereGeometry(housing.r, 32, 20), paint.steel).position.y = housing.y;
    const { tube, finish } = parts(rotor);
    tube(new Vector3(0, shaft.front, 0), new Vector3(0, collar.y + collar.half + 5, 0), shaft.r, paint.alloy);
    finish();
    ring(rotor, collar.y, shaft.r, collar.r, 2 * collar.half, paint.gold);
  }
  let wheel;
  if (engine) {
    engineBlock(body, engine, belt, paint);
    wheel = buildWheel({ tireDia: 2 * tire.r, tireW: 0.72 * tire.r, rimDia: tire.r }, { ...paint, coat: paint.steel });
    body.add(wheel);
    wheel.position.set(tire.x, tire.y, 0);
  }
  const shift = belt && buildCVT(body, belt, paint);
  let palette, previous, engineAngle = 0, housing;   // housing: the case, built the first time it is shown
  return {
    body,
    matches: next => next.layout.key === layout.key,
    update({ C, ratio, motion, casing }) {
      if (palette !== C) {
        for (const material of Object.values(paint)) material.color.set(C[material.name]);
        palette = C;
      }
      if (casing && casing !== 'hidden' && !housing) {
        housing = buildCase(body, layout, paint);
        Object.assign(paint, housing.paint);
      }
      housing?.show(casing);
      if (motion && previous && motion.time > previous.time && motion.run === previous.run) {
        const step = driveStep(gears, motion.diameter, motion.row, motion.time - previous.time);
        rotors.forEach((r, i) => { r.rotation.y += step.shafts[i]; });
        engineAngle += step.engine;
        if (wheel) wheel.rotation.y = rotors.at(-1).rotation.y;
      }
      previous = motion;
      if (shift) shift(ratio, rotors[0].rotation.y, engineAngle);
    },
    dispose() { disposeObject(body); },
  };
}
