# STEP 3 — Prompt for opencode to RESUME (use only after Antigravity's tokens run out)

Open the same project folder in opencode. Make sure Antigravity's last work is saved (if it left uncommitted changes, run `git status` and `git add -A && git commit -m "WIP from Antigravity"` first). Paste:

---

You are taking over **SyncForge** (offline-first multiplayer canvas, 24-hour hackathon) from another agent (Antigravity) whose token budget ran out mid-build. Nobody else edits the repo now.

Read in this order: `STATUS.md` (start with the **RESUME POINT** section), `HANDOFF.md`, `AGENTS.md`, `PRD.md`, `ARCHITECTURE.md`, `TASKS.md`, `TESTING.md`, `VERIFICATION.md`. Then run `git log --oneline -20` and `git status`.

1. Run the app (`npm run dev:all`) and the tests (`npm test`) and find out what really works. Do not trust the task log blindly: verify each finished task quickly in two browser windows. Record discrepancies in `STATUS.md`.
2. Finish any half-done task from the RESUME POINT first (the code may be incomplete or broken, so fix it before moving on).
3. Continue the remaining tasks from `TASKS.md` (the O-series) in the priority order: sync + offline + working Go offline/online toggle → per-user undo → tests for offline same-note/same-box merge and per-user undo → hash/proof panel → presence/cursors → performance (measure FPS at 100/500/1000) → run `VERIFICATION.md` → README.

Rules unchanged: Yjs is the single source of truth, per-field writes, `Y.Text` for notes, UndoManager tracks only the local origin, and the honesty rule (record only measured numbers; unverified features are called "next validation"). Don't change the `schema.ts`/`api.ts` contract without updating `ARCHITECTURE.md`.

After each task: typecheck, run tests, commit as `O<id>: <summary>`, and rewrite the RESUME POINT in `STATUS.md` (in case you also get cut off). Freeze code at Hour 22. Begin by reporting what works and what doesn't, then continue.
