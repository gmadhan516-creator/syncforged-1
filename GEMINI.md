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
- **Step 1 — Antigravity** builds the app foundation: scaffold, `src/doc` schema + api (local Yjs doc), canvas, tools, UI. It must work as a single-user app. When done it writes `HANDOFF.md`.
- **Step 2 — opencode** reads `HANDOFF.md`, then adds sync, offline persistence, presence, per-user undo, tests, performance and proof tooling, and fixes bugs.
- Only one agent works at a time, so no merge conflicts. Do not start Step 2 until Step 1 is committed and `HANDOFF.md` exists.
- Each agent may edit any file it needs, but must not break the contract in `src/doc/schema.ts` / `src/doc/api.ts` without updating `ARCHITECTURE.md`.
