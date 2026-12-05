export type SyncMode = 'cloud' | 'local-tabs' | 'host' | 'adhoc-p2p' | 'offline';

export interface Transport {
  readonly id: string;
  readonly label: string;
  isOpen(): boolean;
  send(data: Uint8Array): void;
  onMessage(cb: (data: Uint8Array) => void): () => void;
  onOpen(cb: () => void): () => void;
  onClose(cb: () => void): () => void;
  onError(cb: (message: string) => void): () => void;
  close(): void;
}
