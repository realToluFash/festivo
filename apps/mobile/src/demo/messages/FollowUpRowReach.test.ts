import { describe, expect, it } from 'vitest';

import { type Messages, draftLine, ownThreads, reduce, startOf } from './MessagesModel.ts';

const lineOf = (m: Messages, id: string) => {
  const own = ownThreads(m).find((one) => one.id === id);

  return own == null ? undefined : draftLine(own.draft, own.thread);
};

describe('a typed follow-up leaves the sent message’s reach on its row (sc-186623)', () => {
  it('keeps Dinner starts at seven’s line while its follow-up is typed', () => {
    const before = lineOf(startOf('newCancelledInNew', true), 'new-1');
    const typed = startOf('newCancelledInFollowUp', true);

    expect(before).toMatch(/^To .+ · Reached \d+ of \d+$/);
    expect(lineOf(typed, 'new-1')).toBe(before);
    expect(lineOf(typed, 'new-1')).not.toContain('not sent yet');
  });

  it('keeps it with the follow-up set aside, and the words come back with it', () => {
    const typed = startOf('newCancelledInFollowUp', true);
    const before = lineOf(typed, 'new-1');
    const aside = reduce(typed, { type: 'openThread', id: 'new-2' });

    expect(lineOf(aside, 'new-1')).toBe(before);
    expect(reduce(aside, { type: 'openThread', id: 'new-1' }).draft?.body).toBe(typed.draft?.body);
  });

  it('keeps it through Send and its check, and says Follow-up from the countdown on', () => {
    const typed = startOf('newCancelledInFollowUp', true);
    const before = lineOf(typed, 'new-1');
    const checked = reduce(typed, { type: 'send' });

    expect(checked.draft?.step).not.toBe('countdown');
    expect(lineOf(checked, 'new-1')).toBe(before);

    let counting = reduce(checked, { type: 'confirm' });

    expect(lineOf(counting, 'new-1')).toBe(before);
    for (let i = 0; i < 30 && counting.draft?.step === 'check'; i += 1)
      counting = reduce(counting, { type: 'tick' });

    expect(counting.draft?.step).toBe('countdown');
    expect(lineOf(counting, 'new-1')).toMatch(/^Follow-up · Sending in \d+…$/);
  });

  it('leaves a New message with words to say not sent yet', () => {
    expect(lineOf(startOf('newCancelledInNew', true), 'new-3')).toMatch(/· not sent yet$/);
  });
});
