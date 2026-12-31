// The gearbox's case, for looks: no result reads it. One casting that closes round whatever gears and shafts driveLayout
// places, in two halves bolted at a waist, with a seat at each shaft's end. The front half holds the last stage and the
// back half the first; a single stage is split through the middle of its gears. Everything is swept from rounded
// sections, so the walls, the flange and the seats blend into each other.
import { BackSide, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Vector2, Vector3 } from 'three';
import { mesh, parts } from '../car3d/parts.js';

// The case's own dimensions, in shares of the largest gear's radius: the wall past the teeth, the flange past the wall,
// half the flange's thickness, a seat's rim, and the roundings.
const WALL = 0.085, FLANGE = 0.13, HALF = 0.05, RIM = 0.045, ROUND = 0.05, FILLET = 0.035, FOOT = 0.02;
const AROUND = FOOT + ROUND + 0.006;   // from a seat out to its wall, with a little flat between their roundings
const SCREW = { r: 0.032, washer: 0.043, height: 0.032, pitch: 1.2 };

// A gap across a gear's face that its colored ring fits in (model.js draws it 0.44 of a module proud).
const clear = (r, module) => Math.max(0.02 * r, 0.55 * module);

// Where everything goes. A half is { way, top, base, circles }: the height of its end and of its flange's face, measured
// along `way` (1 is toward the eye), and the circles (x, r) its wall is drawn round. A seat is a cup round what sits at a
// shaft's end ({ bore, floor }), a cover the shaft comes through, or a closed cover for one that ends inside.
export function caseShape({ R, shafts, wheels, gears, belt, engine }) {
  const two = gears.length > 1, last = shafts.length - 1, [input, output] = [shafts[0], shafts[last]];
  const wheel = stage => wheels.filter(w => w.stage === stage);
  const room = stage => clear(Math.max(...wheel(stage).map(w => w.r)), gears[stage].module);
  const half = two ? HALF * R : Math.min(HALF * R, gears[0].face * 0.2);
  // the waist: with two stages it lies between them, behind the output shaft's flange
  const waist = two
    ? output.back - Math.max(1.88 * output.grip + 0.01 * R, room(1) + 2 * half) + half
    : (output.front + output.back) / 2;
  const front = { way: 1, top: output.front + room(gears.length - 1), base: waist + half };
  const back = { way: -1, top: room(0) - input.back, base: half - waist };
  const cup = (i, half, bore, floor, top) => ({ i, x: shafts[i].x, way: half.way, r: shafts[i].r, bore, floor, top, core: bore });
  const cover = (i, half, face, end, reach) => {
    const { x, r } = shafts[i], top = Math.max(face + 0.02 * R, Math.min(face + reach, end));
    return { i, x, way: half.way, r, top, core: 1.7 * r, closed: end < top };
  };
  // a seat's rim and the foot it stands on, thinner where two seats on one face are close. Where the bearings themselves
  // run into each other (a large pinion on a small gear) the larger one's seat is for both.
  const space = (a, b) => 0.48 * (Math.abs(a.x - b.x) - a.core - b.core);
  const rims = list => list.filter(s => !list.some(o => o.core > s.core && space(o, s) < 0.008 * R)).map((s, _, kept) => {
    const near = kept.filter(o => o !== s).map(o => space(o, s));
    const wide = Math.min((RIM + FOOT) * R, ...near), foot = wide * FOOT / (RIM + FOOT);
    return { ...s, outer: s.core + wide - foot, foot };
  });
  // the front bearing sits in its cup with its face just inside the lip
  const bearing = (i, half) => {
    const { r, front: face, grip } = shafts[i], { module } = wheels.findLast(w => w.i === i);   // the gear nearest the eye
    // the cup's floor stays beyond the gear's colored ring (0.44 of a module proud); where a large module leaves no room for
    // a floor under the lip, the cup is open there
    const ring = 0.44 * module, floor = Math.max((ring + 0.75 * grip) / 2, ring + 0.05 * grip);
    return cup(i, half, 2.13 * r, floor < 1.6 * grip ? face + floor : null, face + 1.8 * grip);
  };
  const seats = { front: [], back: [] };
  for (let i = two ? 1 : 0; i <= last; i++) seats.front.push(bearing(i, front));
  if (two) seats.back.push(cover(1, back, back.top, 1.95 * shafts[1].grip - shafts[1].back, 0.08 * R));
  if (engine && !belt) seats.back.push(cup(0, back, 1.86 * input.r, null, back.top + 0.06 * R));
  else seats.back.push(cover(0, back, back.top, belt ? Infinity : 1.95 * input.grip - input.back, 0.08 * R));
  if (!two) {
    const { r, grip, back: face } = output, end = 0.84 * grip - face;
    seats.back.push(end > back.top + 0.02 * R ? cover(1, back, back.top, end, 0.08 * R)
      : cup(1, back, 2.72 * r, (0.44 * gears[0].module + 0.9 * grip) / 2 - face, back.top + 0.03 * R));
  }
  Object.assign(seats, { front: rims(seats.front), back: rims(seats.back) });

  // each half's wall: round its own gears and wide enough for its seats
  const round = (half, stage) => shafts.map(({ x }, i) => {
    const gear = wheel(stage).find(w => w.i === i), seat = seats[half === front ? 'front' : 'back'].find(s => s.i === i);
    return gear && { i, x, r: Math.max(gear.r + WALL * R, (seat?.outer ?? 0) + AROUND * R) };
  }).filter(Boolean);
  front.circles = round(front, gears.length - 1);
  back.circles = round(back, 0);
  // Two stages: the input shaft's front end comes out of the flange beside the front half, and the output shaft's back
  // end beside the back half. Where the gears leave no room there, that half goes round the shaft's end instead.
  if (two) {
    const beside = (half, seat) => Math.min(...half.circles.map(c => Math.abs(c.x - seat.x) - c.r)) - FILLET * R;
    const place = (half, list, seat, shown = true) => {
      const left = beside(half, seat) - seat.outer - 0.003 * R;
      if (left < 0.004 * R) half.circles.push({ i: seat.i, x: seat.x, r: seat.outer + AROUND * R });
      else if (shown) list.push({ ...seat, flange: true, foot: Math.min(seat.foot, left) });
    };
    // a bearing far down behind the flange stays inside
    const [lead] = rims([bearing(0, front)]);
    lead.top = Math.max(lead.top, front.base + 0.02 * R);
    place(front, seats.front, lead, input.front + 2.1 * input.grip > front.base - 0.15 * R);
    const { x, r } = output;
    const [tail] = rims([{ i: last, x, way: -1, r, bore: 1.25 * r, floor: back.base, top: back.base + 0.045 * R, core: 1.7 * r }]);
    place(back, seats.back, tail);
  }
  const circles = shafts.map(({ x }, i) => ({
    x, r: Math.max(0, ...[...front.circles, ...back.circles].filter(c => c.i === i).map(c => c.r)) + FLANGE * R,
  }));
  return { R, front, back, waist, half, circles, seats: [...seats.front, ...seats.back] };
}

