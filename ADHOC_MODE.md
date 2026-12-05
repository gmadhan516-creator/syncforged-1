# ADHOC_MODE — "PSP Ad Hoc" local offline collaboration

## Idea
On a PSP, ad hoc mode let nearby consoles play together with no internet and no router. SyncForge Ad Hoc Mode does the same for the canvas: people in the same room (classroom, train, hackathon venue with dead Wi-Fi) collaborate **device-to-device with no internet and no cloud**, then everything still merges cleanly with the cloud room later.

Pitch line: *"No Wi-Fi? No problem. Nearby devices form their own ad hoc session and keep co-editing."*

## Reality check (what browsers can and can't do)
- A web page **cannot create a Wi-Fi ad hoc network** or discover nearby devices by itself. Devices must already share a local network, for example: a phone **hotspot with no mobile data**, a router with no internet, or the laptop's own hotspot.
- Because the data layer is Yjs (a CRDT), the transport can be anything. Syncing over the local network is the same merge logic as the cloud, so offline merge, per-user undo and hash proof keep working.
- Some networks block device-to-device traffic ("client isolation", common on guest/venue Wi-Fi). Hotspots from phones/laptops usually allow it. **Test early; do not promise it until verified.**

## Three modes (build in this order; each is independently demoable)

### Mode A — Same-device tabs (BroadcastChannel). ~1–2 h. Safest demo fallback
Two tabs/windows on the same browser sync instantly with no server and no network. Great for proving the logic and as a backup demo.

### Mode B — LAN Host mode ("Host a session"). ~3–4 h. Most reliable for many users
One laptop is the host. It runs the y-websocket server **and serves the built app** on its LAN IP. Others open `http://<host-ip>:<port>/?room=demo` over the hotspot/router (no internet needed). UI shows a big **QR code and URL** (host IP detected by the Node server and exposed at `/api/info`). Works for 10+ users.
- Server prints and exposes LAN IPs; serve `dist/` statically from the same Node process (one command: `npm run host`).
- Client in Ad Hoc mode points the WebSocket provider at `ws://<host-ip>:<port>`.
- IndexedDB still stores a local copy, so a client that loses the host keeps editing and merges when it rejoins.

### Mode C — Serverless peer-to-peer (WebRTC DataChannel, manual signaling). ~4–6 h. The true "ad hoc" wow
Two to three devices connect directly with no server at all. Pairing without a signaling server:
1. Device A taps **"Create ad hoc session"** → generates a WebRTC offer, compressed into a QR code (and a copy-paste text fallback).
2. Device B taps **"Join"** → scans/pastes A's offer → shows an answer QR/text.
3. A scans/pastes B's answer → the data channel opens → Yjs syncs.
- No STUN/TURN servers (`iceServers: []`) so it works with zero internet; only host candidates on the LAN are used. Wait for ICE gathering to finish (`iceGatheringState === 'complete'`) before showing the code so it contains all candidates.
- For 3+ devices: after two peers are connected, let the connected peer relay signaling for newcomers over the existing data channel (mesh), as a stretch goal. Otherwise recommend Mode B for bigger groups.
- Camera QR scanning needs a secure context (`https` or `localhost`); on plain `http://<ip>` use the copy-paste fallback (or BarcodeDetector where available).

## Architecture: transport abstraction
Create `src/sync/transport/` so everything shares one Yjs sync implementation:
```
interface Transport { send(data: Uint8Array): void; onMessage(cb): void; onOpen(cb): void; onClose(cb): void; close(): void }
src/sync/transport/broadcast.ts   (Mode A)
src/sync/transport/websocket.ts   (cloud + Mode B; may keep y-websocket)
src/sync/transport/webrtc.ts      (Mode C, manual signaling)
src/sync/adhocProvider.ts         Yjs sync protocol (y-protocols/sync step1/step2/update + awareness) over any Transport; supports multiple peers; forwards doc updates not originating from that peer
src/ui/adhocPanel.ts              Host / Join / QR / paste / peer list / status
```
- Use `y-protocols/sync` (`writeSyncStep1`, `readSyncMessage`, `writeUpdate`) and `y-protocols/awareness` with lib0 encoding. Tag updates with an origin per transport to avoid echo loops.
- Provider state exposes: `mode` (cloud | host | adhoc-p2p | local-tabs), `peers[]`, status. The existing Online/Offline chip becomes: **Cloud / Ad Hoc (n peers) / Offline**.
- Cloud and ad hoc can run simultaneously; Yjs deduplicates, so a device bridging both acts as a relay and the cloud later catches up.

## UX
- "Ad Hoc" button in the status area → panel with **Host session**, **Join session**, **Same-device tabs** options, peer list with colors/names, connection quality (connected/connecting/failed with a clear error).
- Clear failure messages (e.g. "Devices must be on the same hotspot/Wi-Fi; guest networks may block this").
- Retro touch: a small PSP-like "Ad Hoc Mode" badge and a pulsing indicator when peers are connected.

## Verification (record honestly in STATUS.md)
- [x] Mode A: two tabs sync with the server stopped (`BroadcastChannel`, tested in headless Chrome with Cloud offline; localhost loopback)
- [x] Mode B: LAN host (`npm run host` on port `4173`) serves built bundle + WebSocket sync + `/api/info` QR code; two isolated Chrome contexts verified bidirectional sync (`9823d43d`), per-user undo (`4369db8d`), and LAN IP `172.16.130.51:4173` (physical second device over mobile hotspot not tested in this Linux sandbox)
- [x] Mode C: zero-STUN WebRTC DataChannel (`iceServers: []`) pairs two isolated Chrome contexts via `SF1:` QR/copy-paste Offer & Answer with Cloud offline, syncs both ways (`9ed24985`), and cleans up on disconnect (two physical devices not tested directly in this Linux sandbox)
- [x] Offline same-note + same-box edit between two ad hoc peers → merged, hashes equal, per-user undo works (`tests/adhoc.test.ts` + Chrome checks)
- [x] Bridge test: device edits ad hoc (`Cloud + Ad Hoc (1)`), connects Cloud `:1234` → Cloud-only tab `:5173` receives edits with matching hash `9823d43d`
- [x] Record which networks were tested and which failed (tested on Linux loopback `127.0.0.1` + LAN IP `172.16.130.51`; physical phone hotspot & captive/guest Wi-Fi client isolation not tested directly on hardware)

## Risks and mitigations
| Risk | Mitigation |
|---|---|
| Client isolation blocks LAN traffic | Test early; use a phone hotspot; Mode A as fallback |
| Chrome mDNS-obfuscated ICE candidates fail on some networks | Prefer Mode B for reliability; test Mode C on the actual demo devices |
| Manual signaling is clunky live | Rehearse; QR + paste fallback; keep Mode C to 2 devices in the demo |
| Mixed-content blocks `ws://` from an `https` page | Serve the app over plain `http` from the host in Mode B |
| Scope creep | Mode A then B first; C only if the judged core and Figma-style P0 are stable |
