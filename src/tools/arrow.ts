import { Graphics } from 'pixi.js';
import { createObject } from '../doc/api.ts';
import { parseHexColor } from '../render/shapes/utils.ts';
import type { ToolContext, ToolHandler } from './types.ts';

export function createArrowTool(ctx: ToolContext): ToolHandler {
  const preview = new Graphics();
  ctx.canvasApp.previewLayer.addChild(preview);

  let drawing = false;
  let startX = 0;
  let startY = 0;
  let fromId: string | undefined;

  return {
    id: 'arrow',
    cursor: 'crosshair',
    onDeactivate() {
      drawing = false;
      fromId = undefined;
      preview.clear();
    },
    onPointerDown(_e, worldX, worldY) {
      drawing = true;
      startX = worldX;
      startY = worldY;
      fromId = ctx.scene.hitTestShapeForSnap(worldX, worldY) ?? undefined;
      preview.clear();
    },
    onPointerMove(_e, worldX, worldY) {
      if (!drawing) return;
      const color = parseHexColor(ctx.getActiveColor(), 0x171717);
      preview.clear();
      preview
        .moveTo(startX, startY)
        .lineTo(worldX, worldY)
        .stroke({ color, width: 3, cap: 'round', alpha: 0.85 });

      const dx = worldX - startX;
      const dy = worldY - startY;
      const len = Math.hypot(dx, dy);
      if (len >= 8) {
        const angle = Math.atan2(dy, dx);
        const headLen = 14;
        const spread = Math.PI / 6.5;
        preview
          .poly(
            [
              worldX,
              worldY,
              worldX - headLen * Math.cos(angle - spread),
              worldY - headLen * Math.sin(angle - spread),
              worldX - headLen * Math.cos(angle + spread),
              worldY - headLen * Math.sin(angle + spread),
            ],
            true
          )
          .fill({ color, alpha: 0.9 });
      }
    },
    onPointerUp(_e, worldX, worldY) {
      if (!drawing) return;
      drawing = false;
      preview.clear();

      const dx = worldX - startX;
      const dy = worldY - startY;
      const len = Math.hypot(dx, dy);

      const endX = len < 8 ? startX + 120 : worldX;
      const endY = len < 8 ? startY : worldY;
      const snapTo = len >= 8 ? ctx.scene.hitTestShapeForSnap(endX, endY, fromId) ?? undefined : undefined;

      const id = createObject({
        type: 'arrow',
        x: startX,
        y: startY,
        w: Math.max(12, Math.abs(endX - startX)),
        h: Math.max(12, Math.abs(endY - startY)),
        x2: endX,
        y2: endY,
        fromId,
        toId: snapTo,
        color: ctx.getActiveColor(),
        createdBy: ctx.getUserName(),
      });

      fromId = undefined;
      ctx.scene.syncNow();
      ctx.setSelectedId(id);
      ctx.setActiveTool('select');
    },
  };
}
