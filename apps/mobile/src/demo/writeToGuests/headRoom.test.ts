import { describe, expect, it } from 'vitest';

import { headStays } from './headRoom.ts';

describe('what is held over the list of messages', () => {
  it('stays until it is measured', () => {
    expect(headStays({ frame: null, head: 300, foot: 90, scale: 3.571 })).toBe(true);
    expect(headStays({ frame: 600, head: null, foot: 90, scale: 3.571 })).toBe(true);
  });

  it('stays where a whole closed row is left over the foot, and goes where it is not', () => {
    const small = { frame: 600, foot: 90 };

    expect(headStays({ ...small, head: 200, scale: 1.786 })).toBe(true);
    expect(headStays({ ...small, head: 380, scale: 3.571 })).toBe(false);
    expect(headStays({ frame: 1064, foot: 0, head: 620, scale: 3.571 })).toBe(true);
  });
});
