import { describe, expect, it } from 'vitest';

import { HEARD_AGAIN_AT, heardAgain } from './countdownHeard.ts';

/** What a screen reader hears from a countdown that shows at `first` and counts each second to 1: its own second as it shows, then whatever `heardAgain` adds. */
function heard(first: number, { cancelAt }: { cancelAt?: number } = {}): number[] {
  const said = [first];
  let before = first;
  let cancelled = false;
  for (let now = first - 1; now >= 1; now -= 1) {
    if (now === cancelAt) cancelled = true;
    if (heardAgain(before, now, cancelled)) said.push(HEARD_AGAIN_AT);
    before = now;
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

  it('says nothing at 5 after a Cancel before 5', () => {
    for (const cancelAt of [9, 8, 7, 6]) expect(heard(10, { cancelAt })).toEqual([10]);
  });

  it('says 5 once when a second is skipped past it', () => {
    expect(heardAgain(7, 4, false)).toBe(true);
    expect(heardAgain(4, 3, false)).toBe(false);
  });
});