// The convex outline round circles on the X axis, as directions with the center each belongs to. Moving out by an offset
// along the direction gives a parallel outline with the same points, which is what every sweep and face here shares.
function outline(circles) {
  const reach = (c, cos) => c.x * cos + c.r;
  const best = cos => circles.reduce((a, b) => (reach(b, cos) > reach(a, cos) ? b : a));
  const steps = 96, points = [];
  const add = (c, a) => points.push({ x: c.x, r: c.r, cos: Math.cos(a), sin: Math.abs(a - Math.PI) < 1e-9 ? 0 : Math.sin(a) });
  const angles = new Set(Array.from({ length: steps }, (_, i) => i * 2 * Math.PI / steps));
  // where the outline leaves one circle for another: both circles' points, with a straight side between
  for (const a of circles) for (const b of circles) {
    const cos = (a.r - b.r) / (b.x - a.x);
    if (a.x < b.x && Math.abs(cos) < 1 && reach(a, cos) >= reach(best(cos), cos) - 1e-9) {
      angles.add(Math.acos(cos)).add(2 * Math.PI - Math.acos(cos));
    }
  }
  for (const a of [...angles].sort((p, q) => p - q).filter((v, i, all) => !i || v - all[i - 1] > 2e-6)) {
    const from = best(Math.cos(a - 1e-6)), to = best(Math.cos(a + 1e-6));
    add(from, a);
    if (to !== from) add(to, a);
  }
  return points;
}
const loop = (points, offset) => points.map(p => new Vector2(p.x + (p.r + offset) * p.cos, (p.r + offset) * p.sin));

