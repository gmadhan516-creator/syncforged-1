import type * as Y from 'yjs';
import {
  getObjectSnapshot,
  getOrderedObjectIds,
  reorderObject,
  updateObject,
} from '../doc/api.ts';
import { objects, order, readObjectSnapshot, type CanvasObjectSnapshot, type ShapeType } from '../doc/schema.ts';
import type { ToolManager } from '../tools/manager.ts';
import { ICONS } from './icons.ts';

export interface LayersPanelHandle {
  refresh(): void;
  destroy(): void;
}

interface FlatLayerRow {
  id: string;
  snap: CanvasObjectSnapshot;
  depth: number;
  hasChildren: boolean;
  collapsed: boolean;
  orderIndex: number;
}

const ROW_HEIGHT = 32;

function typeIconSvg(type: ShapeType): string {
  switch (type) {
    case 'frame':
      return ICONS.frame();
    case 'group':
      return ICONS.group();
    case 'note':
      return ICONS.note();
    case 'rect':
      return ICONS.rect();
    case 'ellipse':
      return ICONS.ellipse();
    case 'line':
      return ICONS.line();
    case 'arrow':
      return ICONS.arrow();
    case 'text':
      return ICONS.text();
    case 'stroke':
      return ICONS.pen();
  }
}

export function createLayersPanel(
  host: HTMLElement,
  toolManager: ToolManager
): LayersPanelHandle {
  const panel = document.createElement('aside');
  panel.className = 'sf-inspector sf-left-panel';
  panel.dataset.role = 'layers-panel';
  panel.innerHTML = `
    <div class="sf-panel-head">
      <span class="sf-panel-title">Layers</span>
      <span class="sf-panel-badge" data-role="layer-count">0</span>
    </div>
    <div class="sf-layers-scroll" data-role="scroll">
      <div class="sf-layers-spacer" data-role="spacer"></div>
    </div>
  `;
  host.appendChild(panel);

  const countBadge = panel.querySelector<HTMLElement>('[data-role="layer-count"]')!;
  const scrollEl = panel.querySelector<HTMLElement>('[data-role="scroll"]')!;
  const spacerEl = panel.querySelector<HTMLElement>('[data-role="spacer"]')!;

  const collapsedSet = new Set<string>();
  const rowCache = new Map<
    string,
    {
      el: HTMLDivElement;
      sig: string;
      chevronBtn: HTMLButtonElement;
      glyphEl: HTMLSpanElement;
      nameEl: HTMLSpanElement;
      lockBtn: HTMLButtonElement;
      eyeBtn: HTMLButtonElement;
    }
  >();

  let flatRows: FlatLayerRow[] = [];
  let editingLayerId: string | null = null;
  let draggedLayerId: string | null = null;
  let rafScheduled = false;

  function buildFlatTree(): FlatLayerRow[] {
    const orderedIds = getOrderedObjectIds();
    const orderIndexMap = new Map<string, number>();
    const snapMap = new Map<string, CanvasObjectSnapshot>();
    const childrenMap = new Map<string | null, string[]>();

    for (let i = 0; i < orderedIds.length; i++) {
      const id = orderedIds[i];
      const map = objects.get(id);
      if (!map) continue;
      orderIndexMap.set(id, i);
      snapMap.set(id, readObjectSnapshot(map));
    }

    // Iterate top-to-bottom (reverse z-order) so top layers appear at top of panel
    for (let i = orderedIds.length - 1; i >= 0; i--) {
      const id = orderedIds[i];
      const snap = snapMap.get(id);
      if (!snap) continue;
      const validParent =
        snap.parentId && snap.parentId !== id && snapMap.has(snap.parentId)
          ? snap.parentId
          : null;
      const list = childrenMap.get(validParent) ?? [];
      list.push(id);
      childrenMap.set(validParent, list);
    }

    const out: FlatLayerRow[] = [];
    const visited = new Set<string>();

    function walk(parentId: string | null, depth: number): void {
      const ids = childrenMap.get(parentId);
      if (!ids) return;
      for (const id of ids) {
        if (visited.has(id)) continue;
        visited.add(id);
        const snap = snapMap.get(id);
        if (!snap) continue;
        const kids = childrenMap.get(id);
        const hasChildren = Boolean(kids && kids.length > 0);
        const collapsed = collapsedSet.has(id);
        out.push({
          id,
          snap,
          depth,
          hasChildren,
          collapsed,
          orderIndex: orderIndexMap.get(id) ?? 0,
        });
        if (hasChildren && !collapsed) {
          walk(id, depth + 1);
        }
      }
    }

    walk(null, 0);

    // Fallback for any cyclic orphan if concurrent reparenting ever created one
    for (let i = orderedIds.length - 1; i >= 0; i--) {
      const id = orderedIds[i];
      if (!visited.has(id)) {
        const snap = snapMap.get(id);
        if (snap) {
          out.push({
            id,
            snap,
            depth: 0,
            hasChildren: false,
            collapsed: false,
            orderIndex: orderIndexMap.get(id) ?? 0,
          });
        }
      }
    }

    return out;
  }

  function createRowElement(id: string) {
    const el = document.createElement('div');
    el.className = 'sf-layer-row';
    el.dataset.layerId = id;
    el.draggable = true;

    const chevronBtn = document.createElement('button');
    chevronBtn.type = 'button';
    chevronBtn.className = 'sf-layer-chevron';
    chevronBtn.setAttribute('aria-label', 'Toggle children');

    const glyphEl = document.createElement('span');
    glyphEl.className = 'sf-layer-glyph';

    const nameEl = document.createElement('span');
    nameEl.className = 'sf-layer-name';

    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = 'sf-layer-act';
    lockBtn.dataset.action = 'lock';
    lockBtn.title = 'Lock / Unlock';

    const eyeBtn = document.createElement('button');
    eyeBtn.type = 'button';
    eyeBtn.className = 'sf-layer-act';
    eyeBtn.dataset.action = 'visible';
    eyeBtn.title = 'Show / Hide';

    el.appendChild(chevronBtn);
    el.appendChild(glyphEl);
    el.appendChild(nameEl);
    el.appendChild(lockBtn);
    el.appendChild(eyeBtn);

    chevronBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (collapsedSet.has(id)) collapsedSet.delete(id);
      else collapsedSet.add(id);
      refresh();
    });

    el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button, input')) return;
      toolManager.setActiveTool('select');
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        toolManager.toggleSelectedId(id);
      } else {
        toolManager.setSelectedIds([id]);
      }
    });

    nameEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      startInlineRename(id);
    });

    lockBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const snap = getObjectSnapshot(id);
      if (!snap) return;
      updateObject(id, { locked: !snap.locked });
    });

    eyeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const snap = getObjectSnapshot(id);
      if (!snap) return;
      updateObject(id, { visible: !snap.visible });
    });

    el.addEventListener('dragstart', (e) => {
      draggedLayerId = id;
      el.classList.add('is-dragging');
      e.dataTransfer?.setData('text/plain', id);
    });

    el.addEventListener('dragend', () => {
      draggedLayerId = null;
      el.classList.remove('is-dragging', 'drop-above', 'drop-below');
    });

    el.addEventListener('dragover', (e) => {
      if (!draggedLayerId || draggedLayerId === id) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const isTop = e.clientY - rect.top < rect.height / 2;
      el.classList.toggle('drop-above', isTop);
      el.classList.toggle('drop-below', !isTop);
    });

    el.addEventListener('dragleave', () => {
      el.classList.remove('drop-above', 'drop-below');
    });

    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drop-above', 'drop-below');
      const srcId = draggedLayerId || e.dataTransfer?.getData('text/plain') || '';
      draggedLayerId = null;
      if (!srcId || srcId === id) return;

      const targetRow = flatRows.find((r) => r.id === id);
      if (!targetRow) return;

      const rect = el.getBoundingClientRect();
      const dropAboveInPanel = e.clientY - rect.top < rect.height / 2;
      // Top of panel = higher index in `order` array
      const desiredOrderIdx = dropAboveInPanel ? targetRow.orderIndex + 1 : targetRow.orderIndex;
      const srcRow = flatRows.find((r) => r.id === srcId);
      const adjustedIdx =
        srcRow && srcRow.orderIndex < desiredOrderIdx ? desiredOrderIdx - 1 : desiredOrderIdx;
      reorderObject(srcId, adjustedIdx);
    });

    return { el, sig: '', chevronBtn, glyphEl, nameEl, lockBtn, eyeBtn };
  }

  function startInlineRename(id: string): void {
    const entry = rowCache.get(id);
    const snap = getObjectSnapshot(id);
    if (!entry || !snap) return;

    editingLayerId = id;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'sf-layer-rename-input';
    input.value = snap.name;

    entry.nameEl.style.display = 'none';
    entry.el.insertBefore(input, entry.lockBtn);
    input.focus();
    input.select();

    let finished = false;
    const commit = (save: boolean): void => {
      if (finished) return;
      finished = true;
      editingLayerId = null;
      const nextName = input.value.trim();
      input.remove();
      entry.nameEl.style.display = '';
      if (save && nextName && nextName !== snap.name) {
        updateObject(id, { name: nextName });
      }
    };

    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commit(true);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        commit(false);
      }
    });
    input.addEventListener('blur', () => commit(true));
  }

  function renderVisibleWindow(): void {
    const total = flatRows.length;
    countBadge.textContent = String(total);
    spacerEl.style.height = `${total * ROW_HEIGHT}px`;

    const viewHeight = scrollEl.clientHeight || 420;
    const scrollTop = scrollEl.scrollTop;
    const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 6);
    const endIdx = Math.min(total, Math.ceil((scrollTop + viewHeight) / ROW_HEIGHT) + 6);

    const selected = new Set(toolManager.getSelectedIds());
    const mountedIds = new Set<string>();

    for (let i = startIdx; i < endIdx; i++) {
      const row = flatRows[i];
      mountedIds.add(row.id);

      let entry = rowCache.get(row.id);
      if (!entry) {
        entry = createRowElement(row.id);
        rowCache.set(row.id, entry);
      }

      const isSelected = selected.has(row.id);
      const sig = `${i}|${row.depth}|${row.snap.type}|${row.snap.name}|${row.snap.visible}|${row.snap.locked}|${isSelected}|${row.hasChildren}|${row.collapsed}`;

      if (entry.sig !== sig) {
        entry.sig = sig;
        entry.el.style.top = `${i * ROW_HEIGHT}px`;
        entry.el.style.paddingLeft = `${8 + row.depth * 14}px`;
        entry.el.classList.toggle('is-selected', isSelected);
        entry.el.classList.toggle('is-hidden-layer', !row.snap.visible);
        entry.el.classList.toggle('is-locked-layer', row.snap.locked);

        entry.chevronBtn.innerHTML = row.hasChildren
          ? row.collapsed
            ? ICONS.chevronRight(14)
            : ICONS.chevronDown(14)
          : '';
        entry.chevronBtn.style.visibility = row.hasChildren ? 'visible' : 'hidden';

        entry.glyphEl.innerHTML = typeIconSvg(row.snap.type);
        if (editingLayerId !== row.id) {
          entry.nameEl.textContent = row.snap.name;
        }
        entry.lockBtn.innerHTML = row.snap.locked ? ICONS.lock() : ICONS.unlock();
        entry.lockBtn.classList.toggle('is-on', row.snap.locked);
        entry.eyeBtn.innerHTML = row.snap.visible ? ICONS.eye() : ICONS.eyeOff();
        entry.eyeBtn.classList.toggle('is-on', !row.snap.visible);
      }

      if (entry.el.parentElement !== spacerEl) {
        spacerEl.appendChild(entry.el);
      }
    }

    // Detach off-screen or deleted rows cleanly
    for (const [id, entry] of rowCache.entries()) {
      if (!mountedIds.has(id)) {
        if (entry.el.parentElement === spacerEl) {
          entry.el.remove();
        }
        if (!objects.has(id)) {
          rowCache.delete(id);
        }
      }
    }
  }

  function refresh(): void {
    flatRows = buildFlatTree();
    renderVisibleWindow();
  }

  function scheduleRefresh(): void {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      refresh();
    });
  }

  function onObjectsDeep(_events: Y.YEvent<Y.AbstractType<unknown>>[]): void {
    scheduleRefresh();
  }

  function onOrderChange(): void {
    scheduleRefresh();
  }

  scrollEl.addEventListener('scroll', renderVisibleWindow);
  objects.observeDeep(onObjectsDeep);
  order.observe(onOrderChange);
  const unsubSel = toolManager.onSelectionChange(() => renderVisibleWindow());

  refresh();

  return {
    refresh,
    destroy() {
      scrollEl.removeEventListener('scroll', renderVisibleWindow);
      objects.unobserveDeep(onObjectsDeep);
      order.unobserve(onOrderChange);
      unsubSel();
      panel.remove();
    },
  };
}
