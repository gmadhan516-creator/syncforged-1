import type { Container } from 'pixi.js';
import type { CanvasApp } from './app.ts';
import type { Bounds } from './shapes/utils.ts';

export interface CullableItem {
  container: Container;
  bounds: Bounds;
}

export interface CullingStats {
  total: number;
  visible: number;
}

export function getViewportWorldBounds(canvasApp: CanvasApp, marginPx = 48): Bounds {
  const w = canvasApp.app.screen.width;
  const h = canvasApp.app.screen.height;
  const tl = canvasApp.screenToWorld(-marginPx, -marginPx);
  const br = canvasApp.screenToWorld(w + marginPx, h + marginPx);
  return {
    x: Math.min(tl.x, br.x),
    y: Math.min(tl.y, br.y),
    w: Math.abs(br.x - tl.x),
    h: Math.abs(br.y - tl.y),
  };
}

export function applyViewportCulling(
  canvasApp: CanvasApp,
  items: Iterable<CullableItem>,
  marginPx = 48
): CullingStats {
  const vp = getViewportWorldBounds(canvasApp, marginPx);
  const vpRight = vp.x + vp.w;
  const vpBottom = vp.y + vp.h;

  let total = 0;
  let visible = 0;

  for (const item of items) {
    total++;
    const b = item.bounds;
    const isVisible =
      b.x + b.w >= vp.x && b.x <= vpRight && b.y + b.h >= vp.y && b.y <= vpBottom;
    if (item.container.visible !== isVisible) {
      item.container.visible = isVisible;
    }
    if (isVisible) visible++;
  }

  return { total, visible };
}
