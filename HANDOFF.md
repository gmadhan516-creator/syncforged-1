# HANDOFF: Antigravity → opencode

## What works (verified in browser)
Verified in headless Google Chrome (CDP against Vite dev server on `http://localhost:5173/?room=verify`) with zero console errors or uncaught exceptions, plus `npx tsc --noEmit` and `npm run build`:
- **Yjs single-source-of-truth doc (`src/doc/schema.ts`, `src/doc/api.ts`)**: `doc`, `objects` (`Y.Map<YObjectMap>`), `order` (`Y.Array<string>`), `meta` (`Y.Map<unknown>`), and `localOrigin` (`{ user }`). All mutations go through `doc.transact(..., localOrigin)` with per-field updates, `Y.Text` for sticky notes, and `Y.Array<number>` for strokes.
- **PixiJS v8 canvas (`src/render/app.ts`)**: Full-viewport canvas with `world`, `sceneLayer`, `previewLayer`, `overlayLayer`, batched background grid + origin crosshair, Space+drag / middle-mouse pan, and cursor-centered mouse wheel zoom (clamped `0.15x`–`4.0x`).
- **Yjs → Pixi dirty-flag reconciler & renderers (`src/render/scene.ts`, `src/render/shapes/*`)**: Subscribes to `objects.observeDeep` and `order.observe`, marks only changed/deleted IDs dirty, and updates them on `app.ticker`. Supports all 5 types: `note`, `rect`, `ellipse`, `arrow` (with optional `fromId`/`toId` edge snapping and safe fallback to `x2`/`y2` if a target is deleted), and `stroke`.
- **Interactive tools & toolbar (`src/tools/*`, `src/ui/toolbar.ts`)**:
  - `select` (`V`/`1`): select, drag-move & 4-corner resize (throttled ~32ms, flushed on `pointerup`), arrow endpoint drag/snap, double-click note to edit, `Delete`/`Backspace` to delete.
  - `note` (`N`/`2`): click or drag to create sticky note and immediately open text editor.
  - `rect` (`R`/`3`) & `ellipse` (`O`/`4`): drag rubber-band preview in `previewLayer`, commit on `pointerup`.
  - `arrow` (`A`/`5`): drag connector with snap-to-shape endpoints (`fromId`/`toId`).
  - `pen` (`P`/`6`): local live preview during `pointermove`, single `Y.Array<number>` stroke committed on `pointerup` with points relative to `(x, y)`.
  - `delete` (`X`/`7`): click or drag-erase objects.
