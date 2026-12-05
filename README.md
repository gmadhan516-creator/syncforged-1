# SyncForge

*One shared canvas. Keep collaborating even when the network disappears.*

SyncForge is an offline-first, multiplayer visual workspace built for **Team VoidEx** (VIT Hackathon, PS-WEB-03). It combines **PixiJS v8** WebGL/Canvas rendering with **Yjs** CRDT state so teams can sketch, drop sticky notes, connect shapes, work completely offline, and automatically merge concurrent edits—with true per-user undo.

---

## How It Works (Architecture & CRDT Model)

```
User Input ─▶ Tools (src/tools/*) ─▶ Y.Doc API (src/doc/api.ts, localOrigin)
                                         │                      │
                                         ▼                      ▼
                              y-indexeddb (local)     y-websocket ⇄ server/index.ts
                                         │
                                         ▼
                      observeDeep ─▶ Scene Reconciler (src/render/scene.ts) ─▶ PixiJS v8
```

### Why CRDTs (Yjs) Instead of Last-Write-Wins Server State
1. **Single source of truth (`src/doc/schema.ts`)**: Canvas objects live in `doc.getMap('objects')` where each object is its own `Y.Map` updated **per-field** (`x`, `y`, `w`, `h`, `color`, etc.). Moving a box (`x`) offline while a teammate resizes it (`w`) offline merges cleanly with zero overwrite.
2. **Character-wise sticky notes (`Y.Text`)**: Note text is stored as a `Y.Text` and edited via prefix/suffix diffing (`applyNoteTextDiff`), so concurrent edits to the same sticky note while offline both survive on reconnect.
3. **Offline-first persistence (`src/sync/provider.ts`)**: `IndexeddbPersistence` hydrates the board immediately on startup—even when the WebSocket server is unreachable. `WebsocketProvider` syncs diffs automatically once back online.
4. **Per-user undo (`src/doc/undo.ts`)**: Every local mutation runs inside `doc.transact(fn, localOrigin)`. `Y.UndoManager` tracks **only** `[localOrigin]`, so `Ctrl/Cmd+Z` reverts only your own changes (even after an offline/reconnect cycle) without touching teammates' work.
5. **Verifiable convergence (`src/doc/hash.ts` + Proof panel)**: A deterministic 64-bit FNV-1a hash over canonicalized `objects` JSON is shown in the top bar and Proof panel so any two clients can visually confirm identical converged state.
6. **Rendering performance (`src/render/scene.ts`, `src/render/culling.ts`)**: `observeDeep` marks only dirty IDs for ticker reconciliation, drags are throttled (~32 ms), freehand pen strokes commit once on `pointerup`, and viewport culling skips off-screen objects.

---

## Quick Start

### Prerequisites
- Node.js `>= 20` (tested on `v22.22.2`)

### Install & Run
```bash
npm install
npm run dev:all
```
This starts:
- WebSocket sync server on `ws://localhost:1234` (`npm run server`)
- Vite client on `http://localhost:5173` (`npm run dev`)

Open two browser windows at **`http://localhost:5173/?room=demo`** (change `?room=...` for separate rooms).

### Optional Server Persistence
Persist room snapshots to disk across server restarts:
```bash
YPERSISTENCE=./.yjs-data npm run server
```

### Other Commands
- `npm test` — Run headless Vitest CRDT & Ad Hoc transport tests (`tests/sync.test.ts` 6/6, `tests/adhoc.test.ts` 4/4)
- `npm run host` — Build bundle and launch PSP-style Ad Hoc LAN Host server on port `4173` (serves static app + WebSocket sync + `/api/info` QR discovery)
- `npm run build` — Strict TypeScript check (`tsc`) + production Vite bundle

### PSP-Style Ad Hoc Mode (No Cloud Required)
Click **Ad Hoc** in the top status bar to collaborate offline without reaching the cloud server:
1. **Mode A — Same-Device Tabs (`BroadcastChannel`)**: Sync across tabs in the same browser with zero servers or Wi-Fi.
2. **Mode B — Local Host (`npm run host`)**: One laptop builds and serves SyncForge over HTTP + WebSocket on LAN port `4173`, showing a scannable QR code and LAN URL (`http://<LAN-IP>:4173/?room=...`). Pages loaded from `npm run host` auto-detect `/api/info` and switch out of Cloud mode automatically.
3. **Mode C — Direct P2P (`RTCPeerConnection` with `iceServers: []`)**: Zero-server WebRTC DataChannel pairing via compact `SF1:` QR codes or copy-paste Offer/Answer exchange.
4. **Bridge Mode (`Cloud + Ad Hoc (n)`)**: Because Yjs deduplicates CRDT updates automatically, a laptop connected simultaneously to Cloud and local Ad Hoc peers relays edits cleanly between both groups.

> **Network Caveat:** Browsers cannot create Wi-Fi ad hoc networks directly — nearby devices must already share a hotspot or Wi-Fi router, and guest/campus networks with AP client isolation may block peer-to-peer or LAN traffic (Mode A remains available on a single device).

---

## Controls & Shortcuts
- **Tools**: `V` Select/Move/Resize · `N` Sticky Note · `R` Rectangle · `O` Ellipse · `A` Arrow/Connector · `P` Pen · `X` Delete
- **Pan**: `Space + Drag` or `Middle Mouse Drag`
- **Zoom**: `Mouse Wheel` (zooms toward cursor)
- **Edit Note**: `Double-click` any sticky note (`Esc` or `Ctrl/Cmd+Enter` to finish)
- **Undo / Redo**: `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` (or toolbar buttons)
- **Demo Offline Toggle**: Click **Go offline / Go online** in the top-right bar to disconnect only the WebSocket provider (`disableBc: true` keeps tabs isolated even in the same browser)

---

## Measured Results & Honest Limitations
- **Vitest CRDT & Ad Hoc suites (`npm test`)**: 10/10 tests passing (`tests/sync.test.ts` 6/6 + `tests/adhoc.test.ts` 4/4 over paired in-memory `Transport` links), including 5 peers × 200 objects (1,000 total objects) with concurrent offline edits converging in **213.64 ms** (latest run).
- **Headless browser benchmarks**: `10.7 / 10.9 / 11.2` avg FPS at `100 / 500 / 1000` objects pre-Figma; `4.9` FPS @500 objects pre-unslop improving to `9.5` avg FPS (`43/501` visible, `1280×800`) vs `11.8` FPS empty 0-object baseline after removing CSS `backdrop-filter` under headless Chrome SwiftShader software WebGL (record headed GPU FPS on demo laptop).
- **Current scope / known limitations**:
  - PSP Ad Hoc Modes A, B, and C were verified in headless Chrome on Linux (`127.0.0.1` + LAN IP `172.16.130.51:4173`), not yet across two physical phones/laptops over a mobile hotspot; browsers cannot create Wi-Fi networks directly and client-isolated guest Wi-Fi can block Mode B/C.
  - Moving an arrow directly detaches its `fromId`/`toId` snap links; moving a connected shape keeps attached arrows synced automatically.
  - No authentication or server-side access control (single-room-per-URL hackathon demo).

---

## Credits
- UI polish guided by [`unslop`](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), used under CC BY 4.0.
- Line icons by [Lucide](https://lucide.dev); interface font by [@fontsource/inter](https://fontsource.org/fonts/inter) (self-hosted for offline operation).
