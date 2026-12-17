import { describe, expect, it } from 'vitest';

import { startOf } from './MessagesModel.ts';
import { manyRowLineOf, reachViewOf } from './Reach.ts';
import { W } from './MessagesWords.ts';

describe("All messages' row reads the head's Reached {n} of {m} (sc-3966, qa6's #185172)", () => {
  it('gives Parking the count of people reached, never how many did not get it', () => {
    const m = startOf(null, true);

    expect(manyRowLineOf(m, 'parking')).toBe(`${W.toAllGuests} · Reached 131 of 142`);
    expect(manyRowLineOf(m, 'parking')).not.toMatch(/didn’t get it/u);
  });

  it('matches the head of Who it reached, so a resend or a mark moves both', () => {
    const m = startOf('whatsAppRead', true);

    expect(manyRowLineOf(m, 'receipts')).toBe(
      `${W.toAllGuests} · ${reachViewOf(m, 'receipts').title}`,
    );
    expect(manyRowLineOf(m, 'receipts')).toMatch(/Reached \d+ of 142$/u);
  });

  it('keeps No recipients remain once every guest has gone', () => {
    expect(manyRowLineOf(startOf('followGone', true), 'parking')).toBe(
      `${W.toAllGuests} · ${W.noRecipientsLeft}`,
    );
  });
});
