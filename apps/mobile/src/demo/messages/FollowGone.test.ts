import { describe, expect, it } from 'vitest';

import { MESSAGES_STATES, startOf } from './MessagesModel.ts';
import { parkingLeftOf } from './Reach.ts';

describe('a follow-up counts only guests still on the list (sc-178356)', () => {
  it('ends the states with the fewer and the nobody-left follow-ups', () => {
    expect(MESSAGES_STATES.slice(-2)).toEqual(['followFewer', 'followGone']);
  });

  it('counts the guests left once two have gone', () => {
    const m = startOf('followFewer', false);

    expect(m.open).toEqual({ kind: 'many', key: 'parking' });
    expect(parkingLeftOf(m)).toBe(140);
  });

  it('counts nobody once every guest it went to has gone', () => {
    expect(parkingLeftOf(startOf('followGone', true))).toBe(0);
  });

  it('counts everyone while all are still on the list', () => {
    expect(parkingLeftOf(startOf('manyNeedsYou', false))).toBe(142);
  });
});
