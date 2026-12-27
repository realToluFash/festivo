import { describe, expect, it } from 'vitest';

import { conversationRow, conversationRowOf, conversationRowOn } from './GuestConversation.ts';
import { guestOf } from './GuestsModel.ts';

describe('Their conversation’s row on a guest’s page (sc-3976)', () => {
  it('keeps the message to many every guest had when no state changes it', () => {
    expect(conversationRowOf(null)).toEqual({
      title: '2 messages',
      line: 'Parking at The Ashcombe Rooms · SMS · Delivered',
    });
  });

  it('shows their latest message, where they wrote it and that it waits', () => {
    expect(conversationRowOf('conversationWaiting')).toEqual({
      title: '3 messages',
      line: 'Can we bring our son? Our sitter cancelled for Thursday. · Their page · Waiting',
    });
    expect(guestOf('conversationWaiting')).toBe('ines');
  });

  it('skips a stop keyword’s line: not the latest message, and not counted', () => {
    expect(conversationRowOf('conversationStopped')).toEqual({
      title: '2 messages',
      line: 'What is the dress code? · SMS · Waiting',
    });
    expect(guestOf('conversationStopped')).toBe('kwame');
  });

  it('counts an answer once and names every channel that told them, with the furthest one got', () => {
    expect(conversationRowOf('conversationTold')).toEqual({
      title: '2 messages',
      line: 'Yes: free parking under the hotel, entrance on Calle Mayor. · Email and WhatsApp · Delivered',
    });
    expect(guestOf('conversationTold')).toBe('lucia');
  });

  it('names only the channels that got through when one failed and another delivered (#172995)', () => {
    expect(conversationRowOf('conversationMixed')).toEqual({
      title: '2 messages',
      line: 'Yes: free parking under the hotel, entrance on Calle Mayor. · WhatsApp · Delivered',
    });
    expect(guestOf('conversationMixed')).toBe('lucia');
    expect(
      conversationRow([
        {
          kind: 'ours',
          text: 'Yes.',
          told: [
            { by: 'email', got: 'notSent' },
            { by: 'sms', got: 'notSent' },
          ],
        },
      ]).line,
    ).toBe('Yes. · Email and SMS · Not sent');
  });

  it('reads Done once marked done, On their page with no channel, and 1 message alone', () => {
    expect(
      conversationRow([{ kind: 'theirs', text: 'Thank you!', where: 'email', done: true }]),
    ).toEqual({ title: '1 message', line: 'Thank you! · Email · Done' });
    expect(conversationRow([{ kind: 'ours', text: 'See you there.', told: [] }]).line).toBe(
      'See you there. · On their page',
    );
  });

  it('takes only the first line of a message of two paragraphs', () => {
    expect(
      conversationRow([{ kind: 'theirs', text: 'Two questions.\nIs there parking?', where: 'sms' }])
        .line,
    ).toBe('Two questions. · SMS · Waiting');
    expect(
      conversationRow([
        { kind: 'ours', text: 'Yes.\nUnder the hotel.', told: [{ by: 'sms', got: 'read' }] },
      ]).line,
    ).toBe('Yes. · SMS · Read');
    expect(conversationRow([{ kind: 'ours', text: 'Yes.\nUnder the hotel.', told: [] }]).line).toBe(
      'Yes. · On their page',
    );
  });

  it('keeps the state’s row on its own guest, and the default on a second guest opened', () => {
    expect(conversationRowOn('conversationWaiting', 'ines')).toEqual(
      conversationRowOf('conversationWaiting'),
    );
    expect(conversationRowOn('conversationWaiting', 'kwame')).toEqual(conversationRowOf(null));
    expect(conversationRowOn('conversationTold', 'ines')).toEqual(conversationRowOf(null));
  });
});
