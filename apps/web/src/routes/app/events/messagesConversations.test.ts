import type { ConversationItem, ConversationRow } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import {
  countWords,
  movedSenderLine,
  notReachedOf,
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

    expect([...notReachedOf(rows)]).toEqual([['m1', 2]]);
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
