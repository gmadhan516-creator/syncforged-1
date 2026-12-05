import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { computeDocHash, computeDocHashFull } from '../src/doc/hash.ts';
import { readObjectSnapshot, type YObjectMap } from '../src/doc/schema.ts';
import { createBoardUndoManager } from '../src/doc/undo.ts';
import { resolveArrowEndpoints } from '../src/render/shapes/arrow.ts';

interface Peer {
  id: string;
  doc: Y.Doc;
  objects: Y.Map<YObjectMap>;
  order: Y.Array<string>;
  origin: { user: string };
}

function makePeer(id: string): Peer {
  const doc = new Y.Doc();
  return {
    id,
    doc,
    objects: doc.getMap('objects') as Y.Map<YObjectMap>,
    order: doc.getArray('order') as Y.Array<string>,
    origin: { user: id },
  };
}

function syncTwo(a: Peer, b: Peer): void {
  const svA = Y.encodeStateVector(a.doc);
  const svB = Y.encodeStateVector(b.doc);
  const diffForB = Y.encodeStateAsUpdate(a.doc, svB);
  const diffForA = Y.encodeStateAsUpdate(b.doc, svA);
  Y.applyUpdate(b.doc, diffForB, 'remote');
  Y.applyUpdate(a.doc, diffForA, 'remote');
}

function syncAll(peers: Peer[]): void {
  // Full-mesh two-pass state vector sync guarantees every peer has every update
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < peers.length; i++) {
      syncTwo(peers[0], peers[i]);
    }
  }
}

function createShapeInPeer(
  peer: Peer,
  id: string,
  type: 'note' | 'rect' | 'ellipse' | 'arrow' | 'stroke',
  x: number,
  y: number,
  extra?: { text?: string; w?: number; h?: number; fromId?: string; toId?: string; x2?: number; y2?: number }
): void {
  peer.doc.transact(() => {
    const map: YObjectMap = new Y.Map<unknown>();
    map.set('id', id);
    map.set('type', type);
    map.set('x', x);
    map.set('y', y);
    map.set('w', extra?.w ?? 160);
    map.set('h', extra?.h ?? 120);
    map.set('rotation', 0);
    map.set('color', '#FFD34A');
    map.set('createdBy', peer.id);
    if (type === 'note') {
      map.set('text', new Y.Text(extra?.text ?? ''));
    }
    if (type === 'arrow') {
      if (extra?.fromId) map.set('fromId', extra.fromId);
      if (extra?.toId) map.set('toId', extra.toId);
      map.set('x2', extra?.x2 ?? x + 120);
      map.set('y2', extra?.y2 ?? y + 60);
    }
    if (type === 'stroke') {
      const pts = new Y.Array<number>();
      pts.push([0, 0, 20, 15, 45, 30]);
      map.set('points', pts);
    }
    peer.objects.set(id, map);
    peer.order.push([id]);
  }, peer.origin);
}

