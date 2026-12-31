// The case in three.js: each half's surface colored by the stress shown, bent by its movement, slid along the shafts and
// cut, all in the vertex and fragment programs, so a setting changes numbers and never the meshes (a cut's faces aside).
import { BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Group, LinearFilter, LineSegments, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';
import { disposeObject } from '../car3d/parts.js';
import { rampColor } from './ramp.js';
import { shiftOf } from './view.js';

const VERTEX = `
attribute vec3 move;
attribute float stress;
uniform float amplify, shift;
uniform vec4 cut;
varying float vStress, vCut;
varying vec3 vTurned;
void main() {
  vStress = stress;
  vCut = dot(cut.xyz, position) - cut.w;
  vTurned = normalMatrix * normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + amplify * move + vec3(0.0, shift, 0.0), 1.0);
}`;
// The stress is interpolated over the triangle, then colored. The light only shades it a little: the color is the reading.
const SURFACE = `
uniform float top;
uniform sampler2D ramp;
varying float vStress, vCut;
varying vec3 vTurned;
void main() {
  if (vCut > 0.0) discard;
  vec3 n = normalize(vTurned) * (gl_FrontFacing ? 1.0 : -1.0);
  float light = 0.60 + 0.40 * max(0.0, dot(n, normalize(vec3(-0.45, 0.8, 0.55)))) + 0.10 * max(0.0, n.z);
  float share = clamp(vStress / top, 0.0, 1.0);
  gl_FragColor = vec4(texture2D(ramp, vec2((share * 255.0 + 0.5) / 256.0, 0.5)).rgb * light, 1.0);
}`;
const PLAIN = `
uniform vec3 color;
void main() { gl_FragColor = vec4(color, 1.0); }`;

function rampTexture() {
  const data = new Uint8Array(4 * 256);
  for (let i = 0; i < 256; i++) data.set([...rampColor(i / 255), 255], 4 * i);
  const texture = new DataTexture(data, 256, 1);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
const plain = (hex) => { const { r, g, b } = new Color().setStyle(hex, ''); return new Vector3(r, g, b); };

export function buildStress({ surface }) {
  const { positions, index, cases, parts } = surface, body = new Group(), ramp = rampTexture();
  const common = { amplify: { value: 0 }, cut: { value: new Vector4(0, 0, 0, 1) }, top: { value: 1 }, ramp: { value: ramp } };
  const face = { value: new Vector3() }, line = { value: new Vector3() };
  const whole = new BufferGeometry();
  whole.setAttribute('position', new BufferAttribute(positions, 3));
  whole.setIndex(new BufferAttribute(index, 1));
  whole.computeVertexNormals();
  const data = cases.map(({ stress, move }) => ({ stress: new BufferAttribute(stress, 1), move: new BufferAttribute(move, 3) }));
  const uncut = { value: new Vector4(0, 0, 0, 1) };
  const halves = parts.map((part) => {
    const shift = { value: 0 }, geometry = new BufferGeometry(), [first, count] = part.triangles;
    geometry.setAttribute('position', whole.attributes.position);
    geometry.setAttribute('normal', whole.attributes.normal);
    geometry.setIndex(new BufferAttribute(index.slice(3 * first, 3 * (first + count)), 1));
    const program = (fragmentShader, uniforms) => new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: { ...common, shift, ...uniforms } });
    const mesh = new Mesh(geometry, program(SURFACE)), cap = new Mesh(new BufferGeometry(), program(PLAIN, { color: face, cut: uncut })), rim = new LineSegments(new BufferGeometry(), program(PLAIN, { color: line, cut: uncut }));
    // both faces: from behind, a cut face is still the metal it cuts
    Object.assign(cap.material, { side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    for (const o of [mesh, cap, rim]) { o.frustumCulled = false; body.add(o); }
    return { part, shift, mesh, cap, rim };
  });

  // The cut faces' points, each partway along an edge of the surface: its place and movement are the edge's there.
  function fill({ cap, rim }, { points, triangles, edges }, { move }) {
    const at = (list) => { const out = new Float32Array(3 * points.length); points.forEach(({ a, b, t }, i) => { for (let k = 0; k < 3; k++) out[3 * i + k] = list[3 * a + k] + t * (list[3 * b + k] - list[3 * a + k]); }); return new BufferAttribute(out, 3); };
    const position = at(positions), moved = at(move);
    for (const [o, list] of [[cap, triangles], [rim, edges]]) {
      o.geometry.dispose();
      o.geometry = new BufferGeometry();
      o.geometry.setAttribute('position', position);
      o.geometry.setAttribute('move', moved);
      o.geometry.setIndex(list);
    }
  }
  let filled, of, k;
  return {
    body,
    matches: (next) => next.surface === surface,
    update({ shown, C }) {
      const { cut, faces } = shown;
      if (k !== shown.k) {
        for (const { mesh } of halves) { mesh.geometry.setAttribute('stress', data[shown.k].stress); mesh.geometry.setAttribute('move', data[shown.k].move); }
        k = shown.k;
      }
      if (faces && (filled !== faces || of !== k)) {
        halves.forEach((half, i) => fill(half, faces[i], cases[k]));
        [filled, of] = [faces, k];
      }
      common.amplify.value = shown.amplify;
      common.top.value = shown.top;
      face.value.copy(plain(C.axis));
      line.value.copy(plain(C.ink));
      if (cut) common.cut.value.set(...[0, 1, 2].map((a) => (a === cut.axis ? cut.side : 0)), cut.side * cut.at);
      else common.cut.value.set(0, 0, 0, 1);
      for (const { part, shift, cap, rim } of halves) {
        shift.value = shiftOf(part, shown.apart, surface);
        cap.visible = rim.visible = !!faces;
      }
    },
    dispose() { ramp.dispose(); whole.dispose(); disposeObject(body); },
  };
}
