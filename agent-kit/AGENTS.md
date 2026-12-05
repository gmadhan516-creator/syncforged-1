# AGENTS.md — SyncForge (Team VoidEx)

> Read by opencode automatically. Antigravity: copy this file to `GEMINI.md` (or `.agent/rules/syncforge.md`) so it loads as a workspace rule.
> Always read, in order: `PRD.md` → `ARCHITECTURE.md` → `TASKS.md`. Check `TESTING.md` before marking any task done.

## Mission
Build **SyncForge**: an offline-first, multiplayer visual workspace (shared canvas) for a 24-hour hackathon.
Tagline: *One shared canvas. Keep collaborating even when the network disappears.*

## Stack (fixed — do not substitute)
- Vite + TypeScript (strict), no UI framework required (vanilla TS + small DOM modules)
- **PixiJS v8** for rendering
- **Yjs** for shared document state (CRDT)
- **y-indexeddb** for local persistence
- **y-websocket** for transport (server: small Node script). WebRTC is optional stretch only.
- **Vitest** for convergence tests, **Playwright** (optional) for the two-client demo test

## Hard rules
1. **Yjs is the single source of truth.** Never keep a parallel app-state copy of shapes. Pixi display objects are derived from the Yjs doc.
2. **Every local edit goes through `doc.transact(fn, localOrigin)`** where `localOrigin` is a per-user object. This is what makes per-user undo work.
3. **Undo uses `Y.UndoManager` with `trackedOrigins: new Set([localOrigin])`.** Never use a global undo stack.
4. **Never write raw pointermove events straight into Yjs.** Throttle/batch; freehand strokes are committed on pointerup (live preview stays local + awareness).
5. **Offline must truly work:** the app must load, render and accept edits with the WebSocket server stopped (data comes from IndexedDB).
6. **Honesty rule (from the pitch):** never claim a feature or benchmark that the verification checklist hasn't confirmed. Update `STATUS.md` with the real state after each task.
7. Keep files small and typed. No `any` unless commented. Commit after every finished task with message `T<id>: <summary>`.
8. No scope creep: finish the MVP in `TASKS.md` (P0) before touching P1/P2.

## Commands (create these npm scripts)
- `npm run dev` → Vite client (port 5173)
- `npm run server` → y-websocket server (port 1234)
- `npm run dev:all` → both (use `concurrently`)
- `npm test` → Vitest
- `npm run build` → production build

## Definition of Done (per task)
Code compiles with no TS errors, behavior verified manually in two browser windows (or via test), `STATUS.md` updated, committed.

## Agent workflow (SEQUENTIAL — one agent at a time, single `main` branch)
- Antigravity built the single-user foundation (A1–A9 done, `HANDOFF.md` exists).
- **Antigravity continues with tasks O1–O11** from `TASKS.md` while its tokens last. When tokens run out, the user switches to **opencode**, which resumes from the exact same task list.
- Only one agent works at a time. Never run both together.

## Token-limit safety (CRITICAL — the agent can be cut off at any moment)
After EVERY finished task (and every ~15 minutes of work):
1. Commit all work: `git add -A && git commit -m "O<id>: <summary>"`.
2. Update the **RESUME POINT** section at the top of `STATUS.md`: last finished task, the task in progress and exactly what is left in it, files touched, how to run, known bugs, next 3 tasks.
Never leave the repo in a broken or uncommitted state at the end of a task. Work in small steps so a cut-off loses almost nothing.