describe('SyncForge CRDT convergence, offline merge, undo, and scale', () => {
  it('1. Basic convergence: A creates 10 objects, B creates 10, sync -> equal JSON and hash', () => {
    const a = makePeer('alice');
    const b = makePeer('bob');

    for (let i = 0; i < 10; i++) {
      createShapeInPeer(a, `a-${i}`, i % 2 === 0 ? 'rect' : 'note', i * 30, i * 20, {
        text: `Note A ${i}`,
      });
      createShapeInPeer(b, `b-${i}`, i % 2 === 0 ? 'ellipse' : 'stroke', i * 40, i * 25);
    }

    expect(computeDocHash(a.doc)).not.toBe(computeDocHash(b.doc));

    syncTwo(a, b);

    expect(a.objects.size).toBe(20);
    expect(b.objects.size).toBe(20);
    expect(a.objects.toJSON()).toEqual(b.objects.toJSON());
    expect(computeDocHash(a.doc)).toBe(computeDocHash(b.doc));
    expect(computeDocHashFull(a.doc)).toBe(computeDocHashFull(b.doc));
  });

  it('2. Offline same-note edit: A and B both edit the same note Y.Text offline -> both inserts survive & converge', () => {
    const a = makePeer('alice');
    const b = makePeer('bob');

    createShapeInPeer(a, 'shared-note', 'note', 100, 100, { text: 'Roadmap: ' });
    syncTwo(a, b);

    // Both offline: insert at end independently
    a.doc.transact(() => {
      const yText = a.objects.get('shared-note')!.get('text') as Y.Text;
      yText.insert(yText.length, '[Auth by Alice] ');
    }, a.origin);

    b.doc.transact(() => {
      const yText = b.objects.get('shared-note')!.get('text') as Y.Text;
      yText.insert(yText.length, '[Canvas by Bob]');
    }, b.origin);

    // Reconnect
    syncTwo(a, b);

    const textA = (a.objects.get('shared-note')!.get('text') as Y.Text).toString();
    const textB = (b.objects.get('shared-note')!.get('text') as Y.Text).toString();

    expect(textA).toBe(textB);
    expect(textA).toContain('Roadmap: ');
    expect(textA).toContain('[Auth by Alice]');
    expect(textA).toContain('[Canvas by Bob]');
    expect(computeDocHash(a.doc)).toBe(computeDocHash(b.doc));
  });

  it('3. Offline same-box edit: disjoint fields (x vs w) both survive; conflicting field x converges cleanly', () => {
    const a = makePeer('alice');
    const b = makePeer('bob');

    createShapeInPeer(a, 'box-1', 'rect', 50, 50, { w: 120, h: 100 });
    syncTwo(a, b);

    // Disjoint fields offline: A moves x, B resizes w
    a.doc.transact(() => {
      a.objects.get('box-1')!.set('x', 240);
    }, a.origin);
    b.doc.transact(() => {
      b.objects.get('box-1')!.set('w', 310);
    }, b.origin);

    syncTwo(a, b);

    expect(a.objects.get('box-1')!.get('x')).toBe(240);
    expect(a.objects.get('box-1')!.get('w')).toBe(310);
    expect(a.objects.toJSON()).toEqual(b.objects.toJSON());
    expect(computeDocHash(a.doc)).toBe(computeDocHash(b.doc));

    // Conflicting same field offline: both set x -> must converge to identical value
    a.doc.transact(() => {
      a.objects.get('box-1')!.set('x', 500);
    }, a.origin);
    b.doc.transact(() => {
      b.objects.get('box-1')!.set('x', 777);
    }, b.origin);

    syncTwo(a, b);

    expect(a.objects.get('box-1')!.get('x')).toBe(b.objects.get('box-1')!.get('x'));
    expect(computeDocHash(a.doc)).toBe(computeDocHash(b.doc));
  });

  it('4. Delete vs edit & deleted arrow target: converges without crashing renderer logic', () => {
    const a = makePeer('alice');
    const b = makePeer('bob');

    createShapeInPeer(a, 'target-box', 'rect', 100, 100, { w: 120, h: 80 });
    createShapeInPeer(a, 'conn-arrow', 'arrow', 10, 10, {
      toId: 'target-box',
      x2: 160,
      y2: 140,
    });
    syncTwo(a, b);

    // A deletes target-box while B edits target-box offline
    a.doc.transact(() => {
      a.objects.delete('target-box');
    }, a.origin);

    b.doc.transact(() => {
      b.objects.get('target-box')?.set('x', 400);
    }, b.origin);

    syncTwo(a, b);

    expect(a.objects.toJSON()).toEqual(b.objects.toJSON());
    expect(computeDocHash(a.doc)).toBe(computeDocHash(b.doc));

    // Renderer arrow endpoint resolution falls back safely when target-box is absent
    const arrowSnap = readObjectSnapshot(a.objects.get('conn-arrow')!);
    const resolved = resolveArrowEndpoints(arrowSnap, (id) => {
      const m = a.objects.get(id);
      if (!m) return undefined;
      const s = readObjectSnapshot(m);
      return { x: s.x, y: s.y, w: s.w, h: s.h };
    });
    expect(resolved).toEqual({ x1: 10, y1: 10, x2: 160, y2: 140 });
  });

  it('5. Per-user undo: only local user changes revert, both online and after offline/reconnect', () => {
    const a = makePeer('alice');
    const b = makePeer('bob');

    const undoA = createBoardUndoManager(a.objects, a.order, a.origin);
    const undoB = createBoardUndoManager(b.objects, b.order, b.origin);

    createShapeInPeer(a, 'note-1', 'note', 0, 0, { text: 'Base: ' });
    syncTwo(a, b);
    undoA.stopCapturing();
    undoB.stopCapturing();

    // Online concurrent changes
    createShapeInPeer(a, 'a-rect', 'rect', 50, 50);
    createShapeInPeer(b, 'b-rect', 'rect', 250, 50);
    syncTwo(a, b);

    expect(a.objects.size).toBe(3);
    expect(b.objects.size).toBe(3);

    undoA.undo();
    syncTwo(a, b);

    // Only a-rect reverted; b-rect and note-1 stay
    expect(a.objects.has('a-rect')).toBe(false);
    expect(a.objects.has('b-rect')).toBe(true);
    expect(b.objects.has('a-rect')).toBe(false);
    expect(b.objects.has('b-rect')).toBe(true);
    expect(computeDocHash(a.doc)).toBe(computeDocHash(b.doc));

    // Redo restores a-rect
    undoA.redo();
    syncTwo(a, b);
    expect(a.objects.has('a-rect')).toBe(true);
    expect(b.objects.has('a-rect')).toBe(true);
    undoA.stopCapturing();
    undoB.stopCapturing();

    // Now test per-user undo AFTER an offline/reconnect cycle on the SAME note
    a.doc.transact(() => {
      const yText = a.objects.get('note-1')!.get('text') as Y.Text;
      yText.insert(yText.length, '[A-offline]');
    }, a.origin);
    b.doc.transact(() => {
      const yText = b.objects.get('note-1')!.get('text') as Y.Text;
      yText.insert(yText.length, '[B-offline]');
    }, b.origin);

    syncTwo(a, b);
    expect((a.objects.get('note-1')!.get('text') as Y.Text).toString()).toContain('[A-offline]');
    expect((a.objects.get('note-1')!.get('text') as Y.Text).toString()).toContain('[B-offline]');

    // A presses undo after reconnect -> only [A-offline] is reverted; [B-offline] survives
    undoA.undo();
    syncTwo(a, b);
    const finalNote = (b.objects.get('note-1')!.get('text') as Y.Text).toString();
    expect(finalNote).not.toContain('[A-offline]');
    expect(finalNote).toContain('[B-offline]');
    expect(computeDocHash(a.doc)).toBe(computeDocHash(b.doc));

    undoA.destroy();
    undoB.destroy();
  });

  it('7. Scale test: 5 docs, 200 objects each (1000 total) with random offline edits -> converge with matching hashes', () => {
    const peers = Array.from({ length: 5 }, (_, idx) => makePeer(`peer-${idx}`));
    const start = performance.now();

    // Seed 200 objects per peer while offline (1000 total objects)
    for (let p = 0; p < peers.length; p++) {
      const peer = peers[p];
      for (let i = 0; i < 200; i++) {
        const id = `p${p}-${i}`;
        const types = ['note', 'rect', 'ellipse', 'arrow', 'stroke'] as const;
        createShapeInPeer(peer, id, types[i % types.length], i * 15, p * 120, {
          text: i % 5 === 0 ? `Peer ${p} item ${i}` : undefined,
        });
      }
    }

    // Partial sync, then random concurrent offline edits, then final sync
    syncTwo(peers[0], peers[1]);
    syncTwo(peers[2], peers[3]);

    for (let p = 0; p < peers.length; p++) {
      const peer = peers[p];
      const keys = Array.from(peer.objects.keys());
      peer.doc.transact(() => {
        for (let k = 0; k < Math.min(40, keys.length); k++) {
          const map = peer.objects.get(keys[(k * 7 + p) % keys.length]);
          if (!map) continue;
          map.set('x', (k + p) * 25);
          if (map.get('type') === 'note') {
            const yText = map.get('text') as Y.Text | undefined;
            yText?.insert(0, `[${p}]`);
          }
        }
      }, peer.origin);
    }

    syncAll(peers);
    const elapsedMs = Math.round((performance.now() - start) * 100) / 100;

    const baseHash = computeDocHashFull(peers[0].doc);
    const baseJson = peers[0].objects.toJSON();
    expect(peers[0].objects.size).toBe(1000);

    for (let p = 1; p < peers.length; p++) {
      expect(peers[p].objects.size).toBe(1000);
      expect(computeDocHashFull(peers[p].doc)).toBe(baseHash);
      expect(peers[p].objects.toJSON()).toEqual(baseJson);
    }

    console.info(`[scale-test] 5 peers x 200 objects (1000 total) converged in ${elapsedMs}ms (hash=${baseHash.slice(0, 8)})`);
  });
});
