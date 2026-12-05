import { Container, Graphics } from 'pixi.js';
import type { CanvasObjectSnapshot } from '../../doc/schema.ts';
import { parseHexColor, type ShapeView } from './utils.ts';

export function createStrokeView(): ShapeView {
  const container = new Container();
  const gfx = new Graphics();
  container.addChild(gfx);

  let prevKey = '';

  return {
    container,
    update(snap: CanvasObjectSnapshot) {
      const w = Math.max(4, snap.w);
      const h = Math.max(4, snap.h);

      container.pivot.set(w / 2, h / 2);
      container.position.set(snap.x + w / 2, snap.y + h / 2);
      container.rotation = (snap.rotation * Math.PI) / 180;
      container.alpha = snap.opacity;

      const pts = snap.points ?? [];
      const strokeHex = snap.hasExplicitStroke ? snap.stroke : snap.color;
      const strokeW = Math.max(1, snap.strokeWidth || 3.5);
      const key = `${pts.length}|${w}|${h}|${strokeHex}|${strokeW}`;

      if (key === prevKey) return;
      prevKey = key;

      const color = parseHexColor(strokeHex === 'none' ? snap.color : strokeHex, 0x171717);
      gfx.clear();

      if (pts.length < 2) return;

      let maxDx = 0;
      let maxDy = 0;
      for (let i = 0; i < pts.length; i += 2) {
        if (pts[i] > maxDx) maxDx = pts[i];
        if (pts[i + 1] > maxDy) maxDy = pts[i + 1];
      }

      const scaleX = maxDx > 1 ? w / maxDx : 1;
      const scaleY = maxDy > 1 ? h / maxDy : 1;

      if (pts.length === 2) {
        gfx.circle(pts[0] * scaleX, pts[1] * scaleY, Math.max(1.5, strokeW * 0.65)).fill({ color, alpha: 1 });
        return;
      }

      gfx.moveTo(pts[0] * scaleX, pts[1] * scaleY);
      for (let i = 2; i < pts.length; i += 2) {
        gfx.lineTo(pts[i] * scaleX, pts[i + 1] * scaleY);
      }
      gfx.stroke({ color, width: strokeW, cap: 'round', join: 'round', alpha: 0.96 });
    },
    destroy() {
      container.destroy({ children: true });
    },
  };
}
