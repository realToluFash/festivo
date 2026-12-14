import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { FIELD_BOX, FIELD_BOX_LIT } from './fieldBox.ts';
import { FACE_LINE, drawnScale, grownIn } from './grownField.ts';
import { CONTROL_TEXT_SIZE, capUnderTitle } from '../layout/textSize.ts';

const SCALES = [1, 1.3, 2];
const TITLES = [null, 22, 34];
const BOXES = [
  ['unfocused', FIELD_BOX],
  ['focused', { ...FIELD_BOX, ...FIELD_BOX_LIT }],
] as const;

const field = readFileSync(join('src', 'components', 'Field.tsx'), 'utf8');
const box = readFileSync(join('src', 'components', 'MomentPick.tsx'), 'utf8');

describe('a TextField with grows at one line is a TextField without it (sc-115536)', () => {
  for (const scale of SCALES)
    for (const title of TITLES)
      for (const [state, drawnBox] of BOXES) {
        it(`at ${scale}, ${title == null ? 'with no title' : `under a ${title} title`}, ${state}`, () => {
          const drawn = drawnScale(
            scale,
            title == null ? undefined : capUnderTitle(title, CONTROL_TEXT_SIZE),
          );
          const { borderWidth: border, paddingVertical: padding } = drawnBox;
          const line = FACE_LINE * CONTROL_TEXT_SIZE * drawn;
          const single = Math.max(drawnBox.minHeight, 2 * (border + padding) + line);

          const android = grownIn(1, drawnBox, drawn, 'android');
          expect(android.paddingTop).toBeUndefined();
          expect(android.maxHeight).toBeCloseTo(2 * (padding + border) + line);

          const ios = grownIn(1, drawnBox, drawn, 'ios');
          const height = 2 * border + Number(ios.paddingTop) + Number(ios.paddingBottom) + line;
          expect(height).toBeCloseTo(single);
          expect(ios.paddingTop).toBe(ios.paddingBottom);
        });
      }

  it('has no most height when it grows to every line', () => {
    expect(grownIn(true, FIELD_BOX, 1, 'android')).not.toHaveProperty('maxHeight');
  });

  it('draws TextField from that box, and pads both fields for the capped scale', () => {
    expect(field).toContain('input: { ...FIELD_BOX }');
    expect(field).toContain('edge: { ...FIELD_BOX_LIT }');
    expect(field).toMatch(
      /grownIn\(\s*grows,\s*StyleSheet\.flatten\(\[styles\.input, focusEdge\(focused, wrong\), style\]\) \?\? \{\},\s*scale,\s*Platform\.OS,?\s*\)/,
    );
    expect(box).toContain('grownIn(grows, box, scale, Platform.OS)');
    expect(field).toMatch(/const \{ most, scale \} = useDrawnSize\(style/);
  });
});
