import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Awareness } from 'y-protocols/awareness';
import { doc } from '../doc/schema.ts';
import type { CanvasApp } from '../render/app.ts';
import type { SceneController } from '../render/scene.ts';
import { getContrastInk, parseHexColor } from '../render/shapes/utils.ts';
import { COLLABORATOR_PALETTE } from '../tokens.ts';

export interface AwarenessUser {
  clientId: number;
  name: string;
  color: string;
  cursor: { x: number; y: number } | null;
  selection: string[];
  isLocal: boolean;
}

export interface AwarenessController {
  getUsers(): AwarenessUser[];
  getLocalColor(): string;
  setLocalName(name: string): void;
  setLocalSelection(selection: string[]): void;
  onUsersChange(listener: (users: AwarenessUser[]) => void): () => void;
  destroy(): void;
}

const CURSOR_COLORS = COLLABORATOR_PALETTE;

const CURSOR_THROTTLE_MS = 35;

interface RemoteCursorView {
  container: Container;
  pointer: Graphics;
  pill: Graphics;
  label: Text;
  prevName: string;
  prevColor: string;
  worldX: number;
  worldY: number;
}

function pickUserColor(clientId: number): string {
  return CURSOR_COLORS[Math.abs(clientId) % CURSOR_COLORS.length];
}

