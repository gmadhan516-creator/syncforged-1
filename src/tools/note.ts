import { Graphics } from 'pixi.js';
import { createObject } from '../doc/api.ts';
import { parseHexColor } from '../render/shapes/utils.ts';
import type { ToolContext, ToolHandler } from './types.ts';

const DEFAULT_NOTE_W = 200;
const DEFAULT_NOTE_H = 156;

export function createNoteTool(ctx: ToolContext): ToolHandler {
  const preview = new Graphics();
  ctx.canvasApp.previewLayer.addChild(preview);

  let drawing = false;
  let startX = 0;
  let startY = 0;

  return {
    id: 'note',
    cursor: 'crosshair',
    onDeactivate() {
      drawing = false;
      preview.clear();
    },
    onPointerDown(_e, worldX, worldY) {
      drawing = true;
      startX = worldX;
      startY = worldY;
      preview.clear();
    },
    onPointerMove(_e, worldX, worldY) {
      if (!drawing) return;
      const x = Math.min(startX, worldX);
      const y = Math.min(startY, worldY);
      const w = Math.abs(worldX - startX);
      const h = Math.abs(worldY - startY);
      preview.clear();
      if (w > 8 || h > 8) {
        const noteColor = ctx.getActiveColor() === '#2563EB' ? '#FEF3C7' : ctx.getActiveColor();
        const color = parseHexColor(noteColor, 0xfef3c7);
        preview
          .roundRect(x, y, Math.max(80, w), Math.max(60, h), 8)
          .fill({ color, alpha: 0.6 })
          .stroke({ color: 0x171717, width: 1, alpha: 0.25 });
      }
    },
    onPointerUp(_e, worldX, worldY) {
      if (!drawing) return;
      drawing = false;
      preview.clear();

      const dx = Math.abs(worldX - startX);
      const dy = Math.abs(worldY - startY);
      const isClick = dx < 12 && dy < 12;

      const x = isClick ? worldX - DEFAULT_NOTE_W / 2 : Math.min(startX, worldX);
      const y = isClick ? worldY - DEFAULT_NOTE_H / 2 : Math.min(startY, worldY);
      const w = isClick ? DEFAULT_NOTE_W : Math.max(120, dx);
      const h = isClick ? DEFAULT_NOTE_H : Math.max(96, dy);

      const noteColor = ctx.getActiveColor() === '#2563EB' ? '#FEF3C7' : ctx.getActiveColor();
      const id = createObject({
        type: 'note',
        x,
        y,
        w,
        h,
        color: noteColor,
        text: '',
        createdBy: ctx.getUserName(),
      });

      ctx.scene.syncNow();
      ctx.setSelectedId(id);
      ctx.setActiveTool('select');
      ctx.openNoteEditor(id);
    },
  };
}
