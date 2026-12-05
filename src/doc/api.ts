import * as Y from 'yjs';
import {
  doc,
  objects,
  order,
  meta,
  localOrigin,
  defaultLayerName,
  getNoteYText,
  readNumber,
  readString,
  readObjectSnapshot,
  type ShapeType,
  type TextAlign,
  type YObjectMap,
  type CanvasObjectSnapshot,
} from './schema.ts';

export { doc, objects, order, meta, localOrigin };
export type { ShapeType, TextAlign, YObjectMap, CanvasObjectSnapshot };

export interface CreateObjectInput {
  id?: string;
  type: ShapeType;
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  color: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  opacity?: number;
  locked?: boolean;
  visible?: boolean;
  parentId?: string | null;
  fontSize?: number;
  fontWeight?: string;
  textAlign?: TextAlign;
  clipContent?: boolean;
  text?: string;
  fromId?: string;
  toId?: string;
  x2?: number;
  y2?: number;
  points?: number[];
  createdBy?: string;
}

export interface UpdateObjectFields {
  name?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rotation?: number;
  color?: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  opacity?: number;
  locked?: boolean;
  visible?: boolean;
  parentId?: string | null;
  fontSize?: number;
  fontWeight?: string;
  textAlign?: TextAlign;
  clipContent?: boolean;
  fromId?: string | undefined;
  toId?: string | undefined;
  x2?: number;
  y2?: number;
}

