import { messageConversationRows } from '@soirely/domain';
import type { ConversationItem, ConversationRow, GuestMessageDelivery } from '@soirely/api-client';
import { conversationSenders } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import {
  countWords,
  guestConversationSummary,
  movedSenderLine,
  personRowWords,
  setSingleKeysOn,
  singleKeyOf,
  singleKeysOn,
  stepRow,
  withDayLines,
} from './messagesConversations.ts';

const WORDS: Record<string, string> = {
  'eventNav.messages': 'Messages',
  'eventMessages.email': 'Email',
  'eventMessages.notMatched': 'Not matched',
  'eventMessages.unknownSender': 'Unknown sender',
  'eventMessages.whatsApp': 'WhatsApp',
  'eventMessages.doneHeading': 'Done',
  'eventMessages.onTheirPage': 'On their page',
  'eventMessages.stateDelivered': 'Delivered',
  'eventMessages.stateNotSent': 'Not sent',
  'guestList.conversationTheirPage': 'Their page',
  'guestList.conversationWaiting': 'Waiting',
};

const t = ((key: string, options?: { count?: number }) => {
  if (key === 'eventMessages.waitingCount') return `${options?.count} waiting`;
  if (key === 'eventMessages.notMatchedCount') return `${options?.count} not matched`;
  if (key === 'eventMessages.sharedBy') return `shared by ${options?.count} guests`;
  if (key === 'eventMessages.matchedByHand') return 'matched by hand';

  return WORDS[key] ?? key;
}) as unknown as TFunction;

function memory() {
  const kept = new Map<string, string>();

  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
}

const press = (key: string, extra: Partial<KeyboardEvent> = {}) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  target: null,
  ...extra,
});

describe('the guest record conversation summary', () => {
  const question = {
    id: 'question',
    type: 'theirs',
    kind: 'message',
    channel: 'page',
    text: 'Can we bring our son?\nOur sitter cancelled.',
    at: '2026-12-14T17:15:00Z',
    attachmentsDropped: 0,
  } satisfies ConversationItem;

  const answer = {
    id: 'answer',
    type: 'answer',
    text: 'Yes, free parking.\nUse the second entrance.',
    sentBy: 'Host',
    at: '2026-12-14T17:35:00Z',
    deliveries: [],
  } satisfies ConversationItem;

  it('keeps redacted senders in thread order and selects the one that last wrote', () => {
    const sender = { channel: 'email', matched: 'byHand', sharedBy: 0 } as const;
    const { choices, latestId } = conversationSenders(
      {
        senders: [
          { ...sender, senderId: 'first' },
          { ...sender, senderId: 'second' },
        ],
        items: [
          { ...question, channel: 'email', id: 'first', at: '2026-12-14T08:52:00Z' },
          { ...question, channel: 'email', id: 'second', at: '2026-12-14T09:14:00Z' },
          answer,
        ],
      },
      'Europe/London',
      'en',
      (key: string, words?: Record<string, string | number>) => {
        if (key === 'eventMessages.senderEmailNth') return `Email address ${words?.n}`;
        if (key === 'eventMessages.senderLast')
          return `${words?.line} · last message at ${words?.time}`;
        return t(key);
      },
    );

    expect(latestId).toBe('second');
    expect(choices.map(({ title, line, address }) => [title, line, address])).toEqual([
      ['Email address 1', 'Email · matched by hand · last message at 08:52', undefined],
      ['Email address 2', 'Email · matched by hand · last message at 09:14', undefined],
    ]);
  });

  function delivery(
    channel: GuestMessageDelivery['channel'],
    state: GuestMessageDelivery['state'],
  ): GuestMessageDelivery {
    return { guestId: 'guest', name: null, channel, state, reason: null, code: null, at: null };
  }

  it('keeps the latest question and count when the guest sends a STOP', () => {
    const items = [
      question,
      { ...question, id: 'stop', kind: 'stopped', channel: 'sms' },
    ] satisfies ConversationItem[];
    expect(guestConversationSummary({ items, done: null }, 'en', t)).toEqual({
      count: 1,
      line: 'Can we bring our son? · Their page · Waiting',
    });
    expect(
      guestConversationSummary({ items, done: { by: 'Host', at: answer.at } }, 'en', t)?.line,
    ).toBe('Can we bring our son? · Their page · Done');
  });

  it('counts one answer across channels and shows the furthest delivery', () => {
    const deliveries = [delivery('email', 'sent'), delivery('whatsapp', 'delivered')];
    expect(
      guestConversationSummary(
        { items: [question, { ...answer, deliveries }], done: null },
        'en',
        t,
      ),
    ).toEqual({ count: 2, line: 'Yes, free parking. · Email and WhatsApp · Delivered' });
  });

  it('distinguishes a failed notice from an answer that only went on the page', () => {
    const deliveries = [delivery('email', 'bounced'), delivery('whatsapp', 'not_sent')];
    expect(
      guestConversationSummary({ items: [{ ...answer, deliveries }], done: null }, 'en', t)?.line,
    ).toBe('Yes, free parking. · Email and WhatsApp · Not sent');
    expect(guestConversationSummary({ items: [answer], done: null }, 'en', t)?.line).toBe(
      'Yes, free parking. · On their page',
    );
  });

  it('leaves bounced channels out when another channel got through', () => {
    const deliveries = [delivery('email', 'bounced'), delivery('whatsapp', 'delivered')];
    expect(
      guestConversationSummary({ items: [{ ...answer, deliveries }], done: null }, 'en', t)?.line,
    ).toBe('Yes, free parking. · WhatsApp · Delivered');
  });
});

