import {
  bringForward,
  bringToFront,
  deleteObjects,
  duplicateObjects,
  getDescendants,
  getObjectSnapshot,
  getOrderedObjectIds,
  groupObjects,
  moveObjects,
  pasteObjects,
  sendBackward,
  sendToBack,
  ungroupObject,
} from '../doc/api.ts';
import { objects, readObjectSnapshot, type CanvasObjectSnapshot } from '../doc/schema.ts';
import type { CanvasApp } from '../render/app.ts';
import type { SceneController } from '../render/scene.ts';
import { createArrowTool } from './arrow.ts';
import { createDeleteTool } from './delete.ts';
import { createEllipseTool } from './ellipse.ts';
import { createFrameTool } from './frame.ts';
import { createLineTool } from './line.ts';
import { createNoteTool } from './note.ts';
import { createPenTool } from './pen.ts';
import { createRectTool } from './rect.ts';
import { createSelectTool } from './select.ts';
import { createTextTool } from './text.ts';
import type { ToolContext, ToolHandler, ToolId } from './types.ts';

export interface ToolManager {
  getActiveTool(): ToolId;
  setActiveTool(tool: ToolId): void;
  getActiveColor(): string;
  setActiveColor(color: string): void;
  getSelectedId(): string | null;
  setSelectedId(id: string | null): void;
  getSelectedIds(): string[];
  setSelectedIds(ids: string[]): void;
  toggleSelectedId(id: string): void;
  onToolChange(listener: (tool: ToolId) => void): () => void;
  onColorChange(listener: (color: string) => void): () => void;
  onSelectionChange(listener: (ids: string[]) => void): () => void;
  destroy(): void;
}

export interface ToolManagerDeps {
  canvasApp: CanvasApp;
  scene: SceneController;
  initialColor: string;
  getUserName(): string;
  openNoteEditor(id: string): void;
  closeNoteEditor(): void;
}