export function createObjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `obj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function getObjectMap(id: string): YObjectMap | undefined {
  return objects.get(id);
}

export function getObjectSnapshot(id: string): CanvasObjectSnapshot | undefined {
  const map = objects.get(id);
  return map ? readObjectSnapshot(map) : undefined;
}

export function getOrderedObjectIds(): string[] {
  const ordered = order.toArray();
  const seen = new Set<string>();
  const result: string[] = [];

  for (const id of ordered) {
    if (objects.has(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }

  for (const id of objects.keys()) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }

  return result;
}

export function getChildIds(parentId: string): string[] {
  const children: string[] = [];
  for (const id of getOrderedObjectIds()) {
    const map = objects.get(id);
    if (!map) continue;
    const pid = map.get('parentId');
    if (typeof pid === 'string' && pid === parentId) {
      children.push(id);
    }
  }
  return children;
}

export function getDescendants(rootIds: string[]): string[] {
  const collected: string[] = [];
  const visited = new Set<string>();
  const queue = [...rootIds];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);

    for (const [id, map] of objects.entries()) {
      if (visited.has(id)) continue;
      if (map.get('parentId') === current) {
        collected.push(id);
        queue.push(id);
      }
    }
  }

  return collected;
}

function wouldCreateCycle(id: string, candidateParentId: string | null): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === id) return true;
  let cursor: string | null = candidateParentId;
  const seen = new Set<string>([id]);
  while (cursor) {
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    const map = objects.get(cursor);
    const next = map?.get('parentId');
    cursor = typeof next === 'string' && next.length > 0 ? next : null;
  }
  return false;
}

function writeObjectToMap(id: string, input: CreateObjectInput): YObjectMap {
  const map: YObjectMap = new Y.Map<unknown>();
  map.set('id', id);
  map.set('type', input.type);
  map.set('name', input.name ?? defaultLayerName(input.type));
  map.set('x', input.x);
  map.set('y', input.y);
  map.set('w', input.w);
  map.set('h', input.h);
  map.set('rotation', input.rotation ?? 0);
  map.set('color', input.color);
  map.set('createdBy', input.createdBy ?? localOrigin.user);

  if (input.fill !== undefined) map.set('fill', input.fill);
  if (input.stroke !== undefined) map.set('stroke', input.stroke);
  if (input.strokeWidth !== undefined) map.set('strokeWidth', input.strokeWidth);
  if (input.radius !== undefined) map.set('radius', input.radius);
  if (input.opacity !== undefined) map.set('opacity', input.opacity);
  if (input.locked !== undefined) map.set('locked', input.locked);
  if (input.visible !== undefined) map.set('visible', input.visible);
  if (input.parentId !== undefined) map.set('parentId', input.parentId);
  if (input.fontSize !== undefined) map.set('fontSize', input.fontSize);
  if (input.fontWeight !== undefined) map.set('fontWeight', input.fontWeight);
  if (input.textAlign !== undefined) map.set('textAlign', input.textAlign);
  if (input.clipContent !== undefined) map.set('clipContent', input.clipContent);

  if (input.type === 'note' || input.type === 'text') {
    map.set('text', new Y.Text(input.text ?? ''));
  }

  if (input.type === 'arrow' || input.type === 'line') {
    if (input.fromId !== undefined) map.set('fromId', input.fromId);
    if (input.toId !== undefined) map.set('toId', input.toId);
    map.set('x2', input.x2 ?? input.x + input.w);
    map.set('y2', input.y2 ?? input.y + input.h);
  }

  if (input.type === 'stroke') {
    const yPoints = new Y.Array<number>();
    if (input.points && input.points.length > 0) {
      yPoints.push(input.points);
    }
    map.set('points', yPoints);
  }

  return map;
}

export function createObject(input: CreateObjectInput): string {
  const id = input.id ?? createObjectId();

  doc.transact(() => {
    const map = writeObjectToMap(id, input);
    objects.set(id, map);
    order.push([id]);
  }, localOrigin);

  return id;
}

export function updateObject(id: string, fields: UpdateObjectFields): void {
  const map = objects.get(id);
  if (!map) return;

  doc.transact(() => {
    if (fields.name !== undefined) map.set('name', fields.name);
    if (fields.x !== undefined) map.set('x', fields.x);
    if (fields.y !== undefined) map.set('y', fields.y);
    if (fields.w !== undefined) map.set('w', fields.w);
    if (fields.h !== undefined) map.set('h', fields.h);
    if (fields.rotation !== undefined) map.set('rotation', fields.rotation);
    if (fields.color !== undefined) map.set('color', fields.color);
    if (fields.fill !== undefined) map.set('fill', fields.fill);
    if (fields.stroke !== undefined) map.set('stroke', fields.stroke);
    if (fields.strokeWidth !== undefined) map.set('strokeWidth', Math.max(0, fields.strokeWidth));
    if (fields.radius !== undefined) map.set('radius', Math.max(0, fields.radius));
    if (fields.opacity !== undefined) map.set('opacity', Math.min(1, Math.max(0, fields.opacity)));
    if (fields.locked !== undefined) map.set('locked', fields.locked);
    if (fields.visible !== undefined) map.set('visible', fields.visible);
    if (fields.fontSize !== undefined) map.set('fontSize', Math.max(8, fields.fontSize));
    if (fields.fontWeight !== undefined) map.set('fontWeight', fields.fontWeight);
    if (fields.textAlign !== undefined) map.set('textAlign', fields.textAlign);
    if (fields.clipContent !== undefined) map.set('clipContent', fields.clipContent);
    if (fields.x2 !== undefined) map.set('x2', fields.x2);
    if (fields.y2 !== undefined) map.set('y2', fields.y2);

    if ('parentId' in fields) {
      const nextParent = fields.parentId ?? null;
      if (nextParent === null) {
        map.set('parentId', null);
      } else if (!wouldCreateCycle(id, nextParent)) {
        map.set('parentId', nextParent);
      }
    }

    if ('fromId' in fields) {
      if (fields.fromId === undefined) {
        map.delete('fromId');
      } else {
        map.set('fromId', fields.fromId);
      }
    }

    if ('toId' in fields) {
      if (fields.toId === undefined) {
        map.delete('toId');
      } else {
        map.set('toId', fields.toId);
      }
    }
  }, localOrigin);
}

export function updateObjects(ids: string[], fields: UpdateObjectFields): void {
  if (ids.length === 0) return;
  doc.transact(() => {
    for (const id of ids) {
      const map = objects.get(id);
      if (!map) continue;
      if (fields.name !== undefined) map.set('name', fields.name);
      if (fields.x !== undefined) map.set('x', fields.x);
      if (fields.y !== undefined) map.set('y', fields.y);
      if (fields.w !== undefined) map.set('w', fields.w);
      if (fields.h !== undefined) map.set('h', fields.h);
      if (fields.rotation !== undefined) map.set('rotation', fields.rotation);
      if (fields.color !== undefined) map.set('color', fields.color);
      if (fields.fill !== undefined) map.set('fill', fields.fill);
      if (fields.stroke !== undefined) map.set('stroke', fields.stroke);
      if (fields.strokeWidth !== undefined) map.set('strokeWidth', Math.max(0, fields.strokeWidth));
      if (fields.radius !== undefined) map.set('radius', Math.max(0, fields.radius));
      if (fields.opacity !== undefined) map.set('opacity', Math.min(1, Math.max(0, fields.opacity)));
      if (fields.locked !== undefined) map.set('locked', fields.locked);
      if (fields.visible !== undefined) map.set('visible', fields.visible);
      if (fields.fontSize !== undefined) map.set('fontSize', Math.max(8, fields.fontSize));
      if (fields.fontWeight !== undefined) map.set('fontWeight', fields.fontWeight);
      if (fields.textAlign !== undefined) map.set('textAlign', fields.textAlign);
      if (fields.clipContent !== undefined) map.set('clipContent', fields.clipContent);
    }
  }, localOrigin);
}

function shiftMapBy(map: YObjectMap, dx: number, dy: number): void {
  const type = readString(map, 'type');
  const oldX = readNumber(map, 'x');
  const oldY = readNumber(map, 'y');
  map.set('x', oldX + dx);
  map.set('y', oldY + dy);

  if (type === 'arrow' || type === 'line') {
    const oldX2 = readNumber(map, 'x2', oldX);
    const oldY2 = readNumber(map, 'y2', oldY);
    map.set('x2', oldX2 + dx);
    map.set('y2', oldY2 + dy);
    map.delete('fromId');
    map.delete('toId');
  }
}

export function moveObject(id: string, x: number, y: number): void {
  const map = objects.get(id);
  if (!map) return;

  const oldX = readNumber(map, 'x');
  const oldY = readNumber(map, 'y');
  const dx = x - oldX;
  const dy = y - oldY;
  if (dx === 0 && dy === 0) return;

  const descendants = getDescendants([id]);
  doc.transact(() => {
    shiftMapBy(map, dx, dy);
    for (const childId of descendants) {
      const childMap = objects.get(childId);
      if (childMap) shiftMapBy(childMap, dx, dy);
    }
  }, localOrigin);
}

export function moveObjects(ids: string[], dx: number, dy: number): void {
  if (ids.length === 0 || (dx === 0 && dy === 0)) return;
  const allIds = new Set<string>(ids);
  for (const desc of getDescendants(ids)) {
    allIds.add(desc);
  }

  doc.transact(() => {
    for (const id of allIds) {
      const map = objects.get(id);
      if (map) shiftMapBy(map, dx, dy);
    }
  }, localOrigin);
}

export function resizeObject(id: string, x: number, y: number, w: number, h: number): void {
  const map = objects.get(id);
  if (!map) return;

  doc.transact(() => {
    map.set('x', x);
    map.set('y', y);
    map.set('w', Math.max(12, w));
    map.set('h', Math.max(12, h));
  }, localOrigin);
}

export function deleteObject(id: string): void {
  deleteObjects([id]);
}

export function deleteObjects(ids: string[]): void {
  if (ids.length === 0) return;
  const toDelete = new Set<string>();
  for (const id of ids) {
    if (objects.has(id)) toDelete.add(id);
  }
  for (const desc of getDescendants(Array.from(toDelete))) {
    toDelete.add(desc);
  }
  if (toDelete.size === 0) return;

  doc.transact(() => {
    for (const id of toDelete) {
      objects.delete(id);
    }
    const arr = order.toArray();
    for (let i = arr.length - 1; i >= 0; i--) {
      if (toDelete.has(arr[i])) {
        order.delete(i, 1);
      }
    }
  }, localOrigin);
}

function removeFromOrder(id: string): void {
  const arr = order.toArray();
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] === id) {
      order.delete(i, 1);
    }
  }
}

export function reorderObject(id: string, targetIndex: number): void {
  if (!objects.has(id)) return;
  doc.transact(() => {
    removeFromOrder(id);
    const clamped = Math.max(0, Math.min(order.length, targetIndex));
    order.insert(clamped, [id]);
  }, localOrigin);
}

export function bringToFront(id: string): void {
  if (!objects.has(id)) return;
  doc.transact(() => {
    removeFromOrder(id);
    order.push([id]);
  }, localOrigin);
}

export function sendToBack(id: string): void {
  if (!objects.has(id)) return;
  doc.transact(() => {
    removeFromOrder(id);
    order.insert(0, [id]);
  }, localOrigin);
}

export function bringForward(id: string): void {
  if (!objects.has(id)) return;
  const arr = getOrderedObjectIds();
  const idx = arr.indexOf(id);
  if (idx === -1 || idx >= arr.length - 1) return;
  reorderObject(id, idx + 1);
}

export function sendBackward(id: string): void {
  if (!objects.has(id)) return;
  const arr = getOrderedObjectIds();
  const idx = arr.indexOf(id);
  if (idx <= 0) return;
  reorderObject(id, idx - 1);
}

export function reparentObject(id: string, newParentId: string | null): void {
  const map = objects.get(id);
  if (!map) return;
  if (newParentId !== null && (!objects.has(newParentId) || wouldCreateCycle(id, newParentId))) {
    return;
  }
  doc.transact(() => {
    map.set('parentId', newParentId);
  }, localOrigin);
}

export function groupObjects(ids: string[], createdBy = localOrigin.user): string | null {
  const validIds = ids.filter((id) => objects.has(id));
  if (validIds.length < 2) return null;

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const id of validIds) {
    const snap = getObjectSnapshot(id);
    if (!snap) continue;
    minX = Math.min(minX, snap.x);
    minY = Math.min(minY, snap.y);
    maxX = Math.max(maxX, snap.x + snap.w);
    maxY = Math.max(maxY, snap.y + snap.h);
  }

  const firstParent = getObjectSnapshot(validIds[0])?.parentId ?? null;
  const allSameParent = validIds.every(
    (id) => (getObjectSnapshot(id)?.parentId ?? null) === firstParent
  );
  const groupParent = allSameParent ? firstParent : null;

  const groupId = createObjectId();
  doc.transact(() => {
    const groupMap = writeObjectToMap(groupId, {
      id: groupId,
      type: 'group',
      name: 'Group',
      x: minX,
      y: minY,
      w: Math.max(24, maxX - minX),
      h: Math.max(24, maxY - minY),
      color: '#7DA9FF',
      fill: 'none',
      stroke: 'none',
      strokeWidth: 0,
      parentId: groupParent,
      createdBy,
    });
    objects.set(groupId, groupMap);
    order.push([groupId]);

    for (const id of validIds) {
      const m = objects.get(id);
      if (m && !wouldCreateCycle(id, groupId)) {
        m.set('parentId', groupId);
      }
    }
  }, localOrigin);

  return groupId;
}

export function ungroupObject(groupId: string): string[] {
  const groupSnap = getObjectSnapshot(groupId);
  if (!groupSnap || groupSnap.type !== 'group') return [];

  const childIds = getChildIds(groupId);
  doc.transact(() => {
    for (const cid of childIds) {
      const childMap = objects.get(cid);
      if (childMap) {
        childMap.set('parentId', groupSnap.parentId);
      }
    }
    objects.delete(groupId);
    removeFromOrder(groupId);
  }, localOrigin);

  return childIds;
}

export function duplicateObjects(
  ids: string[],
  offset = 24,
  createdBy = localOrigin.user
): string[] {
  const validRoots = ids.filter((id) => objects.has(id));
  if (validRoots.length === 0) return [];

  const allSource = new Set<string>(validRoots);
  for (const d of getDescendants(validRoots)) {
    allSource.add(d);
  }

  const orderedSource = getOrderedObjectIds().filter((id) => allSource.has(id));
  const idRemap = new Map<string, string>();
  for (const oldId of orderedSource) {
    idRemap.set(oldId, createObjectId());
  }

  doc.transact(() => {
    for (const oldId of orderedSource) {
      const snap = getObjectSnapshot(oldId);
      if (!snap) continue;
      const newId = idRemap.get(oldId)!;
      const mappedParent =
        snap.parentId && idRemap.has(snap.parentId) ? idRemap.get(snap.parentId)! : snap.parentId;

      const copyMap = writeObjectToMap(newId, {
        id: newId,
        type: snap.type,
        name: `${snap.name} Copy`,
        x: snap.x + offset,
        y: snap.y + offset,
        w: snap.w,
        h: snap.h,
        rotation: snap.rotation,
        color: snap.color,
        fill: snap.hasExplicitFill ? snap.fill : undefined,
        stroke: snap.hasExplicitStroke ? snap.stroke : undefined,
        strokeWidth: snap.strokeWidth,
        radius: snap.radius,
        opacity: snap.opacity,
        locked: false,
        visible: snap.visible,
        parentId: mappedParent,
        fontSize: snap.fontSize,
        fontWeight: snap.fontWeight,
        textAlign: snap.textAlign,
        clipContent: snap.clipContent,
        text: snap.text,
        x2: snap.x2 !== undefined ? snap.x2 + offset : undefined,
        y2: snap.y2 !== undefined ? snap.y2 + offset : undefined,
        points: snap.points,
        createdBy,
      });

      objects.set(newId, copyMap);
      order.push([newId]);
    }
  }, localOrigin);

  return validRoots.map((id) => idRemap.get(id)!).filter(Boolean);
}

export function pasteObjects(
  snapshots: CanvasObjectSnapshot[],
  offset = 24,
  createdBy = localOrigin.user
): string[] {
  if (snapshots.length === 0) return [];
  const idRemap = new Map<string, string>();
  for (const snap of snapshots) {
    idRemap.set(snap.id, createObjectId());
  }

  const createdRoots: string[] = [];
  doc.transact(() => {
    for (const snap of snapshots) {
      const newId = idRemap.get(snap.id)!;
      const mappedParent =
        snap.parentId && idRemap.has(snap.parentId) ? idRemap.get(snap.parentId)! : null;
      if (!mappedParent) createdRoots.push(newId);

      const copyMap = writeObjectToMap(newId, {
        id: newId,
        type: snap.type,
        name: snap.name,
        x: snap.x + offset,
        y: snap.y + offset,
        w: snap.w,
        h: snap.h,
        rotation: snap.rotation,
        color: snap.color,
        fill: snap.hasExplicitFill ? snap.fill : undefined,
        stroke: snap.hasExplicitStroke ? snap.stroke : undefined,
        strokeWidth: snap.strokeWidth,
        radius: snap.radius,
        opacity: snap.opacity,
        locked: false,
        visible: snap.visible,
        parentId: mappedParent,
        fontSize: snap.fontSize,
        fontWeight: snap.fontWeight,
        textAlign: snap.textAlign,
        clipContent: snap.clipContent,
        text: snap.text,
        x2: snap.x2 !== undefined ? snap.x2 + offset : undefined,
        y2: snap.y2 !== undefined ? snap.y2 + offset : undefined,
        points: snap.points,
        createdBy,
      });

      objects.set(newId, copyMap);
      order.push([newId]);
    }
  }, localOrigin);

  return createdRoots;
}

/**
 * Applies a prefix/suffix diff from nextText against the current Y.Text
 * so concurrent edits to other parts of the sticky note or text object merge cleanly.
 */
export function applyNoteTextDiff(id: string, nextText: string): void {
  const map = objects.get(id);
  if (!map) return;

  const yText = getNoteYText(map);
  if (!yText) return;

  const prevText = yText.toString();
  if (prevText === nextText) return;

  let prefix = 0;
  const minLen = Math.min(prevText.length, nextText.length);
  while (prefix < minLen && prevText.charCodeAt(prefix) === nextText.charCodeAt(prefix)) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < prevText.length - prefix &&
    suffix < nextText.length - prefix &&
    prevText.charCodeAt(prevText.length - 1 - suffix) ===
      nextText.charCodeAt(nextText.length - 1 - suffix)
  ) {
    suffix++;
  }

  const deleteLen = prevText.length - prefix - suffix;
  const insertStr = nextText.slice(prefix, nextText.length - suffix);

  if (deleteLen === 0 && insertStr.length === 0) return;

  doc.transact(() => {
    if (deleteLen > 0) {
      yText.delete(prefix, deleteLen);
    }
    if (insertStr.length > 0) {
      yText.insert(prefix, insertStr);
    }
  }, localOrigin);
}

export const applyTextDiff = applyNoteTextDiff;

export function setBoardTitle(title: string): void {
  doc.transact(() => {
    meta.set('title', title);
  }, localOrigin);
}

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export function alignObjects(ids: string[], mode: AlignMode): void {
  const snaps = ids
    .map((id) => getObjectSnapshot(id))
    .filter((s): s is CanvasObjectSnapshot => Boolean(s));
  if (snaps.length < 2) return;

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const s of snaps) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x + s.w);
    maxY = Math.max(maxY, s.y + s.h);
  }
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  doc.transact(() => {
    for (const s of snaps) {
      const map = objects.get(s.id);
      if (!map) continue;
      let dx = 0;
      let dy = 0;
      if (mode === 'left') dx = minX - s.x;
      else if (mode === 'center') dx = midX - (s.x + s.w / 2);
      else if (mode === 'right') dx = maxX - (s.x + s.w);
      else if (mode === 'top') dy = minY - s.y;
      else if (mode === 'middle') dy = midY - (s.y + s.h / 2);
      else if (mode === 'bottom') dy = maxY - (s.y + s.h);

      if (dx !== 0 || dy !== 0) {
        shiftMapBy(map, dx, dy);
        for (const descId of getDescendants([s.id])) {
          const dm = objects.get(descId);
          if (dm) shiftMapBy(dm, dx, dy);
        }
      }
    }
  }, localOrigin);
}

export function distributeObjects(ids: string[], axis: 'x' | 'y'): void {
  const snaps = ids
    .map((id) => getObjectSnapshot(id))
    .filter((s): s is CanvasObjectSnapshot => Boolean(s));
  if (snaps.length < 3) return;

  snaps.sort((a, b) => (axis === 'x' ? a.x - b.x : a.y - b.y));
  const first = snaps[0];
  const last = snaps[snaps.length - 1];
  const totalSpan = axis === 'x' ? last.x + last.w - first.x : last.y + last.h - first.y;
  const sumSizes = snaps.reduce((acc, s) => acc + (axis === 'x' ? s.w : s.h), 0);
  const gap = (totalSpan - sumSizes) / (snaps.length - 1);

  doc.transact(() => {
    let cursor = axis === 'x' ? first.x + first.w + gap : first.y + first.h + gap;
    for (let i = 1; i < snaps.length - 1; i++) {
      const s = snaps[i];
      const map = objects.get(s.id);
      if (!map) continue;
      const dx = axis === 'x' ? cursor - s.x : 0;
      const dy = axis === 'y' ? cursor - s.y : 0;
      if (dx !== 0 || dy !== 0) {
        shiftMapBy(map, dx, dy);
        for (const descId of getDescendants([s.id])) {
          const dm = objects.get(descId);
          if (dm) shiftMapBy(dm, dx, dy);
        }
      }
      cursor += (axis === 'x' ? s.w : s.h) + gap;
    }
  }, localOrigin);
}

export function getBoardTitle(): string {
  const val = meta.get('title');
  return typeof val === 'string' && val.length > 0 ? val : 'SyncForge Board';
}
