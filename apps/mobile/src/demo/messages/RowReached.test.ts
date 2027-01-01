import { describe, expect, it } from 'vitest';

import { startOf } from './MessagesModel.ts';
import { manyRowLineOf, manyRowMissedOf, reachViewOf, reduceReach } from './Reach.ts';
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

  it('counts its Not reached tag from the same view, so line and tag add up to the audience', () => {
    const m = startOf(null, true);
    expect(manyRowLineOf(m, 'parking')).toBe(`${W.toAllGuests} · Reached 131 of 142`);
    expect(manyRowMissedOf(m, 'parking')).toBe(11);

    const told = startOf('told', true);
    expect(manyRowLineOf(told, 'parking')).toBe(`${W.toAllGuests} · Reached 132 of 142`);
    expect(manyRowMissedOf(told, 'parking')).toBe(10);

    const undone = reduceReach(told, { type: 'undoTold', key: 'amaka' });
    expect(manyRowLineOf(undone, 'parking')).toBe(`${W.toAllGuests} · Reached 131 of 142`);
    expect(manyRowMissedOf(undone, 'parking')).toBe(11);
  });

  it('moves the receipts tag with its line', () => {
    const m = startOf('whatsAppRead', true);
    const reached = Number(/Reached (\d+) of 142$/u.exec(manyRowLineOf(m, 'receipts'))?.[1]);
    expect(reached + manyRowMissedOf(m, 'receipts')).toBe(142);
  });

  it('keeps No recipients remain once every guest has gone', () => {
    expect(manyRowLineOf(startOf('followGone', true), 'parking')).toBe(
      `${W.toAllGuests} · ${W.noRecipientsLeft}`,
    );
  });
});
