import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { BOX_FIELD, BOX_FIELD_LIT } from './boxField.ts';
import { GROWN_LINE, drawnScale, grownField } from './grownField.ts';
import { CONTROL_TEXT_SIZE, capUnderTitle } from '../layout/textSize.ts';

const SCALES = [1, 1.3, 2];
const TITLES = [null, 22, 34];
const BORDERS = [
  ['plain', BOX_FIELD.borderWidth],
  ['focused or wrong', BOX_FIELD_LIT.borderWidth],
] as const;

const field = readFileSync(join('src', 'components', 'Field.tsx'), 'utf8');
const box = readFileSync(join('src', 'components', 'MomentPick.tsx'), 'utf8');
const demo = readFileSync(join('src', 'demo', 'guests', 'GuestEdit.tsx'), 'utf8');

function underTitle(title: number | null): number | undefined {
  return title == null ? undefined : capUnderTitle(title, CONTROL_TEXT_SIZE);
}

describe('a BoxField with grows at one line is a BoxField without it (sc-113128)', () => {
  for (const scale of SCALES)
    for (const title of TITLES)
      for (const [state, border] of BORDERS)
        it(`at ${scale}, ${title == null ? 'with no title' : `under a ${title} title`}, ${state}`, () => {
          const drawn = drawnScale(scale, underTitle(title));
          const line = GROWN_LINE * drawn;
          const { paddingTop, paddingBottom } = grownField(
            undefined,
            BOX_FIELD.minHeight,
            border,
            drawn,
          );

          expect(2 * border + Number(paddingTop) + Number(paddingBottom) + line).toBe(
            BOX_FIELD.minHeight,
          );
          expect(border + Number(paddingTop) + line / 2).toBe(BOX_FIELD.minHeight / 2);
        });

  it('pads under a title for the capped scale its words draw at, not the device’s', () => {
    const most = underTitle(22);

    expect(drawnScale(2, most)).toBe(22 / CONTROL_TEXT_SIZE);
    expect(
      grownField(undefined, BOX_FIELD.minHeight, BOX_FIELD.borderWidth, drawnScale(2, most))
        .paddingTop,
    ).not.toBe(grownField(undefined, BOX_FIELD.minHeight, BOX_FIELD.borderWidth, 2).paddingTop);
  });

  it('takes the box and border TextField draws, and the scale it caps', () => {
    expect(field).toMatch(
      /grownIn\(\s*grows,\s*\[styles\.input, focusEdge\(focused, wrong\), style\],/,
    );
    expect(field).toContain('drawnScale(fontScale, most)');
    expect(box).toContain('field: { ...BOX_FIELD,');
    expect(box).toContain('fieldLit: BOX_FIELD_LIT');
  });

  it('leaves the demo no box of its own', () => {
    expect(demo).not.toMatch(/TypedBox|typedBox|grownBox|GrownBox/);
    expect(demo).toMatch(/<BoxField\s+grows={grows \|\| undefined}/);
  });
});
