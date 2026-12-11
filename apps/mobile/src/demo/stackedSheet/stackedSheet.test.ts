import { describe, expect, it } from 'vitest';

import { heldInSheet, STACKED_SHEET_DROP, stepInsets } from './stackedSheet.ts';

describe('a demo step sheet stacked on a sheet (sc-145612)', () => {
  const insets = { top: 24, right: 0, bottom: 20, left: 0 };

  it('reads a frame shorter than the window as held in a sheet', () => {
    expect(heldInSheet(980, 1024)).toBe(true);
    expect(heldInSheet(1024, 1024)).toBe(false);
    expect(heldInSheet(1023.5, 1024)).toBe(false);
    expect(heldInSheet(0, 1024)).toBe(false);
  });

  it('moves only the top inset, and only when stacked', () => {
    expect(stepInsets(insets, false)).toBe(insets);
    expect(stepInsets(insets, true)).toEqual({ ...insets, top: 24 + STACKED_SHEET_DROP });
  });
});
