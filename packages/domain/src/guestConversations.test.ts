import type {
  ConversationRow,
  ConversationSender,
  GuestMessageChannel,
  GuestMessageDelivery,
  HostsAnswer,
  TheirWords,
} from '@soirely/api-client';
import { describe, expect, it, vi } from 'vitest';
import {
  answerNoticeAlternatives,
  answerNoticeRefusal,
  conversationContact,
  conversationInitials,
  conversationNoticeNotSentWords,
  conversationSenders,
  conversationTriage,
  guestConversationSummary,
  matchEmailHint,
  moveSenderHint,
  movedSenderLine,
  personRowWords,
  withDayLines,
} from './guestConversations.ts';

describe('answerNoticeAlternatives', () => {
  const noReach = {
    toldByEmail: 0,
    toldByTexts: 0,
    toldByWhatsApp: 0,
    textsWaiting: 0,
    textsHeld: 0,
    whatsAppWaiting: 0,
    whatsAppHeld: 0,
  };

  it.each([
    {
      name: 'offers SMS when WhatsApp is held for credits',
      sms: { toldByTexts: 1 },
      whatsapp: { toldByWhatsApp: 1, whatsAppHeld: 1 },
      alternatives: ['sms'],
    },
    {
      name: 'omits SMS during quiet hours',
      sms: { toldByTexts: 1, textsWaiting: 1 },
      whatsapp: { toldByWhatsApp: 1 },
      alternatives: ['whatsapp'],
    },
    {
      name: 'omits WhatsApp when its check reaches nobody',
      sms: { toldByTexts: 1 },
      whatsapp: {},
      alternatives: ['sms'],
    },
    {
      name: 'returns an empty list when neither remaining channel can send',
      sms: { toldByTexts: 1, textsHeld: 1 },
      whatsapp: { toldByWhatsApp: 1, whatsAppWaiting: 1 },
      alternatives: [],
    },
  ])('$name', async ({ sms, whatsapp, alternatives }) => {
    const reach = { email: { toldByEmail: 1 }, sms, whatsapp };
    const check = vi.fn(async (channel: GuestMessageChannel) => ({
      ...noReach,
      ...reach[channel],
    }));

    await expect(answerNoticeAlternatives(['email'], check)).resolves.toEqual(alternatives);
    expect(check.mock.calls).toEqual([['sms'], ['whatsapp']]);
  });
});

describe('conversationContact', () => {
  it('formats the phone number supplied when the guest has no email', () => {
    expect(conversationContact('+525512345678')).toBe('+52 55 1234 5678');
  });

  it('preserves the email and leaves a redacted contact absent', () => {
    expect(conversationContact('marta@example.test')).toBe('marta@example.test');
    expect(conversationContact(undefined)).toBeNull();
  });
});

describe('conversationTriage', () => {
  const done = { by: 'Folake', at: '2026-11-04T00:15:00Z' };

  it('hides both actions for an answered guest even with a stale list or a manual mark', () => {
    expect(conversationTriage({ kind: 'guest', triage: null, done: null }, true)).toBeNull();
    expect(conversationTriage({ kind: 'guest', triage: null, done }, false)).toBeNull();
  });

  it('uses the action from the detail when the list has yet to catch up', () => {
    expect(conversationTriage({ kind: 'guest', triage: 'markDone', done }, false)).toBe('markDone');
    expect(conversationTriage({ kind: 'guest', triage: 'markWaiting', done: null }, true)).toBe(
      'markWaiting',
    );
  });

  it('falls back to the manual mark for unmatched senders', () => {
    expect(conversationTriage({ kind: 'sender', done: null }, false)).toBe('markDone');
    expect(conversationTriage({ kind: 'sender', done }, true)).toBe('markWaiting');
  });

  it('uses list state for older guest detail without triage', () => {
    expect(conversationTriage({ kind: 'guest', done: null }, false)).toBeNull();
    expect(conversationTriage({ kind: 'guest', done: null }, true)).toBe('markDone');
    expect(conversationTriage({ kind: 'guest', done }, false)).toBe('markWaiting');
  });
});

const words: Record<string, string> = {
  'eventMessages.email': 'Email',
  'eventMessages.sms': 'SMS',
  'eventMessages.stateDelivered': 'Delivered',
  'eventMessages.stateNotSent': 'Not sent',
  'eventMessages.onTheirPage': 'On their page',
  'eventMessages.senderNumberNth': 'Phone number {{n}}',
  'eventMessages.matchedByHand': 'matched by hand',
  'eventMessages.sharedBy': 'shared by {{count}} guests',
  'eventMessages.guestNoName': 'Guest with no name',
  'eventMessages.unknownSender': 'Unknown sender',
  'eventMessages.notMatched': 'Not matched',
  'eventMessages.senderLast': '{{line}} · last message at {{time}}',
};

const t = (key: string, values?: Record<string, string | number>) =>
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
  it('formats the visible phone label and preserves the original sender address', () => {
    const senders: ConversationSender[] = [
      {
        senderId: 'email',
        channel: 'email',
        matched: 'byHand',
        sharedBy: 1,
        address: 'alba-replies@example.test',
      },
      {
        senderId: 'sms',
        channel: 'sms',
        matched: 'shared',
        sharedBy: 2,
        address: '+447700900101',
      },
    ];

    const { choices } = conversationSenders({ senders, items: [] }, 'Europe/London', 'en-GB', t);

    expect(choices.map(({ title, address }) => [title, address])).toEqual([
      ['alba-replies@example.test', 'alba-replies@example.test'],
      ['+44 7700 900101', '+447700900101'],
    ]);
  });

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

