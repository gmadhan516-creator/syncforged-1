import type { UndoController } from '../doc/undo.ts';
import type { ToolManager } from '../tools/manager.ts';
import type { ToolId } from '../tools/types.ts';
import { ICONS } from './icons.ts';

interface ToolDef {
  id: ToolId;
  label: string;
  shortcut: string;
  svg: () => string;
}

const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select', shortcut: 'V', svg: ICONS.select },
  { id: 'frame', label: 'Frame', shortcut: 'F', svg: ICONS.frame },
  { id: 'note', label: 'Note', shortcut: 'N', svg: ICONS.note },
  { id: 'rect', label: 'Rect', shortcut: 'R', svg: ICONS.rect },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'O', svg: ICONS.ellipse },
  { id: 'line', label: 'Line', shortcut: 'L', svg: ICONS.line },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', svg: ICONS.arrow },
  { id: 'text', label: 'Text', shortcut: 'T', svg: ICONS.text },
  { id: 'pen', label: 'Pen', shortcut: 'P', svg: ICONS.pen },
  { id: 'delete', label: 'Delete', shortcut: 'X', svg: ICONS.delete },
];

export interface ToolbarHandle {
  element: HTMLElement;
  destroy(): void;
}

export function createToolbar(
  host: HTMLElement,
  toolManager: ToolManager,
  undo?: UndoController
): ToolbarHandle {
  const dock = document.createElement('div');
  dock.className = 'sf-dock';
  dock.setAttribute('role', 'toolbar');
  dock.setAttribute('aria-label', 'Canvas tools');

  const toolGroup = document.createElement('div');
  toolGroup.className = 'sf-tool-group';
  dock.appendChild(toolGroup);

  const buttons = new Map<ToolId, HTMLButtonElement>();

  for (const def of TOOLS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sf-tool-btn';
    btn.dataset.tool = def.id;
    btn.title = `${def.label} (${def.shortcut})`;
    btn.setAttribute('aria-label', `${def.label} (${def.shortcut})`);
    btn.innerHTML = `<span class="sf-tool-icon">${def.svg()}</span><span class="sf-tool-label">${def.label}</span><kbd class="sf-kbd">${def.shortcut}</kbd>`;
    btn.addEventListener('click', () => {
      toolManager.setActiveTool(def.id);
    });
    toolGroup.appendChild(btn);
    buttons.set(def.id, btn);
  }

  function syncActive(active: ToolId): void {
    for (const [id, btn] of buttons.entries()) {
      const isActive = id === active;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  }

  syncActive(toolManager.getActiveTool());
  const unsub = toolManager.onToolChange(syncActive);

  let unsubUndo: (() => void) | undefined;
  if (undo) {
    const divider = document.createElement('div');
    divider.className = 'sf-dock-divider';

    const undoGroup = document.createElement('div');
    undoGroup.className = 'sf-undo-group';

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'sf-icon-btn';
    undoBtn.dataset.action = 'undo';
    undoBtn.title = 'Undo my last edit (Ctrl/Cmd+Z)';
    undoBtn.setAttribute('aria-label', 'Undo');
    undoBtn.innerHTML = ICONS.undo();
    undoBtn.addEventListener('click', () => undo.undo());

    const redoBtn = document.createElement('button');
    redoBtn.type = 'button';
    redoBtn.className = 'sf-icon-btn';
    redoBtn.dataset.action = 'redo';
    redoBtn.title = 'Redo my last edit (Ctrl/Cmd+Shift+Z)';
    redoBtn.setAttribute('aria-label', 'Redo');
    redoBtn.innerHTML = ICONS.redo();
    redoBtn.addEventListener('click', () => undo.redo());

    undoGroup.appendChild(undoBtn);
    undoGroup.appendChild(redoBtn);
    dock.appendChild(divider);
    dock.appendChild(undoGroup);

    unsubUndo = undo.onStackChange(() => {
      undoBtn.disabled = !undo.canUndo();
      redoBtn.disabled = !undo.canRedo();
    });
  }

  host.appendChild(dock);

  return {
    element: dock,
    destroy() {
      unsub();
      unsubUndo?.();
      dock.remove();
    },
  };
}
