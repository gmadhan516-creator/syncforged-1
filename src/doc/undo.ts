import * as Y from 'yjs';
import { doc, localOrigin, objects, order, type LocalOrigin, type YObjectMap } from './schema.ts';

export interface UndoController {
  manager: Y.UndoManager;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  stopCapturing(): void;
  onStackChange(listener: () => void): () => void;
  destroy(): void;
}

export function createBoardUndoManager(
  objectsMap: Y.Map<YObjectMap>,
  orderArr: Y.Array<string>,
  origin: LocalOrigin | object
): UndoController {
  const manager = new Y.UndoManager([objectsMap, orderArr], {
    trackedOrigins: new Set([origin]),
    captureTimeout: 500,
  });

  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) {
      listener();
    }
  };

  manager.on('stack-item-added', notify);
  manager.on('stack-item-popped', notify);
  manager.on('stack-cleared', notify);

  return {
    manager,
    undo() {
      if (manager.undoStack.length === 0) return false;
      manager.undo();
      return true;
    },
    redo() {
      if (manager.redoStack.length === 0) return false;
      manager.redo();
      return true;
    },
    canUndo: () => manager.undoStack.length > 0,
    canRedo: () => manager.redoStack.length > 0,
    stopCapturing: () => manager.stopCapturing(),
    onStackChange(listener) {
      listeners.add(listener);
      listener();
      return () => listeners.delete(listener);
    },
    destroy() {
      manager.off('stack-item-added', notify);
      manager.off('stack-item-popped', notify);
      manager.off('stack-cleared', notify);
      manager.destroy();
    },
  };
}

export const undoController: UndoController = createBoardUndoManager(objects, order, localOrigin);

export function stopUndoCapture(): void {
  undoController.stopCapturing();
}

export function bindUndoShortcuts(controller: UndoController = undoController): () => void {
  function onKeyDown(e: KeyboardEvent): void {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || e.altKey) return;

    const target = e.target;
    const isInput = target instanceof HTMLInputElement;
    if (isInput) return;

    // For note textarea, intercept Ctrl/Cmd+Z so Y.UndoManager handles CRDT text undo cleanly
    const isNoteEditor =
      target instanceof HTMLTextAreaElement && target.classList.contains('sf-note-editor');
    const isOtherEditable =
      target instanceof HTMLElement &&
      !isNoteEditor &&
      (target.tagName === 'TEXTAREA' || target.isContentEditable);
    if (isOtherEditable) return;

    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) {
      e.preventDefault();
      controller.undo();
    } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
      e.preventDefault();
      controller.redo();
    }
  }

  window.addEventListener('keydown', onKeyDown, { capture: true });
  return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
}

// Keep doc import referenced cleanly for callers inspecting undo origin consistency
export { doc };