// A section [offset, height] with its corners rounded to the radius each gives, as points with the surface's normal. The
// surface is on the right of the path: up a wall, then in over its top.
function section(corners) {
  const points = [], list = corners.map(([o, h, round = 0]) => ({ o, h, round }));
  const way = (a, b) => { const l = Math.hypot(b.o - a.o, b.h - a.h); return { l, o: (b.o - a.o) / l, h: (b.h - a.h) / l }; };
  const put = (o, h, d) => points.push({ o, h, no: d.h, nh: -d.o });
  list.forEach((p, i) => {
    const before = list[i - 1] && way(list[i - 1], p), after = list[i + 1] && way(p, list[i + 1]);
    if (!before || !after) return put(p.o, p.h, before ?? after);
    const side = Math.sign(before.o * after.h - before.h * after.o), turn = Math.acos(Math.max(-1, Math.min(1, before.o * after.o + before.h * after.h)));
    const most = Math.min(before.l * (i === 1 ? 1 : 0.5), after.l * (i === list.length - 2 ? 1 : 0.5));
    const cut = Math.min(p.round * Math.tan(turn / 2), most), round = cut / Math.tan(turn / 2);
    if (!round) { put(p.o, p.h, before); return put(p.o, p.h, after); }
    const across = { o: -before.h * side, h: before.o * side };
    for (let k = 0; k <= 8; k++) {
      const a = turn * k / 8, sin = Math.sin(a), rest = 1 - Math.cos(a);
      put(p.o - before.o * cut + round * (sin * before.o + rest * across.o), p.h - before.h * cut + round * (sin * before.h + rest * across.h),
        { o: Math.cos(a) * before.o + sin * across.o, h: Math.cos(a) * before.h + sin * across.h });
    }
  });
  return points;
}

// The triangles, counterclockwise, between two lines of points that both run along X and meet at the upper one's ends.
function between(above, below) {
  const points = [...above.map(p => ({ p, top: true })), ...below.map(p => ({ p }))].sort((a, b) => a.p.x - b.p.x);
  const triangles = [], turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const add = (a, b, c) => triangles.push(turn(a.p, b.p, c.p) > 0 ? [a.p, b.p, c.p] : [a.p, c.p, b.p]);
  let open = points.slice(0, 2);   // points passed whose far side is not covered yet, all on one line
  for (const [i, next] of points.entries()) {
    if (i < 2) continue;
    const last = open.at(-1);
    if (next.top !== last.top || i === points.length - 1) {
      for (let k = 1; k < open.length; k++) add(open[k - 1], open[k], next);
      open = [last, next];
    } else {
      while (open.length > 1 && turn(open.at(-2).p, open.at(-1).p, next.p) * (next.top ? -1 : 1) > 0) add(open.at(-2), open.pop(), next);
      open.push(next);
    }
  }
  return triangles;
}

