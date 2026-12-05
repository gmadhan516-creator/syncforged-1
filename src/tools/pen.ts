import { Graphics } from 'pixi.js';
import { createObject } from '../doc/api.ts';
import { parseHexColor } from '../render/shapes/utils.ts';
import type { ToolContext, ToolHandler } from './types.ts';

const MIN_POINT_DIST = 2.5;

export function createPenTool(ctx: ToolContext): ToolHandler {
  const preview = new Graphics();
  ctx.canvasApp.previewLayer.addChild(preview);

  let drawing = false;
  let points: number[] = [];

  function redrawPreview(): void {
    preview.clear();
    if (points.length < 2) return;
    const color = parseHexColor(ctx.getActiveColor(), 0x171717);
    if (points.length === 2) {
      preview.circle(points[0], points[1], 2.25).fill({ color, alpha: 0.95 });
      return;
    }
    preview.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) {
      preview.lineTo(points[i], points[i + 1]);
    }
    preview.stroke({ color, width: 3.5, cap: 'round', join: 'round', alpha: 0.95 });
  }

  return {
    id: 'pen',
    cursor: 'crosshair',
    onDeactivate() {
      drawing = false;
      points = [];
      preview.clear();
    },
    onPointerDown(_e, worldX, worldY) {
      drawing = true;
      points = [worldX, worldY];
      redrawPreview();
    },
    onPointerMove(_e, worldX, worldY) {
      if (!drawing) return;
      const lastX = points[points.length - 2];
      const lastY = points[points.length - 1];
      if (Math.hypot(worldX - lastX, worldY - lastY) < MIN_POINT_DIST) {
        return;
      }
      points.push(worldX, worldY);
      redrawPreview();
    },
    onPointerUp(_e, worldX, worldY) {
      if (!drawing) return;
      drawing = false;

      const lastX = points[points.length - 2];
      const lastY = points[points.length - 1];
      if (Math.hypot(worldX - lastX, worldY - lastY) >= 0.5) {
        points.push(worldX, worldY);
      }
      preview.clear();

      if (points.length >= 2) {
        let minX = Number.POSITIVE_INFINITY;
        let minY = Number.POSITIVE_INFINITY;
        let maxX = Number.NEGATIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;

        for (let i = 0; i < points.length; i += 2) {
          const px = points[i];
          const py = points[i + 1];
          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
        }

        const relPoints: number[] = [];
        for (let i = 0; i < points.length; i += 2) {
          relPoints.push(
            Math.round((points[i] - minX) * 100) / 100,
            Math.round((points[i + 1] - minY) * 100) / 100
          );
        }

        createObject({
          type: 'stroke',
          x: minX,
          y: minY,
          w: Math.max(4, maxX - minX),
          h: Math.max(4, maxY - minY),
          points: relPoints,
          color: ctx.getActiveColor(),
          createdBy: ctx.getUserName(),
        });
      }

      points = [];
    },
  };
}
