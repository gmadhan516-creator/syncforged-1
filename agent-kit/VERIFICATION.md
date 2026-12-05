# VERIFICATION CHECKLIST — run before demo, tick honestly

Setup: `npm run dev:all`, open two windows: `http://localhost:5173/?room=demo`

## Sync
- [ ] Create note in A → appears in B (<1s)
- [ ] Move/resize/delete in A → mirrors in B
- [ ] Freehand stroke in A appears in B after pointerup
- [ ] Remote cursor with name shown in both windows

## Offline-first
- [ ] Click "Go offline" in A: chip shows Offline, editing still works
- [ ] Stop the server entirely, reload A: board loads from IndexedDB, still editable
- [ ] Restart server / "Go online": A's offline edits reach B

## Conflict merge (the judged scenario)
- [ ] Both A and B offline. Both edit text of the SAME note. Reconnect → both texts present, no loss
- [ ] Both move/resize the SAME box offline → reconnect → both windows identical
- [ ] Hash chips match in A and B after reconnect

## Per-user undo
- [ ] A makes change, B makes change, A presses Ctrl+Z → only A's change reverts
- [ ] Same test after an offline/reconnect cycle
- [ ] Redo works

## Performance
- [ ] 500 objects: FPS recorded: ____ ; 1000 objects: ____
- [ ] Pan/zoom stays smooth at 500 objects

## Demo safety
- [ ] Backup screen recording captured
- [ ] Anything unchecked above is described as "next validation" in the pitch, not as a working feature
