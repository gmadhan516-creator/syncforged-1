import QRCode from 'qrcode';
import type { AdhocProvider } from '../adhocProvider.ts';
import type { Transport } from './types.ts';

const CHUNK_HEADER_BYTES = 8; // [msgId:u32BE, seq:u16BE, total:u16BE]
const MAX_CHUNK_PAYLOAD = 16_000;
const ICE_GATHER_TIMEOUT_MS = 4000;

interface CompactSignalToken {
  v: 1;
  t: 'o' | 'a';
  sdp: string;
  n?: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function encodeSignalToken(
  type: 'o' | 'a',
  sdp: string,
  name?: string
): string {
  const payload: CompactSignalToken = { v: 1, t: type, sdp };
  if (name) payload.n = name.slice(0, 32);
  const json = JSON.stringify(payload);
  return 'SF1:' + bytesToBase64Url(new TextEncoder().encode(json));
}

export function decodeSignalToken(raw: string): CompactSignalToken {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Paste a signaling token first.');
  }
  const body = trimmed.startsWith('SF1:') ? trimmed.slice(4) : trimmed;
  let parsed: unknown;
  try {
    const bytes = base64UrlToBytes(body);
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('Invalid signaling token format. Copy the full SF1:... code.');
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed as CompactSignalToken).v !== 1 ||
    ((parsed as CompactSignalToken).t !== 'o' && (parsed as CompactSignalToken).t !== 'a') ||
    typeof (parsed as CompactSignalToken).sdp !== 'string'
  ) {
    throw new Error('Unrecognized SyncForge P2P token.');
  }
  return parsed as CompactSignalToken;
}

async function waitForIceGatheringComplete(
  pc: RTCPeerConnection,
  timeoutMs = ICE_GATHER_TIMEOUT_MS
): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

