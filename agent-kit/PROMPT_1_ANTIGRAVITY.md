# STEP 1 — Prompt for Antigravity (run this FIRST)

Setup: open an empty project folder in Antigravity with all kit files in the root. Copy `AGENTS.md` to `GEMINI.md` so it loads as a workspace rule. Use Planning mode. Paste the prompt below.

---

You are building **SyncForge**, an offline-first multiplayer visual workspace for a 24-hour hackathon. You are **Step 1 of 2**: you build the complete single-user app foundation; a second agent (opencode) will afterwards add networking sync, offline persistence, per-user undo and tests. You work alone right now, on the `main` branch.

Read `AGENTS.md`, `PRD.md`, `ARCHITECTURE.md` and `TASKS.md` fully, and follow the stack and rules exactly (Vite + TypeScript, PixiJS v8, Yjs as the single source of truth).

Do tasks **A1 to A9** from `TASKS.md` in order:
1. Scaffold the project, install dependencies, add npm scripts, create the folder structure.
2. Write `src/doc/schema.ts` and `src/doc/api.ts`: a Yjs doc with an `objects` Y.Map (one Y.Map per object, per-field writes, `Y.Text` for note text). Every write must be in `doc.transact(fn, localOrigin)`; export `doc` and `localOrigin`.
3. Build the Pixi canvas with pan and zoom, then the Yjs→Pixi reconciler (only dirty objects update) and renderers for note, rectangle, ellipse, arrow, freehand stroke.
4. Build the toolbar and tools (select/move/resize, note, rect, ellipse, arrow, pen, delete). Drags write to Yjs throttled; pen strokes commit on pointerup.
5. Note text editing via an HTML textarea overlay bound to `Y.Text` with a prefix/suffix diff (never replace the whole string).
6. Add UI placeholders: connection status chip, a Go offline / Go online button (can be no-ops now), name prompt, color palette. Make it clean, high contrast, projector-friendly.

Do NOT implement websockets, IndexedDB, awareness or undo: opencode does those next. Keep everything driven from the Yjs doc so that they plug in without refactoring.

Verify in the browser that everything works for one user (create, move, resize, edit text, draw, delete, pan/zoom, smooth with ~200 objects). Update `STATUS.md` honestly. Commit after each task as `A<id>: <summary>`.

When finished, write `HANDOFF.md` using the template in `TASKS.md` (what works, what is stubbed, key files and exports, known bugs, deviations) and commit. Then stop and tell me you're done. Start with A1.
