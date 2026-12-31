// The 2D overlay owns size, orbit and annotations. Match its orthographic projection exactly,
// rendering beneath it only when a pose, camera, design, palette or viewport size changes.
import {
  BufferGeometry, DataTexture, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, LineBasicMaterial,
  LinearFilter, LineSegments, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer,
} from 'three';
import { buildStress } from '../caseStress/model.js';
import { buildDrive } from '../drive3d/model.js';
import { buildModel } from './model.js';
import { disposeObject, mesh } from './parts.js';

export function aimCamera(camera, { cam, Pw, sc, w, h, layout }) {
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const right = new Vector3(sy, cy, 0), up = new Vector3(-cy * sp, sy * sp, cp);
  const eye = new Vector3().crossVectors(right, up);
  const [x, y] = Pw([0, 0, 0]);
  // The gearbox is in millimeters and can span several meters.
  const distance = layout ? Math.max(1000, 10 * layout.R) : 1000;
  camera.far = distance * 2;
  camera.position.copy(eye).multiplyScalar(distance);
  camera.up.copy(up);
  camera.lookAt(0, 0, 0);
  Object.assign(camera, { left: -x / sc, right: (w - x) / sc, top: y / sc, bottom: (y - h) / sc });
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// A soft contact patch under each tire and a broad one under the chassis. Keeping
// them on the world grid avoids a second, full-resolution shadow pass during playback.
function shadowMap() {
  const n = 64, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const r = Math.hypot(i % n - 31.5, Math.floor(i / n) - 31.5) / 32;
    data[4 * i + 3] = 255 * Math.max(0, 1 - r * r) ** 3;
  }
  const texture = new DataTexture(data, n, n);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function floor({ grid, items }) {
  const root = new Group(), geometry = new BufferGeometry();
  const { x0, x1, y } = grid, lines = [];
  for (let x = x0; x <= x1; x += 6) lines.push(x, -y, 0, x, y, 0);
  for (let j = -Math.floor(y / 6) * 6; j <= y; j += 6) lines.push(x0, j, 0, x1, j, 0);
  geometry.setAttribute('position', new Float32BufferAttribute(lines, 3));
  const gridLines = new LineBasicMaterial({ transparent: true, opacity: 0.24, depthWrite: false });
  root.add(new LineSegments(geometry, gridLines));
  const map = shadowMap(), plane = new PlaneGeometry();
  function patch(width, height, opacity) {
    const shadow = mesh(root, plane, new MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false }));
    shadow.scale.set(width, height, 1);
    return shadow;
  }
  const body = patch((x1 - x0) * 1.5, y * 2.3, 0.23);
  body.position.x = (x0 + x1) / 2;
  const contacts = items?.flatMap(({ g }) => ['L', 'R'].map(side => ({
    side, shadow: patch(g.tireDia * 1.45, g.tireW * 3.2, 0.48),
  })));
  return {
    root,
    update({ items, xform, C }) {
      gridLines.color.set(C.axis);
      const world = p => xform ? xform(p) : p;
      body.material.opacity = 0.23 / (1 + Math.max(0, world([body.position.x, 0, 0])[2]) / 12);
      contacts?.forEach(({ side, shadow }, i) => {
        const { xo, cur } = items[Math.floor(i / 2)], [x, y, z] = cur[side].cp;
        const p = world([x + xo, y, z]);
        shadow.position.set(p[0], p[1], 0);
        shadow.material.opacity = 0.48 / (1 + Math.abs(p[2]) / 4);
      });
    },
  };
}

export function createViewport(overlay, available) {
  const canvas = overlay.ownerDocument.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!context) return null;
  const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true });
  renderer.setClearColor(0, 0);
  canvas.className = 'viewport__solid';
  canvas.setAttribute('aria-hidden', 'true');
  overlay.before(canvas);

  const scene = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2000);
  const sky = new HemisphereLight(0xf3f7ff, 0xc1a896, 1.64);
  sky.position.set(0, 0, 1);
  const key = new DirectionalLight(0xfff3e4, 1.93);
  const rim = new DirectionalLight(0xe2edff, 1.34);
  scene.add(sky, key, rim);
  let model, ground;
  let last, failed = false;
  const lost = e => { e.preventDefault(); canvas.hidden = true; last = null; available(null); };
  const restored = () => { last = null; if (!failed) available(view); };
  // What a picture depends on. Hover, a pick or a parent re-render change none of it, so they draw nothing.
  const same = (a, b) => a && a.length === b.length && a.every((x, i) => x === b[i]);
  const inputs = (data, ratio) => {
    const { cam, Pw, sc, w, h, C, placed, driver, margins, xform, items, grid } = data;
    const [x, y] = Pw([0, 0, 0]);
    const common = [cam.yaw, cam.pitch, x, y, sc, w, h, ratio, C];
    if (data.surface) return [...common, data.surface, data.shown];
    if (data.layout) return [...common, data.layout.key, data.casing, data.ratio, data.motion?.run, data.motion?.time];
    return [...common, placed, driver, margins, xform, grid.x0, grid.x1, grid.y,
      ...(items ?? []).flatMap(it => [it.g, it.xo, it.cur])];
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);

  const paint = (data, ratio) => {
    const { w, h } = data;
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setDrawingBufferSize(w, h, ratio);
    }
    if (!model?.matches(data)) {
      model?.dispose();
      if (ground) disposeObject(ground.root);
      model = data.surface ? buildStress(data) : data.layout ? buildDrive(data) : buildModel(data);
      ground = data.surface || data.layout ? null : floor(data);
      scene.add(model.body);
      if (ground) scene.add(ground.root);
    }
    model.update(data);
    ground?.update(data);
    aimCamera(camera, data);
    key.position.set(-0.55, 0.94, 0.92).applyQuaternion(camera.quaternion);
    rim.position.set(0.5, 0.75, -1).applyQuaternion(camera.quaternion);
    renderer.render(scene, camera);
    canvas.hidden = false;
  };

  const view = {
    draw(data) {
      if (failed) return;
      try {
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const now = inputs(data, ratio);
        if (same(last, now) && !canvas.hidden) return;
        paint(data, ratio);
        last = now;
      } catch (error) {
        // Keep the 2D fallback for the rest of this viewport’s lifetime.
        failed = true;
        canvas.hidden = true;
        available(null);
        console.warn('Solid 3D view turned off:', error);
      }
    },
    hide() { canvas.hidden = true; last = null; },
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      model?.dispose();
      if (ground) disposeObject(ground.root);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
  return view;
}
