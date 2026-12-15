import { describe, expect, it } from 'vitest';

import { plainInvite, startOf } from './MessagesModel.ts';
import { inviteReceiptOf, inviteRowLineOf, reachViewOf, receiptWordsOf } from './Reach.ts';
import { W } from './MessagesWords.ts';

describe('an invitation whose every guest has since gone (sc-174692)', () => {
  it('reads No recipients remain on the guest list in Who it reached, with no filter, rows or Resend', () => {
    const view = reachViewOf(startOf('invitedGoneReached', false), 'invite');

    expect(view).toMatchObject({
      title: 'No recipients remain on the guest list',
      gone: true,
      filter: false,
      groups: [],
      parts: [],
      resend: 0,
    });
  });

  it('counts as before while anyone is left', () => {
    const view = reachViewOf(startOf('invitedReached', false), 'invite');

    expect(view.gone).toBe(false);
    expect(view.title).toBe('Reached 140 of 142');
  });

  it('puts the line in the receipt in place of the count, and drops the now Invited line', () => {
    expect(inviteReceiptOf(startOf('invitedGone', false))).toEqual({
      gone: true,
      nowInvited: null,
    });
    expect(receiptWordsOf(140, 142, 'Seen by 3', true)).toBe(
      'No recipients remain on the guest list',
    );
  });

  it('keeps the count and the now Invited line while anyone is left', () => {
    const receipt = inviteReceiptOf(startOf('invited', false));

    expect(receipt.gone).toBe(false);
    expect(receipt.nowInvited).not.toBeNull();
    expect(receiptWordsOf(140, 142, 'Seen by 3', false)).toBe('Reached 140 of 142 · Seen by 3');
  });

  it('puts the line on the All messages row', () => {
    expect(inviteRowLineOf(startOf('invitedGone', false))).toBe(
      `${W.toAllGuests} · No recipients remain on the guest list`,
    );
    expect(inviteRowLineOf(startOf('invited', false))).toMatch(/Reached 140 of 142$/u);
    expect(W.noRecipientsLeft).not.toMatch(/\d/u);
  });

  it("draws Soirely's card as Invitation alone, in the conversation and beside Who it reached", () => {
    expect(plainInvite(startOf('invitedGone', false))).toBe(true);
    expect(plainInvite(startOf('invitedGoneReached', true))).toBe(true);
    expect(plainInvite(startOf('invited', false))).toBe(false);
  });
});
