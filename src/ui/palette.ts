import { getObjectSnapshot, updateObject } from '../doc/api.ts';
import type { ToolManager } from '../tools/manager.ts';

export const PALETTE_COLORS = [
  { hex: '#FEF3C7', name: 'Butter' },
  { hex: '#DBEAFE', name: 'Sky' },
  { hex: '#DCFCE7', name: 'Sage' },
  { hex: '#FCE7F3', name: 'Rose' },
  { hex: '#2563EB', name: 'Cobalt' },
  { hex: '#171717', name: 'Graphite' },
] as const;

export interface ColorPaletteHandle {
  destroy(): void;
}

export function createColorPalette(
  dockEl: HTMLElement,
  toolManager: ToolManager
): ColorPaletteHandle {
  const divider = document.createElement('div');
  divider.className = 'sf-dock-divider';

  const group = document.createElement('div');
  group.className = 'sf-palette-group';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Color palette');

  const swatches = new Map<string, HTMLButtonElement>();

  for (const swatch of PALETTE_COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sf-swatch';
    btn.style.backgroundColor = swatch.hex;
    btn.title = swatch.name;
    btn.setAttribute('aria-label', `Color ${swatch.name}`);
    btn.addEventListener('click', () => {
      toolManager.setActiveColor(swatch.hex);
      const selectedIds = toolManager.getSelectedIds();
      for (const id of selectedIds) {
        const snap = getObjectSnapshot(id);
        if (!snap) continue;
        if (snap.type === 'arrow' || snap.type === 'line' || snap.type === 'stroke') {
          updateObject(id, { color: swatch.hex, stroke: swatch.hex });
        } else {
          updateObject(id, { color: swatch.hex, fill: swatch.hex });
        }
      }
    });
    group.appendChild(btn);
    swatches.set(swatch.hex.toUpperCase(), btn);
  }

  function syncActive(color: string): void {
    const upper = color.toUpperCase();
    for (const [hex, btn] of swatches.entries()) {
      const isSelected = hex === upper;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }
  }

  syncActive(toolManager.getActiveColor());
  const unsub = toolManager.onColorChange(syncActive);

  dockEl.appendChild(divider);
  dockEl.appendChild(group);

  return {
    destroy() {
      unsub();
      divider.remove();
      group.remove();
    },
  };
}
