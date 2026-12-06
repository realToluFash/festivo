import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { BOX_FIELD, BOX_FIELD_LIT } from './boxField.ts';
import { FACE_LINE, drawnScale, grownAsOneLine } from './grownField.ts';
import { tokens } from '../theme/tokens.ts';
import { CONTROL_TEXT_SIZE, capUnderTitle } from '../layout/textSize.ts';

const SCALES = [1, 1.3, 2];
const TITLES = [null, 22, 34];
const BOXES = [
  ['plain', BOX_FIELD.borderWidth, tokens.spaceSm],
  ['focused', BOX_FIELD_LIT.borderWidth, tokens.spaceSm - 1],
  ['wrong', BOX_FIELD_LIT.borderWidth, tokens.spaceSm],
] as const;

const field = readFileSync(join('src', 'components', 'Field.tsx'), 'utf8');
const box = readFileSync(join('src', 'components', 'MomentPick.tsx'), 'utf8');
const guestsDemo = join('src', 'demo', 'guests');
const demo = readFileSync(join(guestsDemo, 'GuestEdit.tsx'), 'utf8');
const guestsFiles = readdirSync(guestsDemo).filter((name) => /\.tsx?$/.test(name));

function underTitle(title: number | null): number | undefined {
  return title == null ? undefined : capUnderTitle(title, CONTROL_TEXT_SIZE);
}

describe('a BoxField with grows at one line is a BoxField without it (sc-113128)', () => {
  for (const scale of SCALES)
    for (const title of TITLES)
      for (const [state, border, padding] of BOXES) {
        const named = `at ${scale}, ${title == null ? 'with no title' : `under a ${title} title`}, ${state}`;
        const drawn = drawnScale(scale, underTitle(title));
        const one = {
          minHeight: BOX_FIELD.minHeight,
          borderWidth: border,
          paddingVertical: padding,
          fontSize: CONTROL_TEXT_SIZE,
        };
        const line = FACE_LINE * CONTROL_TEXT_SIZE * drawn;
        const single = Math.max(BOX_FIELD.minHeight, 2 * (border + padding) + line);

        it(`on iOS ${named}: as tall, its words where the single-line box centres them`, () => {
          const { paddingTop, paddingBottom } = grownAsOneLine(undefined, one, drawn, 'ios');
          const grown = Math.max(
            BOX_FIELD.minHeight,
            2 * border + Number(paddingTop) + Number(paddingBottom) + line,
          );

          expect(grown).toBeCloseTo(single, 6);
          expect(border + Number(paddingTop)).toBeCloseTo((single - line) / 2, 6);
          expect(Number(paddingTop)).toBeGreaterThanOrEqual(padding);
        });

        it(`on Android ${named}: the single-line box's own padding and line, centred as it is`, () => {
          expect(grownAsOneLine(undefined, one, drawn, 'android')).toEqual({
            textAlignVertical: 'center',
          });
        });
      }

  it('pads under a title for the capped scale its words draw at, not the device’s', () => {
    const most = underTitle(22);
    const one = {
      minHeight: BOX_FIELD.minHeight,
      borderWidth: BOX_FIELD.borderWidth,
      paddingVertical: tokens.spaceSm,
      fontSize: CONTROL_TEXT_SIZE,
    };

    expect(drawnScale(2, most)).toBe(22 / CONTROL_TEXT_SIZE);
    expect(grownAsOneLine(undefined, one, drawnScale(2, most), 'ios').paddingTop).not.toBe(
      grownAsOneLine(undefined, one, 2, 'ios').paddingTop,
    );
  });

  it('takes the box, border and padding TextField draws, and the scale it caps', () => {
    expect(box).toMatch(/useDrawnSize\(own, rest\.maxFontSizeMultiplier\)/);
    expect(box).toMatch(/fieldStyles\.input, focusEdge\(focused, wrong\), own\]/);
    expect(field).toMatch(/useDrawnSize\(style, rest\.maxFontSizeMultiplier\)/);
    expect(box).toContain('field: { ...BOX_FIELD,');
    expect(box).toContain('fieldLit: BOX_FIELD_LIT');
  });

  it('leaves the demo no box of its own', () => {
    expect(demo).not.toMatch(/TypedBox|typedBox|grownBox|GrownBox/);
  });
});

describe('the guests demo types into the product’s TextField (sc-122220)', () => {
  it('draws the review card’s Full name as a TextField with grows', () => {
    expect(demo).toMatch(/<TextField\s+grows={grows \|\| undefined}/);
  });

  it.each(guestsFiles)('draws no BoxField in %s', (name) => {
    expect(readFileSync(join(guestsDemo, name), 'utf8')).not.toMatch(/\bBoxField\b/);
  });
});
