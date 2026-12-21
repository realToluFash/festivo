import { describe, expect, it } from 'vitest';

import { FOLLOW_NOBODY_STATES, LONG_GROUP } from './FollowAudience.ts';
import {
  LAST_FOLLOW_UP,
  composerFollowOf,
  followChip,
  resultOf,
  startOf,
} from './MessagesModel.ts';

describe('a follow-up to a group with nobody left names the group with no count (sc-191106)', () => {
  it.each(FOLLOW_NOBODY_STATES)(
    '%s: the chip keeps the whole audience and drops the count',
    (state) => {
      const sent = startOf(state, false).draft;
      if (sent == null) throw new Error('no sent message');

      expect(sent.step).toBe('sent');
      expect(composerFollowOf(sent)).toBe(0);
      expect(followChip(sent)).toBe(`Guests who… Is in group: ${LONG_GROUP}`);
      expect(followChip(sent)).not.toMatch(/ · \d|·\s*$/);
    },
  );

  it('keeps the sent message’s own receipts', () => {
    const sent = startOf('followGroupGone', false).draft;
    if (sent == null) throw new Error('no sent message');

    expect(resultOf(sent).count).toBeGreaterThan(0);
  });

  it('keeps the follow-up as typed only once Soirely has refused it', () => {
    expect(startOf('followGroupGone', false).followRefused).toBeUndefined();
    expect(startOf('followGroupRefused', false).followRefused).toBe(LAST_FOLLOW_UP);
  });

  it('counts the guests left once one returns', () => {
    const sent = startOf('followGroupGone', false).draft;
    if (sent == null) throw new Error('no sent message');
    const back = { ...sent, followLeft: 1 };

    expect(composerFollowOf(back)).toBe(1);
    expect(followChip(back)).toBe(`Guests who… Is in group: ${LONG_GROUP}\u00a0·\u00a01`);
  });
});
