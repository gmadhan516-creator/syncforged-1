import type { Transport } from './types.ts';

export interface WebSocketTransportOptions {
  wsUrl: string;
  room: string;
  label?: string;
  reconnect?: boolean;
}

export function createWebSocketTransport(opts: WebSocketTransportOptions): Transport {
  const base = opts.wsUrl.replace(/\/+$/, '');
  const url = `${base}/${encodeURIComponent(opts.room)}`;
  const id = `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const msgListeners = new Set<(data: Uint8Array) => void>();
  const openListeners = new Set<() => void>();
  const closeListeners = new Set<() => void>();
  const errListeners = new Set<(msg: string) => void>();

  let ws: WebSocket | null = null;
  let closedByUser = false;
  let reconnectTimer: number | null = null;
  let attempts = 0;

  function connect(): void {
    if (closedByUser) return;
    try {
      ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
    } catch (err) {
      for (const cb of errListeners) {
        cb(`Cannot connect to ${url}: ${err instanceof Error ? err.message : String(err)}`);
      }
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      attempts = 0;
      for (const cb of openListeners) cb();
    };

    ws.onmessage = (ev) => {
      const data =
        ev.data instanceof ArrayBuffer
          ? new Uint8Array(ev.data)
          : new Uint8Array(ev.data as ArrayBufferLike);
      for (const cb of msgListeners) cb(data);
    };

    ws.onerror = () => {
      for (const cb of errListeners) {
        cb(
          `Unable to reach host at ${url}. Devices must share a hotspot/Wi-Fi; guest networks may block device-to-device traffic.`
        );
      }
    };

    ws.onclose = () => {
      ws = null;
      for (const cb of closeListeners) cb();
      if (!closedByUser && opts.reconnect !== false) {
        scheduleReconnect();
      }
    };
  }

  function scheduleReconnect(): void {
    if (closedByUser || reconnectTimer !== null || opts.reconnect === false) return;
    attempts++;
    const delay = Math.min(4000, 400 * Math.pow(1.5, Math.min(attempts, 6)));
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  connect();

  return {
    id,
    label: opts.label ?? `LAN Host (${base})`,
    isOpen: () => Boolean(ws && ws.readyState === WebSocket.OPEN),
    send(data: Uint8Array) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(new Uint8Array(data));
      }
    },
    onMessage(cb) {
      msgListeners.add(cb);
      return () => msgListeners.delete(cb);
    },
    onOpen(cb) {
      openListeners.add(cb);
      if (ws && ws.readyState === WebSocket.OPEN) cb();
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
      closedByUser = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws) {
        ws.close();
        ws = null;
      }
    },
  };
}
