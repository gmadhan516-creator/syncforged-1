# STATUS (agents update this after every task)

## RESUME POINT
- **Last finished task:** U8 — Unified `140ms cubic-bezier(0.22, 1, 0.36, 1)` transitions, removed pulsing animation and hover scale jumps, credited `@heydamir`'s `unslop` (CC BY 4.0) in `README.md`, verified across two Chrome windows (shortcuts, undo/redo, offline/online chip, hash parity `bcf55b5c`/`31debbc2`), and confirmed headless FPS improved from `4.9` -> `9.5` FPS @500 objects (`43/501` visible) after removing `backdrop-filter`.
- **Task in progress:** None — Unslop milestone (U1–U8) complete.
- **Files touched in Ad Hoc / Unslop:** `package.json`, `package-lock.json`, `src/tokens.ts`, `src/style.css`, `src/main.ts`, `src/render/*`, `src/tools/*`, `src/sync/awareness.ts`, `src/ui/*`, `README.md`, `STATUS.md`.
- **Known bugs:** None observed.
- **Next 3 tasks:** Demo prep and headed GPU FPS check on laptop.

## Task Table

| Task | Owner | State | Notes |
|---|---|---|---|
| A1–A9 | Antigravity | done | Step 1 single-user foundation committed and handed off in `HANDOFF.md` |
| O1–O11 | Antigravity | done | Step 2 sync, offline IndexedDB, awareness, per-user undo, hash/Proof panel, Vitest, culling, README |
| Rooms | Antigravity | done | Create/Join/Invite room modal, `GET /rooms` endpoint, Collaborators popover actions |
| F1 | Antigravity | done | Schema additions (`schema.ts`, `api.ts`, `ARCHITECTURE.md`) + backward-compatible renderers |
| F2 | Antigravity | done | Multi-select, marquee, 8 resize handles, rotation handle, arrow-key nudge |
| F3 | Antigravity | done | Right Properties panel (`properties-panel.ts`) + `"Mixed"` multi-select |
| F4 | Antigravity | done | Left Layers panel (`layers-panel.ts`) keyed-diff virtualized tree, rename, lock, hide, drag-reorder |
| F5 | Antigravity | done | Frames + parent/child movement, Text tool, Group/Ungroup |
| F6 | Antigravity | done | Figma shortcuts (`Ctrl+D/C/V/A/G/]/[/'`, `Shift+1/0`, `+/-`) |
| F7 | Antigravity | done | Viewport-scoped snapping guides (`snapping.ts`) + remote selection outlines (`awareness.ts`) |
| F8 | Antigravity | done | P1 extras (Align/Distribute, Export PNG 1×/2×, Grid toggle) + 500-obj benchmark |
| H1–H6 | Antigravity | done | PSP-style Ad Hoc Mode: `Transport` + `adhocProvider`, Mode A (`BroadcastChannel`), Mode B (`npm run host` LAN QR + WS), Panel UI, Mode C (WebRTC `iceServers: []` QR/paste), `tests/adhoc.test.ts` |
| U1–U8 | Antigravity | done | Unslop UI/Pixi pass (`src/tokens.ts` Light graphite + Cobalt `#2563EB`, Lucide `16px` icons, self-hosted Inter, quiet copy, compact dock, `140ms` ease-out motion, no blurs/glows) |

## Measured results (fill with real numbers only)
- FPS @100 / 500 / 1000 objects (pre-Figma O8): `10.7` / `10.9` / `11.2` avg FPS while panning continuously in headless Chrome (empty 0-obj baseline: `11.1` FPS; culled visible `48/100`, `42/500`, `48/1000`).
- FPS @500 objects (with Figma side panels, F8 before unslop): `4.9` avg FPS (`42/500` culled visible) in headless Chrome SwiftShader software WebGL (empty 0-obj baseline: `6.0` FPS).
- FPS @500 objects (after Unslop U1–U8): `9.5` avg FPS (`43/501` culled visible) at `1280×800` and `3.3` avg FPS (`67/504` visible with ProofPanel open at `1440×900`) in headless Chrome SwiftShader; empty 0-obj baseline: `11.8` FPS. Record headed hardware-GPU FPS on demo laptop during final prep.
- Convergence time (5 clients, 1000 objects): `134.66–268.25 ms` across Vitest runs (`tests/sync.test.ts`, random offline edits across 5 peers × 200 objects).
- Ad Hoc Chrome verification:
  - Mode A (`BroadcastChannel`, Cloud offline): tabs converged on `1ceb0800` (`mode: "local-tabs"`, `connectedCount: 1`).
  - Mode B (`npm run host` `:4173`, LAN IP `172.16.130.51`): isolated contexts converged on `9823d43d`; Alice undo isolated to `4369db8d`; Bridge test (`Cloud + Ad Hoc (1)`) synced to Cloud-only `:5173` tab on `9823d43d`.
  - Mode C (WebRTC DataChannel `iceServers: []`, Cloud offline): `SF1:` QR/paste Offer & Answer paired `P2P · Alice` & `P2P · Bob`, converged on `9ed24985`; Alice undo isolated to `7d27dafa`; disconnect cleared cleanly with `lastError: null`.
  - Network caveat: verified in headless Chrome on Linux (`127.0.0.1` + LAN IP `172.16.130.51`); physical mobile hotspot & guest Wi-Fi client isolation not yet tested on two physical devices.
- Known bugs: None observed.
