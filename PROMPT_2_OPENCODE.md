# STEP 2 — Prompt for opencode (run this AFTER Antigravity finishes and commits HANDOFF.md)

Run opencode in the same project folder, on `main`, after Antigravity's work is committed. Paste the prompt below.

---

You are **Step 2 of 2** on **SyncForge**, an offline-first multiplayer visual workspace for a 24-hour hackathon. Antigravity already built the single-user app foundation (canvas, tools, UI, Yjs doc). Nobody else is editing the repo now.

First read `HANDOFF.md`, then `AGENTS.md`, `PRD.md`, `ARCHITECTURE.md`, `TASKS.md`, `TESTING.md`, `VERIFICATION.md`. Run the app and confirm what works; note gaps in `STATUS.md`.

Do tasks **O1 to O11** from `TASKS.md` in order:
1. The y-websocket server, then `sync/provider.ts` with IndexedDB persistence (render once local data is loaded, never wait for the network) plus WebSocket sync, status events and `goOffline()/goOnline()`; wire Antigravity's status chip and Go offline/online button; room from `?room=`.
2. Presence: awareness with name/color/cursor, remote cursors and user list.
3. Per-user undo/redo: `Y.UndoManager` with `trackedOrigins` containing only the local origin; Ctrl/Cmd+Z and Shift+Z; one drag = one undo step; don't hijack undo while typing in a textarea.
4. Hash + Proof panel (state hash, object count, FPS, online status, "Spawn 500 objects").
5. The Vitest suite from `TESTING.md`: convergence, offline same-note and same-box merge, delete-vs-edit, per-user undo, scale. Make it pass.
6. Performance: viewport culling, dirty-only updates, throttled awareness. Measure FPS at 100/500/1000 objects and record **real numbers only** in `STATUS.md`.
7. Run the full `VERIFICATION.md` checklist in two browser windows and fix every failure; then connectors that follow shapes and multi-select/color if time allows; then the README.

Rules: Yjs stays the single source of truth; per-field writes; `Y.Text` for note text; no unverified claims (honesty rule). Do not change `schema.ts`/`api.ts` contracts without updating `ARCHITECTURE.md`. If something is unclear, choose the simplest option, note it in `STATUS.md`, and continue.

After each task: typecheck, run tests, update `STATUS.md`, commit as `O<id>: <summary>`. Start with O1.
