import type { PickedPerson } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { type Part, nextIn, peopleOf, restAfter, spanOf, waitingIn } from './addingGuestsRest.ts';

const pick = (many: number): PickedPerson[] =>
  Array.from({ length: many }, (_unused, at) => ({
    name: `Guest ${at + 1}`,
    numbers: [],
    email: null,
  }));

function through(part: Part | null): [first: string | undefined, many: number][] {
  if (part == null) return [];
  const people = peopleOf(part);

  return [[people[0]?.name, people.length], ...through(restAfter(part, people.length))];
}

describe('a pick longer than one review holds (AG-04)', () => {
  it('is reviewed 250 at a time, in the order picked, everybody once', () => {
    expect(through({ people: pick(501), from: 0 })).toEqual([
      ['Guest 1', 250],
      ['Guest 251', 250],
      ['Guest 501', 1],
    ]);
    expect(through({ people: pick(250), from: 0 })).toEqual([['Guest 1', 250]]);
  });

  it('knows where a review stands and who comes after it', () => {
    const people = pick(712);

    expect(spanOf({ people, from: 0 })).toEqual({ start: 1, end: 250, picked: 712, after: 462 });
    expect(spanOf({ people, from: 500 })).toEqual({ start: 501, end: 712, picked: 712, after: 0 });
    expect(waitingIn(null)).toBe(0);
  });

  it('counts who was reviewed and not added as left out, removed rows with them', () => {
    const rest = restAfter({ people: pick(312), from: 0 }, 249);
    if (rest == null) throw new Error('62 are still to review.');

    expect([rest.added, rest.leftOut, waitingIn(rest), nextIn(rest)]).toEqual([249, 1, 62, 62]);
    expect(nextIn({ people: pick(712), from: 250, added: 250, leftOut: 0 })).toBe(250);
  });
});