function createRtcDataChannelTransport(
  pc: RTCPeerConnection,
  initialChannel: RTCDataChannel | null,
  initialLabel: string
): { transport: Transport; attachChannel: (dc: RTCDataChannel) => void; setLabel: (next: string) => void } {
  const id = `rtc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const msgListeners = new Set<(data: Uint8Array) => void>();
  const openListeners = new Set<() => void>();
  const closeListeners = new Set<() => void>();
  const errorListeners = new Set<(msg: string) => void>();

  let currentLabel = initialLabel;
  let channel: RTCDataChannel | null = null;
  let closed = false;
  let nextMsgId = 1;
  const rxBuffers = new Map<number, { total: number; parts: (Uint8Array | undefined)[]; count: number }>();

  const emitClose = () => {
    if (closed) return;
    closed = true;
    rxBuffers.clear();
    for (const cb of closeListeners) cb();
  };

  const emitError = (msg: string) => {
    for (const cb of errorListeners) cb(msg);
  };

  const handleIncomingBuffer = (raw: ArrayBuffer) => {
    const bytes = new Uint8Array(raw);
    if (bytes.byteLength < CHUNK_HEADER_BYTES) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const msgId = view.getUint32(0, false);
    const seq = view.getUint16(4, false);
    const total = view.getUint16(6, false);
    const chunk = bytes.subarray(CHUNK_HEADER_BYTES);

    if (total === 1 && seq === 0) {
      for (const cb of msgListeners) cb(chunk);
      return;
    }
    if (total === 0 || seq >= total) return;

    let entry = rxBuffers.get(msgId);
    if (!entry) {
      entry = { total, parts: new Array(total), count: 0 };
      rxBuffers.set(msgId, entry);
      if (rxBuffers.size > 64) {
        const oldestKey = rxBuffers.keys().next().value;
        if (oldestKey !== undefined) rxBuffers.delete(oldestKey);
      }
    }
    if (!entry.parts[seq]) {
      entry.parts[seq] = chunk;
      entry.count++;
    }
    if (entry.count === entry.total) {
      rxBuffers.delete(msgId);
      let fullLen = 0;
      for (const p of entry.parts) fullLen += p ? p.byteLength : 0;
      const assembled = new Uint8Array(fullLen);
      let offset = 0;
      for (const p of entry.parts) {
        if (!p) continue;
        assembled.set(p, offset);
        offset += p.byteLength;
      }
      for (const cb of msgListeners) cb(assembled);
    }
  };

  const attachChannel = (dc: RTCDataChannel) => {
    channel = dc;
    dc.binaryType = 'arraybuffer';

    dc.onopen = () => {
      if (closed) return;
      for (const cb of openListeners) cb();
    };
    dc.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        handleIncomingBuffer(ev.data);
      } else if (ev.data instanceof Blob) {
        void ev.data.arrayBuffer().then(handleIncomingBuffer);
      }
    };
    dc.onerror = () => {
      if (closed || dc.readyState === 'closing' || dc.readyState === 'closed') return;
      emitError('WebRTC DataChannel error. Check same Wi-Fi/hotspot or retry pairing.');
    };
    dc.onclose = () => {
      emitClose();
    };
  };

  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed') {
      emitError('WebRTC direct connection failed (zero-STUN LAN/local ICE could not reach peer).');
      emitClose();
    } else if (pc.connectionState === 'closed') {
      emitClose();
    }
  });

  if (initialChannel) {
    attachChannel(initialChannel);
  }

  const transport: Transport = {
    id,
    get label() {
      return currentLabel;
    },
    isOpen: () => !closed && Boolean(channel) && channel!.readyState === 'open',
    send: (data: Uint8Array) => {
      if (closed || !channel || channel.readyState !== 'open') return;
      const msgId = nextMsgId++ >>> 0;
      const total = Math.max(1, Math.ceil(data.byteLength / MAX_CHUNK_PAYLOAD));
      for (let seq = 0; seq < total; seq++) {
        const start = seq * MAX_CHUNK_PAYLOAD;
        const end = Math.min(data.byteLength, start + MAX_CHUNK_PAYLOAD);
        const slice = data.subarray(start, end);
        const frame = new Uint8Array(CHUNK_HEADER_BYTES + slice.byteLength);
        const view = new DataView(frame.buffer);
        view.setUint32(0, msgId, false);
        view.setUint16(4, seq, false);
        view.setUint16(6, total, false);
        frame.set(slice, CHUNK_HEADER_BYTES);
        try {
          channel.send(frame);
        } catch {
          emitError('Failed to send data over WebRTC DataChannel.');
          break;
        }
      }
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
      try {
        channel?.close();
      } catch {
        // Ignore close errors
      }
      setTimeout(() => {
        try {
          pc.close();
        } catch {
          // Ignore close errors
        }
      }, 40);
      emitClose();
    },
  };

  return {
    transport,
    attachChannel,
    setLabel: (next: string) => {
      currentLabel = next;
    },
  };
}

export interface WebRTCP2PHandle {
  destroy(): void;
}

export function mountWebRTCP2PPanel(
  container: HTMLElement,
  adhoc: AdhocProvider,
  getUserName: () => string,
  onBeforeConnect?: () => void
): WebRTCP2PHandle {
  container.innerHTML = `
    <p class="sf-adhoc-hint">
      Zero-server direct P2P over WebRTC DataChannel (<code>iceServers: []</code>). Works on the same Wi-Fi/hotspot or same browser via Offer/Answer QR or copy-paste.
    </p>
    <div class="sf-p2p-role-row">
      <button type="button" class="sf-btn sf-btn-primary sf-btn-sm" data-action="create-offer">Host: Create Offer</button>
      <button type="button" class="sf-btn sf-btn-ghost sf-btn-sm" data-action="show-joiner">Join: Paste Offer</button>
    </div>

    <div class="sf-p2p-stage" data-stage="idle"></div>

    <div class="sf-p2p-stage" data-stage="host" style="display:none">
      <div class="sf-room-section-label">1. Share Offer (QR or Code)</div>
      <div class="sf-host-card">
        <canvas class="sf-qr-canvas" data-role="offer-qr" width="132" height="132"></canvas>
        <div class="sf-host-meta">
          <textarea class="sf-p2p-textarea" data-role="offer-out" readonly></textarea>
          <div class="sf-adhoc-btn-row">
            <button type="button" class="sf-btn sf-btn-ghost sf-btn-sm" data-action="copy-offer">Copy Offer</button>
            <button type="button" class="sf-btn sf-btn-ghost sf-btn-sm" data-action="cancel-offer">Cancel</button>
          </div>
        </div>
      </div>
      <div class="sf-room-section-label">2. Paste Peer's Answer Code</div>
      <textarea class="sf-p2p-textarea" data-role="answer-in" placeholder="Paste SF1:... answer code from peer"></textarea>
      <div class="sf-adhoc-btn-row">
        <button type="button" class="sf-btn sf-btn-primary sf-btn-sm" data-action="accept-answer">Connect Peer</button>
      </div>
    </div>

    <div class="sf-p2p-stage" data-stage="join" style="display:none">
      <div class="sf-room-section-label">1. Paste Host's Offer Code</div>
      <textarea class="sf-p2p-textarea" data-role="offer-in" placeholder="Paste SF1:... offer code from host"></textarea>
      <div class="sf-adhoc-btn-row">
        <button type="button" class="sf-btn sf-btn-primary sf-btn-sm" data-action="generate-answer">Generate Answer</button>
        <button type="button" class="sf-btn sf-btn-ghost sf-btn-sm" data-action="cancel-join">Reset</button>
      </div>
      <div class="sf-p2p-answer-box" data-role="answer-box" style="display:none">
        <div class="sf-room-section-label">2. Send Answer Back to Host</div>
        <div class="sf-host-card">
          <canvas class="sf-qr-canvas" data-role="answer-qr" width="132" height="132"></canvas>
          <div class="sf-host-meta">
            <textarea class="sf-p2p-textarea" data-role="answer-out" readonly></textarea>
            <button type="button" class="sf-btn sf-btn-ghost sf-btn-sm" data-action="copy-answer">Copy Answer</button>
          </div>
        </div>
      </div>
    </div>

    <div class="sf-p2p-status" data-role="p2p-status"></div>
  `;

  const hostStage = container.querySelector('[data-stage="host"]') as HTMLElement;
  const joinStage = container.querySelector('[data-stage="join"]') as HTMLElement;
  const createOfferBtn = container.querySelector('[data-action="create-offer"]') as HTMLButtonElement;
  const showJoinerBtn = container.querySelector('[data-action="show-joiner"]') as HTMLButtonElement;
  const offerQr = container.querySelector('[data-role="offer-qr"]') as HTMLCanvasElement;
  const offerOut = container.querySelector('[data-role="offer-out"]') as HTMLTextAreaElement;
  const copyOfferBtn = container.querySelector('[data-action="copy-offer"]') as HTMLButtonElement;
  const cancelOfferBtn = container.querySelector('[data-action="cancel-offer"]') as HTMLButtonElement;
  const answerIn = container.querySelector('[data-role="answer-in"]') as HTMLTextAreaElement;
  const acceptAnswerBtn = container.querySelector('[data-action="accept-answer"]') as HTMLButtonElement;

  const offerIn = container.querySelector('[data-role="offer-in"]') as HTMLTextAreaElement;
  const generateAnswerBtn = container.querySelector('[data-action="generate-answer"]') as HTMLButtonElement;
  const cancelJoinBtn = container.querySelector('[data-action="cancel-join"]') as HTMLButtonElement;
  const answerBox = container.querySelector('[data-role="answer-box"]') as HTMLElement;
  const answerQr = container.querySelector('[data-role="answer-qr"]') as HTMLCanvasElement;
  const answerOut = container.querySelector('[data-role="answer-out"]') as HTMLTextAreaElement;
  const copyAnswerBtn = container.querySelector('[data-action="copy-answer"]') as HTMLButtonElement;
  const statusEl = container.querySelector('[data-role="p2p-status"]') as HTMLElement;

  let pendingHostPc: RTCPeerConnection | null = null;
  let pendingHostAttach: { transport: Transport; setLabel: (next: string) => void } | null = null;
  let pendingJoinPc: RTCPeerConnection | null = null;

  function setStatus(text: string, isError = false): void {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-error', isError);
  }

  function closePendingHost(): void {
    if (pendingHostAttach) {
      adhoc.removeTransport(pendingHostAttach.transport.id);
      pendingHostAttach = null;
    }
    if (pendingHostPc) {
      try {
        pendingHostPc.close();
      } catch {
        // Ignore
      }
      pendingHostPc = null;
    }
  }

  function closePendingJoin(): void {
    if (pendingJoinPc) {
      try {
        pendingJoinPc.close();
      } catch {
        // Ignore
      }
      pendingJoinPc = null;
    }
  }

  async function renderQr(canvas: HTMLCanvasElement, token: string): Promise<void> {
    if (token.length > 2600) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#141720';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#9aa4b2';
        ctx.font = '11px sans-serif';
        ctx.fillText('Token too large for QR', 8, 60);
        ctx.fillText('Use Copy button', 18, 78);
      }
      return;
    }
    await QRCode.toCanvas(canvas, token, {
      width: 132,
      margin: 1,
      errorCorrectionLevel: 'L',
      color: { dark: '#0d0f14', light: '#f8fafc' },
    }).catch(() => undefined);
  }

  createOfferBtn.addEventListener('click', async () => {
    if (typeof RTCPeerConnection === 'undefined') {
      setStatus('WebRTC is not supported in this browser.', true);
      return;
    }
    closePendingHost();
    hostStage.style.display = 'block';
    joinStage.style.display = 'none';
    offerOut.value = 'Gathering local ICE candidates…';
    answerIn.value = '';
    setStatus('Gathering local network candidates (zero STUN/TURN)…');
    createOfferBtn.disabled = true;

    try {
      const pc = new RTCPeerConnection({ iceServers: [] });
      pendingHostPc = pc;
      const dc = pc.createDataChannel('syncforge-adhoc', { ordered: true });
      const { transport, setLabel } = createRtcDataChannelTransport(pc, dc, 'P2P Peer');
      pendingHostAttach = { transport, setLabel };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIceGatheringComplete(pc);

      const sdp = pc.localDescription?.sdp ?? '';
      const token = encodeSignalToken('o', sdp, getUserName());
      offerOut.value = token;
      await renderQr(offerQr, token);

      const hasCandidate = sdp.includes('a=candidate:');
      setStatus(
        hasCandidate
          ? 'Offer ready. Share with peer, then paste their Answer below.'
          : 'Offer ready (warning: no local ICE candidate found — mDNS/firewall may block direct pairing).',
        !hasCandidate
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to create WebRTC Offer.', true);
      closePendingHost();
    } finally {
      createOfferBtn.disabled = false;
    }
  });

  showJoinerBtn.addEventListener('click', () => {
    hostStage.style.display = 'none';
    joinStage.style.display = 'block';
    answerBox.style.display = 'none';
    setStatus('Paste the Host Offer code and generate an Answer.');
  });

  cancelOfferBtn.addEventListener('click', () => {
    closePendingHost();
    hostStage.style.display = 'none';
    setStatus('');
  });

  acceptAnswerBtn.addEventListener('click', async () => {
    if (!pendingHostPc || !pendingHostAttach) {
      setStatus('Create an Offer first.', true);
      return;
    }
    try {
      const decoded = decodeSignalToken(answerIn.value);
      if (decoded.t !== 'a') {
        throw new Error('Expected an Answer token from peer, got an Offer token.');
      }
      const pc = pendingHostPc;
      const { transport, setLabel } = pendingHostAttach;
      pendingHostPc = null;
      pendingHostAttach = null;

      const peerName = decoded.n ? `P2P · ${decoded.n}` : 'P2P Peer';
      setLabel(peerName);

      onBeforeConnect?.();
      adhoc.clearError();
      adhoc.setMode('adhoc-p2p');
      adhoc.addTransport(transport);

      setStatus('Connecting DataChannel…');
      await pc.setRemoteDescription({ type: 'answer', sdp: decoded.sdp });

      const unsubOpen = transport.onOpen(() => {
        unsubOpen();
        setStatus(`Connected to ${peerName} via direct WebRTC DataChannel.`);
        hostStage.style.display = 'none';
      });
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to accept Answer token.', true);
    }
  });

  generateAnswerBtn.addEventListener('click', async () => {
    if (typeof RTCPeerConnection === 'undefined') {
      setStatus('WebRTC is not supported in this browser.', true);
      return;
    }
    closePendingJoin();
    generateAnswerBtn.disabled = true;
    try {
      const decoded = decodeSignalToken(offerIn.value);
      if (decoded.t !== 'o') {
        throw new Error('Expected an Offer token from host, got an Answer token.');
      }
      setStatus('Creating Answer & gathering local ICE candidates…');

      const pc = new RTCPeerConnection({ iceServers: [] });
      pendingJoinPc = pc;
      const peerLabel = decoded.n ? `P2P · ${decoded.n}` : 'P2P Host';
      const { transport, attachChannel } = createRtcDataChannelTransport(pc, null, peerLabel);

      pc.ondatachannel = (ev) => {
        attachChannel(ev.channel);
      };

      await pc.setRemoteDescription({ type: 'offer', sdp: decoded.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIceGatheringComplete(pc);

      const sdp = pc.localDescription?.sdp ?? '';
      const token = encodeSignalToken('a', sdp, getUserName());
      answerBox.style.display = 'block';
      answerOut.value = token;
      await renderQr(answerQr, token);

      onBeforeConnect?.();
      adhoc.clearError();
      adhoc.setMode('adhoc-p2p');
      adhoc.addTransport(transport);
      pendingJoinPc = null;

      const unsubOpen = transport.onOpen(() => {
        unsubOpen();
        setStatus(`Connected to ${peerLabel} via direct WebRTC DataChannel.`);
      });

      setStatus('Answer ready — send back to host to open the link');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to create WebRTC Answer.', true);
      closePendingJoin();
    } finally {
      generateAnswerBtn.disabled = false;
    }
  });

  cancelJoinBtn.addEventListener('click', () => {
    closePendingJoin();
    offerIn.value = '';
    answerOut.value = '';
    answerBox.style.display = 'none';
    setStatus('');
  });

  const wireCopy = (btn: HTMLButtonElement, ta: HTMLTextAreaElement, idleText: string) => {
    btn.addEventListener('click', () => {
      if (!ta.value) return;
      void navigator.clipboard?.writeText(ta.value).catch(() => undefined);
      btn.textContent = 'Copied';
      setTimeout(() => {
        btn.textContent = idleText;
      }, 1500);
    });
  };
  wireCopy(copyOfferBtn, offerOut, 'Copy Offer');
  wireCopy(copyAnswerBtn, answerOut, 'Copy Answer');

  return {
    destroy() {
      closePendingHost();
      closePendingJoin();
    },
  };
}