- **Note text overlay (`src/ui/text-editor.ts`)**: Positioned & scaled HTML `<textarea>` matching camera transform, bound to `Y.Text` via `applyNoteTextDiff` (prefix/suffix diff) and observing remote/external `Y.Text` updates.
- **UI & Projector Polish (`src/ui/palette.ts`, `src/ui/name-prompt.ts`, `src/ui/status-bar.ts`, `src/ui/empty-hint.ts`)**: 6-color high-contrast palette (updates active color and currently selected object's color), first-visit display name modal persisted in `localStorage`, room badge (`?room=`), live item counter, zoom reset button, and auto-hiding empty-state hint.
- **204-object browser test**: Spawned 200 mixed objects + 4 drawn objects (`scene.getObjectCount() === 204`) and panned continuously without errors (`12.5` avg FPS under headless SwiftShader software WebGL).

## What is stubbed / placeholder (status chip, offline button, etc.)
- **Connection status chip & Go offline / Go online button (`src/ui/status-bar.ts`)**: Placeholder UI only. `statusBar.setConnectionStatus('online' | 'offline' | 'syncing' | 'local')`, `statusBar.setOfflineMode(boolean)`, and `statusBar.onToggleOffline((wantOffline) => ...)` are exposed for `src/sync/provider.ts` (O3) to wire to `WebsocketProvider` + `IndexeddbPersistence`. Currently clicking `Go offline` toggles the label/chip visually between `Local Only` and `Offline`.
- **Not implemented (intentionally left for Step 2 / opencode)**:
  - `server/index.ts` (y-websocket server, O2)
  - `src/sync/provider.ts` (IndexedDB + WebSocket provider, O3)
  - `src/sync/awareness.ts` (remote cursors & user list, O4 — `canvasApp.overlayLayer` and `statusBar.getRightGroupElement()` are ready to host them)
  - `src/doc/undo.ts` (`Y.UndoManager` + Ctrl/Cmd+Z, O5)
  - `src/doc/hash.ts` & Proof panel (O6)
  - `src/render/culling.ts` (viewport culling, O8)
  - `tests/*.test.ts` (Vitest convergence/offline/undo suite, O7)

## Key files and exports (doc, localOrigin, api functions, scene entry)
- `src/doc/schema.ts`:
  - Exports `doc`, `objects`, `order`, `meta`, `localOrigin`, `readNumber`, `readString`, `readOptionalString`, `readOptionalNumber`, `getNoteYText`, `getStrokeYPoints`, `readObjectSnapshot`, and types `ShapeType`, `YObjectMap`, `LocalOrigin`, `CanvasObjectSnapshot`.
- `src/doc/api.ts`:
  - Re-exports `doc`, `objects`, `order`, `meta`, `localOrigin`, and types.
  - Exports `createObjectId`, `getObjectMap`, `getObjectSnapshot`, `getOrderedObjectIds`, `createObject`, `updateObject`, `moveObject`, `resizeObject`, `deleteObject`, `bringToFront`, `applyNoteTextDiff`, `setBoardTitle`, `getBoardTitle`.
- `src/render/app.ts`:
  - Exports `createCanvasApp(host)` returning `CanvasApp` (`app`, `world`, `sceneLayer`, `previewLayer`, `overlayLayer`, `getCamera`, `setCamera`, `resetCamera`, `screenToWorld`, `worldToScreen`, `isSpacePressed`, `onCameraChange`, `destroy`).
- `src/render/scene.ts`:
  - Exports `createSceneController(canvasApp)` returning `SceneController` (`syncNow`, `hitTest`, `hitTestShapeForSnap`, `getObjectBounds`, `setEditingNoteId`, `onAfterSync`, `getObjectCount`, `destroy`).
- `src/tools/manager.ts`:
  - Exports `createToolManager(deps)` returning `ToolManager`.
- `src/ui/status-bar.ts`:
  - Exports `createStatusBar(...)` returning `StatusBarHandle` (`setConnectionStatus`, `setOfflineMode`, `onToggleOffline`, `getRoomId`, `getRightGroupElement`, `destroy`).
- `src/ui/name-prompt.ts`:
  - Exports `createUserNameController(host)` returning `UserNameController` (`getName`, `setName`, `prompt`, `onChange`, `destroy`).
- `src/ui/text-editor.ts`:
  - Exports `createNoteTextEditor(host, canvasApp, scene)` returning `NoteTextEditor`.
- `src/main.ts`:
  - Bootstraps canvas, scene, note editor, user prompt, tools, toolbar, palette, status bar, empty hint; exposes `window.__syncforge` for debugging.

## Known bugs
- None found during single-user verification.
- Note for O5 (`undo.ts`): `src/ui/text-editor.ts` currently leaves browser `Ctrl+Z` untouched inside `<textarea>` so local typing isn't broken before `Y.UndoManager` exists. When wiring `Y.UndoManager` in O5, check how `Ctrl+Z` should behave while a note `<textarea>` is focused (see `ARCHITECTURE.md` line 90 vs `TASKS.md` O5).
- Note for O8 (`culling.ts`): Under headless SwiftShader software WebGL, continuous panning with 204 objects measured ~12.5 FPS without viewport culling; `src/render/culling.ts` + hardware GPU benchmarking are needed in O8 to verify ~60 FPS at 500+ objects.

## Decisions that deviate from ARCHITECTURE.md
- **Arrow connector endpoints & `moveObject`**: `src/render/shapes/arrow.ts` already resolves `fromId`/`toId` bounds (with safe fallback to `x, y, x2, y2` if either target is deleted), and `src/render/scene.ts` marks dependent arrows dirty when connected shapes change. Moving an arrow directly via `moveObject` detaches `fromId`/`toId` and shifts `(x, y, x2, y2)` together.
- **Stroke points coordinate space**: In `src/tools/pen.ts` and `src/render/shapes/stroke.ts`, `points` (`Y.Array<number>`) stores flat `[dx0, dy0, ...]` offsets relative to the stroke's bounding box `(x, y)` rather than raw world coordinates. This allows `moveObject` and `resizeObject` to move/scale strokes via `(x, y, w, h)` without rewriting the `Y.Array`.
- **Root + `agent-kit/`**: Kit markdown files were copied to project root alongside `agent-kit/` so root-relative references (`AGENTS.md`, `STATUS.md`, `HANDOFF.md`) work directly for opencode.
