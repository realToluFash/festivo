import { describe, expect, it } from 'vitest';

import { GROWN_LINE } from '../../components/grownField.ts';
import { BOX_HEIGHT, grownBox } from './GrownBox.ts';

describe('a wrapping Full name at one line', () => {
  it.each([
    [false, 1.5],
    [true, 2],
  ])('centres its words in the 52 box as Email does (lit %s)', (lit, border) => {
    const { paddingTop, paddingBottom } = grownBox(lit, 1);
    const top = border + Number(paddingTop);

    expect(top + GROWN_LINE / 2).toBe(BOX_HEIGHT / 2);
    expect(2 * border + Number(paddingTop) + Number(paddingBottom) + GROWN_LINE).toBe(BOX_HEIGHT);
  });
});
