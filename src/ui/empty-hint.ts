import { objects } from '../doc/schema.ts';
import type { SceneController } from '../render/scene.ts';

export interface EmptyHintHandle {
  destroy(): void;
}

export function createEmptyHint(host: HTMLElement, scene: SceneController): EmptyHintHandle {
  const el = document.createElement('div');
  el.className = 'sf-empty-hint';
  el.innerHTML = `
    <div class="sf-empty-card">
      <h1 class="sf-empty-title">Empty canvas</h1>
      <p class="sf-empty-sub">
        Pick a tool below — <kbd>N</kbd> Note, <kbd>R</kbd> Rect, <kbd>A</kbd> Arrow, <kbd>P</kbd> Pen
      </p>
      <div class="sf-empty-tips">
        <span><strong>Pan</strong> Space + Drag</span>
        <span><strong>Zoom</strong> Scroll</span>
        <span><strong>Edit</strong> Double-click</span>
      </div>
    </div>
  `;

  host.appendChild(el);

  function syncVisibility(): void {
    el.classList.toggle('is-hidden', objects.size > 0);
  }

  syncVisibility();
  const unsub = scene.onAfterSync(syncVisibility);

  return {
    destroy() {
      unsub();
      el.remove();
    },
  };
}