export function createAwarenessController(
  awareness: Awareness,
  canvasApp: CanvasApp,
  initialName: string,
  scene?: SceneController
): AwarenessController {
  const localColor = pickUserColor(doc.clientID);
  let localName = initialName;
  let localSelection: string[] = [];
  let localCursor: { x: number; y: number } | null = null;
  let lastCursorSentAt = 0;
  let pendingCursorTimer: number | null = null;

  const selectionOverlay = new Container();
  const selectionGfx = new Graphics();
  selectionOverlay.addChild(selectionGfx);
  const selectionTagPool: Array<{ bg: Graphics; text: Text }> = [];

  const cursorLayer = new Container();
  canvasApp.overlayLayer.addChild(selectionOverlay);
  canvasApp.overlayLayer.addChild(cursorLayer);

  const cursorViews = new Map<number, RemoteCursorView>();
  const userListeners = new Set<(users: AwarenessUser[]) => void>();
  let lastUsersSignature = '';

  function publishLocalState(): void {
    awareness.setLocalState({
      name: localName,
      color: localColor,
      cursor: localCursor,
      selection: localSelection,
    });
  }

  function getUsers(): AwarenessUser[] {
    const result: AwarenessUser[] = [];
    for (const [clientId, state] of awareness.getStates().entries()) {
      if (!state || typeof state !== 'object') continue;
      const rec = state as Record<string, unknown>;
      const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name : `Peer-${clientId % 1000}`;
      const color = typeof rec.color === 'string' ? rec.color : pickUserColor(clientId);
      const rawCursor = rec.cursor as { x?: unknown; y?: unknown } | null | undefined;
      const cursor =
        rawCursor &&
        typeof rawCursor.x === 'number' &&
        typeof rawCursor.y === 'number' &&
        Number.isFinite(rawCursor.x) &&
        Number.isFinite(rawCursor.y)
          ? { x: rawCursor.x, y: rawCursor.y }
          : null;
      const selection = Array.isArray(rec.selection)
        ? rec.selection.filter((id): id is string => typeof id === 'string')
        : [];

      result.push({
        clientId,
        name,
        color,
        cursor,
        selection,
        isLocal: clientId === doc.clientID,
      });
    }
    return result.sort((a, b) => Number(b.isLocal) - Number(a.isLocal) || a.clientId - b.clientId);
  }

  function drawRemoteSelections(): void {
    selectionGfx.clear();
    for (const tag of selectionTagPool) {
      tag.bg.visible = false;
      tag.text.visible = false;
    }
    if (!scene) return;

    let tagIdx = 0;
    const users = getUsers();
    for (const user of users) {
      if (user.isLocal || user.selection.length === 0) continue;
      const colorNum = parseHexColor(user.color, 0x2563eb);
      const inkNum = getContrastInk(user.color);

      for (const objId of user.selection) {
        const b = scene.getObjectBounds(objId);
        if (!b) continue;
        const tl = canvasApp.worldToScreen(b.x, b.y);
        const br = canvasApp.worldToScreen(b.x + b.w, b.y + b.h);
        const w = Math.max(8, br.x - tl.x);
        const h = Math.max(8, br.y - tl.y);

        selectionGfx.rect(tl.x - 2, tl.y - 2, w + 4, h + 4).stroke({
          color: colorNum,
          width: 2,
          alpha: 0.9,
        });

        let tag = selectionTagPool[tagIdx];
        if (!tag) {
          const bg = new Graphics();
          const text = new Text({
            text: '',
            style: new TextStyle({
              fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
              fontSize: 11,
              fontWeight: '600',
              fill: 0xffffff,
            }),
          });
          selectionOverlay.addChild(bg);
          selectionOverlay.addChild(text);
          tag = { bg, text };
          selectionTagPool.push(tag);
        }
        tagIdx++;

        tag.text.text = user.name;
        tag.text.style.fill = inkNum;
        tag.text.position.set(tl.x + 2, tl.y - 19);
        tag.text.visible = true;

        tag.bg.clear();
        tag.bg
          .roundRect(tl.x - 2, tl.y - 21, Math.max(24, tag.text.width + 10), 17, 4)
          .fill({ color: colorNum, alpha: 0.95 });
        tag.bg.visible = true;
      }
    }
  }

  function repositionCursors(): void {
    for (const view of cursorViews.values()) {
      const screen = canvasApp.worldToScreen(view.worldX, view.worldY);
      view.container.position.set(screen.x, screen.y);
    }
    drawRemoteSelections();
  }

  function syncRemoteCursors(): void {
    const users = getUsers();
    const activeRemoteIds = new Set<number>();

    for (const user of users) {
      if (user.isLocal || !user.cursor) continue;
      activeRemoteIds.add(user.clientId);

      let view = cursorViews.get(user.clientId);
      if (!view) {
        const container = new Container();
        const pointer = new Graphics();
        const pill = new Graphics();
        const label = new Text({
          text: user.name,
          style: new TextStyle({
            fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
            fontSize: 12,
            fontWeight: '500',
            fill: 0xffffff,
          }),
        });
        label.position.set(18, 17);
        container.addChild(pointer);
        container.addChild(pill);
        container.addChild(label);
        cursorLayer.addChild(container);

        view = {
          container,
          pointer,
          pill,
          label,
          prevName: '',
          prevColor: '',
          worldX: user.cursor.x,
          worldY: user.cursor.y,
        };
        cursorViews.set(user.clientId, view);
      }

      view.worldX = user.cursor.x;
      view.worldY = user.cursor.y;

      if (view.prevName !== user.name || view.prevColor !== user.color) {
        view.prevName = user.name;
        view.prevColor = user.color;

        const colorNum = parseHexColor(user.color, 0x2563eb);
        const inkNum = getContrastInk(user.color);

        view.pointer.clear();
        view.pointer
          .poly([0, 0, 15, 7, 7, 15], true)
          .fill({ color: colorNum })
          .stroke({ color: 0xffffff, width: 1.5 });

        view.label.text = user.name;
        view.label.style.fill = inkNum;

        const pillW = Math.max(36, view.label.width + 14);
        const pillH = 22;
        view.pill.clear();
        view.pill
          .roundRect(12, 14, pillW, pillH, 999)
          .fill({ color: colorNum })
          .stroke({ color: 0xffffff, width: 1.5 });
      }
    }

    for (const [id, view] of cursorViews.entries()) {
      if (!activeRemoteIds.has(id)) {
        cursorLayer.removeChild(view.container);
        view.container.destroy({ children: true });
        cursorViews.delete(id);
      }
    }

    repositionCursors();

    const sig = users.map((u) => `${u.clientId}:${u.name}:${u.color}:${u.isLocal ? 1 : 0}`).join('|');
    if (sig !== lastUsersSignature) {
      lastUsersSignature = sig;
      for (const listener of userListeners) {
        listener(users);
      }
    }
  }

  function flushCursor(x: number, y: number): void {
    localCursor = { x, y };
    lastCursorSentAt = performance.now();
    publishLocalState();
  }

  function onPointerMove(e: PointerEvent): void {
    const rect = canvasApp.app.canvas.getBoundingClientRect();
    const world = canvasApp.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const now = performance.now();
    const elapsed = now - lastCursorSentAt;

    if (elapsed >= CURSOR_THROTTLE_MS) {
      if (pendingCursorTimer !== null) {
        window.clearTimeout(pendingCursorTimer);
        pendingCursorTimer = null;
      }
      flushCursor(world.x, world.y);
    } else if (pendingCursorTimer === null) {
      pendingCursorTimer = window.setTimeout(() => {
        pendingCursorTimer = null;
        flushCursor(world.x, world.y);
      }, CURSOR_THROTTLE_MS - elapsed);
    }
  }

  function onPointerLeave(): void {
    if (pendingCursorTimer !== null) {
      window.clearTimeout(pendingCursorTimer);
      pendingCursorTimer = null;
    }
    localCursor = null;
    publishLocalState();
  }

  awareness.on('change', syncRemoteCursors);
  const unsubCam = canvasApp.onCameraChange(repositionCursors);
  const unsubScene = scene?.onAfterSync(drawRemoteSelections);

  canvasApp.app.canvas.addEventListener('pointermove', onPointerMove);
  canvasApp.app.canvas.addEventListener('pointerleave', onPointerLeave);

  publishLocalState();
  syncRemoteCursors();

  return {
    getUsers,
    getLocalColor: () => localColor,
    setLocalName(name: string) {
      localName = name;
      publishLocalState();
    },
    setLocalSelection(selection: string[]) {
      localSelection = selection;
      publishLocalState();
    },
    onUsersChange(listener) {
      userListeners.add(listener);
      listener(getUsers());
      return () => userListeners.delete(listener);
    },
    destroy() {
      if (pendingCursorTimer !== null) {
        window.clearTimeout(pendingCursorTimer);
      }
      awareness.off('change', syncRemoteCursors);
      unsubCam();
      unsubScene?.();
      canvasApp.app.canvas.removeEventListener('pointermove', onPointerMove);
      canvasApp.app.canvas.removeEventListener('pointerleave', onPointerLeave);
      for (const view of cursorViews.values()) {
        cursorLayer.removeChild(view.container);
        view.container.destroy({ children: true });
      }
      cursorViews.clear();
      canvasApp.overlayLayer.removeChild(selectionOverlay);
      selectionOverlay.destroy({ children: true });
      canvasApp.overlayLayer.removeChild(cursorLayer);
      cursorLayer.destroy({ children: true });
    },
  };
}
