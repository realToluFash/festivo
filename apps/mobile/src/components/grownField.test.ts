import { describe, expect, it } from 'vitest';

import { GROWN_LINE, grownField } from './grownField.ts';

function drawn(style: ReturnType<typeof grownField>, border: number, lines: number) {
  return 2 * border + Number(style.paddingTop) + Number(style.paddingBottom) + GROWN_LINE * lines;
}

describe('a growing field at one line is the single-line field’s height (sc-7579)', () => {
  it('comes to 48 unfocused, with its 1pt border', () => {
    expect(drawn(grownField(6, 48, 1, 1), 1, 1)).toBe(48);
  });

  it('comes to 48 focused, with its 2pt border', () => {
    expect(drawn(grownField(6, 48, 2, 1), 2, 1)).toBe(48);
  });

  it('shows its last line whole at its most lines, border included', () => {
    for (const [lines, border] of [
      [6, 1],
      [6, 2],
      [4, 1],
      [4, 2],
    ] as const) {
      expect(grownField(lines, 48, border, 1).maxHeight).toBe(
        drawn(grownField(lines, 48, border, 1), border, lines),
      );
    }
  });
});

describe('a field that grows to every line its text needs (sc-7579, #109892)', () => {
  it('has no most height, so a long name is never cut', () => {
    expect(grownField(undefined, 48, 1, 1)).not.toHaveProperty('maxHeight');
  });
});
