# TASKS — SyncForge (sequential plan)

Order: **Step 1 Antigravity → Step 2 opencode.** Mark progress in `STATUS.md`.

## STEP 1 — Antigravity (target: Hour 0–8): foundation + single-user app
- A1 Scaffold: `npm create vite@latest . -- --template vanilla-ts`; install `pixi.js yjs y-websocket y-indexeddb y-protocols lib0 concurrently`; dev deps `vitest tsx @types/node`. Add scripts from `AGENTS.md` (`dev`, `server`, `dev:all`, `test`, `build`). Create the folder structure from `ARCHITECTURE.md`. `git init` + first commit.
- A2 `src/doc/schema.ts` + `src/doc/api.ts`: typed Yjs doc (objects map, per-field writes, `Y.Text` for notes). Every write inside `doc.transact(fn, localOrigin)`. Export a `localOrigin` and a `doc` instance. (Local only for now.)
- A3 `render/app.ts`: Pixi v8 app, world container, pan (space+drag / middle mouse), zoom toward cursor, background grid.
- A4 `render/scene.ts` + `render/shapes/*`: reconcile Yjs `objects` → Pixi objects (dirty-flag ticker). Note, rectangle, ellipse, arrow, freehand stroke.
- A5 Toolbar + tools: select/move/resize, note, rect, ellipse, arrow, pen, delete. Drag writes to Yjs throttled (~30 ms); pen commits on pointerup.
- A6 Note text editing overlay bound to `Y.Text` via prefix/suffix diff.
- A7 Connection-status chip and **Go offline / Go online** button as UI placeholders (wired by opencode), user-name prompt, color palette.
- A8 UI polish for projector: clean, high contrast, empty-state hint.
- A9 Write **`HANDOFF.md`** (template below) and commit. Stop.

### HANDOFF.md template (Antigravity fills in)
```
# HANDOFF: Antigravity → opencode
## What works (verified in browser)
## What is stubbed / placeholder (status chip, offline button, etc.)
## Key files and exports (doc, localOrigin, api functions, scene entry)
## Known bugs
## Decisions that deviate from ARCHITECTURE.md
```

## STEP 2 — opencode (target: Hour 8–24): sync, offline, undo, proof
- O1 Read `HANDOFF.md` and all md files. Run the app, confirm it works, list gaps in `STATUS.md`.
- O2 `server/index.ts` y-websocket server on :1234 (`setupWSConnection`); optional `YPERSISTENCE`.
- O3 `sync/provider.ts`: `IndexeddbPersistence` (render after `whenSynced`) + `WebsocketProvider`; status events; `goOffline()/goOnline()`; wire the UI chip and button. Room from `?room=`.
- O4 `sync/awareness.ts`: presence (name, color, cursor), remote cursors + user list (add rendering overlay if missing).
- O5 `doc/undo.ts`: per-user `Y.UndoManager` with `trackedOrigins: new Set([localOrigin])`; bind Ctrl/Cmd+Z / Shift+Z; one drag = one undo step; don't hijack undo while typing in a textarea.
- O6 `doc/hash.ts` + Proof panel (hash, object count, FPS, online status, "Spawn 500 objects").
- O7 Vitest suite from `TESTING.md` — convergence, offline same-note/same-box merge, delete-vs-edit, per-user undo, scale. Make all pass.
- O8 Performance: viewport culling, dirty-only updates, throttled awareness. Measure FPS at 100/500/1000 objects and write real numbers in `STATUS.md`.
- O9 Run `VERIFICATION.md` end-to-end in two browser windows; fix failures.
- O10 Connectors that follow shapes (if time), multi-select/color (P1, if time).
- O11 README (architecture, CRDT explanation, how to run, honest limitations). Freeze code at Hour 22. Record a backup demo video.

## If behind schedule (cut order)
1. multi-select → 2. connector attachment → 3. remote selection display. Never cut: offline merge, per-user undo, sync, hash.
