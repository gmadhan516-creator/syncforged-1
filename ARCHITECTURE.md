# ARCHITECTURE — SyncForge

## Data flow
```
User input → Tools (src/tools) → doc API (src/doc/api.ts) → Y.Doc (transact w/ local origin)
                                                      ↓                ↓
                                              y-indexeddb         y-websocket provider ⇄ server ⇄ other clients
                                                      ↓
                                   Yjs observeDeep → Scene sync (src/render) → PixiJS canvas
```
Yjs merges; the transport never decides whose save wins.

## Folder structure
```
/server/index.ts          y-websocket server (port 1234)
/src/main.ts              bootstrap
/src/doc/schema.ts        types + Y.Doc structure          (shared contract)
/src/doc/api.ts           createObject, updateObject, deleteObject, moveObject, ... (shared contract)
/src/doc/undo.ts          UndoManager wiring
/src/doc/hash.ts          deterministic doc-state hash
/src/sync/provider.ts     IndexedDB + WebSocket setup, online/offline toggle, status events
/src/sync/awareness.ts    cursors/presence
/src/render/app.ts        Pixi Application, world container, camera (pan/zoom)
/src/render/scene.ts      Yjs → display objects reconciler (create/update/remove)
/src/render/shapes/*.ts   note, rect, ellipse, arrow, stroke renderers
/src/render/culling.ts    viewport culling
/src/tools/*.ts           select, note, rect, ellipse, arrow, pen, delete
/src/ui/*.ts              toolbar, status chip, user list, proof panel, text editor overlay
/tests/*.test.ts          convergence / offline / undo tests
```

## Yjs document schema (`schema.ts`)
```ts
doc.getMap('objects')   // Y.Map<string /*id*/, Y.Map<any>>   one Y.Map per canvas object
doc.getArray('order')   // Y.Array<string> z-order of ids (append = on top)  [optional: use per-object `z` number instead]
doc.getMap('meta')      // board title etc.
```
Each object `Y.Map` has fields (set **per-field**, never replace the whole map, so concurrent edits to different fields both survive):
```
id: string
type: 'note' | 'rect' | 'ellipse' | 'arrow' | 'stroke' | 'frame' | 'text' | 'group' | 'line'
name?: string
x, y, w, h: number             // world coordinates
rotation?: number              // degrees around center
color: string                  // base/legacy color fallback
fill?: string                  // hex or 'none'
stroke?: string                // hex or 'none'
strokeWidth?: number
radius?: number                // corner radius (rect/frame/note)
opacity?: number               // 0..1
locked?: boolean
visible?: boolean
parentId?: string | null       // frame/group membership
fontSize?: number
fontWeight?: string
textAlign?: 'left' | 'center' | 'right'
clipContent?: boolean          // frames
text?: Y.Text                  // notes & text objects: concurrent text merges character-wise
// arrow / line:
fromId?: string, toId?: string, x2?: number, y2?: number
// stroke:
points: Y.Array<number>        // flat [dx0,dy0,dx1,dy1,...] relative to (x,y), committed on pointerup
createdBy: string
```
Rules: deletes remove the key from `objects` (and from `order`). Renderer must tolerate arrows whose target was deleted (fall back to x2,y2) and missing `parentId` targets (treat object as top-level).

## Per-user undo
```ts
const localOrigin = { user: clientId };            // unique object per tab/user
const undoManager = new Y.UndoManager([objects, order], {
  trackedOrigins: new Set([localOrigin]),
  captureTimeout: 500,
});
// ALL local writes: doc.transact(() => {...}, localOrigin)
```
Remote updates have a different origin, so Undo never touches teammates' work. Drag moves: apply live position to Pixi locally, write to Yjs on throttle (~30ms) inside one transaction per drag segment, so a drag is one undo step (rely on `captureTimeout` or call `undoManager.stopCapturing()` on drag start/end).

## Offline-first and sync (`provider.ts`)
- `new IndexeddbPersistence(room, doc)` → render once `whenSynced` resolves (don't wait for the network).
- `new WebsocketProvider(wsUrl, room, doc, { connect: true })`.
- Status = `provider.on('status')` + `provider.synced`. UI chip: Online / Offline / Syncing.
- `goOffline()` → `provider.disconnect()`; `goOnline()` → `provider.connect()`. Yjs syncs the diff on reconnect automatically.
- Server: `y-websocket` default server, optional `YPERSISTENCE` dir so a server restart keeps docs.

## Rendering performance (PixiJS v8)
- One `world` Container for camera (position/scale). Never re-create display objects each frame.
- `scene.ts` keeps `Map<id, DisplayObject>`; Yjs `observeDeep` marks ids dirty; a `requestAnimationFrame`/Ticker pass applies **only dirty** objects.
- Draw shapes with `Graphics` once and update transform/props only when changed; for text use `Text`/`BitmapText`; cache static geometry with `cacheAsTexture` where useful.
- **Viewport culling:** set `visible=false` for objects outside the camera bounds (grid/spatial index optional).
- Throttle awareness (cursor) updates to ~20–30 Hz. Batch many remote updates into one render pass.
- Dev tools: FPS meter (`app.ticker.FPS`), "Spawn N objects" button, object counter.

## Presence
`y-protocols` awareness: `{ name, color, cursor:{x,y}, selection:string[] }`. Draw remote cursors in a separate overlay container (screen-space-corrected).

## Convergence proof (`hash.ts`)
Serialize `objects` map deterministically (sort keys, `toJSON()`), hash (e.g., simple FNV/SHA-1 via `crypto.subtle`), show first 8 chars in the Proof panel. Two clients with equal hashes after reconnect = converged.

## Known pitfalls to avoid
- Don't store Pixi objects or functions in Yjs. Don't mutate a `Y.Map` outside `transact`.
- Don't replace `Y.Text` with a plain string on edit — that destroys concurrent merge.
- Textarea overlay for note editing must bind to `Y.Text` via diffing (`y-protocols` not needed; implement small diff: common prefix/suffix → `delete` + `insert`).
- Ctrl+Z must be intercepted so the browser default (textarea undo) doesn't conflict while editing text.
