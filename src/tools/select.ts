import { Graphics } from 'pixi.js';
import {
  bringToFront,
  getDescendants,
  getObjectSnapshot,
  getOrderedObjectIds,
  moveObjects,
  reparentObject,
  resizeObject,
  updateObject,
} from '../doc/api.ts';
import { objects, readObjectSnapshot, type CanvasObjectSnapshot } from '../doc/schema.ts';
import { stopUndoCapture } from '../doc/undo.ts';
import { resolveArrowEndpoints } from '../render/shapes/arrow.ts';
import type { Bounds } from '../render/shapes/utils.ts';
import { getThemeTokens } from '../tokens.ts';
import {
  collectViewportSnapTargets,
  computeMoveSnap,
  type SnapGuide,
  type SnapTarget,
} from './snapping.ts';
import type { ToolContext, ToolHandler } from './types.ts';

type ResizeHandleKind = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type HandleKind = ResizeHandleKind | 'rotate' | 'arrow-start' | 'arrow-end';

type DragState =
  | {
      kind: 'move';
      ids: string[];
      startWorldX: number;
      startWorldY: number;
      appliedDx: number;
      appliedDy: number;
      origBox: Bounds;
      snapTargets: SnapTarget[];
      lastSentAt: number;
    }
  | {
      kind: 'resize-single';
      id: string;
      handle: ResizeHandleKind;
      startWorldX: number;
      startWorldY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      rotationDeg: number;
      lastSentAt: number;
      pendingBounds: Bounds;
    }
  | {
      kind: 'resize-multi';
      items: Array<{ id: string; x: number; y: number; w: number; h: number }>;
      handle: ResizeHandleKind;
      startWorldX: number;
      startWorldY: number;
      origBox: Bounds;
      lastSentAt: number;
    }
  | {
      kind: 'rotate';
      id: string;
      cx: number;
      cy: number;
      startAngleRad: number;
      origRotationDeg: number;
      lastSentAt: number;
      pendingDeg: number;
    }
  | {
      kind: 'arrow-handle';
      id: string;
      endpoint: 'arrow-start' | 'arrow-end';
      lastSentAt: number;
      pendingX: number;
      pendingY: number;
    }
  | {
      kind: 'marquee';
      startScreenX: number;
      startScreenY: number;
      curScreenX: number;
      curScreenY: number;
      additive: boolean;
      baseIds: string[];
    };

const THROTTLE_MS = 32;
const MIN_SIZE = 16;
const HANDLE_HALF = 4.5;
const ROTATE_OFFSET_PX = 24;

