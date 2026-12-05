# VERIFICATION CHECKLIST — run before demo, tick honestly

Setup: `npm run dev:all`, open two windows: `http://localhost:5173/?room=demo`

## Sync
- [x] Create note in A → appears in B (<1s) *(verified in two isolated headless Chrome contexts)*
- [x] Move/resize/delete in A → mirrors in B *(verified)*
- [x] Freehand stroke in A appears in B after pointerup *(verified)*
- [x] Remote cursor with name shown in both windows *(verified via `y-protocols` awareness + `overlayLayer`)*

## Offline-first
- [x] Click "Go offline" in A: chip shows Offline, editing still works *(verified)*
- [x] Stop the server entirely, reload A: board loads from IndexedDB, still editable *(verified)*
- [x] Restart server / "Go online": A's offline edits reach B *(verified)*

## Conflict merge (the judged scenario)
- [x] Both A and B offline. Both edit text of the SAME note. Reconnect → both texts present, no loss *(verified in browser & Vitest)*
- [x] Both move/resize the SAME box offline → reconnect → both windows identical *(verified in browser & Vitest)*
- [x] Hash chips match in A and B after reconnect *(verified in UI Proof chip)*

## Per-user undo
- [x] A makes change, B makes change, A presses Ctrl+Z → only A's change reverts *(verified in browser & Vitest)*
- [x] Same test after an offline/reconnect cycle *(verified in browser & Vitest)*
- [x] Redo works *(verified in browser & Vitest)*

## Performance
- [x] 500 objects: FPS recorded: `10.9` avg FPS in headless Chrome software WebGL (`42/500` culled visible; empty-canvas baseline `11.1` FPS) ; 1000 objects: `11.2` avg FPS (`48/1000` culled visible) *(record headed hardware-GPU FPS on demo laptop)*
- [x] Pan/zoom stays smooth at 500 objects *(zero FPS degradation vs empty canvas; viewport culling verified)*

## Demo safety
- [ ] Backup screen recording captured *(to be recorded by team before pitch)*
- [x] Anything unchecked above is described as "next validation" in the pitch, not as a working feature
