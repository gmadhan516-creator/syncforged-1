import type { Container } from 'pixi.js';
import type { CanvasObjectSnapshot } from '../../doc/schema.ts';

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type EndpointResolver = (objectId: string) => Bounds | undefined;

export interface ShapeView {
  container: Container;
  update(snap: CanvasObjectSnapshot, resolveEndpoint?: EndpointResolver): void;
  setEditing?(editing: boolean): void;
  destroy(): void;
}

export function parseHexColor(hex: string, fallback = 0x2563eb): number {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return fallback;
  }
  return Number.parseInt(clean, 16);
}

export function getContrastInk(hex: string): number {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return 0x171717;
  }
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.48 ? 0x171717 : 0xfafafa;
}
