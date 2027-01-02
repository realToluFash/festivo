import { describe, expect, it } from 'vitest';

import { AMARA, KWAME, TALKS } from './talkSample.ts';
import {
  answeredTalk,
  arrivedTalk,
  byDay,
  dayOfDone,
  isOnItsWay,
  settledTalk,
  waitingIn,
} from './talks.ts';

const NOW = '2026-10-24T08:41:00Z';

describe('a guest’s conversation (sc-213302)', () => {
  it('counts who waits for an answer apart from who no guest was found for', () => {
    expect(waitingIn(TALKS)).toEqual({ guests: 1, unmatched: 1 });
    expect(waitingIn(TALKS.map((one) => settledTalk(one, true, NOW)))).toEqual({
      guests: 0,
      unmatched: 0,
    });
  });

  it('stops waiting once it is answered, and the answer arrives after it was sent', () => {
    const answered = answeredTalk(AMARA, '  Of course.  ', NOW);

    expect([answered.waiting, answered.entries.at(-1)]).toEqual([
      false,
      expect.objectContaining({ kind: 'answer', words: 'Of course.', at: NOW, by: AMARA.by }),
    ]);
    expect([isOnItsWay(answered), isOnItsWay(arrivedTalk(answered))]).toEqual([true, false]);
  });

  it('is marked as done and as waiting again', () => {
    const done = settledTalk(AMARA, true, NOW);

    expect([done.waiting, done.done?.at]).toEqual([false, NOW]);
    expect(settledTalk(done, false, NOW)).toMatchObject({ waiting: true, done: null });
  });

  it('keeps to the days of the event’s clock', () => {
    const at = (one: string) => one;
    const entries = ['2026-10-23T22:30:00Z', '2026-10-23T23:30:00Z', '2026-10-24T08:00:00Z'];

    expect(byDay(entries, 'Europe/London', at).map(({ day }) => day)).toEqual([
      '2026-10-23',
      '2026-10-24',
    ]);
    expect(byDay(entries, 'UTC', at).map((one) => one.entries.length)).toEqual([2, 1]);
  });

  it('says who finished it under the last day there was', () => {
    const days = byDay(KWAME.entries, 'Europe/London', ({ at }) => at);

    expect(dayOfDone(days, NOW, 'Europe/London')).toBe(days.length - 1);
  });
});
