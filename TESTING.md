# TESTING — SyncForge

Goal: turn the design into evidence (pitch slide 7: "Proof before promises").

## Automated (Vitest, headless Yjs docs — no browser needed)
File: `tests/sync.test.ts` and `tests/adhoc.test.ts`. Create 2–3 `Y.Doc`s and sync via `Y.applyUpdate` or paired in-memory `Transport` links (`createAdhocProvider`) to verify offline diffs, echo-loop suppression across multi-hop relays, awareness cleanup on close, and per-user undo.

1. **Basic convergence:** A creates 10 objects, B creates 10, exchange updates → both docs `toJSON()` equal.
2. **Offline same-note edit:** A and B both offline, both insert different text into the same note's `Y.Text`, reconnect → both inserts present, docs equal.
3. **Offline same-box edit:** A moves box (x), B resizes (w) offline → both fields survive. A and B both set `x` → docs converge to the same value (last-writer-wins per field is OK; they must be *equal*).
4. **Delete vs edit:** A deletes object while B edits it offline → docs converge, no crash in renderer logic.
5. **Per-user undo:** A and B each make a change with their own origin; A calls undo → only A's change reverts, B's remains. Also test after merge from offline.
6. **Hash equality:** `hash(docA) === hash(docB)` after every convergence test.
7. **Scale:** 5 docs, 200 objects each, random ops with random offline periods, final sync → all equal. Report time taken.

## Manual / browser (use during demo prep)
See `VERIFICATION.md`. Optional Playwright test: open two pages on `?room=test`, create note in page 1, `expect` it in page 2; `context.setOffline(true)` is not enough for WebSocket in some cases, so also use the app's Go-offline toggle.

## Performance measurement
- Use the Dev panel "Spawn N objects" with N = 100, 500, 1000.
- Record average FPS over 10s while panning/zooming, and while a second client spawns objects. Write results into `STATUS.md`. **Report only measured numbers.**
