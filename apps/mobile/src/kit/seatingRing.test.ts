import type { FloorItem } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { LIT_PAD, colleagueReach, colleagueRing, litHalf } from './seatingRing.ts';
import { lettersBox, nameAt } from './seatingRoomWords.ts';

const table: FloorItem = {
  kind: 'table',
  one: {
    id: 't2',
    name: 'Table 2',
    sectionId: null,
    shape: 'round',
    seats: 10,
    widthCm: 150,
    lengthCm: 150,
    endSeats: 0,
    rotation: 0,
    xCm: 500,
    yCm: 400,
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
  },
};

describe('a colleague’s ring at 55% (sc-60716)', () => {
  const v = { s: 0.275, ox: 0, oy: 0 };

  it('runs between the chairs and the name below them, as the demo draws it', () => {
    const ring = colleagueReach(table, v, false);
    const y = nameAt(table, 'Table 2', 400 * v.s, v.s, 1200 * v.s);
    const letters = lettersBox(500 * v.s, y, 'Table 2');

    expect(ring.y + ring.h).toBeLessThan(letters.y + letters.h / 2);
    expect(ring.y + ring.h).toBeLessThanOrEqual(y);
  });

  it('opens out to the lit tint when the table is chosen', () => {
    expect(colleagueReach(table, v, true).h - colleagueReach(table, v, false).h).toBe(16);
  });
});

describe('several colleagues’ rings on one item (sc-140932)', () => {
  it('steps each ring 5 px outside the last, the same on screen at every zoom', () => {
    for (const s of [0.15, 0.275, 0.6, 1.2]) {
      const first = colleagueRing(table, s, false, 0).gw;

      expect(colleagueRing(table, s, false, 1).gw - first).toBe(5);
      expect(colleagueRing(table, s, false, 4).gw - first).toBe(20);
    }
  });

  it('starts every colleague’s ring outside your own green Tint when you chose the item too', () => {
    for (const s of [0.15, 0.275]) {
      const [half] = litHalf(table, s >= 0.25);
      const tint = half * s + LIT_PAD;

      expect(colleagueRing(table, s, true, 0).gw).toBeGreaterThan(tint);
      expect(colleagueRing(table, s, true, 2).gw - colleagueRing(table, s, true, 0).gw).toBe(10);
    }
  });
});
