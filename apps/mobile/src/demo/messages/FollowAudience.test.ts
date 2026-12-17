import { describe, expect, it } from 'vitest';

import { FOLLOW_AUDIENCE_STATES, LONG_GROUP } from './FollowAudience.ts';
import { type Messages, followChip, reduce, resultOf, startOf } from './MessagesModel.ts';
import { W } from './MessagesWords.ts';

function changed(m: Messages): Messages {
  return reduce(reduce(m, { type: 'send' }), { type: 'changeIt' });
}

describe('a follow-up to conditions or a group shows To once (sc-188197)', () => {
  it('names the original audience and its count in the chip, never To', () => {
    const who = startOf('followUpWho', false).draft;
    const group = startOf('followUpGroup', false).draft;
    if (who == null || group == null) throw new Error('no follow-up');

    expect(followChip(who)).toBe(`Guests who… Has an email address · ${resultOf(who).count}`);
    expect(followChip(group)).toBe(
      `Guests who… Is in group: ${LONG_GROUP} · ${resultOf(group).count}`,
    );
    expect(resultOf(group).count).toBeGreaterThan(0);
    expect(LONG_GROUP).toHaveLength(60);
  });

  it.each(FOLLOW_AUDIENCE_STATES)('%s: Change it brings back the same chip and words', (state) => {
    const before = startOf(state, false);
    const after = changed(before);
    if (before.draft == null || after.draft == null) throw new Error('no follow-up');

    expect(after.draft.step).toBe('write');
    expect(after.draft.body).toBe(before.draft.body);
    expect(followChip(after.draft)).toBe(followChip(before.draft));
    expect(followChip(after.draft).startsWith(W.to)).toBe(false);
  });

  it('keeps the audience when Write a follow-up opens under a sent one', () => {
    const sent = startOf('followUpWho', false);
    const earlier = sent.thread?.earlier[0];
    if (earlier == null) throw new Error('no sent message');
    const m: Messages = {
      ...sent,
      thread: sent.thread == null ? null : { ...sent.thread, earlier: [] },
      draft: earlier,
    };
    const next = reduce(m, { type: 'followUp', base: null });

    expect(next.draft?.audience).toEqual(earlier.audience);
    expect(next.draft == null ? '' : followChip(next.draft)).toBe(followChip(earlier));
  });
});
