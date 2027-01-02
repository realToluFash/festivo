import { describe, expect, it } from 'vitest';

import { inRosterOrder } from './rosterOrder.ts';

const order = (people: readonly (readonly [string, string | null])[]) =>
  inRosterOrder(
    people.map(([name, from]) => ({ name, from })),
    (one) => one.from,
  ).map((one) => one.name);

describe('the roster’s order (sc-3906)', () => {
  it('sorts by start, then name, with nobody on a shift last', () => {
    expect(
      order([
        ['Ada', null],
        ['Sade', '16:00'],
        ['Bola', '16:00'],
        ['Tayo', '15:00'],
      ]),
    ).toEqual(['Tayo', 'Bola', 'Sade', 'Ada']);
  });

  it('puts a start after midnight after the evening’s', () => {
    expect(
      order([
        ['Late', '00:30'],
        ['Early', '16:00'],
      ]),
    ).toEqual(['Early', 'Late']);
  });

  it('sorts starts that name their days by date', () => {
    expect(
      order([
        ['Saturday', 'Sat 7 Nov, 10:00'],
        ['Thursday', 'Thu 5 Nov, 16:00'],
      ]),
    ).toEqual(['Thursday', 'Saturday']);
  });
});
