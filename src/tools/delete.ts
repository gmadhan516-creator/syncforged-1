import { deleteObject } from '../doc/api.ts';
import type { ToolContext, ToolHandler } from './types.ts';

export function createDeleteTool(ctx: ToolContext): ToolHandler {
  let erasing = false;

  function eraseAt(worldX: number, worldY: number): void {
    const hitId = ctx.scene.hitTest(worldX, worldY);
    if (!hitId) return;
    if (ctx.getSelectedId() === hitId) {
      ctx.setSelectedId(null);
    }
    deleteObject(hitId);
  }

  return {
    id: 'delete',
    cursor: 'not-allowed',
    onDeactivate() {
      erasing = false;
    },
    onPointerDown(_e, worldX, worldY) {
      erasing = true;
      eraseAt(worldX, worldY);
    },
    onPointerMove(_e, worldX, worldY) {
      if (!erasing) return;
      eraseAt(worldX, worldY);
    },
    onPointerUp() {
      erasing = false;
    },
  };
}
