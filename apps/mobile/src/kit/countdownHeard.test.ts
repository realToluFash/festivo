import { describe, expect, it } from 'vitest';

import { HEARD_AGAIN_AT, countdownHeard } from './countdownHeard.ts';

/** What a screen reader hears from a countdown that shows at `first` and counts each second to 1: its own second as it shows, then 5 whenever `countdownHeard` says so. A Cancel pressed at `cancelAt` holds the reading until its answer; one refused lets it go to the second the clock reads then, `refusedAt`, and one never refused stops the message. */
function heard(
  first: number,
  { cancelAt, refusedAt }: { cancelAt?: number; refusedAt?: number } = {},
): number[] {
  const said = [first];
  const hearing = countdownHeard(first);
  const at = (now: number, cancelOut: boolean) => {
    if (hearing(now, cancelOut)) said.push(HEARD_AGAIN_AT);
  };
  for (let now = first - 1; now >= 1; now -= 1) {
    if (now === cancelAt) {
      at(now, true);
      if (refusedAt == null) return said;
      for (now = refusedAt; now >= 1; now -= 1) at(now, false);

      return said;
    }
    at(now, false);
  }

  return said;
}

describe('the countdown heard again at 5 in the app (sc-166073)', () => {
  it('is said at 10 and at 5, and at no second between them or after 5', () => {
    expect(heard(10)).toEqual([10, 5]);
  });

  it('is said once with its own reading, then at 5, when it first shows between 6 and 9', () => {
    for (const first of [6, 7, 8, 9]) expect(heard(first)).toEqual([first, 5]);
  });

  it('is said once and not at 5 when it first shows at 5 or below', () => {
    for (const first of [5, 4, 3, 2, 1]) expect(heard(first)).toEqual([first]);
  });

  it('says nothing at 5 after a Cancel before 5 that stops the message', () => {
    for (const cancelAt of [9, 8, 7, 6]) expect(heard(10, { cancelAt })).toEqual([10]);
  });

  it('says 5 at 5 after a refused Cancel that carries on above 5', () => {
    expect(heard(10, { cancelAt: 9, refusedAt: 9 })).toEqual([10, 5]);
    expect(heard(10, { cancelAt: 9, refusedAt: 6 })).toEqual([10, 5]);
    expect(heard(10, { cancelAt: 6, refusedAt: 6 })).toEqual([10, 5]);
  });

  it('says nothing more after a refused Cancel that carries on at 5 or below', () => {
    expect(heard(10, { cancelAt: 9, refusedAt: 5 })).toEqual([10]);
    expect(heard(10, { cancelAt: 9, refusedAt: 4 })).toEqual([10]);
  });

  it('says nothing when the reading jumps past 5 without stopping on it', () => {
    const hearing = countdownHeard(8);
    expect(hearing(2, false)).toBe(false);
    expect(hearing(1, false)).toBe(false);
  });

  it('says 5 only once, however often the same reading is looked at again', () => {
    const hearing = countdownHeard(6);
    expect(hearing(5, false)).toBe(true);
    expect(hearing(5, false)).toBe(false);
  });
});
