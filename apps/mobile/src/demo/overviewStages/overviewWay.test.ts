import { describe, expect, it } from 'vitest';

import { overviewNow } from './overviewWay.ts';

const wedding = {
  id: 'evt-wed-4',
  startsAt: '2026-11-05T17:00:00Z',
  endsAt: '2026-11-07T15:00:00Z',
};

describe('the approved Overview an event opens', () => {
  it.each([
    ['2026-10-24T08:41:00Z', 'planning'],
    ['2026-11-05T17:00:00Z', 'day'],
    ['2026-11-07T14:59:59Z', 'day'],
    ['2026-11-07T15:00:00Z', 'finished'],
  ])('at %s is the wedding’s %s', (now, state) => {
    expect(overviewNow(wedding, new Date(now))).toBe(`/demo/overview-stages?state=${state}`);
  });

  it('is none for an event it has no pages for', () => {
    expect(overviewNow({ ...wedding, id: 'evt-ireti-2' }, new Date(wedding.startsAt))).toBeNull();
  });
});
