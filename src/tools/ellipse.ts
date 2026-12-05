import { Graphics } from 'pixi.js';
import { createObject } from '../doc/api.ts';
import { parseHexColor } from '../render/shapes/utils.ts';
import type { ToolContext, ToolHandler } from './types.ts';

const DEFAULT_W = 150;
const DEFAULT_H = 110;

export function createEllipseTool(ctx: ToolContext): ToolHandler {
  const preview = new Graphics();
  ctx.canvasApp.previewLayer.addChild(preview);

  let drawing = false;
  let startX = 0;
  let startY = 0;

  return {
    id: 'ellipse',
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
      const w = Math.max(4, Math.abs(worldX - startX));
      const h = Math.max(4, Math.abs(worldY - startY));
      const color = parseHexColor(ctx.getActiveColor(), 0x2563eb);
      preview.clear();
      preview
        .ellipse(x + w / 2, y + h / 2, w / 2, h / 2)
        .fill({ color, alpha: 0.16 })
        .stroke({ color, width: 2.5, alpha: 0.9 });
    },
    onPointerUp(_e, worldX, worldY) {
      if (!drawing) return;
      drawing = false;
      preview.clear();

      const dx = Math.abs(worldX - startX);
      const dy = Math.abs(worldY - startY);
      const isClick = dx < 10 && dy < 10;

      const x = isClick ? worldX - DEFAULT_W / 2 : Math.min(startX, worldX);
      const y = isClick ? worldY - DEFAULT_H / 2 : Math.min(startY, worldY);
      const w = isClick ? DEFAULT_W : Math.max(24, dx);
      const h = isClick ? DEFAULT_H : Math.max(24, dy);

      const id = createObject({
        type: 'ellipse',
        x,
        y,
        w,
        h,
        color: ctx.getActiveColor(),
        createdBy: ctx.getUserName(),
      });

      ctx.scene.syncNow();
      ctx.setSelectedId(id);
      ctx.setActiveTool('select');
    },
  };
}
