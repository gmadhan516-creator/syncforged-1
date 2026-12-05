import type { CanvasApp } from '../render/app.ts';
import type { SceneController } from '../render/scene.ts';

export type ToolId =
  | 'select'
  | 'frame'
  | 'note'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'text'
  | 'pen'
  | 'delete';

export interface ToolContext {
  canvasApp: CanvasApp;
  scene: SceneController;
  getActiveColor(): string;
  setActiveColor(color: string): void;
  getSelectedId(): string | null;
  setSelectedId(id: string | null): void;
  getSelectedIds(): string[];
  setSelectedIds(ids: string[]): void;
  toggleSelectedId(id: string): void;
  getActiveTool(): ToolId;
  setActiveTool(tool: ToolId): void;
  openNoteEditor(id: string): void;
  closeNoteEditor(): void;
  getUserName(): string;
}

export interface ToolHandler {
  id: ToolId;
  cursor: string;
  onActivate?(): void;
  onDeactivate?(): void;
  onPointerDown(e: PointerEvent, worldX: number, worldY: number): void;
  onPointerMove(e: PointerEvent, worldX: number, worldY: number): void;
  onPointerUp(e: PointerEvent, worldX: number, worldY: number): void;
  refreshOverlay?(): void;
}
