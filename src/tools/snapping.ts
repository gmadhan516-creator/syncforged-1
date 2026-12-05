import { getOrderedObjectIds } from '../doc/api.ts';
import { objects, readObjectSnapshot } from '../doc/schema.ts';
import type { CanvasApp } from '../render/app.ts';
import { getViewportWorldBounds } from '../render/culling.ts';
import type { Bounds } from '../render/shapes/utils.ts';

export interface SnapTarget {
  id: string;
  xLines: number[]; // [left, cx, right]
  yLines: number[]; // [top, cy, bottom]
  bounds: Bounds;
}

export interface SnapGuide {
  axis: 'x' | 'y';
  pos: number;
  start: number;
  end: number;
}

export interface SnapMoveResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

export function collectViewportSnapTargets(
  canvasApp: CanvasApp,
  excludeIds: Set<string>
): SnapTarget[] {
  const vp = getViewportWorldBounds(canvasApp, 160);
  const vpR = vp.x + vp.w;
  const vpB = vp.y + vp.h;
  const targets: SnapTarget[] = [];

  for (const id of getOrderedObjectIds()) {
    if (excludeIds.has(id)) continue;
    const map = objects.get(id);
    if (!map) continue;
    const snap = readObjectSnapshot(map);
    if (!snap.visible || snap.type === 'group' || snap.type === 'arrow' || snap.type === 'line') {
      continue;
    }
    const inView =
      snap.x + snap.w >= vp.x && snap.x <= vpR && snap.y + snap.h >= vp.y && snap.y <= vpB;
    if (!inView) continue;

    targets.push({
      id,
      xLines: [snap.x, snap.x + snap.w / 2, snap.x + snap.w],
      yLines: [snap.y, snap.y + snap.h / 2, snap.y + snap.h],
      bounds: { x: snap.x, y: snap.y, w: snap.w, h: snap.h },
    });
  }

  return targets;
}

export function computeMoveSnap(
  movingBox: Bounds,
  targets: SnapTarget[],
  thresholdWorld: number
): SnapMoveResult {
  const myX = [movingBox.x, movingBox.x + movingBox.w / 2, movingBox.x + movingBox.w];
  const myY = [movingBox.y, movingBox.y + movingBox.h / 2, movingBox.y + movingBox.h];

  let bestDx = 0;
  let bestXDist = thresholdWorld + 0.001;
  let bestXLine: number | null = null;
  let bestXTarget: SnapTarget | null = null;

  let bestDy = 0;
  let bestYDist = thresholdWorld + 0.001;
  let bestYLine: number | null = null;
  let bestYTarget: SnapTarget | null = null;

  for (const t of targets) {
    for (const mx of myX) {
      for (const tx of t.xLines) {
        const d = Math.abs(tx - mx);
        if (d < bestXDist) {
          bestXDist = d;
          bestDx = tx - mx;
          bestXLine = tx;
          bestXTarget = t;
        }
      }
    }
    for (const my of myY) {
      for (const ty of t.yLines) {
        const d = Math.abs(ty - my);
        if (d < bestYDist) {
          bestYDist = d;
          bestDy = ty - my;
          bestYLine = ty;
          bestYTarget = t;
        }
      }
    }
  }

  const guides: SnapGuide[] = [];
  const snappedY = movingBox.y + (bestYLine !== null ? bestDy : 0);
  const snappedX = movingBox.x + (bestXLine !== null ? bestDx : 0);

  if (bestXLine !== null && bestXTarget) {
    guides.push({
      axis: 'x',
      pos: bestXLine,
      start: Math.min(snappedY, bestXTarget.bounds.y) - 16,
      end: Math.max(snappedY + movingBox.h, bestXTarget.bounds.y + bestXTarget.bounds.h) + 16,
    });
  }

  if (bestYLine !== null && bestYTarget) {
    guides.push({
      axis: 'y',
      pos: bestYLine,
      start: Math.min(snappedX, bestYTarget.bounds.x) - 16,
      end: Math.max(snappedX + movingBox.w, bestYTarget.bounds.x + bestYTarget.bounds.w) + 16,
    });
  }

  return {
    dx: bestXLine !== null ? bestDx : 0,
    dy: bestYLine !== null ? bestDy : 0,
    guides,
  };
}
