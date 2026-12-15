import type {
  ConversationSender,
  GuestMessageDelivery,
  HostsAnswer,
  TheirWords,
} from '@soirely/api-client';
import { describe, expect, it } from 'vitest';
import { type Translate } from './eventWords.ts';
import {
  conversationSenders,
  guestConversationSummary,
  withDayLines,
} from './guestConversations.ts';

const words: Record<string, string> = {
  'eventMessages.email': 'Email',
  'eventMessages.sms': 'SMS',
  'eventMessages.stateDelivered': 'Delivered',
  'eventMessages.stateNotSent': 'Not sent',
  'eventMessages.onTheirPage': 'On their page',
  'eventMessages.senderNumberNth': 'Phone number {{n}}',
  'eventMessages.matchedByHand': 'matched by hand',
  'eventMessages.senderLast': '{{line}} · last message at {{time}}',
};

const t: Translate = (key: string, values?: Record<string, string | number>) =>
  (words[key] ?? key).replace(/\{\{(\w+)\}\}/gu, (_, name: string) => String(values?.[name]));

function incoming(id: string, at: string): TheirWords {
  return {
    id,
    type: 'theirs',
    kind: 'message',
    channel: 'sms',
    text: 'Thanks',
    attachmentsDropped: 0,
    at,
  };
}

function answer(deliveries: GuestMessageDelivery[]): HostsAnswer {
  return {
    id: 'answer',
    type: 'answer',
    text: 'See you there!\nThe doors open at six.',
    sentBy: 'Folake',
    at: '2026-11-04T00:15:00Z',
    deliveries,
  };
}

function delivery(
  channel: GuestMessageDelivery['channel'],
  state: GuestMessageDelivery['state'],
): GuestMessageDelivery {
  return { guestId: 'guest', channel, state, name: null, reason: null, code: null, at: null };
}

describe('withDayLines', () => {
  it('opens three event days and keeps messages across UTC midnight on one local day', () => {
    const items = [
      incoming('first', '2026-11-03T23:30:00Z'),
      answer([]),
      incoming('second-day', '2026-11-04T05:00:00Z'),
      incoming('third-day', '2026-11-05T05:00:00Z'),
    ];

    expect(withDayLines(items, 'America/New_York')).toEqual([
      { item: items[0], dayLine: true },
      { item: items[1], dayLine: false },
      { item: items[2], dayLine: true },
      { item: items[3], dayLine: true },
    ]);
  });
});

describe('guestConversationSummary', () => {
  it.each([
    {
      deliveries: [delivery('email', 'delivered'), delivery('sms', 'not_sent')],
      summary: 'Email · Delivered',
    },
    {
      deliveries: [delivery('email', 'bounced'), delivery('sms', 'not_sent')],
      summary: 'Email and SMS · Not sent',
    },
    { deliveries: [], summary: 'On their page' },
  ])('summarises the answer as $summary', ({ deliveries, summary }) => {
    expect(
      guestConversationSummary({ items: [answer(deliveries)], done: null }, 'en-GB', t),
    ).toEqual({ count: 1, line: `See you there! · ${summary}` });
  });
});

describe('conversationSenders', () => {
  it('numbers redacted senders on the same channel and shows their event-local times', () => {
    const senders: ConversationSender[] = [
      { senderId: 'earlier', channel: 'sms', matched: 'byHand', sharedBy: 1 },
      { senderId: 'later', channel: 'sms', matched: 'byHand', sharedBy: 1 },
    ];
    const items = [
      incoming('earlier', '2026-11-04T15:15:00Z'),
      incoming('later', '2026-11-04T17:30:00Z'),
    ];

    const { choices, latestId } = conversationSenders(
      { senders, items },
      'Africa/Lagos',
      'en-GB',
      t,
    );

    expect(choices.map(({ title, line }) => [title, line])).toEqual([
      ['Phone number 1', 'SMS · matched by hand · last message at 16:15'],
      ['Phone number 2', 'SMS · matched by hand · last message at 18:30'],
    ]);
    expect(latestId).toBe('later');
  });
});
