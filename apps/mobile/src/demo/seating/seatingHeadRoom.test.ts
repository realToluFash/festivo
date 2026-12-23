import { describe, expect, it } from 'vitest';

import { headGivesWay } from './seatingHeadRoom.ts';

describe('Seating’s header on an Android tablet on its side, the keys up (sc-202774)', () => {
  it('stays with nobody else on the plan at 200% text, its one row leaving room for Name', () => {
    expect(headGivesWay(209, 80, 105)).toBe(false);
  });

  it('gives way with a colleague on the plan at 200% text, its three rows leaving too little', () => {
    expect(headGivesWay(209, 187, 105)).toBe(true);
    expect(headGivesWay(256, 187, 105)).toBe(true);
  });

  it('stays while the keys are down, and until the field is measured', () => {
    expect(headGivesWay(null, 187, 105)).toBe(false);
    expect(headGivesWay(209, 187, 0)).toBe(false);
  });
});