describe('personRowWords', () => {
  const sender = {
    kind: 'sender',
    key: 'sender',
    senderId: 'sender',
    at: '2026-11-04T00:15:00Z',
    section: 'needsYou',
    done: null,
    channel: 'email',
    firstLine: 'Thanks',
    tag: 'notMatched',
  } as const satisfies ConversationRow;

  it.each([
    {
      row: { ...sender, address: 'guest@example.com' },
      title: 'guest@example.com',
    },
    { row: sender, title: 'Unknown sender' },
  ])('shows $title with the Not matched tag', ({ row, title }) => {
    expect(personRowWords(row, t)).toEqual({ title, line: 'Email · Thanks', tag: 'Not matched' });
  });

  it('gives a nameless guest a distinct title and omits the tag and empty channel', () => {
    const row: ConversationRow = {
      kind: 'guest',
      key: 'guest',
      guestId: 'guest',
      name: null,
      at: sender.at,
      section: 'needsYou',
      done: null,
      channel: null,
      firstLine: 'Thanks',
      tag: null,
    };

    expect(personRowWords(row, t)).toEqual({
      title: 'Guest with no name',
      line: 'Thanks',
      tag: null,
    });
  });
});

const emailSender: ConversationSender = {
  senderId: 'email',
  channel: 'email',
  matched: 'byHand',
  sharedBy: 1,
};

describe('movedSenderLine', () => {
  it.each([
    {
      sender: { ...emailSender, address: 'guest@example.com' },
      line: 'guest@example.com · matched by hand',
    },
    { sender: emailSender, line: 'matched by hand' },
    { sender: { ...emailSender, matched: 'shared', sharedBy: 3 }, line: 'shared by 3 guests' },
  ] satisfies { sender: ConversationSender; line: string }[])(
    'shows $line under the guest name',
    ({ sender, line }) => {
      expect(movedSenderLine(sender, t)).toBe(line);
    },
  );
});

describe('moveSenderHint', () => {
  it.each([
    {
      sender: { ...emailSender, address: 'guest@example.com' },
      key: 'eventMessages.moveSenderHint',
      details: { address: 'guest@example.com', name: 'Adaeze' },
    },
    {
      sender: { ...emailSender, channel: 'sms', address: '+447700900101' },
      key: 'eventMessages.moveSenderHint',
      details: { address: '+44 7700 900101', name: 'Adaeze' },
    },
    {
      sender: emailSender,
      key: 'eventMessages.moveSenderEmail',
      details: { name: 'Adaeze' },
    },
    {
      sender: { ...emailSender, channel: 'sms' },
      key: 'eventMessages.moveSenderNumber',
      details: { name: 'Adaeze' },
    },
  ] satisfies { sender: ConversationSender; key: string; details: object }[])(
    'uses $key and supplies the visible sender details',
    ({ sender, key, details }) => {
      const translate = vi.fn(t);

      expect(moveSenderHint(sender, 'Adaeze', translate)).toBe(key);
      expect(translate).toHaveBeenCalledExactlyOnceWith(key, details);
    },
  );
});

describe('matchEmailHint', () => {
  it.each([
    {
      address: 'guest@example.com',
      key: 'eventMessages.matchEmailAddress',
      details: { address: 'guest@example.com', name: 'Adaeze' },
    },
    { address: undefined, key: 'eventMessages.matchEmailHidden', details: { name: 'Adaeze' } },
    { address: null, key: 'eventMessages.matchEmailHidden', details: { name: 'Adaeze' } },
  ])('uses $key for address $address', ({ address, key, details }) => {
    const translate = vi.fn(t);

    expect(matchEmailHint(address, 'Adaeze', translate)).toBe(key);
    expect(translate).toHaveBeenCalledExactlyOnceWith(key, details);
  });
});

describe('conversationInitials', () => {
  it.each([
    { name: '  élodie\tdu pré  ', initials: 'ÉD' },
    { name: 'adaeze', initials: 'A' },
    { name: '   ', initials: '' },
    { name: null, initials: '' },
  ])('derives "$initials" from $name', ({ name, initials }) => {
    expect(conversationInitials(name)).toBe(initials);
  });
});

it('uses the closed SMS destination in a conversation check and on its receipt', () => {
  const unavailable = {
    channel: 'sms',
    reason: 'sms_destination_unavailable',
    country: 'NG',
  } as const;
  const t = (key: string, values?: Record<string, string | number>) => `${key}: ${values?.country}`;
  const locale = 'en-GB';
  const words = 'eventMessages.smsCountryUnavailable: Nigeria';
  expect(
    answerNoticeRefusal(
      unavailable,
      {
        smsStopAt: null,
        language: 'en',
        locale,
        timeZone: 'Europe/London',
      },
      t,
    ),
  ).toBe(words);
  expect(conversationNoticeNotSentWords(unavailable, true, 'en', locale, t)).toBe(words);
});
