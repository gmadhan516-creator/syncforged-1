import QRCode from 'qrcode';
import type { AwarenessController } from '../sync/awareness.ts';
import type { AdhocProvider, AdhocState } from '../sync/adhocProvider.ts';
import type { SyncController } from '../sync/provider.ts';
import { startBroadcastAdhoc, type BroadcastSession } from '../sync/transport/broadcast.ts';
import { createWebSocketTransport } from '../sync/transport/websocket.ts';
import type { Transport } from '../sync/transport/types.ts';
import { ICONS } from './icons.ts';

interface HostApiInfo {
  hostMode?: boolean;
  port?: number;
  ips?: string[];
  urls?: string[];
  wsUrls?: string[];
}

export interface AdhocPanelHandle {
  open(): void;
  close(): void;
  toggle(): void;
  getP2PContainer(): HTMLElement;
  destroy(): void;
}

type TabId = 'host' | 'join' | 'tabs' | 'p2p';

function normalizeHostWsUrl(raw: string): { wsUrl: string; room?: string } | null {
  let s = raw.trim();
  if (!s) return null;

  if (!s.includes('://')) {
    s = `http://${s}`;
  }

  try {
    const parsed = new URL(s);
    const room = parsed.searchParams.get('room')?.trim() || undefined;
    const wsProto = parsed.protocol === 'https:' || parsed.protocol === 'wss:' ? 'wss:' : 'ws:';
    const port = parsed.port || (wsProto === 'wss:' ? '' : '4173');
    const hostPort = port ? `${parsed.hostname}:${port}` : parsed.hostname;
    return { wsUrl: `${wsProto}//${hostPort}`, room };
  } catch {
    return null;
  }
}

