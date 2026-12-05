import * as Y from 'yjs';
import { createObjectId } from '../doc/api.ts';
import { computeDocHash, computeDocHashFull } from '../doc/hash.ts';
import { doc, localOrigin, objects, order, type YObjectMap } from '../doc/schema.ts';
import type { CanvasApp } from '../render/app.ts';
import type { SceneController } from '../render/scene.ts';
import type { SyncController } from '../sync/provider.ts';
import { ICONS } from './icons.ts';

export interface ProofPanelHandle {
  getHash(): string;
  spawnObjects(count: number): void;
  destroy(): void;
}

const SPAWN_COLORS = ['#FEF3C7', '#DBEAFE', '#DCFCE7', '#FCE7F3', '#EDE9FE'] as const;

export function createProofPanel(
  host: HTMLElement,
  rightBarEl: HTMLElement,
  canvasApp: CanvasApp,
  scene: SceneController,
  sync: SyncController,
  getUserName: () => string
): ProofPanelHandle {
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'sf-hash-chip';
  toggleBtn.dataset.role = 'hash-chip';
  toggleBtn.title = 'Deterministic CRDT document hash (click to toggle Proof & Perf panel)';
  toggleBtn.innerHTML = `<span class="sf-hash-label">Hash</span><code data-role="hash-code">00000000</code>`;
  rightBarEl.appendChild(toggleBtn);

  const panel = document.createElement('aside');
  panel.className = 'sf-proof-panel';
  panel.style.display = 'none';
  panel.innerHTML = `
    <div class="sf-proof-head">
      <strong>Proof &amp; Performance</strong>
      <button type="button" class="sf-proof-close" data-action="close" aria-label="Close">${ICONS.close()}</button>
    </div>
    <dl class="sf-proof-grid">
      <dt>Doc Hash</dt><dd><code data-role="p-hash">00000000</code></dd>
      <dt>Objects</dt><dd data-role="p-count">0</dd>
      <dt>FPS</dt><dd data-role="p-fps">—</dd>
      <dt>Sync Status</dt><dd data-role="p-status">syncing</dd>
      <dt>Pending Offline</dt><dd data-role="p-pending">0 edits</dd>
    </dl>
    <div class="sf-proof-actions">
      <button type="button" class="sf-proof-btn" data-spawn="100">+100 objects</button>
      <button type="button" class="sf-proof-btn sf-proof-btn-accent" data-spawn="500">Spawn 500 objects</button>
    </div>
  `;
  host.appendChild(panel);

  const hashCodeEl = toggleBtn.querySelector<HTMLElement>('[data-role="hash-code"]')!;
  const pHashEl = panel.querySelector<HTMLElement>('[data-role="p-hash"]')!;
  const pCountEl = panel.querySelector<HTMLElement>('[data-role="p-count"]')!;
  const pFpsEl = panel.querySelector<HTMLElement>('[data-role="p-fps"]')!;
  const pStatusEl = panel.querySelector<HTMLElement>('[data-role="p-status"]')!;
  const pPendingEl = panel.querySelector<HTMLElement>('[data-role="p-pending"]')!;
  const closeBtn = panel.querySelector<HTMLButtonElement>('[data-action="close"]')!;

  let currentHash = computeDocHash(doc);
  let hashDirty = true;
  let lastHashUpdateAt = 0;

  function refreshHashAndCounts(force = false): void {
    const now = performance.now();
    if (!force && !hashDirty) return;
    if (!force && now - lastHashUpdateAt < 120) return;

    hashDirty = false;
    lastHashUpdateAt = now;
    currentHash = computeDocHash(doc);
    hashCodeEl.textContent = currentHash;
    pHashEl.textContent = computeDocHashFull(doc);
    const cull = scene.getCullingStats();
    pCountEl.textContent = `${objects.size} (${cull.visible} visible)`;
  }

  function onDocUpdate(): void {
    hashDirty = true;
  }

  doc.on('update', onDocUpdate);

  const unsubSync = sync.onStatusChange((status, pending) => {
    pStatusEl.textContent = status;
    pPendingEl.textContent = pending === 1 ? '1 edit' : `${pending} edits`;
    pPendingEl.classList.toggle('has-pending', pending > 0);
  });

  // Update FPS & throttled hash once every ~350ms
  const fpsTimer = window.setInterval(() => {
    refreshHashAndCounts(false);
    pFpsEl.textContent = `${Math.round(canvasApp.app.ticker.FPS)}`;
    const cull = scene.getCullingStats();
    pCountEl.textContent = `${objects.size} (${cull.visible} visible)`;
  }, 350);

  function spawnObjects(count: number): void {
    const author = getUserName();
    const cols = Math.ceil(Math.sqrt(count));
    const camCenter = canvasApp.screenToWorld(
      canvasApp.app.screen.width * 0.5,
      canvasApp.app.screen.height * 0.5
    );
    const originX = camCenter.x - (cols * 210) / 2;
    const originY = camCenter.y - (Math.ceil(count / cols) * 165) / 2;

    doc.transact(() => {
      const ids: string[] = [];
      for (let i = 0; i < count; i++) {
        const id = createObjectId();
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = originX + col * 210;
        const y = originY + row * 165;
        const kind = i % 3;
        const type = kind === 0 ? 'note' : kind === 1 ? 'rect' : 'ellipse';

        const map: YObjectMap = new Y.Map<unknown>();
        map.set('id', id);
        map.set('type', type);
        map.set('x', x);
        map.set('y', y);
        map.set('w', 180);
        map.set('h', 130);
        map.set('rotation', 0);
        map.set('color', SPAWN_COLORS[i % SPAWN_COLORS.length]);
        map.set('createdBy', author);
        if (type === 'note') {
          map.set('text', new Y.Text(`Item #${i + 1}`));
        }
        objects.set(id, map);
        ids.push(id);
      }
      order.push(ids);
    }, localOrigin);

    scene.syncNow();
    hashDirty = true;
    refreshHashAndCounts(true);
  }

  toggleBtn.addEventListener('click', () => {
    const open = panel.style.display === 'none';
    panel.style.display = open ? 'block' : 'none';
    toggleBtn.classList.toggle('is-open', open);
    if (open) refreshHashAndCounts(true);
  });

  closeBtn.addEventListener('click', () => {
    panel.style.display = 'none';
    toggleBtn.classList.remove('is-open');
  });

  for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-spawn]')) {
    btn.addEventListener('click', () => {
      const n = Number.parseInt(btn.dataset.spawn ?? '100', 10);
      if (Number.isFinite(n) && n > 0) {
        spawnObjects(n);
      }
    });
  }

  refreshHashAndCounts(true);

  return {
    getHash: () => {
      refreshHashAndCounts(true);
      return currentHash;
    },
    spawnObjects,
    destroy() {
      window.clearInterval(fpsTimer);
      doc.off('update', onDocUpdate);
      unsubSync();
      toggleBtn.remove();
      panel.remove();
    },
  };
}
