import type * as Y from 'yjs';
import { applyNoteTextDiff } from '../doc/api.ts';
import { getNoteYText, objects, readObjectSnapshot } from '../doc/schema.ts';
import type { CanvasApp } from '../render/app.ts';
import type { SceneController } from '../render/scene.ts';
import { getContrastInk } from '../render/shapes/utils.ts';

export interface NoteTextEditor {
  open(noteId: string): void;
  close(): void;
  getEditingId(): string | null;
  destroy(): void;
}

export function createNoteTextEditor(
  host: HTMLElement,
  canvasApp: CanvasApp,
  scene: SceneController
): NoteTextEditor {
  const textarea = document.createElement('textarea');
  textarea.className = 'sf-note-editor';
  textarea.placeholder = 'Write a note...';
  textarea.spellcheck = true;
  textarea.style.display = 'none';
  host.appendChild(textarea);

  let activeId: string | null = null;
  let activeYText: Y.Text | null = null;
  let ignoreLocalObserver = false;

  function syncLayout(): void {
    if (!activeId) return;
    const map = objects.get(activeId);
    if (!map) {
      close();
      return;
    }

    const snap = readObjectSnapshot(map);
    const cam = canvasApp.getCamera();
    const screenPos = canvasApp.worldToScreen(snap.x, snap.y);
    const isTextObj = snap.type === 'text';
    const fillHex = snap.hasExplicitFill ? snap.fill : snap.color;
    const ink = isTextObj
      ? fillHex === 'none'
        ? '#f8fafc'
        : fillHex
      : getContrastInk(fillHex === 'none' ? '#FFD34A' : fillHex) === 0x111318
        ? '#111318'
        : '#f8fafc';

    textarea.style.left = `${screenPos.x}px`;
    textarea.style.top = `${screenPos.y}px`;
    textarea.style.width = `${Math.max(40, snap.w)}px`;
    textarea.style.height = `${Math.max(28, snap.h)}px`;
    textarea.style.padding = isTextObj ? '4px' : '18px 14px 14px';
    textarea.style.fontSize = `${snap.fontSize}px`;
    textarea.style.lineHeight = `${Math.round(snap.fontSize * (isTextObj ? 1.35 : 1.4))}px`;
    textarea.style.fontWeight = snap.fontWeight;
    textarea.style.textAlign = snap.textAlign;
    textarea.style.transform = `scale(${cam.zoom}) rotate(${snap.rotation}deg)`;
    textarea.style.color = ink;
    textarea.style.background = 'transparent';
  }

  function handleYTextChange(): void {
    if (!activeYText || ignoreLocalObserver) return;
    const next = activeYText.toString();
    if (textarea.value === next) return;

    const selStart = textarea.selectionStart;
    const selEnd = textarea.selectionEnd;
    textarea.value = next;
    const clampedStart = Math.min(selStart, next.length);
    const clampedEnd = Math.min(selEnd, next.length);
    textarea.setSelectionRange(clampedStart, clampedEnd);
  }

  function detachYText(): void {
    if (activeYText) {
      activeYText.unobserve(handleYTextChange);
      activeYText = null;
    }
  }

  function open(noteId: string): void {
    if (activeId === noteId) {
      textarea.focus();
      return;
    }
    close();

    const map = objects.get(noteId);
    if (!map) return;
    const yText = getNoteYText(map);
    if (!yText) return;

    activeId = noteId;
    activeYText = yText;
    yText.observe(handleYTextChange);

    scene.setEditingNoteId(noteId);
    textarea.value = yText.toString();
    textarea.style.display = 'block';
    syncLayout();

    requestAnimationFrame(() => {
      if (activeId === noteId) {
        textarea.focus();
        const len = textarea.value.length;
        textarea.setSelectionRange(len, len);
      }
    });
  }

  function close(): void {
    if (!activeId) return;
    detachYText();
    scene.setEditingNoteId(null);
    activeId = null;
    textarea.style.display = 'none';
    textarea.blur();
  }

  function onInput(): void {
    if (!activeId) return;
    ignoreLocalObserver = true;
    try {
      applyNoteTextDiff(activeId, textarea.value);
    } finally {
      ignoreLocalObserver = false;
    }
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
      e.preventDefault();
      close();
    }
  }

  function onBlur(): void {
    close();
  }

  textarea.addEventListener('input', onInput);
  textarea.addEventListener('keydown', onKeyDown);
  textarea.addEventListener('blur', onBlur);

  const unsubCam = canvasApp.onCameraChange(syncLayout);
  const unsubScene = scene.onAfterSync(syncLayout);

  return {
    open,
    close,
    getEditingId: () => activeId,
    destroy() {
      close();
      unsubCam();
      unsubScene();
      textarea.removeEventListener('input', onInput);
      textarea.removeEventListener('keydown', onKeyDown);
      textarea.removeEventListener('blur', onBlur);
      textarea.remove();
    },
  };
}