export function createAdhocPanel(
  host: HTMLElement,
  roomId: string,
  sync: SyncController,
  adhoc: AdhocProvider,
  awareness: AwarenessController,
  getUserName: () => string
): AdhocPanelHandle {
  const panel = document.createElement('section');
  panel.className = 'sf-adhoc-panel';
  panel.dataset.role = 'adhoc-panel';
  panel.style.display = 'none';
  panel.innerHTML = `
    <div class="sf-adhoc-head">
      <div class="sf-adhoc-brand">
        <span class="sf-psp-badge">Ad Hoc Mode</span>
        <span class="sf-adhoc-subtitle" data-role="mode-text">Idle</span>
      </div>
      <button type="button" class="sf-proof-close" data-action="close" aria-label="Close">${ICONS.close()}</button>
    </div>

    <div class="sf-adhoc-note">
      No internet required. Devices must share a hotspot or Wi-Fi (guest networks with client isolation may block peer traffic).
    </div>

    <div class="sf-adhoc-tabs" role="tablist">
      <button type="button" class="sf-adhoc-tab is-active" data-tab="host">Host (LAN)</button>
      <button type="button" class="sf-adhoc-tab" data-tab="join">Join (LAN)</button>
      <button type="button" class="sf-adhoc-tab" data-tab="tabs">Same-Device</button>
      <button type="button" class="sf-adhoc-tab" data-tab="p2p">P2P QR</button>
    </div>

    <div class="sf-adhoc-body">
      <div class="sf-adhoc-pane" data-pane="host">
        <div data-role="host-info-box"></div>
      </div>

      <div class="sf-adhoc-pane" data-pane="join" style="display:none">
        <form class="sf-adhoc-form" data-form="join-lan">
          <label class="sf-room-section-label" for="sf-lan-url">Host IP or Invite URL</label>
          <div class="sf-room-input-row">
            <input id="sf-lan-url" class="sf-modal-input sf-room-input" type="text" placeholder="e.g. 192.168.43.10:4173" />
            <button type="submit" class="sf-btn sf-btn-primary sf-btn-sm" data-action="join-lan-btn">Connect</button>
          </div>
        </form>
        <div class="sf-adhoc-hint">Ask the host for the URL or scan their QR code on the same hotspot.</div>
      </div>

      <div class="sf-adhoc-pane" data-pane="tabs" style="display:none">
        <p class="sf-adhoc-hint">
          Sync across multiple browser tabs on this same machine via <code>BroadcastChannel</code> with zero servers or Wi-Fi.
        </p>
        <div class="sf-adhoc-btn-row">
          <button type="button" class="sf-btn sf-btn-primary sf-btn-sm" data-action="toggle-bc">Start Same-Device Sync</button>
          <button type="button" class="sf-btn sf-btn-ghost sf-btn-sm" data-action="open-bc-tab">Open 2nd Tab</button>
        </div>
      </div>

      <div class="sf-adhoc-pane" data-pane="p2p" style="display:none">
        <div data-role="p2p-slot">
          <p class="sf-adhoc-hint">WebRTC P2P manual signaling will appear here.</p>
        </div>
      </div>
    </div>

    <div class="sf-adhoc-error" data-role="error" style="display:none"></div>

    <div class="sf-adhoc-peers">
      <div class="sf-adhoc-peers-head">
        <span class="sf-room-section-label">Connected Ad Hoc Links</span>
        <button type="button" class="sf-link-btn" data-action="disconnect-all" style="display:none">Disconnect All</button>
      </div>
      <div class="sf-adhoc-peer-list" data-role="peer-list">
        <span class="sf-room-empty">No active Ad Hoc links.</span>
      </div>
    </div>
  `;

  host.appendChild(panel);

  const closeBtn = panel.querySelector<HTMLButtonElement>('[data-action="close"]')!;
  const modeTextEl = panel.querySelector<HTMLElement>('[data-role="mode-text"]')!;
  const hostInfoBox = panel.querySelector<HTMLElement>('[data-role="host-info-box"]')!;
  const joinForm = panel.querySelector<HTMLFormElement>('[data-form="join-lan"]')!;
  const joinInput = panel.querySelector<HTMLInputElement>('#sf-lan-url')!;
  const toggleBcBtn = panel.querySelector<HTMLButtonElement>('[data-action="toggle-bc"]')!;
  const openBcTabBtn = panel.querySelector<HTMLButtonElement>('[data-action="open-bc-tab"]')!;
  const p2pSlot = panel.querySelector<HTMLElement>('[data-role="p2p-slot"]')!;
  const errorEl = panel.querySelector<HTMLElement>('[data-role="error"]')!;
  const peerListEl = panel.querySelector<HTMLElement>('[data-role="peer-list"]')!;
  const disconnectAllBtn = panel.querySelector<HTMLButtonElement>('[data-action="disconnect-all"]')!;

  let activeTab: TabId = 'host';
  let bcSession: BroadcastSession | null = null;
  let lanTransport: Transport | null = null;

  function switchTab(tab: TabId): void {
    activeTab = tab;
    for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
      btn.classList.toggle('is-active', btn.dataset.tab === tab);
    }
    for (const pane of panel.querySelectorAll<HTMLElement>('[data-pane]')) {
      pane.style.display = pane.dataset.pane === tab ? 'block' : 'none';
    }
    if (tab === 'host') {
      void probeHostServer();
    }
  }

  for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
    btn.addEventListener('click', () => {
      switchTab((btn.dataset.tab as TabId) ?? 'host');
    });
  }

  function connectLanTransport(wsUrl: string, targetRoom: string, label: string): void {
    if (lanTransport) {
      adhoc.removeTransport(lanTransport.id);
      lanTransport = null;
    }
    adhoc.clearError();
    adhoc.setMode('host');
    lanTransport = createWebSocketTransport({
      wsUrl,
      room: targetRoom,
      label,
      reconnect: true,
    });
    adhoc.addTransport(lanTransport);
  }

  async function probeHostServer(autoJoinIfSameOrigin = false): Promise<void> {
    const candidates = [window.location.origin];
    const defaultHostOrigin = `${window.location.protocol}//${window.location.hostname || 'localhost'}:4173`;
    if (!candidates.includes(defaultHostOrigin)) {
      candidates.push(defaultHostOrigin);
    }

    let info: HostApiInfo | null = null;
    let foundOrigin = '';

    for (const origin of candidates) {
      try {
        const res = await fetch(`${origin}/api/info`, { cache: 'no-store' });
        if (!res.ok) continue;
        const json = (await res.json()) as HostApiInfo;
        if (json?.hostMode) {
          info = json;
          foundOrigin = origin;
          break;
        }
      } catch {
        // Probe next candidate
      }
    }

    if (!info) {
      hostInfoBox.innerHTML = `
        <p class="sf-adhoc-hint">
          No LAN Host server detected. Run <code>npm run host</code> on the host laptop to serve SyncForge on your hotspot/Wi-Fi.
        </p>
        <button type="button" class="sf-btn sf-btn-ghost sf-btn-sm" data-action="retry-host">Retry Detection</button>
      `;
      hostInfoBox.querySelector<HTMLButtonElement>('[data-action="retry-host"]')?.addEventListener('click', () => {
        void probeHostServer(false);
      });
      return;
    }

    const baseHttp = info.urls?.[0] || foundOrigin;
    const shareUrl = `${baseHttp}/?room=${encodeURIComponent(roomId)}`;
    const wsBase = info.wsUrls?.[0] || baseHttp.replace(/^http/, 'ws');

    if (autoJoinIfSameOrigin && foundOrigin === window.location.origin && !lanTransport) {
      // Opened directly from `npm run host` — isolate Cloud WS default and connect to LAN host WS
      sync.goOffline();
      const sameOriginWs = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
      connectLanTransport(sameOriginWs, roomId, `LAN Host (${window.location.host})`);
    }

    hostInfoBox.innerHTML = `
      <div class="sf-host-qr-wrap">
        <canvas class="sf-qr-canvas" data-role="host-qr"></canvas>
        <div class="sf-host-meta">
          <div class="sf-room-section-label">Share this URL on the same Wi-Fi / Hotspot</div>
          <code class="sf-room-url sf-host-url" data-role="host-url"></code>
          <div class="sf-adhoc-btn-row">
            <button type="button" class="sf-btn sf-btn-primary sf-btn-sm" data-action="copy-host-url">Copy URL</button>
            <button type="button" class="sf-btn sf-btn-accent-outline sf-btn-sm" data-action="connect-self-host">${lanTransport ? 'Reconnect Host' : 'Connect Host'}</button>
          </div>
        </div>
      </div>
    `;

    const urlEl = hostInfoBox.querySelector<HTMLElement>('[data-role="host-url"]')!;
    const qrCanvas = hostInfoBox.querySelector<HTMLCanvasElement>('[data-role="host-qr"]')!;
    const copyBtn = hostInfoBox.querySelector<HTMLButtonElement>('[data-action="copy-host-url"]')!;
    const connectSelfBtn = hostInfoBox.querySelector<HTMLButtonElement>('[data-action="connect-self-host"]')!;

    urlEl.textContent = shareUrl;
    void QRCode.toCanvas(qrCanvas, shareUrl, {
      width: 132,
      margin: 1,
      color: { dark: '#111318', light: '#F8FAFC' },
    });

    copyBtn.addEventListener('click', () => {
      void navigator.clipboard?.writeText(shareUrl).then(() => {
        copyBtn.textContent = 'Copied';
        window.setTimeout(() => {
          if (copyBtn.isConnected) copyBtn.textContent = 'Copy URL';
        }, 1500);
      });
    });

    connectSelfBtn.addEventListener('click', () => {
      const targetWs =
        foundOrigin === window.location.origin
          ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`
          : wsBase;
      connectLanTransport(targetWs, roomId, `LAN Host (${info?.ips?.[0] || 'localhost'})`);
    });
  }

  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const parsed = normalizeHostWsUrl(joinInput.value);
    if (!parsed) {
      adhoc.clearError();
      errorEl.textContent = 'Enter a valid host IP:port (e.g. 192.168.43.10:4173) or URL.';
      errorEl.style.display = 'block';
      return;
    }
    if (parsed.room && parsed.room !== roomId) {
      // Navigate to the host's room on that host or current origin
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('room', parsed.room);
      window.location.assign(nextUrl.toString());
      return;
    }
    connectLanTransport(parsed.wsUrl, roomId, `LAN Host (${parsed.wsUrl})`);
  });

  toggleBcBtn.addEventListener('click', () => {
    if (bcSession) {
      bcSession.close();
      bcSession = null;
      if (adhoc.getState().peers.length === 0) {
        adhoc.setMode('offline');
      }
      renderAdhocState(adhoc.getState());
    } else {
      bcSession = startBroadcastAdhoc(adhoc, roomId, getUserName());
      renderAdhocState(adhoc.getState());
    }
  });

  openBcTabBtn.addEventListener('click', () => {
    window.open(window.location.href, '_blank', 'noopener');
  });

  disconnectAllBtn.addEventListener('click', () => {
    if (bcSession) {
      bcSession.close();
      bcSession = null;
    }
    if (lanTransport) {
      lanTransport = null;
    }
    adhoc.clearTransports();
    adhoc.setMode('offline');
  });

  function renderAdhocState(state: AdhocState): void {
    const modeLabel =
      state.mode === 'local-tabs'
        ? 'Same-device Tabs'
        : state.mode === 'host'
          ? 'LAN Host'
          : state.mode === 'adhoc-p2p'
            ? 'WebRTC P2P'
            : 'Idle';
    modeTextEl.textContent =
      state.connectedCount > 0 ? `${modeLabel} · ${state.connectedCount} connected` : modeLabel;

    toggleBcBtn.textContent = bcSession ? 'Stop Same-Device Sync' : 'Start Same-Device Sync';
    toggleBcBtn.classList.toggle('is-active', Boolean(bcSession));

    if (state.lastError) {
      errorEl.textContent = state.lastError;
      errorEl.style.display = 'block';
    } else {
      errorEl.style.display = 'none';
    }

    const hasAny = state.peers.length > 0 || state.mode !== 'offline';
    disconnectAllBtn.style.display = hasAny ? 'inline' : 'none';

    peerListEl.innerHTML = '';
    if (state.peers.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'sf-room-empty';
      empty.textContent =
        state.mode === 'offline' ? 'No active links' : 'Waiting for nearby peers';
      peerListEl.appendChild(empty);
    } else {
      for (const peer of state.peers) {
        const row = document.createElement('div');
        row.className = 'sf-adhoc-peer-row';
        const dot = document.createElement('span');
        dot.className = `sf-peer-dot ${peer.connected ? 'is-ok' : 'is-wait'}`;
        const label = document.createElement('span');
        label.className = 'sf-peer-label';
        label.textContent = `${peer.label} — ${peer.connected ? 'Connected' : 'Connecting…'}`;
        row.appendChild(dot);
        row.appendChild(label);
        peerListEl.appendChild(row);
      }
    }

    // Show remote awareness names too when active
    const remoteUsers = awareness.getUsers().filter((u) => !u.isLocal);
    if (remoteUsers.length > 0 && state.mode !== 'offline') {
      const people = document.createElement('div');
      people.className = 'sf-adhoc-collab-names';
      people.textContent = `Collaborators: ${remoteUsers.map((u) => u.name).join(', ')}`;
      peerListEl.appendChild(people);
    }
  }

  function open(): void {
    panel.style.display = 'block';
    if (activeTab === 'host') {
      void probeHostServer(false);
    }
  }

  function close(): void {
    panel.style.display = 'none';
  }

  function toggle(): void {
    if (panel.style.display === 'none') open();
    else close();
  }

  closeBtn.addEventListener('click', close);
  const unsubAdhoc = adhoc.onStateChange(renderAdhocState);
  const unsubAw = awareness.onUsersChange(() => renderAdhocState(adhoc.getState()));

  // Auto-detect if this tab was served by `npm run host`
  void probeHostServer(true);

  return {
    open,
    close,
    toggle,
    getP2PContainer: () => p2pSlot,
    destroy() {
      unsubAdhoc();
      unsubAw();
      bcSession?.close();
      panel.remove();
    },
  };
}
