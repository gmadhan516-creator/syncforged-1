import { Graphics } from 'pixi.js';
import { createObject } from '../doc/api.ts';
import { parseHexColor } from '../render/shapes/utils.ts';
import type { ToolContext, ToolHandler } from './types.ts';

const DEFAULT_TEXT_W = 220;
const DEFAULT_TEXT_H = 56;

export function createTextTool(ctx: ToolContext): ToolHandler {
  const preview = new Graphics();
  ctx.canvasApp.previewLayer.addChild(preview);

  let drawing = false;
  let startX = 0;
  let startY = 0;

  return {
    id: 'text',
    cursor: 'text',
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
      const w = Math.max(40, Math.abs(worldX - startX));
      const h = Math.max(28, Math.abs(worldY - startY));
      const color = parseHexColor(ctx.getActiveColor(), 0x171717);
      preview.clear();
      preview.rect(x, y, w, h).stroke({ color, width: 1.5, alpha: 0.75 });
    },
    onPointerUp(_e, worldX, worldY) {
      if (!drawing) return;
      drawing = false;
      preview.clear();

      const dx = Math.abs(worldX - startX);
      const dy = Math.abs(worldY - startY);
      const isClick = dx < 12 && dy < 12;

      const x = isClick ? worldX : Math.min(startX, worldX);
      const y = isClick ? worldY - 14 : Math.min(startY, worldY);
      const w = isClick ? DEFAULT_TEXT_W : Math.max(80, dx);
      const h = isClick ? DEFAULT_TEXT_H : Math.max(36, dy);

      const textColor = '#171717';
      const id = createObject({
        type: 'text',
        x,
        y,
        w,
        h,
        color: textColor,
        fill: textColor,
        stroke: 'none',
        strokeWidth: 0,
        fontSize: 20,
        fontWeight: '500',
        textAlign: 'left',
        text: '',
        createdBy: ctx.getUserName(),
      });

      ctx.scene.syncNow();
      ctx.setSelectedIds([id]);
      ctx.setActiveTool('select');
      ctx.openNoteEditor(id);
    },
  };
}