function rotatePoint(px: number, py: number, cx: number, cy: number, deg: number): { x: number; y: number } {
  if (!deg) return { x: px, y: py };
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

export function createSelectTool(ctx: ToolContext): ToolHandler {
  const overlay = new Graphics();
  ctx.canvasApp.overlayLayer.addChild(overlay);

  let drag: DragState | null = null;
  let activeGuides: SnapGuide[] = [];
  let lastClickId: string | null = null;
  let lastClickTime = 0;

  function resolveBoundsForSnap(id: string): Bounds | undefined {
    const snap = getObjectSnapshot(id);
    if (!snap || snap.type === 'arrow' || snap.type === 'line') return undefined;
    return { x: snap.x, y: snap.y, w: snap.w, h: snap.h };
  }

  function resolveGroupAncestor(id: string): string {
    let cur = id;
    const seen = new Set<string>([id]);
    let snap = getObjectSnapshot(cur);
    while (snap?.parentId && !seen.has(snap.parentId)) {
      seen.add(snap.parentId);
      const parentSnap = getObjectSnapshot(snap.parentId);
      if (!parentSnap || parentSnap.type !== 'group' || parentSnap.locked || !parentSnap.visible) {
        break;
      }
      cur = parentSnap.id;
      snap = parentSnap;
    }
    return cur;
  }

  function computeMultiBounds(ids: string[]): Bounds | null {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let found = false;

    for (const id of ids) {
      const b = ctx.scene.getObjectBounds(id);
      if (!b) continue;
      found = true;
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w);
      maxY = Math.max(maxY, b.y + b.h);
    }
    if (!found) return null;
    return {
      x: minX,
      y: minY,
      w: Math.max(12, maxX - minX),
      h: Math.max(12, maxY - minY),
    };
  }

  function getBoxHandleScreenPositions(
    box: Bounds,
    rotationDeg: number
  ): Array<{ kind: HandleKind; sx: number; sy: number }> {
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const pts: Array<{ kind: ResizeHandleKind; wx: number; wy: number }> = [
      { kind: 'nw', wx: box.x, wy: box.y },
      { kind: 'n', wx: cx, wy: box.y },
      { kind: 'ne', wx: box.x + box.w, wy: box.y },
      { kind: 'e', wx: box.x + box.w, wy: cy },
      { kind: 'se', wx: box.x + box.w, wy: box.y + box.h },
      { kind: 's', wx: cx, wy: box.y + box.h },
      { kind: 'sw', wx: box.x, wy: box.y + box.h },
      { kind: 'w', wx: box.x, wy: cy },
    ];

    const out: Array<{ kind: HandleKind; sx: number; sy: number }> = pts.map((p) => {
      const rp = rotatePoint(p.wx, p.wy, cx, cy, rotationDeg);
      const sp = ctx.canvasApp.worldToScreen(rp.x, rp.y);
      return { kind: p.kind, sx: sp.x, sy: sp.y };
    });

    if (rotationDeg !== undefined) {
      const topMid = out.find((h) => h.kind === 'n')!;
      const rad = (rotationDeg * Math.PI) / 180;
      const rx = Math.sin(rad) * ROTATE_OFFSET_PX;
      const ry = -Math.cos(rad) * ROTATE_OFFSET_PX;
      out.push({
        kind: 'rotate',
        sx: topMid.sx + rx,
        sy: topMid.sy + ry,
      });
    }

    return out;
  }

  function getHandleScreenPositions(): Array<{ kind: HandleKind; sx: number; sy: number }> {
    const ids = ctx.getSelectedIds();
    if (ids.length === 0) return [];

    if (ids.length === 1) {
      const snap = getObjectSnapshot(ids[0]);
      if (!snap) return [];
      if (snap.type === 'arrow' || snap.type === 'line') {
        const ep = resolveArrowEndpoints(snap, resolveBoundsForSnap);
        const p1 = ctx.canvasApp.worldToScreen(ep.x1, ep.y1);
        const p2 = ctx.canvasApp.worldToScreen(ep.x2, ep.y2);
        return [
          { kind: 'arrow-start', sx: p1.x, sy: p1.y },
          { kind: 'arrow-end', sx: p2.x, sy: p2.y },
        ];
      }
      return getBoxHandleScreenPositions({ x: snap.x, y: snap.y, w: snap.w, h: snap.h }, snap.rotation);
    }

    const box = computeMultiBounds(ids);
    if (!box) return [];
    // Multi-select uses 8 resize handles without rotation handle
    return getBoxHandleScreenPositions(box, 0).filter((h) => h.kind !== 'rotate');
  }

  function hitTestHandle(screenX: number, screenY: number): HandleKind | null {
    const handles = getHandleScreenPositions();
    for (const h of handles) {
      if (Math.abs(screenX - h.sx) <= 9 && Math.abs(screenY - h.sy) <= 9) {
        return h.kind;
      }
    }
    return null;
  }

  function refreshOverlay(): void {
    const theme = getThemeTokens();
    overlay.clear();
    if (ctx.getActiveTool() !== 'select') return;

    if (drag?.kind === 'marquee') {
      const mx = Math.min(drag.startScreenX, drag.curScreenX);
      const my = Math.min(drag.startScreenY, drag.curScreenY);
      const mw = Math.abs(drag.curScreenX - drag.startScreenX);
      const mh = Math.abs(drag.curScreenY - drag.startScreenY);
      overlay
        .rect(mx, my, mw, mh)
        .fill({ color: theme.selectionNum, alpha: theme.selectionFillAlpha })
        .stroke({ color: theme.selectionNum, width: 1, alpha: 0.95 });
    }

    const ids = ctx.getSelectedIds();
    if (ids.length === 0) return;

    if (ids.length === 1) {
      const snap = getObjectSnapshot(ids[0]);
      if (!snap) return;

      if (snap.type === 'arrow' || snap.type === 'line') {
        const ep = resolveArrowEndpoints(snap, resolveBoundsForSnap);
        const p1 = ctx.canvasApp.worldToScreen(ep.x1, ep.y1);
        const p2 = ctx.canvasApp.worldToScreen(ep.x2, ep.y2);

        overlay
          .moveTo(p1.x, p1.y)
          .lineTo(p2.x, p2.y)
          .stroke({ color: theme.selectionNum, width: 1.5, alpha: 0.75 });

        for (const p of [p1, p2]) {
          overlay
            .circle(p.x, p.y, HANDLE_HALF + 1)
            .fill({ color: theme.handleFillNum })
            .stroke({ color: theme.selectionNum, width: 1.5 });
        }
        return;
      }

      const handles = getBoxHandleScreenPositions(
        { x: snap.x, y: snap.y, w: snap.w, h: snap.h },
        snap.rotation
      );
      const nw = handles.find((h) => h.kind === 'nw')!;
      const ne = handles.find((h) => h.kind === 'ne')!;
      const se = handles.find((h) => h.kind === 'se')!;
      const sw = handles.find((h) => h.kind === 'sw')!;
      const n = handles.find((h) => h.kind === 'n')!;
      const rot = handles.find((h) => h.kind === 'rotate')!;

      overlay
        .poly([nw.sx, nw.sy, ne.sx, ne.sy, se.sx, se.sy, sw.sx, sw.sy], true)
        .stroke({ color: theme.selectionNum, width: 1.5, alpha: 0.95 });

      overlay
        .moveTo(n.sx, n.sy)
        .lineTo(rot.sx, rot.sy)
        .stroke({ color: theme.selectionNum, width: 1, alpha: 0.9 });

      for (const h of handles) {
        if (h.kind === 'rotate') {
          overlay
            .circle(h.sx, h.sy, HANDLE_HALF)
            .fill({ color: theme.selectionNum })
            .stroke({ color: theme.handleFillNum, width: 1.5 });
        } else {
          overlay
            .rect(h.sx - HANDLE_HALF, h.sy - HANDLE_HALF, HANDLE_HALF * 2, HANDLE_HALF * 2)
            .fill({ color: theme.handleFillNum })
            .stroke({ color: theme.selectionNum, width: 1.5 });
        }
      }
      drawSnapGuides();
      return;
    }

    // Multi-selection: subtle per-item outlines + combined bounding box with 8 handles
    for (const id of ids) {
      const b = ctx.scene.getObjectBounds(id);
      if (!b) continue;
      const tl = ctx.canvasApp.worldToScreen(b.x, b.y);
      const br = ctx.canvasApp.worldToScreen(b.x + b.w, b.y + b.h);
      overlay
        .rect(tl.x, tl.y, Math.max(4, br.x - tl.x), Math.max(4, br.y - tl.y))
        .stroke({ color: theme.selectionNum, width: 1, alpha: 0.45 });
    }

    const box = computeMultiBounds(ids);
    if (!box) return;
    const handles = getBoxHandleScreenPositions(box, 0).filter((h) => h.kind !== 'rotate');
    const nw = handles.find((h) => h.kind === 'nw')!;
    const se = handles.find((h) => h.kind === 'se')!;
    overlay
      .rect(nw.sx, nw.sy, Math.max(4, se.sx - nw.sx), Math.max(4, se.sy - nw.sy))
      .stroke({ color: theme.selectionNum, width: 1.5, alpha: 0.95 });

    for (const h of handles) {
      overlay
        .rect(h.sx - HANDLE_HALF, h.sy - HANDLE_HALF, HANDLE_HALF * 2, HANDLE_HALF * 2)
        .fill({ color: theme.handleFillNum })
        .stroke({ color: theme.selectionNum, width: 1.5 });
    }
    drawSnapGuides();
  }

  function drawSnapGuides(): void {
    const guideColor = getThemeTokens().snapGuideNum;
    for (const g of activeGuides) {
      if (g.axis === 'x') {
        const p1 = ctx.canvasApp.worldToScreen(g.pos, g.start);
        const p2 = ctx.canvasApp.worldToScreen(g.pos, g.end);
        overlay.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).stroke({ color: guideColor, width: 1, alpha: 0.9 });
      } else {
        const p1 = ctx.canvasApp.worldToScreen(g.start, g.pos);
        const p2 = ctx.canvasApp.worldToScreen(g.end, g.pos);
        overlay.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).stroke({ color: guideColor, width: 1, alpha: 0.9 });
      }
    }
  }

  function computeResizedBox(
    orig: Bounds,
    handle: ResizeHandleKind,
    dx: number,
    dy: number,
    keepAspect: boolean,
    fromCenter: boolean
  ): Bounds {
    let x = orig.x;
    let y = orig.y;
    let w = orig.w;
    let h = orig.h;

    const hasW = handle.includes('w');
    const hasE = handle.includes('e');
    const hasN = handle.includes('n');
    const hasS = handle.includes('s');

    const factor = fromCenter ? 2 : 1;

    if (hasE) {
      w = Math.max(MIN_SIZE, orig.w + dx * factor);
      if (fromCenter) x = orig.x + (orig.w - w) / 2;
    } else if (hasW) {
      w = Math.max(MIN_SIZE, orig.w - dx * factor);
      x = fromCenter ? orig.x + (orig.w - w) / 2 : orig.x + (orig.w - w);
    }

    if (hasS) {
      h = Math.max(MIN_SIZE, orig.h + dy * factor);
      if (fromCenter) y = orig.y + (orig.h - h) / 2;
    } else if (hasN) {
      h = Math.max(MIN_SIZE, orig.h - dy * factor);
      y = fromCenter ? orig.y + (orig.h - h) / 2 : orig.y + (orig.h - h);
    }

    if (keepAspect && orig.h > 0) {
      const ratio = orig.w / orig.h;
      if (hasE || hasW) {
        const nextH = Math.max(MIN_SIZE, w / ratio);
        if (fromCenter) y = orig.y + (orig.h - nextH) / 2;
        else if (hasN) y = orig.y + (orig.h - nextH);
        h = nextH;
      } else {
        const nextW = Math.max(MIN_SIZE, h * ratio);
        if (fromCenter) x = orig.x + (orig.w - nextW) / 2;
        w = nextW;
      }
    }

    return { x, y, w, h };
  }

  function selectInMarquee(sx1: number, sy1: number, sx2: number, sy2: number): string[] {
    const w1 = ctx.canvasApp.screenToWorld(Math.min(sx1, sx2), Math.min(sy1, sy2));
    const w2 = ctx.canvasApp.screenToWorld(Math.max(sx1, sx2), Math.max(sy1, sy2));
    const hits: string[] = [];

    for (const id of getOrderedObjectIds()) {
      const map = objects.get(id);
      if (!map) continue;
      const snap = readObjectSnapshot(map);
      if (!snap.visible || snap.locked || snap.type === 'group') continue;
      const b = ctx.scene.getObjectBounds(id);
      if (!b) continue;
      const overlaps =
        b.x + b.w >= w1.x && b.x <= w2.x && b.y + b.h >= w1.y && b.y <= w2.y;
      if (overlaps) {
        const resolved = resolveGroupAncestor(id);
        if (!hits.includes(resolved)) hits.push(resolved);
      }
    }
    return hits;
  }

  function autoReparentMovedObjects(ids: string[]): void {
    const movingAll = new Set<string>(ids);
    for (const d of getDescendants(ids)) {
      movingAll.add(d);
    }

    for (const id of ids) {
      const snap = getObjectSnapshot(id);
      if (!snap || snap.type === 'frame' || snap.type === 'arrow' || snap.type === 'line') continue;
      if (snap.parentId) {
        const pSnap = getObjectSnapshot(snap.parentId);
        if (pSnap && pSnap.type === 'group') continue;
      }
      const cx = snap.x + snap.w / 2;
      const cy = snap.y + snap.h / 2;
      const targetFrame = ctx.scene.hitTestFrameAt(cx, cy, movingAll);
      if ((snap.parentId ?? null) !== targetFrame) {
        reparentObject(id, targetFrame);
      }
    }
  }

  return {
    id: 'select',
    cursor: 'default',
    onActivate() {
      refreshOverlay();
    },
    onDeactivate() {
      drag = null;
      activeGuides = [];
      overlay.clear();
    },
    refreshOverlay,
    onPointerDown(e: PointerEvent, worldX: number, worldY: number) {
      const rect = ctx.canvasApp.app.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      const handle = hitTestHandle(sx, sy);
      const selectedIds = ctx.getSelectedIds();

      if (handle && selectedIds.length > 0) {
        stopUndoCapture();

        if (selectedIds.length === 1) {
          const id = selectedIds[0];
          const snap = getObjectSnapshot(id);
          if (!snap || snap.locked) return;

          if (handle === 'arrow-start' || handle === 'arrow-end') {
            const ep = resolveArrowEndpoints(snap, resolveBoundsForSnap);
            drag = {
              kind: 'arrow-handle',
              id,
              endpoint: handle,
              lastSentAt: 0,
              pendingX: handle === 'arrow-start' ? ep.x1 : ep.x2,
              pendingY: handle === 'arrow-start' ? ep.y1 : ep.y2,
            };
            return;
          }

          if (handle === 'rotate') {
            const cx = snap.x + snap.w / 2;
            const cy = snap.y + snap.h / 2;
            drag = {
              kind: 'rotate',
              id,
              cx,
              cy,
              startAngleRad: Math.atan2(worldY - cy, worldX - cx),
              origRotationDeg: snap.rotation,
              lastSentAt: 0,
              pendingDeg: snap.rotation,
            };
            return;
          }

          drag = {
            kind: 'resize-single',
            id,
            handle,
            startWorldX: worldX,
            startWorldY: worldY,
            origX: snap.x,
            origY: snap.y,
            origW: snap.w,
            origH: snap.h,
            rotationDeg: snap.rotation,
            lastSentAt: 0,
            pendingBounds: { x: snap.x, y: snap.y, w: snap.w, h: snap.h },
          };
          return;
        }

        if (handle !== 'rotate' && handle !== 'arrow-start' && handle !== 'arrow-end') {
          const box = computeMultiBounds(selectedIds);
          if (!box) return;
          const items = selectedIds
            .map((id) => getObjectSnapshot(id))
            .filter((s): s is CanvasObjectSnapshot => Boolean(s && !s.locked))
            .map((s) => ({ id: s.id, x: s.x, y: s.y, w: s.w, h: s.h }));
          if (items.length === 0) return;

          drag = {
            kind: 'resize-multi',
            items,
            handle,
            startWorldX: worldX,
            startWorldY: worldY,
            origBox: box,
            lastSentAt: 0,
          };
          return;
        }
      }

      const rawHitId = ctx.scene.hitTest(worldX, worldY);
      if (!rawHitId) {
        if (!e.shiftKey) {
          ctx.setSelectedIds([]);
        }
        drag = {
          kind: 'marquee',
          startScreenX: sx,
          startScreenY: sy,
          curScreenX: sx,
          curScreenY: sy,
          additive: e.shiftKey,
          baseIds: [...ctx.getSelectedIds()],
        };
        refreshOverlay();
        return;
      }

      const now = performance.now();
      const isDoubleClick = lastClickId === rawHitId && now - lastClickTime < 350;
      lastClickId = rawHitId;
      lastClickTime = now;

      const rawSnap = getObjectSnapshot(rawHitId);
      if (isDoubleClick && rawSnap && (rawSnap.type === 'note' || rawSnap.type === 'text')) {
        ctx.setSelectedIds([rawHitId]);
        ctx.openNoteEditor(rawHitId);
        return;
      }

      const targetId = resolveGroupAncestor(rawHitId);

      if (e.shiftKey) {
        ctx.toggleSelectedId(targetId);
        refreshOverlay();
        return;
      }

      if (!selectedIds.includes(targetId)) {
        ctx.setSelectedIds([targetId]);
        if (selectedIds.length <= 1) {
          bringToFront(targetId);
        }
      }

      const activeIds = ctx.getSelectedIds().filter((id) => {
        const s = getObjectSnapshot(id);
        return Boolean(s && !s.locked);
      });
      if (activeIds.length === 0) return;

      stopUndoCapture();
      const origBox = computeMultiBounds(activeIds) ?? { x: worldX, y: worldY, w: 0, h: 0 };
      const exclude = new Set<string>(activeIds);
      for (const d of getDescendants(activeIds)) exclude.add(d);
      drag = {
        kind: 'move',
        ids: activeIds,
        startWorldX: worldX,
        startWorldY: worldY,
        appliedDx: 0,
        appliedDy: 0,
        origBox,
        snapTargets: collectViewportSnapTargets(ctx.canvasApp, exclude),
        lastSentAt: 0,
      };
      refreshOverlay();
    },
    onPointerMove(e: PointerEvent, worldX: number, worldY: number) {
      if (!drag) return;
      const now = performance.now();

      if (drag.kind === 'marquee') {
        const rect = ctx.canvasApp.app.canvas.getBoundingClientRect();
        drag.curScreenX = e.clientX - rect.left;
        drag.curScreenY = e.clientY - rect.top;
        const hits = selectInMarquee(
          drag.startScreenX,
          drag.startScreenY,
          drag.curScreenX,
          drag.curScreenY
        );
        if (drag.additive) {
          const merged = new Set([...drag.baseIds, ...hits]);
          ctx.setSelectedIds(Array.from(merged));
        } else {
          ctx.setSelectedIds(hits);
        }
        refreshOverlay();
        return;
      }

      if (drag.kind === 'move') {
        const rawDx = worldX - drag.startWorldX;
        const rawDy = worldY - drag.startWorldY;
        const candidateBox: Bounds = {
          x: drag.origBox.x + rawDx,
          y: drag.origBox.y + rawDy,
          w: drag.origBox.w,
          h: drag.origBox.h,
        };
        const threshold = 6 / ctx.canvasApp.getCamera().zoom;
        const snapped = e.ctrlKey || e.metaKey
          ? { dx: 0, dy: 0, guides: [] }
          : computeMoveSnap(candidateBox, drag.snapTargets, threshold);
        activeGuides = snapped.guides;

        const targetDx = rawDx + snapped.dx;
        const targetDy = rawDy + snapped.dy;

        if (now - drag.lastSentAt >= THROTTLE_MS) {
          drag.lastSentAt = now;
          const stepDx = targetDx - drag.appliedDx;
          const stepDy = targetDy - drag.appliedDy;
          if (Math.abs(stepDx) > 0.05 || Math.abs(stepDy) > 0.05) {
            drag.appliedDx = targetDx;
            drag.appliedDy = targetDy;
            moveObjects(drag.ids, stepDx, stepDy);
          }
          refreshOverlay();
        }
        return;
      }

      if (drag.kind === 'resize-single') {
        const dx = worldX - drag.startWorldX;
        const dy = worldY - drag.startWorldY;
        drag.pendingBounds = computeResizedBox(
          { x: drag.origX, y: drag.origY, w: drag.origW, h: drag.origH },
          drag.handle,
          dx,
          dy,
          e.shiftKey,
          e.altKey
        );
        if (now - drag.lastSentAt >= THROTTLE_MS) {
          drag.lastSentAt = now;
          const { x, y, w, h } = drag.pendingBounds;
          resizeObject(drag.id, x, y, w, h);
        }
        return;
      }

      if (drag.kind === 'resize-multi') {
        if (now - drag.lastSentAt < THROTTLE_MS) return;
        drag.lastSentAt = now;
        const dx = worldX - drag.startWorldX;
        const dy = worldY - drag.startWorldY;
        const nextBox = computeResizedBox(
          drag.origBox,
          drag.handle,
          dx,
          dy,
          e.shiftKey,
          e.altKey
        );
        const sx = nextBox.w / Math.max(1, drag.origBox.w);
        const sy = nextBox.h / Math.max(1, drag.origBox.h);
        for (const item of drag.items) {
          resizeObject(
            item.id,
            nextBox.x + (item.x - drag.origBox.x) * sx,
            nextBox.y + (item.y - drag.origBox.y) * sy,
            Math.max(MIN_SIZE, item.w * sx),
            Math.max(MIN_SIZE, item.h * sy)
          );
        }
        return;
      }

      if (drag.kind === 'rotate') {
        const angle = Math.atan2(worldY - drag.cy, worldX - drag.cx);
        let deg = drag.origRotationDeg + ((angle - drag.startAngleRad) * 180) / Math.PI;
        if (e.shiftKey) {
          deg = Math.round(deg / 15) * 15;
        } else {
          deg = Math.round(deg * 10) / 10;
        }
        drag.pendingDeg = ((deg % 360) + 360) % 360;
        if (now - drag.lastSentAt >= THROTTLE_MS) {
          drag.lastSentAt = now;
          updateObject(drag.id, { rotation: drag.pendingDeg });
        }
        return;
      }

      if (drag.kind === 'arrow-handle') {
        drag.pendingX = worldX;
        drag.pendingY = worldY;
        if (now - drag.lastSentAt >= THROTTLE_MS) {
          drag.lastSentAt = now;
          if (drag.endpoint === 'arrow-start') {
            updateObject(drag.id, { x: worldX, y: worldY, fromId: undefined });
          } else {
            updateObject(drag.id, { x2: worldX, y2: worldY, toId: undefined });
          }
        }
      }
    },
    onPointerUp(e: PointerEvent, worldX: number, worldY: number) {
      if (!drag) return;

      if (drag.kind === 'marquee') {
        const rect = ctx.canvasApp.app.canvas.getBoundingClientRect();
        drag.curScreenX = e.clientX - rect.left;
        drag.curScreenY = e.clientY - rect.top;
        if (Math.hypot(drag.curScreenX - drag.startScreenX, drag.curScreenY - drag.startScreenY) >= 4) {
          const hits = selectInMarquee(
            drag.startScreenX,
            drag.startScreenY,
            drag.curScreenX,
            drag.curScreenY
          );
          if (drag.additive) {
            ctx.setSelectedIds(Array.from(new Set([...drag.baseIds, ...hits])));
          } else {
            ctx.setSelectedIds(hits);
          }
        }
      } else if (drag.kind === 'move') {
        const rawDx = worldX - drag.startWorldX;
        const rawDy = worldY - drag.startWorldY;
        const candidateBox: Bounds = {
          x: drag.origBox.x + rawDx,
          y: drag.origBox.y + rawDy,
          w: drag.origBox.w,
          h: drag.origBox.h,
        };
        const threshold = 6 / ctx.canvasApp.getCamera().zoom;
        const snapped = e.ctrlKey || e.metaKey
          ? { dx: 0, dy: 0, guides: [] }
          : computeMoveSnap(candidateBox, drag.snapTargets, threshold);
        const stepDx = rawDx + snapped.dx - drag.appliedDx;
        const stepDy = rawDy + snapped.dy - drag.appliedDy;
        if (Math.abs(stepDx) > 0.1 || Math.abs(stepDy) > 0.1) {
          moveObjects(drag.ids, stepDx, stepDy);
        }
        autoReparentMovedObjects(drag.ids);
      } else if (drag.kind === 'resize-single') {
        const { x, y, w, h } = drag.pendingBounds;
        resizeObject(drag.id, x, y, w, h);
      } else if (drag.kind === 'resize-multi') {
        const dx = worldX - drag.startWorldX;
        const dy = worldY - drag.startWorldY;
        const nextBox = computeResizedBox(
          drag.origBox,
          drag.handle,
          dx,
          dy,
          e.shiftKey,
          e.altKey
        );
        const sx = nextBox.w / Math.max(1, drag.origBox.w);
        const sy = nextBox.h / Math.max(1, drag.origBox.h);
        for (const item of drag.items) {
          resizeObject(
            item.id,
            nextBox.x + (item.x - drag.origBox.x) * sx,
            nextBox.y + (item.y - drag.origBox.y) * sy,
            Math.max(MIN_SIZE, item.w * sx),
            Math.max(MIN_SIZE, item.h * sy)
          );
        }
      } else if (drag.kind === 'rotate') {
        updateObject(drag.id, { rotation: drag.pendingDeg });
      } else if (drag.kind === 'arrow-handle') {
        const targetId = ctx.scene.hitTestShapeForSnap(worldX, worldY, drag.id) ?? undefined;
        if (drag.endpoint === 'arrow-start') {
          updateObject(drag.id, { x: worldX, y: worldY, fromId: targetId });
        } else {
          updateObject(drag.id, { x2: worldX, y2: worldY, toId: targetId });
        }
      }

      drag = null;
      activeGuides = [];
      stopUndoCapture();
      refreshOverlay();
    },
  };
}
