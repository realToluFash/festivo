import type { TextStyle } from 'react-native';

/** A wrapping field's line: iOS draws a multiline field's text from the top, so its padding sets one line in the middle of the single-line field's height. */
export const GROWN_LINE = 20;

/** Yoga is border-box: the border is part of `height`, so it comes off the padding and is put back into `maxHeight`. */
export function grownField(
  lines: number | undefined,
  height: number,
  border: number,
  scale: number,
): TextStyle {
  const line = GROWN_LINE * scale;
  const pad = Math.max(0, (height - 2 * border - line) / 2);

  return {
    lineHeight: GROWN_LINE,
    paddingTop: pad,
    paddingBottom: pad,
    textAlignVertical: 'center',
    ...(lines == null ? {} : { maxHeight: 2 * (pad + border) + line * lines }),
  };
}

/** The scale a field's words are drawn at: the device's, no larger than a title above it lets them grow. */
export function drawnScale(fontScale: number, most: number | undefined): number {
  return most == null ? fontScale : Math.min(fontScale, Math.max(1, most));
}
