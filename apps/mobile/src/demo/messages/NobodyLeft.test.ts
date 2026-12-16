import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { startOf } from './MessagesModel.ts';
import {
  inviteCardOf,
  inviteReceiptOf,
  inviteRowLineOf,
  reachViewOf,
  receiptWordsOf,
} from './Reach.ts';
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

  it('gives a change’s notice its count alone, since nothing counts a look on the page (sc-4330)', () => {
    expect(receiptWordsOf(128, 130, null, false)).toBe('Reached 128 of 130');
  });

  it('puts the line on the All messages row', () => {
    expect(inviteRowLineOf(startOf('invitedGone', false))).toBe(
      `${W.toAllGuests} · No recipients remain on the guest list`,
    );
    expect(inviteRowLineOf(startOf('invited', false))).toMatch(/Reached 140 of 142$/u);
    expect(W.noRecipientsLeft).not.toMatch(/\d/u);
  });

  it("draws Soirely's card as Invitation alone, in the conversation and beside Who it reached", () => {
    const alone = { title: W.invitation, lines: [] };

    expect(inviteCardOf(startOf('invitedGone', false))).toEqual(alone);
    expect(inviteCardOf(startOf('invitedGoneReached', true))).toEqual(alone);
    expect(inviteCardOf(startOf('invited', false)).title).toMatch(/an invitation from/u);
    expect(inviteCardOf(startOf('invited', false)).lines).not.toHaveLength(0);
  });

  it("builds the conversation's invitation card from those words, whatever the state", () => {
    const source = readFileSync(join(import.meta.dirname, 'Conversation.tsx'), 'utf8');
    const invite = source.slice(source.indexOf("if (key === 'invite')"));
    const card = invite.slice(invite.indexOf('<SoirelyCard'));
    const props = card.slice(0, card.indexOf('/>'));

    expect(props).toContain('{...inviteCardOf(m)}');
    expect(props).not.toMatch(/\b(title|lines)=/u);
  });

  it('reads the same line for a message sent with no channel once nobody is left', () => {
    const view = reachViewOf(startOf('pageOnlyGoneReached', false), 'parking');

    expect(view).toMatchObject({ title: W.noRecipientsLeft, gone: true, groups: [], resend: 0 });
  });

  it('counts only the guests still listed once two have gone', () => {
    const view = reachViewOf(startOf('reachedFewer', false), 'parking');

    expect(view.gone).toBe(false);
    expect(view.title).toMatch(/^Reached \d+ of 140$/u);
  });

  it("gives the phone's Who it reached line no headcount: to whom, how, and when", () => {
    const source = readFileSync(join(import.meta.dirname, 'MessagesScreen.tsx'), 'utf8');
    const line = source.slice(source.indexOf('function reachedLine'));
    const parking = line.slice(0, line.indexOf("if (of === 'invite')"));

    expect(parking).toContain('W.toAllGuests');
    expect(parking).toContain('m.parkingPageOnly');
    expect(parking).not.toMatch(/\bALL\b|\.of\b|count/u);
  });

  it("names the channels on the phone's Who it reached line without 'on their page · told by'", () => {
    const source = readFileSync(join(import.meta.dirname, 'MessagesScreen.tsx'), 'utf8');
    const line = source.slice(
      source.indexOf('function wentByWords'),
      source.indexOf('function reachedTitle'),
    );

    expect(line).toContain('say.onPage');
    expect(line).not.toContain('onPageTold');
  });
});
