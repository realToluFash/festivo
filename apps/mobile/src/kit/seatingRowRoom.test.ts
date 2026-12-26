import { describe, expect, it } from 'vitest';

import { editBeside } from './seatingRowRoom.ts';

describe('Edit beside a section’s words (sc-209767)', () => {
  const row = 267;

  it('stays beside them until every width is measured', () => {
    expect(editBeside({ row: 0, word: 150, edit: 90 })).toBe(true);
    expect(editBeside({ row, word: 0, edit: 90 })).toBe(true);
    expect(editBeside({ row, word: 150, edit: 0 })).toBe(true);
  });

  it('goes under them once the widest word would split', () => {
    const room = row - 32 - 12 - 91;

    expect(editBeside({ row, word: room - 1, edit: 90 })).toBe(true);
    expect(editBeside({ row, word: room, edit: 90 })).toBe(false);
  });

  it('counts a short label at its 48 target', () => {
    const room = row - 32 - 12 - 48;

    expect(editBeside({ row, word: room - 1, edit: 28 })).toBe(true);
    expect(editBeside({ row, word: room, edit: 28 })).toBe(false);
  });
});
