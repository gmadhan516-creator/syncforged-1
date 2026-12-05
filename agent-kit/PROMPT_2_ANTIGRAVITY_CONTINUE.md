# STEP 2 — Prompt for Antigravity to CONTINUE (use while you still have tokens)

Paste in the same Antigravity project/conversation (or a new one — it will read the files).

---

Great work on the foundation. You are staying on this project and now do the **rest of the build yourself**: tasks **O1 to O11** in `TASKS.md` (sync, offline, presence, per-user undo, hash/proof panel, tests, performance, verification, README). Ignore the "opencode" label on those tasks; you own them now.

Read `HANDOFF.md`, `AGENTS.md`, `PRD.md`, `ARCHITECTURE.md`, `TASKS.md`, `TESTING.md`, `VERIFICATION.md`, `STATUS.md` first.

**Token-limit safety (very important):** my tokens may run out at any moment and I will then continue with a different agent (opencode). So after EVERY finished task, and at least every ~15 minutes:
1. `git add -A && git commit -m "O<id>: <summary>"`
2. Rewrite the **RESUME POINT** section at the top of `STATUS.md`: last finished task, task in progress and exactly what's left in it, files touched, known bugs, next 3 tasks.
Work in small steps and never leave the repo broken or uncommitted.

Priorities if time or tokens are short (do in this order, these are what judges test):
1. O2–O3 server + IndexedDB + WebSocket sync + working Go offline/online button
2. O5 per-user undo
3. O7 tests for offline same-note / same-box merge and per-user undo
4. O6 hash + proof panel
5. O4 presence/cursors, O8 performance, O9 verification, then polish and README

Rules are unchanged: Yjs is the single source of truth, per-field writes, `Y.Text` for notes, only local origin tracked by UndoManager, and no unverified claims. Verify each feature in two browser windows before marking it done. Start with O1.
