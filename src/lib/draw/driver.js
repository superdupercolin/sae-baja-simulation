import { font, alpha, cgSymbol } from './canvas.js';

export function driverStyle(part, C) {
  return { fill: alpha(part === 'seat' ? C.frame : C['ink-2'], part === 'seat' ? .22 : .38), stroke: alpha(C.ink, .65) };
}

export function drawDriver(ctx, driver, project, C) {
  ctx.save(); ctx.lineJoin = 'round';
  for (const shape of driver.shapes) {
    const style = driverStyle(shape.part, C);
    ctx.beginPath();
    shape.points.map(project).forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p));
    ctx.closePath(); ctx.fillStyle = style.fill; ctx.fill();
    ctx.strokeStyle = style.stroke; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.restore();
}

// Leaders separate the nearby CGs. Text stays in the viewport even on a phone or when zoomed.
export function drawCGLabel(ctx, p, label, driver, C, w, h) {
  ctx.save();
  ctx.font = font(C); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const width = ctx.measureText(label).width;
  const x = Math.max(6, Math.min(w - width - 6, p[0] + (driver ? 28 : -width - 28)));
  const y = Math.max(12, Math.min(h - 12, p[1] + (driver ? -28 : 28)));
  const color = driver ? C.accent : C.ink;
  ctx.strokeStyle = color; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(driver ? x : x + width, y); ctx.stroke();
  if (driver) {
    ctx.beginPath(); ctx.moveTo(p[0], p[1] - 6); ctx.lineTo(p[0] + 6, p[1]);
    ctx.lineTo(p[0], p[1] + 6); ctx.lineTo(p[0] - 6, p[1]); ctx.closePath();
    ctx.fillStyle = C.surface; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  } else cgSymbol(ctx, p, 6, C);
  ctx.fillStyle = alpha(C.surface, .9); ctx.fillRect(x - 3, y - 9, width + 6, 18);
  ctx.fillStyle = C.ink; ctx.fillText(label, x, y);
  ctx.restore();
}
