import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as awarenessProtocol from 'y-protocols/awareness';
import { createAdhocProvider } from '../src/sync/adhocProvider.ts';
import type { Transport } from '../src/sync/transport/types.ts';
import { computeDocHash } from '../src/doc/hash.ts';
import { createBoardUndoManager } from '../src/doc/undo.ts';
import type { YObjectMap } from '../src/doc/schema.ts';

function createMemoryTransportPair(
  idA: string,
  labelA: string,
  idB: string,
  labelB: string,
  initialOpen = true
): { a: Transport; b: Transport; open(): void } {
  const createSide = (id: string, label: string) => {
    const msgListeners = new Set<(data: Uint8Array) => void>();
    const openListeners = new Set<() => void>();
    const closeListeners = new Set<() => void>();
    const errorListeners = new Set<(msg: string) => void>();
    let openState = initialOpen;
    let peerSide: ReturnType<typeof createSide> | null = null;

    const transport: Transport = {
      id,
      label,
      isOpen: () => openState,
      send: (data) => {
        if (!openState || !peerSide || !peerSide.isOpenState()) return;
        const copy = new Uint8Array(data);
        for (const cb of peerSide.msgListeners) cb(copy);
      },
      onMessage: (cb) => {
        msgListeners.add(cb);
        return () => msgListeners.delete(cb);
      },
      onOpen: (cb) => {
        openListeners.add(cb);
        return () => openListeners.delete(cb);
      },
      onClose: (cb) => {
        closeListeners.add(cb);
        return () => closeListeners.delete(cb);
      },
      onError: (cb) => {
        errorListeners.add(cb);
        return () => errorListeners.delete(cb);
      },
      close: () => {
        if (!openState) return;
        openState = false;
        for (const cb of closeListeners) cb();
        if (peerSide && peerSide.isOpenState()) {
          peerSide.forceRemoteClose();
        }
      },
    };

    return {
      transport,
      msgListeners,
      openListeners,
      isOpenState: () => openState,
      setPeer: (p: ReturnType<typeof createSide>) => {
        peerSide = p;
      },
      triggerOpen: () => {
        if (openState) return;
        openState = true;
        for (const cb of openListeners) cb();
      },
      forceRemoteClose: () => {
        if (!openState) return;
        openState = false;
        for (const cb of closeListeners) cb();
      },
    };
  };

  const sideA = createSide(idA, labelA);
  const sideB = createSide(idB, labelB);
  sideA.setPeer(sideB);
  sideB.setPeer(sideA);

  return {
    a: sideA.transport,
    b: sideB.transport,
    open: () => {
      sideA.triggerOpen();
      sideB.triggerOpen();
    },
  };
}

function makePeer(name: string) {
  const doc = new Y.Doc();
  const objects = doc.getMap('objects') as Y.Map<YObjectMap>;
  const order = doc.getArray('order') as Y.Array<string>;
  const origin = { user: name };
  const awareness = new awarenessProtocol.Awareness(doc);
  awareness.setLocalStateField('user', { name, color: '#4ade80' });
  const adhoc = createAdhocProvider(doc, awareness);
  const undoManager = createBoardUndoManager(objects, order, origin);
  return { doc, objects, order, origin, awareness, adhoc, undoManager };
}

function addBox(
  peer: ReturnType<typeof makePeer>,
  id: string,
  x: number,
  w = 120
): void {
  peer.doc.transact(() => {
    const map: YObjectMap = new Y.Map<unknown>();
    map.set('id', id);
    map.set('type', 'rect');
    map.set('x', x);
    map.set('y', 100);
    map.set('w', w);
    map.set('h', 80);
    map.set('rotation', 0);
    map.set('color', '#FFD34A');
    map.set('createdBy', peer.origin.user);
    peer.objects.set(id, map);
    peer.order.push([id]);
  }, peer.origin);
}

