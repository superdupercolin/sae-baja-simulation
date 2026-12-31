import { Group } from 'three';
import { buildDriver } from './driver.js';
import { layoutFor } from '../powertrain.js';
import { buildAxle } from './suspension.js';
import { buildChassis } from './chassis.js';
import { buildPowertrain } from './powertrain.js';
import { disposeObject, materials, v } from './parts.js';

// playbackFrame already owns the pitch, roll and heave. Sample its rigid transform on the
// origin and unit axes so every part follows it, including the seat and all four corners.
export function poseBody(body, xform) {
  if (!xform) body.matrix.identity();
  else {
    const origin = v(xform([0, 0, 0]));
    const axis = p => v(xform(p)).sub(origin);
    body.matrix.makeBasis(axis([1, 0, 0]), axis([0, 1, 0]), axis([0, 0, 1])).setPosition(origin);
  }
  body.matrixWorldNeedsUpdate = true;
}

export function buildModel({ placed, driver, items }) {
  const body = new Group(), paint = materials();
  body.matrixAutoUpdate = false;
  const frameColors = buildChassis(body, placed, paint, !items);
  if (driver) buildDriver(body, driver, paint, items?.find(it => it.ax === 'front'));
  const hub = items?.find(it => it.ax === 'rear')?.M.sw0.s0.wc[2], layout = hub ? layoutFor(placed, hub) : null;
  if (layout) buildPowertrain(body, layout, hub, paint);
  const axles = items?.map(item => buildAxle(body, item, paint, layout ?? undefined));
  let palette;
  return {
    body,
    matches: next => next.placed === placed && next.driver === driver &&
      next.items?.length === items?.length && (!items || items.every((it, i) => it.g === next.items[i].g && it.xo === next.items[i].xo)),
    update({ C, margins, items, xform }) {
      if (palette !== C) {
        for (const material of Object.values(paint)) material.color.set(C[material.name]);
        palette = C;
      }
      frameColors(C, margins);
      poseBody(body, xform);
      axles?.forEach((pose, i) => pose(items[i].cur));
    },
    dispose() { disposeObject(body); },
  };
}
