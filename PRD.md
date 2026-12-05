# PRD — SyncForge

## 1. Problem (PS-WEB-03: Zero-Lag Multiplayer Creative Studio)
Team collaboration boards slow down with hundreds of items and many editors, and reconnecting after being offline often loses or overwrites edits. We need a silky-smooth shared workspace that stays responsive under load and works offline.

**Judging scenario (must pass):** Ten teammates edit one board simultaneously (moving shapes, writing notes, drawing connectors). Two teammates go offline and edit the **same sticky note and layout box**. Five minutes later they reconnect: no work vanishes, both edits merge cleanly, and each person can press Undo to reverse **only their own** last change.

## 2. Product
A shared infinite-style canvas with notes, shapes, arrows/connectors and freehand drawing, live cursors, offline-first persistence, automatic merge, and per-user undo.

## 3. Users
Small product/design teams planning something together (e.g., a mobile app flow) — some on flaky connections.

## 4. Features

### P0 — MVP (must work for the demo)
- F1 Canvas with pan (space+drag / middle mouse) and zoom (wheel), PixiJS-rendered.
- F2 Tools: Select/Move, Sticky Note, Rectangle, Ellipse, Arrow/Connector, Freehand pen, Delete.
- F3 Sticky notes with editable text (concurrent text edits merge — use `Y.Text`).
- F4 Real-time sync between clients via y-websocket, room id from URL (`?room=demo`).
- F5 Offline-first: IndexedDB persistence; app loads and edits with server down; auto-resync on reconnect.
- F6 Connection status chip (Online / Offline / Syncing) + a **manual "Go offline / Go online" toggle** (disconnects the provider only) for reliable demoing.
- F7 Per-user undo/redo (Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z) affecting only the local user's changes.
- F8 Live presence: remote cursors with name + color, user list.

### P1 — Strongly desirable
- F9 Performance: viewport culling, dirty-flag rendering, batched updates; stays ~60 FPS at 500+ objects (add FPS meter + "Spawn 500 objects" dev button).
- F10 Connectors that stay attached to shapes when shapes move.
- F11 Debug/Proof panel: object count, FPS, pending-offline-edits indicator, **document state hash** (so two clients can be visually compared for convergence).
- F12 Multi-select + drag, color picker per object.

### P2 — Roadmap only (do NOT build unless everything above is done)
Permissions/roles, version history, mobile/touch support, more simultaneous users, further perf tuning.

## 5. Non-goals
Auth/accounts, a database server, mobile, billing. Keep it a single-room-per-URL demo app.

## 6. Success criteria (measurable, from the pitch's validation plan)
1. Multiple browser clients stay in sync.
2. Disconnect/reconnect works; offline edits survive.
3. Concurrent edits to the same object merge without losing either user's change.
4. Document state matches across clients (hash equality).
5. Per-user undo only reverts own actions; large board stays responsive.
Report real numbers in `STATUS.md` — no invented benchmarks.

## 7. Demo script (5 steps, matches pitch slide 5)
1. Open same room in two browser windows. 2. Create a note/shape in A. 3. See it appear in B. 4. Go offline in A (and B) and edit the same sticky note + move the same box. 5. Reconnect; show merged result, matching hashes, and press Undo in A to revert only A's last edit.
