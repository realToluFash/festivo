import { describe, expect, it } from 'vitest';

import { FACE_LINE, drawnScale, grownAsOneLine } from './grownField.ts';
import { tokens } from '../theme/tokens.ts';
import { CONTROL_TEXT_SIZE, capUnderTitle } from '../layout/textSize.ts';

const SCALES = [1, 1.3, 2];
const TITLES = [null, 22, 34];
const BORDERS = [
  ['unfocused', 1, tokens.spaceSm],
  ['focused', 2, tokens.spaceSm - 1],
] as const;

describe('a TextField with grows at one line is a TextField without it (sc-115536)', () => {
  for (const scale of SCALES)
    for (const title of TITLES)
      for (const [state, border, padding] of BORDERS) {
        it(`at ${scale}, ${title == null ? 'with no title' : `under a ${title} title`}, ${state}`, () => {
          const drawn = drawnScale(
            scale,
            title == null ? undefined : capUnderTitle(title, CONTROL_TEXT_SIZE),
          );
          const box = {
            minHeight: tokens.sizeHitPhonePrimary,
            borderWidth: border,
            paddingVertical: padding,
            fontSize: CONTROL_TEXT_SIZE,
          };
          const line = FACE_LINE * CONTROL_TEXT_SIZE * drawn;
          const single = Math.max(box.minHeight, 2 * (border + padding) + line);

          const android = grownAsOneLine(1, box, drawn, 'android');
          expect(android.paddingTop).toBeUndefined();
          expect(android.maxHeight).toBeCloseTo(2 * (padding + border) + line);

          const ios = grownAsOneLine(1, box, drawn, 'ios');
          const height = 2 * border + Number(ios.paddingTop) + Number(ios.paddingBottom) + line;
          expect(height).toBeCloseTo(single);
          expect(ios.paddingTop).toBe(ios.paddingBottom);
        });
      }

  it('has no most height when it grows to every line', () => {
    const box = { minHeight: 48, borderWidth: 1, paddingVertical: 8, fontSize: CONTROL_TEXT_SIZE };
    expect(grownAsOneLine(undefined, box, 1, 'android')).not.toHaveProperty('maxHeight');
  });
});
