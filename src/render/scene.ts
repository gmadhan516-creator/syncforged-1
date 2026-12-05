import type { Container } from 'pixi.js';
import type * as Y from 'yjs';
import {
  objects,
  order,
  readObjectSnapshot,
  type CanvasObjectSnapshot,
  type ShapeType,
} from '../doc/schema.ts';
import { getOrderedObjectIds } from '../doc/api.ts';
import type { CanvasApp } from './app.ts';
import { createNoteView } from './shapes/note.ts';
import { createRectView } from './shapes/rect.ts';
import { createEllipseView } from './shapes/ellipse.ts';
import { createArrowView, resolveArrowEndpoints } from './shapes/arrow.ts';
import { createStrokeView } from './shapes/stroke.ts';
import { createFrameView, type FrameShapeView } from './shapes/frame.ts';
import { createTextView } from './shapes/text.ts';
import { createGroupView } from './shapes/group.ts';
import { createLineView } from './shapes/line.ts';
import type { Bounds, ShapeView } from './shapes/utils.ts';
import { applyViewportCulling, type CullingStats } from './culling.ts';

interface ViewEntry {
  type: ShapeType;
  view: ShapeView;
  snap: CanvasObjectSnapshot;
  container: Container;
  bounds: Bounds;
  mountedParentId: string | null;
}

export interface SceneController {
  syncNow(): void;
  hitTest(worldX: number, worldY: number, tolerance?: number): string | null;
  hitTestShapeForSnap(worldX: number, worldY: number, excludeId?: string): string | null;
  hitTestFrameAt(worldX: number, worldY: number, excludeIds?: Set<string>): string | null;
  getObjectBounds(id: string): Bounds | null;
  getViewContainer(id: string): Container | null;
  getCullingStats(): CullingStats;
  setEditingNoteId(id: string | null): void;
  onAfterSync(listener: () => void): () => void;
  getObjectCount(): number;
  destroy(): void;
}

function createViewForType(type: ShapeType): ShapeView {
  switch (type) {
    case 'note':
      return createNoteView();
    case 'rect':
      return createRectView();
    case 'ellipse':
      return createEllipseView();
    case 'arrow':
      return createArrowView(true);
    case 'line':
      return createLineView();
    case 'stroke':
      return createStrokeView();
    case 'frame':
      return createFrameView();
    case 'text':
      return createTextView();
    case 'group':
      return createGroupView();
  }
}

