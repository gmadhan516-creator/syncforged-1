import { Container, Graphics } from 'pixi.js';
import type { CanvasObjectSnapshot } from '../../doc/schema.ts';
import type { ShapeView } from './utils.ts';

export function createGroupView(): ShapeView {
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

      const key = `${w}|${h}`;
      if (key !== prevKey) {
        prevKey = key;
        gfx.clear();
        // Groups have no visible chrome until selected
        gfx.rect(0, 0, w, h).fill({ color: 0x000000, alpha: 0.001 });
      }
    },
    destroy() {
      container.destroy({ children: true });
    },
  };
}
