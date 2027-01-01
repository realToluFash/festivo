import { describe, expect, it } from 'vitest';

import { guestsStart } from './guests.ts';
import { THEIR_CONVERSATIONS, conversationRowOf } from './theirConversation.ts';

describe('Their conversation’s row on a guest (sc-3976, #172495)', () => {
  it('names their waiting question and where they wrote it', () => {
    expect(conversationRowOf(THEIR_CONVERSATIONS.conversationWaiting)).toEqual({
      title: '3 messages',
      line: 'Can we bring our son? Our sitter cancelled for Thursday. · Their page · Waiting',
    });
  });

  it('skips a stop line after their question, and does not count it', () => {
    expect(conversationRowOf(THEIR_CONVERSATIONS.conversationStopped)).toEqual({
      title: '2 messages',
      line: 'What is the dress code? · SMS · Waiting',
    });
  });

  it('counts an answer once and names every channel that told them', () => {
    expect(conversationRowOf(THEIR_CONVERSATIONS.conversationTold)).toEqual({
      title: '2 messages',
      line: 'Yes: free parking under the hotel, entrance on Calle Mayor. · Email and WhatsApp · Delivered',
    });
  });

  it('says only On their page for an answer no channel told, and 1 message', () => {
    expect(
      conversationRowOf({
        messages: 1,
        latest: { from: 'hosts', text: 'See you there.', told: [], got: 'sent' },
      }),
    ).toEqual({ title: '1 message', line: 'See you there. · On their page' });
    expect(
      conversationRowOf({
        messages: 1,
        latest: { from: 'guest', text: 'Thank you!', where: 'email', done: true },
      }).line,
    ).toBe('Thank you! · Email · Done');
  });

  it('names only the channels that got through when one failed and another delivered (#172995)', () => {
    expect(conversationRowOf(THEIR_CONVERSATIONS.conversationMixed)).toEqual({
      title: '2 messages',
      line: 'Yes: free parking under the hotel, entrance on Calle Mayor. · WhatsApp · Delivered',
    });
    expect(
      conversationRowOf({
        messages: 2,
        latest: {
          from: 'hosts',
          text: 'Yes.',
          told: ['email', 'sms'],
          failed: ['email', 'sms'],
          got: 'notSent',
        },
      }).line,
    ).toBe('Yes. · Email and SMS · Not sent');
  });

  it('shows Soirely’s message after a first WhatsApp tap as the latest (sc-46343)', () => {
    expect(conversationRowOf(THEIR_CONVERSATIONS.conversationTapFirst)).toEqual({
      title: '2 messages',
      line: 'Thank you. We have told Adaeze Obi and Tunde Bakare that you are not coming. · WhatsApp · Read',
    });
  });

  it('says Sending and Not sent, Not sent when every channel failed', () => {
    const answer = (got: 'sending' | 'notSent') =>
      conversationRowOf({
        messages: 2,
        latest: { from: 'hosts', text: 'Yes.', told: ['email'], got },
      }).line;

    expect(answer('sending')).toBe('Yes. · Email · Sending…');
    expect(answer('notSent')).toBe('Yes. · Email · Not sent');
  });

  it('opens each state on its guest with the row', () => {
    const opened = (
      [
        'conversationWaiting',
        'conversationStopped',
        'conversationTold',
        'conversationMixed',
      ] as const
    ).map((key) => {
      const pane = guestsStart(key, new URLSearchParams()).pane;

      return pane.kind === 'guest' ? [pane.id, pane.conversation?.messages] : null;
    });

    expect(opened).toEqual([
      ['ines', 3],
      ['kwame', 2],
      ['lucia', 2],
      ['lucia', 2],
    ]);
  });
});
