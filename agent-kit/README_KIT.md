# SyncForge Agent Kit — sequential workflow

1. New project folder → `git init` → copy all kit files into the root.
2. **Step 1:** open in Antigravity, copy `AGENTS.md` to `GEMINI.md`, paste `PROMPT_1_ANTIGRAVITY.md`. Wait until it commits and writes `HANDOFF.md`.
3. **Step 2:** open the same folder in opencode (reads `AGENTS.md` itself), paste `PROMPT_2_OPENCODE.md`.
4. Before the demo: run `VERIFICATION.md`, freeze code at Hour 22, record a backup video.

| File | Purpose |
|---|---|
| AGENTS.md | Rules, stack, sequential workflow (always loaded) |
| PRD.md | What to build, judging scenario, demo script |
| ARCHITECTURE.md | Yjs schema, undo, offline, perf design |
| TASKS.md | Step 1 (A1–A9) and Step 2 (O1–O11) + handoff template |
| TESTING.md / VERIFICATION.md | Proof of the claims |
| STATUS.md | Live progress + measured numbers |
