import type { SeatingTable } from '@soirely/api-client';
import type { FloorItem } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { lettersBox, nameAt, wordsApart, wordsAt } from './seatingRoomWords.ts';

const table = (one: Partial<SeatingTable>): FloorItem => ({
  kind: 'table',
  one: {
    id: 't1',
    name: 'Table 1',
    sectionId: null,
    shape: 'round',
    seats: 10,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: 500,
    yCm: 400,
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
    ...one,
  },
});

describe('a table name from 50%', () => {
  it('sits on the table when it fits there', () => {
    expect(nameAt(table({}), 'Table 1', 300, 0.5, 900)).toBe(300);
  });

  it('goes below the table, past its chairs, when it does not fit on it', () => {
    const below = nameAt(table({ widthCm: 60, lengthCm: 60 }), 'Table 1', 300, 0.5, 900);

    expect(below).toBeGreaterThan(300 + 30 * 0.5);
  });

  it('goes above the table when below would cross the bottom wall', () => {
    expect(nameAt(table({ widthCm: 60, lengthCm: 60 }), 'Table 1', 300, 0.5, 320)).toBeLessThan(
      300,
    );
  });
});

describe('a zoomed-out table words', () => {
  it('sit below the table, and above it near the bottom wall', () => {
    expect(wordsAt(table({}), 200, 0.2, 900)).toBeGreaterThan(200);
    expect(wordsAt(table({}), 200, 0.2, 230)).toBeLessThan(200);
  });

  it('keep clear of a colleague ring about the table', () => {
    expect(wordsAt(table({}), 200, 0.2, 900, 60)).toBe(200 + 60 + 12);
  });
});

describe('words apart', () => {
  it('holds when no two words meet', () => {
    expect(wordsApart([lettersBox(100, 100, 'Table 1'), lettersBox(100, 125, '8 of 10')], [])).toBe(
      true,
    );
  });

  it('fails when two words meet', () => {
    expect(wordsApart([lettersBox(100, 100, 'Table 1'), lettersBox(110, 104, 'Table 2')], [])).toBe(
      false,
    );
  });

  it('fails when a colleague ring runs through a word, not when the word sits inside it', () => {
    const ring = { x: 50, y: 50, w: 200, h: 200, round: false };

    expect(wordsApart([lettersBox(50, 100, 'Table 1')], [ring])).toBe(false);
    expect(wordsApart([lettersBox(150, 150, 'Table 1')], [ring])).toBe(true);
  });
});