function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function toLocalRotatedPoint(
  wx: number,
  wy: number,
  snap: CanvasObjectSnapshot
): { x: number; y: number } {
  if (!snap.rotation) return { x: wx, y: wy };
  const cx = snap.x + snap.w / 2;
  const cy = snap.y + snap.h / 2;
  const rad = (-snap.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = wx - cx;
  const dy = wy - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

export function createSceneController(canvasApp: CanvasApp): SceneController {
  const views = new Map<string, ViewEntry>();
  const dirtyIds = new Set<string>();
  const removedIds = new Set<string>();
  const afterSyncListeners = new Set<() => void>();

  let orderDirty = true;
  let editingNoteId: string | null = null;
  let lastCullingStats: CullingStats = { total: 0, visible: 0 };

  function resolveEndpointBounds(id: string): Bounds | undefined {
    const map = objects.get(id);
    if (!map) return undefined;
    const snap = readObjectSnapshot(map);
    if (snap.type === 'arrow' || snap.type === 'line') return undefined;
    return { x: snap.x, y: snap.y, w: snap.w, h: snap.h };
  }

  function computeSnapshotBounds(snap: CanvasObjectSnapshot): Bounds {
    if (snap.type === 'arrow' || snap.type === 'line') {
      const { x1, y1, x2, y2 } = resolveArrowEndpoints(snap, resolveEndpointBounds);
      return {
        x: Math.min(x1, x2) - 16,
        y: Math.min(y1, y2) - 16,
        w: Math.max(32, Math.abs(x2 - x1) + 32),
        h: Math.max(32, Math.abs(y2 - y1) + 32),
      };
    }
    return { x: snap.x, y: snap.y, w: snap.w, h: snap.h };
  }

  function isHiddenInHierarchy(snap: CanvasObjectSnapshot): boolean {
    if (!snap.visible) return true;
    let cursor = snap.parentId;
    const seen = new Set<string>([snap.id]);
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const pMap = objects.get(cursor);
      if (!pMap) break;
      const pSnap = readObjectSnapshot(pMap);
      if (!pSnap.visible) return true;
      cursor = pSnap.parentId;
    }
    return false;
  }

  function isLockedInHierarchy(snap: CanvasObjectSnapshot): boolean {
    if (snap.locked) return true;
    let cursor = snap.parentId;
    const seen = new Set<string>([snap.id]);
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const pMap = objects.get(cursor);
      if (!pMap) break;
      const pSnap = readObjectSnapshot(pMap);
      if (pSnap.locked) return true;
      cursor = pSnap.parentId;
    }
    return false;
  }

  function runCulling(): void {
    const visibleItems: Array<{ container: Container; bounds: Bounds }> = [];
    for (const entry of views.values()) {
      if (isHiddenInHierarchy(entry.snap)) {
        entry.container.visible = false;
        continue;
      }
      visibleItems.push(entry);
    }
    lastCullingStats = applyViewportCulling(canvasApp, visibleItems);
  }

  const unsubCamCull = canvasApp.onCameraChange(runCulling);

  function markDependentArrowsDirty(targetId: string): void {
    for (const [id, entry] of views.entries()) {
      if (
        (entry.type === 'arrow' || entry.type === 'line') &&
        (entry.snap.fromId === targetId || entry.snap.toId === targetId)
      ) {
        dirtyIds.add(id);
      }
      if (entry.snap.parentId === targetId) {
        dirtyIds.add(id);
      }
    }
  }

  for (const id of objects.keys()) {
    dirtyIds.add(id);
  }

  function handleObjectsDeep(events: Y.YEvent<Y.AbstractType<unknown>>[]): void {
    for (const event of events) {
      if (event.target === objects) {
        const keyMap = event.changes.keys;
        for (const [id, change] of keyMap.entries()) {
          if (change.action === 'delete') {
            dirtyIds.delete(id);
            removedIds.add(id);
          } else {
            removedIds.delete(id);
            dirtyIds.add(id);
            orderDirty = true;
          }
          markDependentArrowsDirty(id);
        }
      } else if (event.path.length > 0 && typeof event.path[0] === 'string') {
        const id = event.path[0];
        if (objects.has(id)) {
          dirtyIds.add(id);
          markDependentArrowsDirty(id);
        }
      }
    }
  }

  function handleOrderChange(): void {
    orderDirty = true;
  }

  objects.observeDeep(handleObjectsDeep);
  order.observe(handleOrderChange);

  function resolveFrameAncestorId(snap: CanvasObjectSnapshot): string | null {
    let cursor = snap.parentId;
    const seen = new Set<string>([snap.id]);
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const entry = views.get(cursor);
      if (!entry) return null;
      if (entry.type === 'frame') return cursor;
      cursor = entry.snap.parentId;
    }
    return null;
  }

  function getTargetContainer(frameId: string | null): Container {
    if (frameId) {
      const frameEntry = views.get(frameId);
      if (frameEntry && frameEntry.type === 'frame') {
        return (frameEntry.view as FrameShapeView).childrenContainer;
      }
    }
    return canvasApp.sceneLayer;
  }

  function syncNow(): void {
    if (dirtyIds.size === 0 && removedIds.size === 0 && !orderDirty) {
      return;
    }

    for (const id of removedIds) {
      const existing = views.get(id);
      if (existing) {
        existing.container.parent?.removeChild(existing.container);
        existing.view.destroy();
        views.delete(id);
      }
    }
    removedIds.clear();

    // Update frames first so children can resolve parent frame containers on the same pass
    const dirtyList = Array.from(dirtyIds);
    dirtyList.sort((a, b) => {
      const aType = objects.get(a)?.get('type');
      const bType = objects.get(b)?.get('type');
      return (aType === 'frame' ? 0 : 1) - (bType === 'frame' ? 0 : 1);
    });

    for (const id of dirtyList) {
      const map = objects.get(id);
      if (!map) continue;
      const snap = readObjectSnapshot(map);
      let entry = views.get(id);

      if (!entry || entry.type !== snap.type) {
        if (entry) {
          entry.container.parent?.removeChild(entry.container);
          entry.view.destroy();
        }
        const view = createViewForType(snap.type);
        if ((snap.type === 'note' || snap.type === 'text') && view.setEditing) {
          view.setEditing(id === editingNoteId);
        }
        canvasApp.sceneLayer.addChild(view.container);
        entry = {
          type: snap.type,
          view,
          snap,
          container: view.container,
          bounds: computeSnapshotBounds(snap),
          mountedParentId: null,
        };
        views.set(id, entry);
        orderDirty = true;
      } else {
        entry.snap = snap;
        entry.bounds = computeSnapshotBounds(snap);
      }

      entry.view.update(snap, resolveEndpointBounds);
    }
    dirtyIds.clear();

    // Sync parent container mounting & relative offset for frame children
    for (const entry of views.values()) {
      const frameId = entry.type === 'frame' ? null : resolveFrameAncestorId(entry.snap);
      const targetParent = getTargetContainer(frameId);
      if (entry.container.parent !== targetParent) {
        entry.container.parent?.removeChild(entry.container);
        targetParent.addChild(entry.container);
        entry.mountedParentId = frameId;
        orderDirty = true;
      }
      if (frameId) {
        const frameEntry = views.get(frameId);
        if (frameEntry) {
          // Convert world position set by view.update() into frame-local coordinates
          const fx = frameEntry.snap.x;
          const fy = frameEntry.snap.y;
          entry.container.position.set(
            entry.container.position.x - fx,
            entry.container.position.y - fy
          );
        }
      }
    }

    if (orderDirty) {
      const orderedIds = getOrderedObjectIds();
      const parentIndices = new Map<Container, number>();
      for (const id of orderedIds) {
        const entry = views.get(id);
        if (!entry || !entry.container.parent) continue;
        const parent = entry.container.parent;
        const nextIdx = parentIndices.get(parent) ?? 0;
        const curIdx = parent.children.indexOf(entry.container);
        if (curIdx !== -1 && curIdx !== nextIdx) {
          parent.setChildIndex(entry.container, nextIdx);
        }
        parentIndices.set(parent, nextIdx + 1);
      }
      orderDirty = false;
    }

    runCulling();

    for (const listener of afterSyncListeners) {
      listener();
    }
  }

  const tickCallback = (): void => {
    syncNow();
  };
  canvasApp.app.ticker.add(tickCallback);

  function getObjectBounds(id: string): Bounds | null {
    const map = objects.get(id);
    if (!map) return null;
    const snap = readObjectSnapshot(map);
    if (snap.type === 'arrow' || snap.type === 'line') {
      const { x1, y1, x2, y2 } = resolveArrowEndpoints(snap, resolveEndpointBounds);
      const minX = Math.min(x1, x2);
      const minY = Math.min(y1, y2);
      return {
        x: minX,
        y: minY,
        w: Math.max(12, Math.abs(x2 - x1)),
        h: Math.max(12, Math.abs(y2 - y1)),
      };
    }
    return { x: snap.x, y: snap.y, w: snap.w, h: snap.h };
  }

  function hitTestSingle(
    snap: CanvasObjectSnapshot,
    worldX: number,
    worldY: number,
    tolerance: number
  ): boolean {
    if (snap.type === 'group') return false;

    if (snap.type === 'arrow' || snap.type === 'line') {
      const { x1, y1, x2, y2 } = resolveArrowEndpoints(snap, resolveEndpointBounds);
      return pointToSegmentDistance(worldX, worldY, x1, y1, x2, y2) <= tolerance + 4;
    }

    const pt = toLocalRotatedPoint(worldX, worldY, snap);

    if (snap.type === 'ellipse') {
      const rx = snap.w / 2 + tolerance;
      const ry = snap.h / 2 + tolerance;
      const cx = snap.x + snap.w / 2;
      const cy = snap.y + snap.h / 2;
      const norm = ((pt.x - cx) / rx) ** 2 + ((pt.y - cy) / ry) ** 2;
      return norm <= 1;
    }

    if (snap.type === 'stroke') {
      const pts = snap.points ?? [];
      if (
        pt.x < snap.x - tolerance ||
        pt.x > snap.x + snap.w + tolerance ||
        pt.y < snap.y - tolerance ||
        pt.y > snap.y + snap.h + tolerance
      ) {
        return false;
      }
      if (pts.length >= 4) {
        let maxDx = 0;
        let maxDy = 0;
        for (let j = 0; j < pts.length; j += 2) {
          if (pts[j] > maxDx) maxDx = pts[j];
          if (pts[j + 1] > maxDy) maxDy = pts[j + 1];
        }
        const scaleX = maxDx > 1 ? snap.w / maxDx : 1;
        const scaleY = maxDy > 1 ? snap.h / maxDy : 1;
        for (let j = 0; j < pts.length - 2; j += 2) {
          const x1 = snap.x + pts[j] * scaleX;
          const y1 = snap.y + pts[j + 1] * scaleY;
          const x2 = snap.x + pts[j + 2] * scaleX;
          const y2 = snap.y + pts[j + 3] * scaleY;
          if (pointToSegmentDistance(pt.x, pt.y, x1, y1, x2, y2) <= tolerance + 3) {
            return true;
          }
        }
        return false;
      }
      return true;
    }

    if (snap.type === 'frame') {
      // Allow hitting the frame label above the frame or the frame body itself
      const inLabel =
        pt.x >= snap.x &&
        pt.x <= snap.x + Math.min(snap.w, 180) &&
        pt.y >= snap.y - 24 &&
        pt.y <= snap.y;
      if (inLabel) return true;
    }

    return (
      pt.x >= snap.x - tolerance &&
      pt.x <= snap.x + snap.w + tolerance &&
      pt.y >= snap.y - tolerance &&
      pt.y <= snap.y + snap.h + tolerance
    );
  }

  function hitTest(worldX: number, worldY: number, tolerance = 8): string | null {
    const orderedIds = getOrderedObjectIds();

    // First pass: check non-frame items in reverse z-order so frame children win over frames
    for (let i = orderedIds.length - 1; i >= 0; i--) {
      const id = orderedIds[i];
      const map = objects.get(id);
      if (!map) continue;
      const snap = readObjectSnapshot(map);
      if (snap.type === 'frame') continue;
      if (isHiddenInHierarchy(snap) || isLockedInHierarchy(snap)) continue;
      if (hitTestSingle(snap, worldX, worldY, tolerance)) {
        return id;
      }
    }

    // Second pass: check frames in reverse z-order
    for (let i = orderedIds.length - 1; i >= 0; i--) {
      const id = orderedIds[i];
      const map = objects.get(id);
      if (!map) continue;
      const snap = readObjectSnapshot(map);
      if (snap.type !== 'frame') continue;
      if (isHiddenInHierarchy(snap) || isLockedInHierarchy(snap)) continue;
      if (hitTestSingle(snap, worldX, worldY, tolerance)) {
        return id;
      }
    }

    return null;
  }

  function hitTestShapeForSnap(worldX: number, worldY: number, excludeId?: string): string | null {
    const orderedIds = getOrderedObjectIds();
    for (let i = orderedIds.length - 1; i >= 0; i--) {
      const id = orderedIds[i];
      if (id === excludeId) continue;
      const map = objects.get(id);
      if (!map) continue;
      const snap = readObjectSnapshot(map);
      if (snap.type === 'arrow' || snap.type === 'line' || snap.type === 'stroke' || snap.type === 'group') {
        continue;
      }
      if (isHiddenInHierarchy(snap)) continue;
      if (
        worldX >= snap.x - 10 &&
        worldX <= snap.x + snap.w + 10 &&
        worldY >= snap.y - 10 &&
        worldY <= snap.y + snap.h + 10
      ) {
        return id;
      }
    }
    return null;
  }

  function hitTestFrameAt(
    worldX: number,
    worldY: number,
    excludeIds?: Set<string>
  ): string | null {
    const orderedIds = getOrderedObjectIds();
    for (let i = orderedIds.length - 1; i >= 0; i--) {
      const id = orderedIds[i];
      if (excludeIds?.has(id)) continue;
      const map = objects.get(id);
      if (!map) continue;
      const snap = readObjectSnapshot(map);
      if (snap.type !== 'frame') continue;
      if (isHiddenInHierarchy(snap) || isLockedInHierarchy(snap)) continue;
      if (
        worldX >= snap.x &&
        worldX <= snap.x + snap.w &&
        worldY >= snap.y &&
        worldY <= snap.y + snap.h
      ) {
        return id;
      }
    }
    return null;
  }

  function setEditingNoteId(id: string | null): void {
    if (editingNoteId && editingNoteId !== id) {
      const prevEntry = views.get(editingNoteId);
      if (prevEntry?.view.setEditing) {
        prevEntry.view.setEditing(false);
      }
    }
    editingNoteId = id;
    if (id) {
      const nextEntry = views.get(id);
      if (nextEntry?.view.setEditing) {
        nextEntry.view.setEditing(true);
      }
    }
  }

  return {
    syncNow,
    hitTest,
    hitTestShapeForSnap,
    hitTestFrameAt,
    getObjectBounds,
    getViewContainer: (id: string) => views.get(id)?.container ?? null,
    getCullingStats: () => lastCullingStats,
    setEditingNoteId,
    onAfterSync(listener) {
      afterSyncListeners.add(listener);
      return () => afterSyncListeners.delete(listener);
    },
    getObjectCount: () => views.size,
    destroy() {
      unsubCamCull();
      canvasApp.app.ticker.remove(tickCallback);
      objects.unobserveDeep(handleObjectsDeep);
      order.unobserve(handleOrderChange);
      for (const entry of views.values()) {
        entry.container.parent?.removeChild(entry.container);
        entry.view.destroy();
      }
      views.clear();
    },
  };
}
