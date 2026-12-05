import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import type { SyncMode, Transport } from './transport/types.ts';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MESSAGE_QUERY_AWARENESS = 3;

export interface AdhocPeerInfo {
  id: string;
  label: string;
  connected: boolean;
}

export interface AdhocState {
  mode: SyncMode;
  peers: AdhocPeerInfo[];
  connectedCount: number;
  lastError: string | null;
}

interface AttachedTransport {
  transport: Transport;
  originToken: { readonly transportId: string };
  controlledAwarenessIds: Set<number>;
  synced: boolean;
  repliedStep1: boolean;
  unsubs: Array<() => void>;
}

export interface AdhocProvider {
  getState(): AdhocState;
  setMode(mode: SyncMode): void;
  addTransport(transport: Transport): void;
  removeTransport(id: string): void;
  clearTransports(): void;
  clearError(): void;
  onStateChange(listener: (state: AdhocState) => void): () => void;
  destroy(): void;
}

export function createAdhocProvider(
  doc: Y.Doc,
  awareness: awarenessProtocol.Awareness
): AdhocProvider {
  const attached = new Map<string, AttachedTransport>();
  const stateListeners = new Set<(state: AdhocState) => void>();

  let currentMode: SyncMode = 'offline';
  let lastError: string | null = null;

  function getState(): AdhocState {
    const peers: AdhocPeerInfo[] = [];
    let connectedCount = 0;
    for (const entry of attached.values()) {
      const open = entry.transport.isOpen();
      if (open) connectedCount++;
      peers.push({
        id: entry.transport.id,
        label: entry.transport.label,
        connected: open,
      });
    }
    return {
      mode: currentMode,
      peers,
      connectedCount,
      lastError,
    };
  }

  function emitState(): void {
    const snapshot = getState();
    for (const listener of stateListeners) {
      listener(snapshot);
    }
  }

  function sendSyncStep1(entry: AttachedTransport): void {
    if (!entry.transport.isOpen()) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, doc);
    entry.transport.send(encoding.toUint8Array(encoder));
  }

  function sendFullAwareness(entry: AttachedTransport): void {
    if (!entry.transport.isOpen()) return;
    const states = Array.from(awareness.getStates().keys());
    if (states.length === 0) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(awareness, states)
    );
    entry.transport.send(encoding.toUint8Array(encoder));
  }

  function sendQueryAwareness(entry: AttachedTransport): void {
    if (!entry.transport.isOpen()) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_QUERY_AWARENESS);
    entry.transport.send(encoding.toUint8Array(encoder));
  }

  function handleMessage(entry: AttachedTransport, raw: Uint8Array): void {
    if (raw.byteLength === 0) return;
    const decoder = decoding.createDecoder(raw);
    const messageType = decoding.readVarUint(decoder);

    if (messageType === MESSAGE_SYNC) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      const syncMsgType = syncProtocol.readSyncMessage(
        decoder,
        encoder,
        doc,
        entry.originToken
      );
      if (encoding.length(encoder) > 1) {
        entry.transport.send(encoding.toUint8Array(encoder));
      }
      if (
        syncMsgType === syncProtocol.messageYjsSyncStep1 &&
        !entry.synced &&
        !entry.repliedStep1
      ) {
        entry.repliedStep1 = true;
        sendSyncStep1(entry);
        sendFullAwareness(entry);
      } else if (syncMsgType === syncProtocol.messageYjsSyncStep2 && !entry.synced) {
        entry.synced = true;
        emitState();
      }
      return;
    }

    if (messageType === MESSAGE_AWARENESS) {
      const update = decoding.readVarUint8Array(decoder);
      // Track clientIDs sent over this transport so we can clean them up on close
      const beforeClients = new Set(awareness.getStates().keys());
      awarenessProtocol.applyAwarenessUpdate(awareness, update, entry.originToken);
      for (const clientId of awareness.getStates().keys()) {
        if (clientId !== doc.clientID && !beforeClients.has(clientId)) {
          entry.controlledAwarenessIds.add(clientId);
        }
      }
      return;
    }

    if (messageType === MESSAGE_QUERY_AWARENESS) {
      sendFullAwareness(entry);
    }
  }

  function onDocUpdate(update: Uint8Array, origin: unknown): void {
    if (attached.size === 0) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    const payload = encoding.toUint8Array(encoder);

    for (const entry of attached.values()) {
      // Never echo an update back to the transport that delivered it
      if (origin === entry.originToken) continue;
      if (entry.transport.isOpen()) {
        entry.transport.send(payload);
      }
    }
  }

  function onAwarenessUpdate(
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown
  ): void {
    if (attached.size === 0) return;
    const changed = added.concat(updated, removed);
    if (changed.length === 0) return;

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(awareness, changed)
    );
    const payload = encoding.toUint8Array(encoder);

    for (const entry of attached.values()) {
      if (origin === entry.originToken) continue;
      if (entry.transport.isOpen()) {
        entry.transport.send(payload);
      }
    }
  }

  doc.on('update', onDocUpdate);
  awareness.on('update', onAwarenessUpdate);

  function removeTransport(id: string): void {
    const entry = attached.get(id);
    if (!entry) return;
    attached.delete(id);
    for (const unsub of entry.unsubs) unsub();
    if (entry.controlledAwarenessIds.size > 0) {
      awarenessProtocol.removeAwarenessStates(
        awareness,
        Array.from(entry.controlledAwarenessIds),
        entry.originToken
      );
      entry.controlledAwarenessIds.clear();
    }
    entry.transport.close();
    emitState();
  }

  function addTransport(transport: Transport): void {
    if (attached.has(transport.id)) {
      removeTransport(transport.id);
    }

    const entry: AttachedTransport = {
      transport,
      originToken: { transportId: transport.id },
      controlledAwarenessIds: new Set<number>(),
      synced: false,
      repliedStep1: false,
      unsubs: [],
    };

    const onOpen = (): void => {
      lastError = null;
      sendSyncStep1(entry);
      sendFullAwareness(entry);
      sendQueryAwareness(entry);
      emitState();
    };

    const onClose = (): void => {
      entry.synced = false;
      entry.repliedStep1 = false;
      if (entry.controlledAwarenessIds.size > 0) {
        awarenessProtocol.removeAwarenessStates(
          awareness,
          Array.from(entry.controlledAwarenessIds),
          entry.originToken
        );
        entry.controlledAwarenessIds.clear();
      }
      emitState();
    };

    const onMsg = (data: Uint8Array): void => {
      handleMessage(entry, data);
    };

    const onErr = (msg: string): void => {
      lastError = msg;
      emitState();
    };

    entry.unsubs.push(
      transport.onOpen(onOpen),
      transport.onClose(onClose),
      transport.onMessage(onMsg),
      transport.onError(onErr)
    );

    attached.set(transport.id, entry);
    if (transport.isOpen()) {
      onOpen();
    } else {
      emitState();
    }
  }

  function clearTransports(): void {
    for (const id of Array.from(attached.keys())) {
      removeTransport(id);
    }
    lastError = null;
    emitState();
  }

  return {
    getState,
    setMode(mode: SyncMode) {
      currentMode = mode;
      emitState();
    },
    addTransport,
    removeTransport,
    clearTransports,
    clearError() {
      lastError = null;
      emitState();
    },
    onStateChange(listener) {
      stateListeners.add(listener);
      listener(getState());
      return () => stateListeners.delete(listener);
    },
    destroy() {
      doc.off('update', onDocUpdate);
      awareness.off('update', onAwarenessUpdate);
      clearTransports();
    },
  };
}
