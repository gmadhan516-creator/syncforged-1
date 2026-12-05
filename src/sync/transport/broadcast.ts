import type { AdhocProvider } from '../adhocProvider.ts';
import type { Transport } from './types.ts';

type BcPacket =
  | { kind: 'hello'; from: string; label: string }
  | { kind: 'bye'; from: string }
  | { kind: 'data'; from: string; to: string; payload: number[] };

export interface BroadcastSession {
  localId: string;
  close(): void;
}

export function startBroadcastAdhoc(
  provider: AdhocProvider,
  room: string,
  localLabel = 'Local Tab'
): BroadcastSession {
  if (typeof BroadcastChannel === 'undefined') {
    throw new Error('BroadcastChannel is not supported in this browser.');
  }

  const localId = `bc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const channel = new BroadcastChannel(`syncforge-adhoc-${room}`);

  interface VirtualPeer {
    transport: Transport;
    emitMessage: (data: Uint8Array) => void;
    emitClose: () => void;
  }

  const peers = new Map<string, VirtualPeer>();
  let closed = false;

  function ensurePeer(remoteId: string, remoteLabel: string): VirtualPeer {
    const existing = peers.get(remoteId);
    if (existing) return existing;

    const msgListeners = new Set<(data: Uint8Array) => void>();
    const openListeners = new Set<() => void>();
    const closeListeners = new Set<() => void>();
    const errListeners = new Set<(msg: string) => void>();
    let open = true;

    const transport: Transport = {
      id: remoteId,
      label: `${remoteLabel} (Tab)`,
      isOpen: () => open && !closed,
      send(data: Uint8Array) {
        if (!open || closed) return;
        channel.postMessage({
          kind: 'data',
          from: localId,
          to: remoteId,
          payload: Array.from(data),
        } satisfies BcPacket);
      },
      onMessage(cb) {
        msgListeners.add(cb);
        return () => msgListeners.delete(cb);
      },
      onOpen(cb) {
        openListeners.add(cb);
        if (open) cb();
        return () => openListeners.delete(cb);
      },
      onClose(cb) {
        closeListeners.add(cb);
        return () => closeListeners.delete(cb);
      },
      onError(cb) {
        errListeners.add(cb);
        return () => errListeners.delete(cb);
      },
      close() {
        if (!open) return;
        open = false;
        peers.delete(remoteId);
        for (const cb of closeListeners) cb();
      },
    };

    const vp: VirtualPeer = {
      transport,
      emitMessage(data: Uint8Array) {
        for (const cb of msgListeners) cb(data);
      },
      emitClose() {
        transport.close();
      },
    };

    peers.set(remoteId, vp);
    provider.addTransport(transport);
    return vp;
  }

  function onChannelMessage(ev: MessageEvent<BcPacket>): void {
    if (closed) return;
    const pkt = ev.data;
    if (!pkt || typeof pkt !== 'object' || pkt.from === localId) return;

    if (pkt.kind === 'hello') {
      const isNew = !peers.has(pkt.from);
      ensurePeer(pkt.from, pkt.label || 'Same-device');
      if (isNew) {
        channel.postMessage({
          kind: 'hello',
          from: localId,
          label: localLabel,
        } satisfies BcPacket);
      }
      return;
    }

    if (pkt.kind === 'bye') {
      const peer = peers.get(pkt.from);
      if (peer) {
        peer.emitClose();
        provider.removeTransport(pkt.from);
      }
      return;
    }

    if (pkt.kind === 'data' && pkt.to === localId) {
      const peer = peers.get(pkt.from) ?? ensurePeer(pkt.from, 'Same-device');
      peer.emitMessage(new Uint8Array(pkt.payload));
    }
  }

  function onBeforeUnload(): void {
    close();
  }

  channel.addEventListener('message', onChannelMessage);
  window.addEventListener('beforeunload', onBeforeUnload);

  provider.setMode('local-tabs');
  channel.postMessage({
    kind: 'hello',
    from: localId,
    label: localLabel,
  } satisfies BcPacket);

  function close(): void {
    if (closed) return;
    closed = true;
    try {
      channel.postMessage({ kind: 'bye', from: localId } satisfies BcPacket);
    } catch {
      // Ignore if channel already closed
    }
    channel.removeEventListener('message', onChannelMessage);
    window.removeEventListener('beforeunload', onBeforeUnload);
    for (const [id, peer] of Array.from(peers.entries())) {
      peer.emitClose();
      provider.removeTransport(id);
    }
    peers.clear();
    channel.close();
  }

  return { localId, close };
}
