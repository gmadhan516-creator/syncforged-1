import { createArrowView } from './arrow.ts';
import type { ShapeView } from './utils.ts';

export function createLineView(): ShapeView {
  return createArrowView(false);
}
