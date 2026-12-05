import type * as Y from 'yjs';
import {
  alignObjects,
  distributeObjects,
  getObjectSnapshot,
  groupObjects,
  ungroupObject,
  updateObject,
  updateObjects,
  type AlignMode,
} from '../doc/api.ts';
import { objects, type CanvasObjectSnapshot, type TextAlign } from '../doc/schema.ts';
import type { CanvasApp } from '../render/app.ts';
import type { SceneController } from '../render/scene.ts';
import type { ToolManager } from '../tools/manager.ts';
import { ICONS } from './icons.ts';

export interface PropertiesPanelHandle {
  refresh(): void;
  destroy(): void;
}

const QUICK_SWATCHES = ['#FEF3C7', '#DBEAFE', '#DCFCE7', '#FCE7F3', '#2563EB', '#171717', '#FFFFFF'];
const RECENT_COLORS_KEY = 'syncforge:recent-colors';

function loadRecentColors(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_COLORS_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(arr)
      ? arr.filter((c): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)).slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

function pushRecentColor(hex: string): void {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
  const upper = hex.toUpperCase();
  const next = [upper, ...loadRecentColors().filter((c) => c.toUpperCase() !== upper)].slice(0, 6);
  try {
    localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
}

function commonValue<T>(snaps: CanvasObjectSnapshot[], getter: (s: CanvasObjectSnapshot) => T): T | 'mixed' {
  if (snaps.length === 0) return 'mixed';
  const first = getter(snaps[0]);
  for (let i = 1; i < snaps.length; i++) {
    if (getter(snaps[i]) !== first) return 'mixed';
  }
  return first;
}

function normalizeHex(raw: string): string | null {
  const s = raw.trim();
  if (s.toLowerCase() === 'none') return 'none';
  const withHash = s.startsWith('#') ? s : `#${s}`;
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) return withHash.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

export function createPropertiesPanel(
  host: HTMLElement,
  toolManager: ToolManager,
  canvasApp?: CanvasApp,
  scene?: SceneController
): PropertiesPanelHandle {
  const panel = document.createElement('aside');
  panel.className = 'sf-inspector sf-right-panel';
  panel.dataset.role = 'properties-panel';
  panel.innerHTML = `
    <div class="sf-panel-head">
      <span class="sf-panel-title">Properties</span>
      <span class="sf-panel-badge" data-role="sel-badge">None</span>
    </div>
    <div class="sf-panel-empty" data-role="empty">
      Select a layer or shape to edit layout, colors, and typography
    </div>
    <div class="sf-prop-body" data-role="body" style="display:none">
      <div class="sf-prop-section">
        <div class="sf-prop-row">
          <input type="text" class="sf-prop-input sf-prop-name" data-field="name" placeholder="Layer name" />
        </div>
      </div>

      <div class="sf-prop-section">
        <div class="sf-prop-label">Layout</div>
        <div class="sf-prop-grid-2">
          <label class="sf-num-field"><span>X</span><input type="number" step="1" data-field="x" /></label>
          <label class="sf-num-field"><span>Y</span><input type="number" step="1" data-field="y" /></label>
          <label class="sf-num-field"><span>W</span><input type="number" min="12" step="1" data-field="w" /></label>
          <label class="sf-num-field"><span>H</span><input type="number" min="12" step="1" data-field="h" /></label>
          <label class="sf-num-field"><span>Rot°</span><input type="number" step="1" data-field="rotation" /></label>
          <label class="sf-num-field"><span>Rad</span><input type="number" min="0" step="1" data-field="radius" /></label>
        </div>
      </div>

      <div class="sf-prop-section">
        <div class="sf-prop-label">Opacity</div>
        <div class="sf-prop-row">
          <input type="range" class="sf-range" min="0" max="100" step="1" data-field="opacity-range" />
          <label class="sf-num-field sf-num-compact"><input type="number" min="0" max="100" step="1" data-field="opacity" /><span>%</span></label>
        </div>
      </div>

      <div class="sf-prop-section">
        <div class="sf-prop-label-row">
          <span class="sf-prop-label">Fill</span>
          <button type="button" class="sf-mini-btn" data-action="clear-fill">None</button>
        </div>
        <div class="sf-color-row">
          <input type="color" class="sf-color-picker" data-field="fill-picker" />
          <input type="text" class="sf-prop-input sf-hex-input" data-field="fill" placeholder="#FEF3C7 or none" />
        </div>
        <div class="sf-mini-swatches" data-role="fill-swatches"></div>
      </div>

      <div class="sf-prop-section">
        <div class="sf-prop-label-row">
          <span class="sf-prop-label">Stroke</span>
          <button type="button" class="sf-mini-btn" data-action="clear-stroke">None</button>
        </div>
        <div class="sf-color-row">
          <input type="color" class="sf-color-picker" data-field="stroke-picker" />
          <input type="text" class="sf-prop-input sf-hex-input" data-field="stroke" placeholder="#2563EB or none" />
          <label class="sf-num-field sf-num-w"><input type="number" min="0" max="40" step="0.5" data-field="strokeWidth" /></label>
        </div>
      </div>

      <div class="sf-prop-section" data-section="text" style="display:none">
        <div class="sf-prop-label">Typography</div>
        <div class="sf-prop-grid-2">
          <label class="sf-num-field"><span>Size</span><input type="number" min="8" max="160" step="1" data-field="fontSize" /></label>
          <select class="sf-prop-select" data-field="fontWeight">
            <option value="400">Regular</option>
            <option value="500">Medium</option>
            <option value="600">Semibold</option>
            <option value="700">Bold</option>
          </select>
        </div>
        <div class="sf-align-row">
          <button type="button" class="sf-align-btn" data-align="left">Left</button>
          <button type="button" class="sf-align-btn" data-align="center">Center</button>
          <button type="button" class="sf-align-btn" data-align="right">Right</button>
        </div>
      </div>

      <div class="sf-prop-section" data-section="frame" style="display:none">
        <label class="sf-check-row">
          <input type="checkbox" data-field="clipContent" />
          <span>Clip content inside frame</span>
        </label>
      </div>

      <div class="sf-prop-section" data-section="group" style="display:none">
        <div class="sf-prop-row">
          <button type="button" class="sf-proof-btn sf-proof-btn-accent" data-action="group" style="display:none">Group (Ctrl+G)</button>
          <button type="button" class="sf-proof-btn" data-action="ungroup" style="display:none">Ungroup (Ctrl+Shift+G)</button>
        </div>
      </div>

      <div class="sf-prop-section" data-section="align" style="display:none">
        <div class="sf-prop-label">Align &amp; Distribute</div>
        <div class="sf-align-grid">
          <button type="button" class="sf-align-btn" data-align-op="left" title="Align left" aria-label="Align left">${ICONS.alignLeft()}</button>
          <button type="button" class="sf-align-btn" data-align-op="center" title="Align center" aria-label="Align center">${ICONS.alignCenter()}</button>
          <button type="button" class="sf-align-btn" data-align-op="right" title="Align right" aria-label="Align right">${ICONS.alignRight()}</button>
          <button type="button" class="sf-align-btn" data-align-op="top" title="Align top" aria-label="Align top">${ICONS.alignTop()}</button>
          <button type="button" class="sf-align-btn" data-align-op="middle" title="Align middle" aria-label="Align middle">${ICONS.alignMiddle()}</button>
          <button type="button" class="sf-align-btn" data-align-op="bottom" title="Align bottom" aria-label="Align bottom">${ICONS.alignBottom()}</button>
          <button type="button" class="sf-align-btn" data-dist="x" title="Distribute horizontally" aria-label="Distribute horizontally">${ICONS.distX()}</button>
          <button type="button" class="sf-align-btn" data-dist="y" title="Distribute vertically" aria-label="Distribute vertically">${ICONS.distY()}</button>
        </div>
      </div>

      <div class="sf-prop-section" data-section="export">
        <div class="sf-prop-label">Export PNG</div>
        <div class="sf-prop-row">
          <button type="button" class="sf-proof-btn" data-export="1">Export 1× PNG</button>
          <button type="button" class="sf-proof-btn" data-export="2">Export 2× PNG</button>
        </div>
      </div>
    </div>
  `;

  host.appendChild(panel);

  const badgeEl = panel.querySelector<HTMLElement>('[data-role="sel-badge"]')!;
  const emptyEl = panel.querySelector<HTMLElement>('[data-role="empty"]')!;
  const bodyEl = panel.querySelector<HTMLElement>('[data-role="body"]')!;
  const textSection = panel.querySelector<HTMLElement>('[data-section="text"]')!;
  const frameSection = panel.querySelector<HTMLElement>('[data-section="frame"]')!;
  const groupSection = panel.querySelector<HTMLElement>('[data-section="group"]')!;
  const alignSection = panel.querySelector<HTMLElement>('[data-section="align"]')!;
  const groupBtn = panel.querySelector<HTMLButtonElement>('[data-action="group"]')!;
  const ungroupBtn = panel.querySelector<HTMLButtonElement>('[data-action="ungroup"]')!;
  const fillSwatchesEl = panel.querySelector<HTMLElement>('[data-role="fill-swatches"]')!;

  const fieldEl = <T extends HTMLElement>(name: string): T =>
    panel.querySelector<T>(`[data-field="${name}"]`)!;

  const nameIn = fieldEl<HTMLInputElement>('name');
  const xIn = fieldEl<HTMLInputElement>('x');
  const yIn = fieldEl<HTMLInputElement>('y');
  const wIn = fieldEl<HTMLInputElement>('w');
  const hIn = fieldEl<HTMLInputElement>('h');
  const rotIn = fieldEl<HTMLInputElement>('rotation');
  const radIn = fieldEl<HTMLInputElement>('radius');
  const opRangeIn = fieldEl<HTMLInputElement>('opacity-range');
  const opIn = fieldEl<HTMLInputElement>('opacity');
  const fillPickerIn = fieldEl<HTMLInputElement>('fill-picker');
  const fillIn = fieldEl<HTMLInputElement>('fill');
  const strokePickerIn = fieldEl<HTMLInputElement>('stroke-picker');
  const strokeIn = fieldEl<HTMLInputElement>('stroke');
  const strokeWIn = fieldEl<HTMLInputElement>('strokeWidth');
  const fontSizeIn = fieldEl<HTMLInputElement>('fontSize');
  const fontWeightSel = fieldEl<HTMLSelectElement>('fontWeight');
  const clipCheck = fieldEl<HTMLInputElement>('clipContent');

  function setInputVal(input: HTMLInputElement, val: string | number | 'mixed', round = false): void {
    if (document.activeElement === input) return;
    if (val === 'mixed') {
      input.value = '';
      input.placeholder = 'Mixed';
    } else {
      input.placeholder = '';
      input.value =
        typeof val === 'number' ? String(round ? Math.round(val * 10) / 10 : val) : val;
    }
  }

  function renderSwatches(): void {
    fillSwatchesEl.innerHTML = '';
    const all = Array.from(new Set([...QUICK_SWATCHES, ...loadRecentColors()]));
    for (const hex of all) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sf-mini-swatch';
      btn.style.backgroundColor = hex;
      btn.title = hex;
      btn.addEventListener('click', () => {
        const ids = toolManager.getSelectedIds();
        if (ids.length === 0) return;
        pushRecentColor(hex);
        updateObjects(ids, { fill: hex, color: hex });
        renderSwatches();
      });
      fillSwatchesEl.appendChild(btn);
    }
  }

  function refresh(): void {
    const ids = toolManager.getSelectedIds();
    const snaps = ids
      .map((id) => getObjectSnapshot(id))
      .filter((s): s is CanvasObjectSnapshot => Boolean(s));

    if (snaps.length === 0) {
      badgeEl.textContent = 'None';
      emptyEl.style.display = 'block';
      bodyEl.style.display = 'none';
      return;
    }

    emptyEl.style.display = 'none';
    bodyEl.style.display = 'block';
    badgeEl.textContent = snaps.length === 1 ? snaps[0].type : `${snaps.length} items`;

    setInputVal(nameIn, commonValue(snaps, (s) => s.name));
    setInputVal(xIn, commonValue(snaps, (s) => s.x), true);
    setInputVal(yIn, commonValue(snaps, (s) => s.y), true);
    setInputVal(wIn, commonValue(snaps, (s) => s.w), true);
    setInputVal(hIn, commonValue(snaps, (s) => s.h), true);
    setInputVal(rotIn, commonValue(snaps, (s) => s.rotation), true);
    setInputVal(radIn, commonValue(snaps, (s) => s.radius), true);

    const op = commonValue(snaps, (s) => Math.round(s.opacity * 100));
    setInputVal(opIn, op);
    if (op !== 'mixed' && document.activeElement !== opRangeIn) {
      opRangeIn.value = String(op);
    }

    const fillVal = commonValue(snaps, (s) => s.fill);
    setInputVal(fillIn, fillVal);
    if (fillVal !== 'mixed' && /^#[0-9a-fA-F]{6}$/.test(fillVal)) {
      fillPickerIn.value = fillVal;
    }

    const strokeVal = commonValue(snaps, (s) => s.stroke);
    setInputVal(strokeIn, strokeVal);
    if (strokeVal !== 'mixed' && /^#[0-9a-fA-F]{6}$/.test(strokeVal)) {
      strokePickerIn.value = strokeVal;
    }

    setInputVal(strokeWIn, commonValue(snaps, (s) => s.strokeWidth), true);

    const hasText = snaps.some((s) => s.type === 'note' || s.type === 'text');
    textSection.style.display = hasText ? 'block' : 'none';
    if (hasText) {
      const textSnaps = snaps.filter((s) => s.type === 'note' || s.type === 'text');
      setInputVal(fontSizeIn, commonValue(textSnaps, (s) => s.fontSize), true);
      const fw = commonValue(textSnaps, (s) => s.fontWeight);
      if (fw !== 'mixed' && document.activeElement !== fontWeightSel) {
        fontWeightSel.value = fw;
      }
      const align = commonValue(textSnaps, (s) => s.textAlign);
      for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-align]')) {
        btn.classList.toggle('is-active', align !== 'mixed' && btn.dataset.align === align);
      }
    }

    const hasFrame = snaps.some((s) => s.type === 'frame');
    frameSection.style.display = hasFrame ? 'block' : 'none';
    if (hasFrame) {
      const frameSnaps = snaps.filter((s) => s.type === 'frame');
      const clip = commonValue(frameSnaps, (s) => s.clipContent);
      clipCheck.indeterminate = clip === 'mixed';
      if (clip !== 'mixed') clipCheck.checked = clip;
    }

    const canGroup = snaps.length >= 2;
    const canUngroup = snaps.some((s) => s.type === 'group');
    groupSection.style.display = canGroup || canUngroup ? 'block' : 'none';
    alignSection.style.display = canGroup ? 'block' : 'none';
    groupBtn.style.display = canGroup ? 'block' : 'none';
    ungroupBtn.style.display = canUngroup ? 'block' : 'none';
  }

  function bindNumField(
    input: HTMLInputElement,
    key: 'x' | 'y' | 'w' | 'h' | 'rotation' | 'radius' | 'strokeWidth' | 'fontSize'
  ): void {
    input.addEventListener('change', () => {
      const ids = toolManager.getSelectedIds();
      if (ids.length === 0) return;
      const val = Number.parseFloat(input.value);
      if (!Number.isFinite(val)) {
        refresh();
        return;
      }
      if (key === 'w' || key === 'h') {
        updateObjects(ids, { [key]: Math.max(12, val) });
      } else if (key === 'rotation') {
        updateObjects(ids, { rotation: ((val % 360) + 360) % 360 });
      } else {
        updateObjects(ids, { [key]: val });
      }
    });
  }

  nameIn.addEventListener('change', () => {
    const ids = toolManager.getSelectedIds();
    const val = nameIn.value.trim();
    if (ids.length > 0 && val) {
      updateObjects(ids, { name: val });
    }
  });

  bindNumField(xIn, 'x');
  bindNumField(yIn, 'y');
  bindNumField(wIn, 'w');
  bindNumField(hIn, 'h');
  bindNumField(rotIn, 'rotation');
  bindNumField(radIn, 'radius');
  bindNumField(strokeWIn, 'strokeWidth');
  bindNumField(fontSizeIn, 'fontSize');

  opRangeIn.addEventListener('input', () => {
    const ids = toolManager.getSelectedIds();
    if (ids.length === 0) return;
    const pct = Number.parseFloat(opRangeIn.value);
    if (Number.isFinite(pct)) {
      opIn.value = String(Math.round(pct));
      updateObjects(ids, { opacity: pct / 100 });
    }
  });

  opIn.addEventListener('change', () => {
    const ids = toolManager.getSelectedIds();
    if (ids.length === 0) return;
    const pct = Number.parseFloat(opIn.value);
    if (Number.isFinite(pct)) {
      const clamped = Math.min(100, Math.max(0, pct));
      updateObjects(ids, { opacity: clamped / 100 });
    }
  });

  fillPickerIn.addEventListener('input', () => {
    const ids = toolManager.getSelectedIds();
    if (ids.length === 0) return;
    const hex = fillPickerIn.value.toUpperCase();
    fillIn.value = hex;
    pushRecentColor(hex);
    updateObjects(ids, { fill: hex, color: hex });
    renderSwatches();
  });

  fillIn.addEventListener('change', () => {
    const ids = toolManager.getSelectedIds();
    if (ids.length === 0) return;
    const norm = normalizeHex(fillIn.value);
    if (!norm) {
      refresh();
      return;
    }
    if (norm !== 'none') pushRecentColor(norm);
    updateObjects(ids, norm === 'none' ? { fill: 'none' } : { fill: norm, color: norm });
    renderSwatches();
  });

  panel.querySelector<HTMLButtonElement>('[data-action="clear-fill"]')!.addEventListener('click', () => {
    const ids = toolManager.getSelectedIds();
    if (ids.length > 0) updateObjects(ids, { fill: 'none' });
  });

  strokePickerIn.addEventListener('input', () => {
    const ids = toolManager.getSelectedIds();
    if (ids.length === 0) return;
    const hex = strokePickerIn.value.toUpperCase();
    strokeIn.value = hex;
    for (const id of ids) {
      const s = getObjectSnapshot(id);
      if (!s) continue;
      updateObject(id, {
        stroke: hex,
        strokeWidth: s.strokeWidth > 0 ? s.strokeWidth : 2,
      });
    }
  });

  strokeIn.addEventListener('change', () => {
    const ids = toolManager.getSelectedIds();
    if (ids.length === 0) return;
    const norm = normalizeHex(strokeIn.value);
    if (!norm) {
      refresh();
      return;
    }
    updateObjects(ids, { stroke: norm });
  });

  panel.querySelector<HTMLButtonElement>('[data-action="clear-stroke"]')!.addEventListener('click', () => {
    const ids = toolManager.getSelectedIds();
    if (ids.length > 0) updateObjects(ids, { stroke: 'none' });
  });

  fontWeightSel.addEventListener('change', () => {
    const ids = toolManager.getSelectedIds();
    if (ids.length > 0) updateObjects(ids, { fontWeight: fontWeightSel.value });
  });

  for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-align]')) {
    btn.addEventListener('click', () => {
      const ids = toolManager.getSelectedIds();
      const align = btn.dataset.align as TextAlign;
      if (ids.length > 0) updateObjects(ids, { textAlign: align });
    });
  }

  clipCheck.addEventListener('change', () => {
    const ids = toolManager.getSelectedIds().filter((id) => getObjectSnapshot(id)?.type === 'frame');
    if (ids.length > 0) updateObjects(ids, { clipContent: clipCheck.checked });
  });

  groupBtn.addEventListener('click', () => {
    const gid = groupObjects(toolManager.getSelectedIds());
    if (gid) toolManager.setSelectedIds([gid]);
  });

  ungroupBtn.addEventListener('click', () => {
    const released: string[] = [];
    for (const id of toolManager.getSelectedIds()) {
      if (getObjectSnapshot(id)?.type === 'group') {
        released.push(...ungroupObject(id));
      }
    }
    if (released.length > 0) toolManager.setSelectedIds(released);
  });

  for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-align-op]')) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.alignOp as AlignMode;
      alignObjects(toolManager.getSelectedIds(), mode);
    });
  }

  for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-dist]')) {
    btn.addEventListener('click', () => {
      const axis = btn.dataset.dist as 'x' | 'y';
      distributeObjects(toolManager.getSelectedIds(), axis);
    });
  }

  for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-export]')) {
    btn.addEventListener('click', () => {
      if (!canvasApp || !scene) return;
      const resolution = Number.parseInt(btn.dataset.export ?? '1', 10) || 1;
      const ids = toolManager.getSelectedIds();
      const target =
        ids.length === 1
          ? scene.getViewContainer(ids[0]) ?? canvasApp.sceneLayer
          : canvasApp.sceneLayer;

      void canvasApp.app.renderer.extract
        .base64({ target, resolution })
        .then((dataUrl) => {
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = `syncforge-${resolution}x.png`;
          document.body.appendChild(a);
          a.click();
          a.remove();
        });
    });
  }

  function onObjectsDeep(events: Y.YEvent<Y.AbstractType<unknown>>[]): void {
    const selected = new Set(toolManager.getSelectedIds());
    if (selected.size === 0) return;

    let touchesSelection = false;
    for (const ev of events) {
      if (ev.target === objects) {
        for (const key of ev.changes.keys.keys()) {
          if (selected.has(key)) touchesSelection = true;
        }
      } else if (ev.path.length > 0 && typeof ev.path[0] === 'string') {
        if (selected.has(ev.path[0])) touchesSelection = true;
      }
      if (touchesSelection) break;
    }
    if (touchesSelection) refresh();
  }

  objects.observeDeep(onObjectsDeep);
  const unsubSel = toolManager.onSelectionChange(refresh);

  renderSwatches();
  refresh();

  return {
    refresh,
    destroy() {
      objects.unobserveDeep(onObjectsDeep);
      unsubSel();
      panel.remove();
    },
  };
}
