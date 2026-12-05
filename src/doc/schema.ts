import * as Y from 'yjs';

export type ShapeType =
  | 'note'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'stroke'
  | 'frame'
  | 'text'
  | 'group'
  | 'line';

export type TextAlign = 'left' | 'center' | 'right';

export type YObjectMap = Y.Map<unknown>;

export interface LocalOrigin {
  readonly user: string;
}

export interface CanvasObjectSnapshot {
  id: string;
  type: ShapeType;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  color: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  radius: number;
  opacity: number;
  locked: boolean;
  visible: boolean;
  parentId: string | null;
  fontSize: number;
  fontWeight: string;
  textAlign: TextAlign;
  clipContent: boolean;
  hasExplicitFill: boolean;
  hasExplicitStroke: boolean;
  text?: string;
  fromId?: string;
  toId?: string;
  x2?: number;
  y2?: number;
  points?: number[];
  createdBy: string;
}

export const doc = new Y.Doc();

export const objects: Y.Map<YObjectMap> = doc.getMap('objects');
export const order: Y.Array<string> = doc.getArray('order');
export const meta: Y.Map<unknown> = doc.getMap('meta');

function generateClientTag(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `user-${doc.clientID}-${Math.random().toString(36).slice(2, 10)}`;
}

export const localOrigin: LocalOrigin = {
  user: generateClientTag(),
};

export function readNumber(map: YObjectMap, key: string, fallback = 0): number {
  const val = map.get(key);
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

export function readBoolean(map: YObjectMap, key: string, fallback: boolean): boolean {
  const val = map.get(key);
  return typeof val === 'boolean' ? val : fallback;
}

export function readString(map: YObjectMap, key: string, fallback = ''): string {
  const val = map.get(key);
  return typeof val === 'string' ? val : fallback;
}

export function readOptionalString(map: YObjectMap, key: string): string | undefined {
  const val = map.get(key);
  return typeof val === 'string' && val.length > 0 ? val : undefined;
}

export function readOptionalNumber(map: YObjectMap, key: string): number | undefined {
  const val = map.get(key);
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

export function getNoteYText(map: YObjectMap): Y.Text | undefined {
  const val = map.get('text');
  return val instanceof Y.Text ? val : undefined;
}

export function getStrokeYPoints(map: YObjectMap): Y.Array<number> | undefined {
  const val = map.get('points');
  return val instanceof Y.Array ? (val as Y.Array<number>) : undefined;
}

export function defaultLayerName(type: ShapeType): string {
  switch (type) {
    case 'frame':
      return 'Frame';
    case 'note':
      return 'Sticky Note';
    case 'rect':
      return 'Rectangle';
    case 'ellipse':
      return 'Ellipse';
    case 'arrow':
      return 'Arrow';
    case 'line':
      return 'Line';
    case 'stroke':
      return 'Stroke';
    case 'text':
      return 'Text';
    case 'group':
      return 'Group';
  }
}

function defaultStrokeWidth(type: ShapeType): number {
  if (type === 'note' || type === 'text' || type === 'group') return 0;
  if (type === 'frame') return 1.5;
  if (type === 'stroke') return 3.5;
  if (type === 'arrow' || type === 'line') return 3;
  return 2.5;
}

function defaultRadius(type: ShapeType): number {
  if (type === 'note') return 10;
  if (type === 'rect') return 8;
  if (type === 'frame') return 8;
  return 0;
}

function parseShapeType(raw: string): ShapeType {
  switch (raw) {
    case 'note':
    case 'rect':
    case 'ellipse':
    case 'arrow':
    case 'stroke':
    case 'frame':
    case 'text':
    case 'group':
    case 'line':
      return raw;
    default:
      return 'rect';
  }
}

export function readObjectSnapshot(map: YObjectMap): CanvasObjectSnapshot {
  const type = parseShapeType(readString(map, 'type', 'rect'));
  const color = readString(map, 'color', '#FFD34A');
  const hasExplicitFill = typeof map.get('fill') === 'string';
  const hasExplicitStroke = typeof map.get('stroke') === 'string';

  const defaultFill =
    type === 'frame'
      ? '#1A1F2B'
      : type === 'group' || type === 'arrow' || type === 'line' || type === 'stroke'
        ? 'none'
        : color;

  const defaultStroke =
    type === 'frame'
      ? '#4E5A75'
      : type === 'note' || type === 'text' || type === 'group'
        ? 'none'
        : color;

  const fill = hasExplicitFill ? readString(map, 'fill', defaultFill) : defaultFill;
  const stroke = hasExplicitStroke ? readString(map, 'stroke', defaultStroke) : defaultStroke;

  const rawAlign = readString(map, 'textAlign', 'left');
  const textAlign: TextAlign =
    rawAlign === 'center' || rawAlign === 'right' ? rawAlign : 'left';

  const rawParent = map.get('parentId');
  const parentId = typeof rawParent === 'string' && rawParent.length > 0 ? rawParent : null;

  const yText = getNoteYText(map);
  const yPoints = getStrokeYPoints(map);

  return {
    id: readString(map, 'id'),
    type,
    name: readString(map, 'name', defaultLayerName(type)),
    x: readNumber(map, 'x'),
    y: readNumber(map, 'y'),
    w: readNumber(map, 'w', 100),
    h: readNumber(map, 'h', 100),
    rotation: readNumber(map, 'rotation', 0),
    color,
    fill,
    stroke,
    strokeWidth: readNumber(map, 'strokeWidth', defaultStrokeWidth(type)),
    radius: Math.max(0, readNumber(map, 'radius', defaultRadius(type))),
    opacity: Math.min(1, Math.max(0, readNumber(map, 'opacity', 1))),
    locked: readBoolean(map, 'locked', false),
    visible: readBoolean(map, 'visible', true),
    parentId,
    fontSize: Math.max(8, readNumber(map, 'fontSize', type === 'text' ? 20 : 15)),
    fontWeight: readString(map, 'fontWeight', '500'),
    textAlign,
    clipContent: readBoolean(map, 'clipContent', true),
    hasExplicitFill,
    hasExplicitStroke,
    text: yText ? yText.toString() : undefined,
    fromId: readOptionalString(map, 'fromId'),
    toId: readOptionalString(map, 'toId'),
    x2: readOptionalNumber(map, 'x2'),
    y2: readOptionalNumber(map, 'y2'),
    points: yPoints ? yPoints.toArray() : undefined,
    createdBy: readString(map, 'createdBy', localOrigin.user),
  };
}
