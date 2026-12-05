import { Container, Graphics } from 'pixi.js';
import type { CanvasObjectSnapshot } from '../../doc/schema.ts';
import { parseHexColor, type ShapeView } from './utils.ts';

export function createRectView(): ShapeView {
  const container = new Container();
  const gfx = new Graphics();
  container.addChild(gfx);

  let prevKey = '';

  return {
    container,
    update(snap: CanvasObjectSnapshot) {
      const w = Math.max(12, snap.w);
      const h = Math.max(12, snap.h);

      container.pivot.set(w / 2, h / 2);
      container.position.set(snap.x + w / 2, snap.y + h / 2);
      container.rotation = (snap.rotation * Math.PI) / 180;
      container.alpha = snap.opacity;

      const key = `${w}|${h}|${snap.color}|${snap.fill}|${snap.stroke}|${snap.strokeWidth}|${snap.radius}|${snap.hasExplicitFill}|${snap.hasExplicitStroke}`;
      if (key !== prevKey) {
        prevKey = key;
        const r = Math.min(snap.radius, Math.min(w, h) / 2);
        gfx.clear();
        gfx.roundRect(0, 0, w, h, r);

        if (snap.fill !== 'none') {
          const fillColor = parseHexColor(snap.fill, 0x2563eb);
          const fillAlpha = snap.hasExplicitFill || snap.hasExplicitStroke ? 1 : 0.16;
          gfx.fill({ color: fillColor, alpha: fillAlpha });
        }

        if (snap.stroke !== 'none' && snap.strokeWidth > 0) {
          const strokeColor = parseHexColor(snap.stroke, 0x2563eb);
          gfx.stroke({ color: strokeColor, width: snap.strokeWidth, alpha: 0.96 });
        }
      }
    },
    destroy() {
      container.destroy({ children: true });
    },
  };
}