// Collects the casting's surfaces into one geometry, in the model's axes: outlines lie in XZ and heights run along Y.
function casting() {
  const position = [], normal = [], index = [];
  const vertex = (x, y, z, nx, ny, nz) => { position.push(x, y, z); normal.push(nx, ny, nz); return position.length / 3 - 1; };
  const triangle = (way, a, b, c) => index.push(a, ...(way > 0 ? [b, c] : [c, b]));
  return {
    // a section carried round an outline
    sweep(around, corners, way = 1) {
      const across = section(corners), n = around.length;
      const start = position.length / 3;
      for (const { o, h, no, nh } of across) for (const p of around) {
        vertex(p.x + (p.r + o) * p.cos, way * h, (p.r + o) * p.sin, no * p.cos, way * nh, no * p.sin);
      }
      for (let j = 1; j < across.length; j++) for (let i = 0; i < n; i++) {
        const a = start + (j - 1) * n + i, b = start + (j - 1) * n + (i + 1) % n;
        triangle(way, a, a + n, b);
        triangle(way, b, a + n, b + n);
      }
    },
    // a flat face with openings: every outline is mirrored about the shafts' plane, so one half is cut and drawn twice
    face(edge, holes, h, way) {
      const upper = points => points.filter(p => p.y >= 0).reverse();
      const above = upper(edge), below = holes.map(upper).sort((a, b) => a[0].x - b[0].x).flat();
      const triangles = between(above, below);
      for (const side of [1, -1]) for (const [a, b, c] of triangles) {
        const [i, j, k] = [a, b, c].map(p => vertex(p.x, way * h, side * p.y, 0, way, 0));
        triangle(way * side, i, k, j);
      }
    },
    // a curved rib between two seats on an end face: a low arch across, dipping along its length. Its ends follow the seats
    rib({ a, b, z, half, high, low, h, way, lap }) {
      const along = 24, over = 12, start = position.length / 3;
      for (let i = 0; i <= along; i++) for (let j = 0; j <= over; j++) {
        const u = i / along, v = 2 * j / over - 1, side = z + half * v;
        const x0 = a.x + Math.sqrt(a.outer ** 2 - side ** 2) - lap, x1 = b.x - Math.sqrt(b.outer ** 2 - side ** 2) + lap;
        const bell = (Math.cos(Math.PI * v) + 1) / 2, bellOf = -Math.PI * Math.sin(Math.PI * v) / 2;
        const dip = 4 * u * (1 - u), tall = high + (low - high) * dip, slope = (low - high) * 4 * (1 - 2 * u) / (x1 - x0);
        const n = new Vector3(-slope * bell, 1, -tall * bellOf / half).normalize();
        vertex(x0 + u * (x1 - x0), way * (h + tall * bell), side, n.x, way * n.y, n.z);
      }
      for (let i = 0; i < along; i++) for (let j = 0; j < over; j++) {
        const p = start + i * (over + 1) + j, q = p + over + 1;
        triangle(way, p, p + 1, q);
        triangle(way, q, p + 1, q + 1);
      }
    },
    geometry() {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
      g.setIndex(index);
      return g;
    },
  };
}

function seat(cast, { x, way, r, bore, floor, top, outer, foot, closed }, h, R) {
  const edge = 0.014 * R;
  const path = [[outer + foot, h], [outer, h, foot], [outer, top, edge]];
  if (bore) {
    path.push([bore, top, edge]);
    if (floor == null) path.push([bore, h - 0.01 * R]);
    else path.push([bore, floor], [r * 0.98, floor]);
  } else path.push([closed ? 0 : r * 0.98, top]);
  cast.sweep(outline([{ x, r: 0 }]), path, way);
}

export function caseGeometry(shape) {
  const { R, front, back, waist, half, circles, seats } = shape, cast = casting();
  const flange = outline(circles), edge = 0.018 * R, groove = Math.min(0.007 * R, half / 2), inside = -edge;   // the groove stays inside the flange
  const footOf = s => loop(outline([{ x: s.x, r: 0 }]), s.outer + s.foot);
  for (const part of [front, back]) {
    const { way, top, base } = part, wall = outline(part.circles), mine = seats.filter(s => s.way === way);
    const tall = top - base, round = Math.min(ROUND * R, tall * 0.5), fillet = Math.min(FILLET * R, tall * 0.4);
    cast.sweep(wall, [[fillet, base], [0, base, fillet], [0, top, round], [-round, top]], way);
    cast.face(loop(wall, -round), mine.filter(s => !s.flange).map(footOf), top, way);
    cast.face(loop(flange, inside), [loop(wall, fillet), ...mine.filter(s => s.flange).map(footOf)], base, way);
    for (const s of mine) seat(cast, s, s.flange ? base : top, R);
    const [a, b] = mine.filter(s => !s.flange).sort((p, q) => p.x - q.x);
    if (b && b.x - a.x - a.outer - b.outer > 0.05 * R) {
      const least = Math.min(a.outer, b.outer), high = 0.55 * (Math.min(a.top, b.top) - top);
      for (const side of [-1, 1]) cast.rib({ a, b, z: side * 0.55 * least, half: Math.min(0.1 * R, 0.42 * least), high, low: high * 0.45, h: top, way, lap: 0.01 * R });
    }
  }
  // the two flanges' edges, with a line between them where the halves meet
  cast.sweep(flange, [[inside, waist - half], [0, waist - half, edge], [0, waist - groove], [-3 * groove, waist - groove],
    [-3 * groove, waist + groove], [0, waist + groove], [0, waist + half, edge], [inside, waist + half]]);
  return cast.geometry();
}

