import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { CanvasObjectSnapshot } from '../../doc/schema.ts';
import { getContrastInk, parseHexColor, type ShapeView } from './utils.ts';

const PADDING = 14;
const HEADER_HEIGHT = 10;

export function createNoteView(): ShapeView {
  const container = new Container();
  const card = new Graphics();
  const style = new TextStyle({
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    fill: 0x171717,
    wordWrap: true,
    wordWrapWidth: 160,
    breakWords: true,
    align: 'left',
  });
  const label = new Text({ text: '', style });
  label.position.set(PADDING, PADDING + 4);

  container.addChild(card);
  container.addChild(label);

  let prevKey = '';
  let prevText: string | undefined;
  let isEditing = false;

  return {
    container,
    update(snap: CanvasObjectSnapshot) {
      const w = Math.max(40, snap.w);
      const h = Math.max(40, snap.h);

      container.pivot.set(w / 2, h / 2);
      container.position.set(snap.x + w / 2, snap.y + h / 2);
      container.rotation = (snap.rotation * Math.PI) / 180;
      container.alpha = snap.opacity;

      const fillHex = snap.hasExplicitFill ? snap.fill : snap.color;
      const strokeHex = snap.hasExplicitStroke ? snap.stroke : 'none';
      const styleKey = `${w}|${h}|${fillHex}|${strokeHex}|${snap.strokeWidth}|${snap.radius}|${snap.fontSize}|${snap.fontWeight}|${snap.textAlign}`;

      if (styleKey !== prevKey) {
        prevKey = styleKey;
        const fill = fillHex === 'none' ? 0xfef3c7 : parseHexColor(fillHex, 0xfef3c7);
        const ink = getContrastInk(fillHex === 'none' ? '#FEF3C7' : fillHex);
        const r = Math.min(snap.radius, Math.min(w, h) / 2);

        card.clear();
        card.roundRect(1, 2, w, h, r).fill({ color: 0x000000, alpha: 0.06 });
        card.roundRect(0, 0, w, h, r).fill({ color: fill, alpha: 1 });

        if (strokeHex !== 'none' && snap.strokeWidth > 0) {
          card.stroke({
            color: parseHexColor(strokeHex, 0x171717),
            width: snap.strokeWidth,
            alpha: 0.95,
          });
        } else {
          card.stroke({ color: 0x171717, width: 1, alpha: 0.12 });
        }

        card.roundRect(0, 0, w, Math.min(HEADER_HEIGHT, h), r).fill({
          color: 0x171717,
          alpha: 0.035,
        });

        label.style.fill = ink;
        label.style.fontSize = snap.fontSize;
        label.style.lineHeight = Math.round(snap.fontSize * 1.4);
        label.style.fontWeight = snap.fontWeight as TextStyle['fontWeight'];
        label.style.align = snap.textAlign;
        label.style.wordWrapWidth = Math.max(24, w - PADDING * 2);
      }

      const nextText = snap.text ?? '';
      if (nextText !== prevText) {
        prevText = nextText;
        label.text = nextText;
      }

      label.visible = !isEditing;
    },
    setEditing(editing: boolean) {
      isEditing = editing;
      label.visible = !editing;
    },
    destroy() {
      container.destroy({ children: true });
    },
  };
}
