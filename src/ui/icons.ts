import {
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignHorizontalSpaceBetween,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalSpaceBetween,
  ArrowUpRight,
  Box,
  ChevronDown,
  ChevronRight,
  Circle,
  createElement,
  Eye,
  EyeOff,
  Frame,
  Lock,
  Minus,
  MousePointer2,
  PenTool,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Unlock,
  X,
  type IconNode,
} from 'lucide';

const iconHtmlCache = new Map<string, string>();

export function iconHtml(node: IconNode, name: string, size = 16): string {
  const key = `${name}:${size}`;
  const cached = iconHtmlCache.get(key);
  if (cached) return cached;
  const el = createElement(node, {
    width: size,
    height: size,
    'stroke-width': 1.5,
    'aria-hidden': 'true',
  });
  const html = el.outerHTML;
  iconHtmlCache.set(key, html);
  return html;
}

export const ICONS = {
  select: () => iconHtml(MousePointer2, 'select', 16),
  frame: () => iconHtml(Frame, 'frame', 16),
  note: () => iconHtml(StickyNote, 'note', 16),
  rect: () => iconHtml(Square, 'rect', 16),
  ellipse: () => iconHtml(Circle, 'ellipse', 16),
  line: () => iconHtml(Minus, 'line', 16),
  arrow: () => iconHtml(ArrowUpRight, 'arrow', 16),
  text: () => iconHtml(Type, 'text', 16),
  pen: () => iconHtml(PenTool, 'pen', 16),
  delete: () => iconHtml(Trash2, 'delete', 16),
  group: () => iconHtml(Box, 'group', 14),
  undo: () => iconHtml(Undo2, 'undo', 16),
  redo: () => iconHtml(Redo2, 'redo', 16),
  lock: () => iconHtml(Lock, 'lock', 14),
  unlock: () => iconHtml(Unlock, 'unlock', 14),
  eye: () => iconHtml(Eye, 'eye', 14),
  eyeOff: () => iconHtml(EyeOff, 'eyeOff', 14),
  chevronDown: (size = 14) => iconHtml(ChevronDown, 'chevronDown', size),
  chevronRight: (size = 14) => iconHtml(ChevronRight, 'chevronRight', size),
  close: () => iconHtml(X, 'close', 16),
  alignLeft: () => iconHtml(AlignHorizontalJustifyStart, 'alignLeft', 14),
  alignCenter: () => iconHtml(AlignHorizontalJustifyCenter, 'alignCenter', 14),
  alignRight: () => iconHtml(AlignHorizontalJustifyEnd, 'alignRight', 14),
  alignTop: () => iconHtml(AlignVerticalJustifyStart, 'alignTop', 14),
  alignMiddle: () => iconHtml(AlignVerticalJustifyCenter, 'alignMiddle', 14),
  alignBottom: () => iconHtml(AlignVerticalJustifyEnd, 'alignBottom', 14),
  distX: () => iconHtml(AlignHorizontalSpaceBetween, 'distX', 14),
  distY: () => iconHtml(AlignVerticalSpaceBetween, 'distY', 14),
} as const;
