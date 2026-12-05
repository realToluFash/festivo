import { describe, expect, it } from 'vitest';

import { actionBox, labelBox } from './textActionBox.ts';

type Box = Record<string, unknown>;

const flat = (styles: readonly (Box | false | null)[]): Box =>
  Object.assign({}, ...styles.filter(Boolean));

// React Native multiplies a Text's lineHeight by the font scale; a label with none grows with its size.
function height(wraps: boolean, busy: boolean, fontScale: number) {
  const box = flat(actionBox(wraps, busy));
  const label = flat([labelBox(wraps)]);
  const line =
    typeof label.lineHeight === 'number' ? label.lineHeight * fontScale : 15 * 1.2 * fontScale;
  const padding = typeof box.paddingVertical === 'number' ? box.paddingVertical * 2 : 0;

  return Math.max(Number(box.minHeight), padding + line);
}

describe('a text action keeps its height while it checks (sc-120407)', () => {
  it.each([1, 1.24, 1.7, 2])('at font scale %s', (fontScale) => {
    expect(height(false, true, fontScale)).toBe(height(false, false, fontScale));
    expect(height(true, true, fontScale)).toBe(height(true, false, fontScale));
  });

  it('adds only the gap for the turning mark', () => {
    const { gap: busyGap, ...busy } = flat(actionBox(false, true));
    const { gap: restGap, ...rest } = flat(actionBox(false, false));

    expect(busy).toEqual(rest);
    expect(busyGap).toBeGreaterThan(Number(restGap));
  });
});
