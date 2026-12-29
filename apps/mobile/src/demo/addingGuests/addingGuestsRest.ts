import { MOST_PICKED, type PickedPerson } from '@soirely/domain';

/** Where in a pick a review starts: it takes the next ones in the order they were picked, as many as one review holds. */
export interface Part {
  people: readonly PickedPerson[];
  from: number;
}

/** What is left of a pick once a review of it is saved, with what that review came to. */
export interface Rest extends Part {
  added: number;
  leftOut: number;
}

export interface Span {
  start: number;
  end: number;
  picked: number;
  after: number;
}

export function spanOf({ people, from }: Part): Span {
  const end = Math.min(people.length, from + MOST_PICKED);

  return { start: from + 1, end, picked: people.length, after: people.length - end };
}

export function peopleOf({ people, from }: Part): readonly PickedPerson[] {
  return people.slice(from, from + MOST_PICKED);
}

export function waitingIn(part: Part | null): number {
  return part == null ? 0 : part.people.length - part.from;
}

export function nextIn(rest: Rest): number {
  return Math.min(MOST_PICKED, waitingIn(rest));
}

/** Everybody a review began with and did not add was left out of it, whether they were removed or never included. */
export function restAfter(part: Part, added: number): Rest | null {
  const { end, after } = spanOf(part);

  return after === 0
    ? null
    : { people: part.people, from: end, added, leftOut: end - part.from - added };
}