describe('the Messages count', () => {
  it('reads both parts, leaving out a part that is 0, and nothing at 0 and 0', () => {
    expect(countWords(t, { waiting: 3, notMatched: 1 })).toEqual({
      words: '3 waiting · 1 not matched',
      name: 'Messages, 3 waiting, 1 not matched',
    });
    expect(countWords(t, { waiting: 0, notMatched: 1 })?.name).toBe('Messages, 1 not matched');
    expect(countWords(t, { waiting: 3, notMatched: 0 })?.name).toBe('Messages, 3 waiting');
    expect(countWords(t, { waiting: 0, notMatched: 0 })).toBeNull();
  });
});

describe('a row', () => {
  it('shows a sender not matched by their address with Not matched, or as an unknown sender', () => {
    const sender: ConversationRow = {
      kind: 'sender',
      key: 'sender:s1',
      senderId: 's1',
      address: 'camille@example.com',
      channel: 'email',
      firstLine: 'Is there parking?',
      tag: 'notMatched',
      at: '2026-12-14T10:00:00Z',
      section: 'needsYou',
      done: null,
    };

    expect(personRowWords(sender, t)).toEqual({
      title: 'camille@example.com',
      line: 'Email · Is there parking?',
      tag: 'Not matched',
    });
    const { address: _address, ...hidden } = sender;
    expect(personRowWords(hidden, t).title).toBe('Unknown sender');
  });

  it('puts a message to many in Needs you while its Not reached names anyone', () => {
    const rows: ConversationRow[] = [
      {
        kind: 'message',
        key: 'message:m1',
        messageId: 'm1',
        tag: 'notReached',
        notReached: 2,
        at: '2026-12-14T10:00:00Z',
        section: 'needsYou',
        done: null,
      },
      {
        kind: 'message',
        key: 'message:m2',
        messageId: 'm2',
        tag: null,
        notReached: null,
        at: '2026-12-14T09:00:00Z',
        section: 'done',
        done: null,
      },
    ];

    const messages = messageConversationRows(rows);
    expect(messages.get('message:m1')).toMatchObject({ section: 'needsYou', notReached: 2 });
    expect(messages.get('message:m2')).toMatchObject({ section: 'done', notReached: null });
  });
});

describe('the day lines', () => {
  it('puts a line above the first message of each day, counted in the event’s zone', () => {
    const at = (id: string, when: string): ConversationItem => ({
      id,
      type: 'theirs',
      kind: 'message',
      channel: 'email',
      text: id,
      attachmentsDropped: 0,
      at: when,
    });
    const lines = withDayLines(
      [
        at('a', '2026-11-05T10:00:00Z'),
        at('b', '2026-11-05T22:30:00Z'),
        at('c', '2026-11-06T08:00:00Z'),
        at('d', '2026-11-08T08:00:00Z'),
      ],
      'Africa/Lagos',
    );

    expect(lines.map((one) => one.dayLine)).toEqual([true, false, true, true]);
    expect(
      withDayLines([at('a', '2026-11-05T22:30:00Z')], 'Asia/Tokyo').map((one) => one.dayLine),
    ).toEqual([true]);
  });
});

describe('the single-key shortcuts', () => {
  it('stay off in that browser until Turn on', () => {
    const storage = memory();

    expect(singleKeysOn(storage)).toBe(true);
    setSingleKeysOn(false, storage);
    expect(singleKeysOn(storage)).toBe(false);
    setSingleKeysOn(true, storage);
    expect(singleKeysOn(storage)).toBe(true);
  });

  it('read each of the five letters, by the character the key types', () => {
    const on = { on: true, overlay: false, manage: true };

    expect(['j', 'K', 'e', 'r', 'C'].map((key) => singleKeyOf(press(key), on))).toEqual([
      'next',
      'previous',
      'done',
      'reply',
      'new',
    ]);
  });

  it('do nothing off, with a modifier held, while a field has focus, or with a picker open', () => {
    const on = { on: true, overlay: false, manage: true };
    const field = document.createElement('textarea');

    expect(singleKeyOf(press('j'), { ...on, on: false })).toBeNull();
    expect(singleKeyOf(press('j', { metaKey: true }), on)).toBeNull();
    expect(singleKeyOf(press('j', { ctrlKey: true }), on)).toBeNull();
    expect(singleKeyOf(press('j', { altKey: true }), on)).toBeNull();
    expect(singleKeyOf(press('j', { target: field }), on)).toBeNull();
    expect(singleKeyOf(press('j'), { ...on, overlay: true })).toBeNull();
  });

  it('give a member who can only read J and K and nothing else', () => {
    const read = { on: true, overlay: false, manage: false };

    expect(['j', 'k', 'e', 'r', 'c'].map((key) => singleKeyOf(press(key), read))).toEqual([
      'next',
      'previous',
      null,
      null,
      null,
    ]);
  });

  it('move in the list’s order and never past the first or the last', () => {
    const order = ['guest:a', 'sender:b', 'm1'];

    expect(stepRow(order, null, 'next')).toBe('guest:a');
    expect(stepRow(order, 'guest:a', 'next')).toBe('sender:b');
    expect(stepRow(order, 'm1', 'next')).toBeNull();
    expect(stepRow(order, 'guest:a', 'previous')).toBeNull();
  });
});

describe('movedSenderLine', () => {
  const shared = { senderId: 's', channel: 'sms', matched: 'shared', sharedBy: 2 } as const;

  it('names the number and how many guests hold it', () => {
    expect(movedSenderLine({ ...shared, address: '+44 7700 900412' }, t)).toBe(
      '+44 7700 900412 · shared by 2 guests',
    );
  });

  it('says a sender was matched by hand, and leaves out an address the member may not see', () => {
    expect(movedSenderLine({ ...shared, matched: 'byHand' }, t)).toBe('matched by hand');
  });
});