// One size of screw, evenly spaced along the flange and mirrored about the shafts' plane.
export function screwPlaces({ R, circles }) {
  const path = loop(outline(circles), -0.47 * FLANGE * R), steps = path.map((p, i) => p.distanceTo(path[(i + 1) % path.length]));
  const length = steps.reduce((a, b) => a + b), n = 2 * Math.max(3, Math.min(5, Math.round(length / (2 * SCREW.pitch * R))));
  return Array.from({ length: n }, (_, k) => {
    let left = (k + 0.5) * length / n, i = 0;
    while (left > steps[i]) left -= steps[i++];
    return path[i].clone().lerp(path[(i + 1) % path.length], left / steps[i]);
  });
}

// Clear where a surface faces the eye and denser where it turns away, so the case's shape reads from its edges. The
// camera is orthographic: in view space the eye is along Z.
function glass(material, face, edge) {
  Object.assign(material, { transparent: true, depthWrite: false });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTurned;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTurned = normalMatrix * normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTurned;')
      .replace('#include <opaque_fragment>',
        `diffuseColor.a = mix(${face.toFixed(3)}, ${edge.toFixed(3)}, pow(1.0 - abs(normalize(vTurned).z), 2.0));\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `glass ${face} ${edge}`;
  return material;
}

// The case in its two finishes, over one geometry. Seen through, it is drawn after the gears in three passes: the far
// walls (one flat color, so their order can't show), then the near walls' depth alone, then the near walls, of which only
// the closest passes that depth. Nothing depends on the order of the triangles, from any angle.
export function buildCase(parent, layout, paint) {
  const shape = caseShape(layout), geometry = caseGeometry(shape), { R, waist, half } = shape;
  const root = new Group(), clearer = new Group();
  root.name = 'case';
  parent.add(root);
  const solid = mesh(root, geometry, paint.coat);
  const far = glass(new MeshBasicMaterial({ side: BackSide }), 0.05, 0.3), near = glass(paint.coat.clone(), 0.1, 0.75);
  far.name = paint.coat.name;
  far.color.copy(near.color);
  const depth = glass(paint.coat.clone(), 0.1, 0.75);   // the near walls' own program, so the depths are equal
  Object.assign(depth, { depthWrite: true, colorWrite: false });
  [far, depth, near].forEach((m, i) => { mesh(clearer, geometry, m).renderOrder = i + 1; });
  root.add(clearer);
  const { tube, finish } = parts(root), at = (p, y) => new Vector3(p.x, y, p.y);
  for (const p of screwPlaces(shape)) {
    tube(at(p, waist - half), at(p, waist + half), SCREW.r * 0.7 * R, paint.gold);
    for (const way of [-1, 1]) {
      const y = h => waist + way * (half + h * R);
      tube(at(p, y(0)), at(p, y(0.008)), SCREW.washer * R, paint.rim);
      tube(at(p, y(0.008)), at(p, y(0.008 + SCREW.height)), SCREW.r * R, paint.gold);
    }
  }
  finish();
  return {
    paint: { far, near },
    show(casing) {
      root.visible = casing === 'glass' || casing === 'solid';
      solid.visible = casing === 'solid';
      clearer.visible = casing === 'glass';
    },
  };
}