export function createToolManager(deps: ToolManagerDeps): ToolManager {
  const { canvasApp, scene } = deps;

  let activeToolId: ToolId = 'select';
  let activeColor = deps.initialColor;
  let selectedIds: string[] = [];
  let activePointerId: number | null = null;
  let inMemoryClipboard: CanvasObjectSnapshot[] = [];

  const toolListeners = new Set<(tool: ToolId) => void>();
  const colorListeners = new Set<(color: string) => void>();
  const selectionListeners = new Set<(ids: string[]) => void>();

  function setSelectedIds(ids: string[]): void {
    const deduped = Array.from(new Set(ids));
    if (
      deduped.length === selectedIds.length &&
      deduped.every((v, idx) => v === selectedIds[idx])
    ) {
      return;
    }
    selectedIds = deduped;
    tools.select.refreshOverlay?.();
    for (const listener of selectionListeners) {
      listener(selectedIds);
    }
  }

  function setSelectedId(id: string | null): void {
    setSelectedIds(id ? [id] : []);
  }

  function toggleSelectedId(id: string): void {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((x) => x !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  }

  const ctx: ToolContext = {
    canvasApp,
    scene,
    getActiveColor: () => activeColor,
    setActiveColor,
    getSelectedId: () => selectedIds[0] ?? null,
    setSelectedId,
    getSelectedIds: () => selectedIds,
    setSelectedIds,
    toggleSelectedId,
    getActiveTool: () => activeToolId,
    setActiveTool,
    openNoteEditor: deps.openNoteEditor,
    closeNoteEditor: deps.closeNoteEditor,
    getUserName: deps.getUserName,
  };

  const tools: Record<ToolId, ToolHandler> = {
    select: createSelectTool(ctx),
    frame: createFrameTool(ctx),
    note: createNoteTool(ctx),
    rect: createRectTool(ctx),
    ellipse: createEllipseTool(ctx),
    line: createLineTool(ctx),
    arrow: createArrowTool(ctx),
    text: createTextTool(ctx),
    pen: createPenTool(ctx),
    delete: createDeleteTool(ctx),
  };

  function applyCursor(): void {
    if (!canvasApp.isSpacePressed()) {
      canvasApp.app.canvas.style.cursor = tools[activeToolId].cursor;
    }
  }

  function setActiveTool(tool: ToolId): void {
    if (tool === activeToolId) return;
    tools[activeToolId].onDeactivate?.();
    activeToolId = tool;
    activePointerId = null;
    if (tool !== 'select') {
      deps.closeNoteEditor();
    }
    tools[activeToolId].onActivate?.();
    applyCursor();
    for (const listener of toolListeners) {
      listener(tool);
    }
  }

  function setActiveColor(color: string): void {
    activeColor = color;
    for (const listener of colorListeners) {
      listener(color);
    }
  }

  function canvasWorldCoords(e: PointerEvent): { x: number; y: number } {
    const rect = canvasApp.app.canvas.getBoundingClientRect();
    return canvasApp.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || canvasApp.isSpacePressed()) return;
    deps.closeNoteEditor();
    activePointerId = e.pointerId;
    if (!canvasApp.app.canvas.hasPointerCapture(e.pointerId)) {
      canvasApp.app.canvas.setPointerCapture(e.pointerId);
    }
    const pt = canvasWorldCoords(e);
    tools[activeToolId].onPointerDown(e, pt.x, pt.y);
  }

  function onPointerMove(e: PointerEvent): void {
    if (canvasApp.isSpacePressed()) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    const pt = canvasWorldCoords(e);
    tools[activeToolId].onPointerMove(e, pt.x, pt.y);
  }

  function onPointerUp(e: PointerEvent): void {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    if (canvasApp.app.canvas.hasPointerCapture(e.pointerId)) {
      canvasApp.app.canvas.releasePointerCapture(e.pointerId);
    }
    const pt = canvasWorldCoords(e);
    tools[activeToolId].onPointerUp(e, pt.x, pt.y);
  }

  function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || target.isContentEditable;
  }

  function collectCopySnapshots(ids: string[]): CanvasObjectSnapshot[] {
    const allIds = new Set<string>(ids);
    for (const d of getDescendants(ids)) allIds.add(d);
    const ordered = getOrderedObjectIds().filter((id) => allIds.has(id));
    return ordered
      .map((id) => getObjectSnapshot(id))
      .filter((s): s is CanvasObjectSnapshot => Boolean(s));
  }

  function computeBoardBounds(): { x: number; y: number; w: number; h: number } | null {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let found = false;
    for (const id of getOrderedObjectIds()) {
      const b = scene.getObjectBounds(id);
      if (!b) continue;
      found = true;
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w);
      maxY = Math.max(maxY, b.y + b.h);
    }
    return found ? { x: minX, y: minY, w: maxX - minX, h: maxY - minY } : null;
  }

  async function copySelection(): Promise<void> {
    if (selectedIds.length === 0) return;
    const snaps = collectCopySnapshots(selectedIds);
    inMemoryClipboard = snaps;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(
          JSON.stringify({ syncforgeClipboard: true, items: snaps })
        );
      } catch {
        // Ignore clipboard permission errors in headless/HTTP contexts
      }
    }
  }

  async function pasteSelection(): Promise<void> {
    let snaps: CanvasObjectSnapshot[] = inMemoryClipboard;
    if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      try {
        const raw = await navigator.clipboard.readText();
        const parsed = JSON.parse(raw) as { syncforgeClipboard?: boolean; items?: CanvasObjectSnapshot[] };
        if (parsed?.syncforgeClipboard && Array.isArray(parsed.items) && parsed.items.length > 0) {
          snaps = parsed.items;
        }
      } catch {
        // Fallback to in-memory clipboard
      }
    }
    if (snaps.length === 0) return;
    const newRoots = pasteObjects(snaps, 24, deps.getUserName());
    if (newRoots.length > 0) {
      scene.syncNow();
      setSelectedIds(newRoots);
    }
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (isEditableTarget(e.target)) return;

    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (mod) {
      if (key === 'z' || key === 'y') return; // Handled by undoController
      if (key === 'd') {
        e.preventDefault();
        if (selectedIds.length > 0) {
          const dupes = duplicateObjects(selectedIds, 24, deps.getUserName());
          scene.syncNow();
          setSelectedIds(dupes);
        }
        return;
      }
      if (key === 'c') {
        e.preventDefault();
        void copySelection();
        return;
      }
      if (key === 'v') {
        e.preventDefault();
        void pasteSelection();
        return;
      }
      if (key === 'a') {
        e.preventDefault();
        const selectable: string[] = [];
        for (const id of getOrderedObjectIds()) {
          const map = objects.get(id);
          if (!map) continue;
          const snap = readObjectSnapshot(map);
          if (!snap.visible || snap.locked || snap.type === 'group') continue;
          if (!snap.parentId) selectable.push(id);
        }
        setSelectedIds(selectable);
        return;
      }
      if (key === 'g') {
        e.preventDefault();
        if (e.shiftKey) {
          const released: string[] = [];
          for (const id of selectedIds) {
            if (getObjectSnapshot(id)?.type === 'group') {
              released.push(...ungroupObject(id));
            }
          }
          if (released.length > 0) setSelectedIds(released);
        } else if (selectedIds.length >= 2) {
          const gid = groupObjects(selectedIds, deps.getUserName());
          if (gid) setSelectedIds([gid]);
        }
        return;
      }
      if (e.key === ']' || e.code === 'BracketRight') {
        e.preventDefault();
        for (const id of selectedIds) {
          if (e.shiftKey) bringToFront(id);
          else bringForward(id);
        }
        return;
      }
      if (e.key === '[' || e.code === 'BracketLeft') {
        e.preventDefault();
        for (const id of selectedIds) {
          if (e.shiftKey) sendToBack(id);
          else sendBackward(id);
        }
        return;
      }
      if (e.key === '\'' || e.code === 'Quote') {
        e.preventDefault();
        canvasApp.toggleGrid();
        return;
      }
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        canvasApp.zoomBy(1.18);
        return;
      }
      if (e.key === '-') {
        e.preventDefault();
        canvasApp.zoomBy(1 / 1.18);
        return;
      }
      return;
    }

    if (e.altKey) return;

    // Shift+1 zoom to fit, Shift+0 zoom 100%
    if (e.shiftKey && e.code === 'Digit1') {
      e.preventDefault();
      canvasApp.zoomToFit(computeBoardBounds());
      return;
    }
    if (e.shiftKey && e.code === 'Digit0') {
      e.preventDefault();
      canvasApp.resetCamera();
      return;
    }

    if (key === 'v' || key === '1') setActiveTool('select');
    else if (key === 'f') setActiveTool('frame');
    else if (key === 'n' || key === '2') setActiveTool('note');
    else if (key === 'r' || key === '3') setActiveTool('rect');
    else if (key === 'o' || key === '4') setActiveTool('ellipse');
    else if (key === 'l') setActiveTool('line');
    else if (key === 'a' || key === '5') setActiveTool('arrow');
    else if (key === 't') setActiveTool('text');
    else if (key === 'p' || key === '6') setActiveTool('pen');
    else if (key === 'x' || key === '7') setActiveTool('delete');
    else if (e.key === '=' || e.key === '+') {
      canvasApp.zoomBy(1.18);
    } else if (e.key === '-') {
      canvasApp.zoomBy(1 / 1.18);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedIds.length > 0) {
        const toDelete = [...selectedIds];
        setSelectedIds([]);
        deleteObjects(toDelete);
      }
    } else if (
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown'
    ) {
      if (selectedIds.length > 0) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        moveObjects(selectedIds, dx, dy);
      }
    } else if (e.key === 'Escape') {
      setSelectedIds([]);
      setActiveTool('select');
    }
  }

  const unsubCamera = canvasApp.onCameraChange(() => {
    tools.select.refreshOverlay?.();
  });

  const unsubScene = scene.onAfterSync(() => {
    const alive = selectedIds.filter((id) => Boolean(scene.getObjectBounds(id)));
    if (alive.length !== selectedIds.length) {
      setSelectedIds(alive);
    } else {
      tools.select.refreshOverlay?.();
    }
  });

  canvasApp.app.canvas.addEventListener('pointerdown', onPointerDown);
  canvasApp.app.canvas.addEventListener('pointermove', onPointerMove);
  canvasApp.app.canvas.addEventListener('pointerup', onPointerUp);
  canvasApp.app.canvas.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown, { capture: true });

  applyCursor();

  return {
    getActiveTool: () => activeToolId,
    setActiveTool,
    getActiveColor: () => activeColor,
    setActiveColor,
    getSelectedId: () => selectedIds[0] ?? null,
    setSelectedId,
    getSelectedIds: () => selectedIds,
    setSelectedIds,
    toggleSelectedId,
    onToolChange(listener) {
      toolListeners.add(listener);
      return () => toolListeners.delete(listener);
    },
    onColorChange(listener) {
      colorListeners.add(listener);
      return () => colorListeners.delete(listener);
    },
    onSelectionChange(listener) {
      selectionListeners.add(listener);
      return () => selectionListeners.delete(listener);
    },
    destroy() {
      unsubCamera();
      unsubScene();
      canvasApp.app.canvas.removeEventListener('pointerdown', onPointerDown);
      canvasApp.app.canvas.removeEventListener('pointermove', onPointerMove);
      canvasApp.app.canvas.removeEventListener('pointerup', onPointerUp);
      canvasApp.app.canvas.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      for (const tool of Object.values(tools)) {
        tool.onDeactivate?.();
      }
    },
  };
}
