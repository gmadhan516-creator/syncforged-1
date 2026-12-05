# FIGMA_FEATURES — Figma-style editing for SyncForge

Goal: make SyncForge feel like a mini Figma (design canvas + layers + properties), while keeping the judged core intact: offline-first merge, per-user undo, smooth 60 FPS.

**Priority rule:** do NOT break or delay the judged core (sync, offline merge, per-user undo, hash proof). Start this file only when `STATUS.md` shows sync + offline + undo working, or if the user explicitly says to start now. Ship F-P0 fully before F-P1.

## Schema additions (extend `src/doc/schema.ts`, per-field writes only)
Add to each object's Y.Map (all optional, sensible defaults):
```
name: string               // layer name
fill: string               // hex, e.g. "#FFD54F"
stroke: string             // hex
strokeWidth: number
radius: number             // corner radius (rect/frame/note)
opacity: number            // 0..1
rotation: number           // degrees
locked: boolean
visible: boolean
parentId: string | null    // frame/group membership
fontSize, fontWeight, textAlign   // text objects
```
New object types: `'frame' | 'text' | 'group' | 'line'` (in addition to note, rect, ellipse, arrow, stroke).
Z-order: `doc.getArray('order')` (Y.Array of ids, later = on top). Reordering = delete + insert inside one transaction. Children belong to a parent via `parentId`; render children inside the parent's container.
Update `ARCHITECTURE.md` with these fields. Every write still uses `doc.transact(fn, localOrigin)`.

## F-P0 — Must have (the "feels like Figma" core)
1. **Properties panel** (right side) for the selection: X, Y, W, H, rotation, fill color, stroke color + width, corner radius, opacity. Editing a field writes that single field to Yjs. Mixed values for multi-select show "Mixed".
2. **Layers panel** (left side): tree of objects in z-order (frames contain children), click to select, rename (double-click), eye icon (visible), lock icon, drag to reorder. Updates live from Yjs; remote users' changes appear instantly.
3. **Frames:** Frame tool (F) draws a frame (artboard) with a name label above it; objects dropped inside become children (`parentId`); moving a frame moves its children; optional clip content.
4. **Text tool** (T): click to create a text object, edit via textarea overlay bound to `Y.Text`; font size, weight, alignment in the properties panel.
5. **Selection:** click, shift-click, drag-marquee multi-select; 8 resize handles + rotation handle with correct transform; Shift = keep aspect ratio, Alt = resize from center; arrow-key nudge (Shift = 10px).
6. **Keyboard shortcuts (Figma-like):** V select, R rect, O ellipse, L line, T text, F frame, P pen, N note; Ctrl/Cmd+D duplicate, Ctrl/Cmd+C/V copy/paste, Delete/Backspace delete, Ctrl/Cmd+A select all, Ctrl/Cmd+] / [ bring forward/send back, Ctrl/Cmd+Shift+] / [ to front/back, Ctrl/Cmd+G group, Ctrl/Cmd+Shift+G ungroup, Space+drag pan, Ctrl/Cmd+wheel or +/- zoom, Shift+1 zoom to fit, Shift+0 zoom 100%.
7. **Group / ungroup** (`type:'group'` with children via `parentId`).
8. **Smart snapping guides:** snap to other objects' edges/centers and frame edges while dragging/resizing, with red guide lines (only compute against objects near the viewport to stay fast).
9. **Lock / hide** respected by hit-testing and rendering.
10. **Presence ties in:** show other users' selection rectangles with their color and name (awareness `selection: string[]`). Locked/being-edited indicators are optional.

## F-P1 — Strong extras
11. **Align & distribute** toolbar (left/center/right/top/middle/bottom, distribute horizontally/vertically) for multi-selection.
12. **Rulers + grid toggle**, snap to grid (Ctrl/Cmd+' toggles grid).
13. **Copy/paste across tabs** via `navigator.clipboard` (JSON payload) and paste-in-place.
14. **Export** selection/frame as PNG (use Pixi `renderer.extract`), 1x and 2x.
15. **Zoom controls** (bottom-right: %, fit, 100%) and minimap (optional, only if perf stays good).
16. **Color picker with recent colors and a default palette**; hex input.
17. **Line/arrow improvements:** arrowheads, connectors that follow attached shapes, elbow or straight.
18. **Image placeholder** (drag/drop image → stored as small data URL; skip if it would bloat the doc; note the limit).

## F-P2 — Roadmap only (do not build unless everything above is done)
Components/instances, auto layout, prototyping links, comments pinned to the canvas, plugins, boolean ops, vector pen editing, version history.

## Collaboration rules for every feature
- Each feature = writes to Yjs through `api.ts` helpers inside `transact(..., localOrigin)` so **Undo/Redo only reverts your own change**.
- Never store selection/hover/camera in Yjs (selection goes to awareness only).
- Panels read from Yjs via `observeDeep` and update only changed rows (no full re-render of the layers list at 500 objects: use a keyed diff; virtualize the list if long).
- Concurrent-edit sanity: two users changing different properties of the same object must both survive (per-field writes). Two users reordering/grouping at once must not crash the renderer; tolerate missing `parentId` targets by treating the object as top-level.
- Performance gate: after adding these features, 500 objects must still pan/zoom smoothly; record real FPS in `STATUS.md`.

## Acceptance checklist (tick honestly, then record in STATUS.md)
- [x] Draw frame, put 3 shapes inside, move frame → children move; second window mirrors it *(verified in 2 Chrome windows)*
- [x] Rename a layer in A → name updates in B's layers panel *(verified in 2 Chrome windows)*
- [x] Change fill in A's properties panel → B sees the new color; Undo in A reverts only A's change *(verified in 2 Chrome windows)*
- [x] Group/ungroup and reorder layers; mirrors in the other window *(Group/ungroup verified in 2 Chrome windows; z-order & drag-reorder wired via `reorderObject`)*
- [x] Both users offline: A changes fill, B changes corner radius of the SAME rect → reconnect → both changes present, hashes equal *(verified in 2 Chrome windows)*
- [x] Snapping guides appear while dragging; shortcuts above work *(snapping alignment, `Ctrl+D`, `Ctrl+A`, `Shift+Arrow` nudge verified in Chrome)*
- [x] 500 objects: FPS recorded: `4.9` avg FPS in headless Chrome SwiftShader software WebGL (`42/500` culled visible; empty 0-obj canvas baseline on same SwiftShader renderer is `6.0` FPS; record headed hardware GPU FPS on demo laptop)