describe('AdHocProvider over custom Transport', () => {
  it('1. converges two peers on open via SyncStep1/SyncStep2 with matching hash', () => {
    const peerA = makePeer('alice');
    const peerB = makePeer('bob');

    addBox(peerA, 'box-a', 10);
    addBox(peerB, 'box-b', 220);

    const pair = createMemoryTransportPair('t-a', 'Peer B', 't-b', 'Peer A', true);
    peerA.adhoc.setMode('adhoc-p2p');
    peerB.adhoc.setMode('adhoc-p2p');
    peerA.adhoc.addTransport(pair.a);
    peerB.adhoc.addTransport(pair.b);

    expect(peerA.adhoc.getState().connectedCount).toBe(1);
    expect(peerB.adhoc.getState().connectedCount).toBe(1);
    expect(peerA.objects.size).toBe(2);
    expect(peerB.objects.size).toBe(2);
    expect(computeDocHash(peerA.doc)).toBe(computeDocHash(peerB.doc));

    peerA.adhoc.destroy();
    peerB.adhoc.destroy();
  });

  it('2. merges offline same-note Y.Text + same-box x/w edits on reconnect and preserves per-user undo', () => {
    const peerA = makePeer('alice');
    const peerB = makePeer('bob');

    peerA.doc.transact(() => {
      const box: YObjectMap = new Y.Map<unknown>();
      box.set('id', 'shared-box');
      box.set('type', 'rect');
      box.set('x', 50);
      box.set('y', 50);
      box.set('w', 100);
      box.set('h', 100);
      box.set('color', '#4ade80');
      peerA.objects.set('shared-box', box);

      const note: YObjectMap = new Y.Map<unknown>();
      note.set('id', 'shared-note');
      note.set('type', 'note');
      note.set('x', 200);
      note.set('y', 50);
      note.set('w', 180);
      note.set('h', 140);
      note.set('color', '#FFD34A');
      note.set('text', new Y.Text('Base: '));
      peerA.objects.set('shared-note', note);

      peerA.order.push(['shared-box', 'shared-note']);
    }, peerA.origin);

    const initialPair = createMemoryTransportPair('a1', 'B', 'b1', 'A', true);
    peerA.adhoc.addTransport(initialPair.a);
    peerB.adhoc.addTransport(initialPair.b);
    expect(computeDocHash(peerA.doc)).toBe(computeDocHash(peerB.doc));

    // Drop link (go offline)
    initialPair.a.close();
    peerA.adhoc.clearTransports();
    peerB.adhoc.clearTransports();
    peerA.undoManager.manager.clear();
    peerB.undoManager.manager.clear();

    // Concurrent offline mutations
    peerA.doc.transact(() => {
      peerA.objects.get('shared-box')?.set('x', 333);
      const tA = peerA.objects.get('shared-note')?.get('text') as Y.Text;
      tA.insert(tA.length, 'FromAlice ');
    }, peerA.origin);

    peerB.doc.transact(() => {
      peerB.objects.get('shared-box')?.set('w', 280);
      const tB = peerB.objects.get('shared-note')?.get('text') as Y.Text;
      tB.insert(tB.length, 'FromBob ');
    }, peerB.origin);

    // Reconnect over a fresh late-opening transport
    const reconnect = createMemoryTransportPair('a2', 'B', 'b2', 'A', false);
    peerA.adhoc.addTransport(reconnect.a);
    peerB.adhoc.addTransport(reconnect.b);
    reconnect.open();

    expect(peerA.objects.get('shared-box')?.get('x')).toBe(333);
    expect(peerA.objects.get('shared-box')?.get('w')).toBe(280);
    const mergedText = (peerA.objects.get('shared-note')?.get('text') as Y.Text).toString();
    expect(mergedText).toContain('FromAlice');
    expect(mergedText).toContain('FromBob');
    expect(computeDocHash(peerA.doc)).toBe(computeDocHash(peerB.doc));

    // Per-user undo on A reverts ONLY Alice's x & text, keeping Bob's w & text
    peerA.undoManager.undo();
    expect(peerA.objects.get('shared-box')?.get('x')).toBe(50);
    expect(peerA.objects.get('shared-box')?.get('w')).toBe(280);
    expect(peerB.objects.get('shared-box')?.get('x')).toBe(50);
    expect(peerB.objects.get('shared-box')?.get('w')).toBe(280);
    const textAfterUndo = (peerB.objects.get('shared-note')?.get('text') as Y.Text).toString();
    expect(textAfterUndo).not.toContain('FromAlice');
    expect(textAfterUndo).toContain('FromBob');
    expect(computeDocHash(peerA.doc)).toBe(computeDocHash(peerB.doc));

    peerA.adhoc.destroy();
    peerB.adhoc.destroy();
  });

  it('3. relays multi-hop updates across 3 peers without echo loops', () => {
    const peerA = makePeer('alice');
    const peerB = makePeer('bob');
    const peerC = makePeer('carol');

    // Star topology: A <-> B <-> C (bridge peer B relays between A and C)
    const linkAB = createMemoryTransportPair('ab-a', 'Bob', 'ab-b', 'Alice', true);
    const linkBC = createMemoryTransportPair('bc-b', 'Carol', 'bc-c', 'Bob', true);

    peerA.adhoc.addTransport(linkAB.a);
    peerB.adhoc.addTransport(linkAB.b);
    peerB.adhoc.addTransport(linkBC.a);
    peerC.adhoc.addTransport(linkBC.b);

    addBox(peerA, 'from-a', 40);
    addBox(peerC, 'from-c', 400);

    expect(peerA.objects.size).toBe(2);
    expect(peerB.objects.size).toBe(2);
    expect(peerC.objects.size).toBe(2);
    const hashA = computeDocHash(peerA.doc);
    expect(computeDocHash(peerB.doc)).toBe(hashA);
    expect(computeDocHash(peerC.doc)).toBe(hashA);

    peerA.adhoc.destroy();
    peerB.adhoc.destroy();
    peerC.adhoc.destroy();
  });

  it('4. propagates awareness cursors and cleans up remote awareness on disconnect', () => {
    const peerA = makePeer('alice');
    const peerB = makePeer('bob');
    const pair = createMemoryTransportPair('aw-a', 'Bob', 'aw-b', 'Alice', true);

    peerA.adhoc.addTransport(pair.a);
    peerB.adhoc.addTransport(pair.b);

    peerA.awareness.setLocalStateField('cursor', { x: 150, y: 250 });
    expect(peerB.awareness.getStates().has(peerA.doc.clientID)).toBe(true);
    expect(peerB.awareness.getStates().get(peerA.doc.clientID)?.cursor).toEqual({
      x: 150,
      y: 250,
    });

    pair.a.close();
    expect(peerA.adhoc.getState().connectedCount).toBe(0);
    expect(peerB.adhoc.getState().connectedCount).toBe(0);
    expect(peerB.awareness.getStates().has(peerA.doc.clientID)).toBe(false);

    peerA.adhoc.destroy();
    peerB.adhoc.destroy();
  });
});
