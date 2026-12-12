import type { TextStyle } from 'react-native';

import { CONTROL_TEXT_SIZE } from '../layout/textSize.ts';

/** The scale a field's words are drawn at: the device's, no larger than a title above it lets them grow. */
export function drawnScale(fontScale: number, most: number | undefined): number {
  return most == null ? fontScale : Math.min(fontScale, Math.max(1, most));
}

/** Instrument Sans's own line, its ascent and descent of 970 and 250 in 1000: a field with no lineHeight draws each line this tall. */
export const FACE_LINE = 1.22;

interface OneLineBox {
  minHeight: number;
  borderWidth: number;
  paddingVertical: number;
  fontSize: number;
}

/** A wrapping field drawn by the single-line field's own rules, so at one line it is that field at every text size: its padding and its font's own line. Android centres the line in the box as a single-line field does. iOS draws from the top, so its padding sets the line where the single-line field centres it, never less than that field's own. */
export function grownAsOneLine(
  lines: number | undefined,
  box: OneLineBox,
  scale: number,
  os: string,
): TextStyle {
  const line = FACE_LINE * box.fontSize * scale;
  const pad =
    os === 'android'
      ? box.paddingVertical
      : Math.max(box.paddingVertical, (box.minHeight - 2 * box.borderWidth - line) / 2);
  const most = lines == null ? {} : { maxHeight: 2 * (pad + box.borderWidth) + line * lines };

  return os === 'android'
    ? { textAlignVertical: 'center', ...most }
    : { paddingTop: pad, paddingBottom: pad, ...most };
}

/** A wrapping field pads from the box it is drawn in, so a caller's taller box or thicker border keeps its one line where the box's words would be. */
export function grownIn(
  grows: number | true,
  box: TextStyle,
  scale: number,
  os: string,
): TextStyle {
  return grownAsOneLine(
    grows === true ? undefined : grows,
    {
      minHeight: Number(box.minHeight),
      borderWidth: box.borderWidth ?? 0,
      paddingVertical: Number(box.paddingVertical),
      fontSize: box.fontSize ?? CONTROL_TEXT_SIZE,
    },
    scale,
    os,
  );
}
