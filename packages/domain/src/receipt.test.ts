import { describe, expect, it } from 'vitest';
import type { NotSentReason } from '@soirely/api-client';
import {
  addressFixesOf,
  againChannelsOf,
  fixedGuestOf,
  guestGroupOf,
  legendOrder,
  receiptGroupOf,
  receiptGroups,
  showAfter,
  showItems,
  shownGroups,
  suppressedOf,
  whoItReached,
} from './receipt.ts';

describe('receiptGroups', () => {
  it('puts each guest in their group, in Who it reached order, keeping the order within each', () => {
    const deliveries = [
      { guestId: 'abena', name: 'Abena Mensah', state: 'delivered', reason: null },
      { guestId: 'joaquin', name: 'Joaquín Ruiz', state: 'not_sent', reason: 'no_address' },
      { guestId: 'kemi', name: 'Kemi Bello', state: 'not_sent', reason: 'bouncing' },
      { guestId: 'lars', name: 'Lars Johansson', state: 'not_sent', reason: 'unsubscribed' },
      { guestId: 'tomas', name: 'Tomás Ferreira', state: 'bounced', reason: null },
      { guestId: 'zainab', name: 'Zainab Bello', state: 'sent', reason: null },
    ] as const;

    expect(
      receiptGroups(deliveries).map(({ group, guests }) => [
        group,
        guests.map((lines) => lines[0]?.name),
      ]),
    ).toEqual([
      ['inProgress', ['Zainab Bello']],
      ['bounced', ['Tomás Ferreira']],
      ['optedOut', ['Lars Johansson']],
      ['skipped', ['Kemi Bello']],
      ['cant', ['Joaquín Ruiz']],
      ['reached', ['Abena Mensah']],
    ]);
  });

  it('counts a guest told two ways once, as reached when either channel got there (sc-112821)', () => {
    const deliveries = [
      { guestId: 'bruno', channel: 'email', state: 'delivered', reason: null },
      { guestId: 'bruno', channel: 'sms', state: 'not_sent', reason: 'opted_out' },
      { guestId: 'ines', channel: 'sms', state: 'not_sent', reason: 'opted_out' },
      { guestId: 'ines', channel: 'email', state: 'delivered', reason: null },
      { guestId: 'dayo', channel: 'sms', state: 'not_sent', reason: 'opted_out' },
      { guestId: 'dayo', channel: 'email', state: 'not_sent', reason: 'no_address' },
    ] as const;

    expect(
      receiptGroups(deliveries).map(({ group, guests }) => [
        group,
        guests.map((lines) => lines.map((line) => line.channel)),
      ]),
    ).toEqual([
      ['optedOut', [['sms', 'email']]],
      [
        'reached',
        [
          ['email', 'sms'],
          ['sms', 'email'],
        ],
      ],
    ]);
  });

  it('groups a text only guest by where their text stands: waiting, held for credits, failed, too late', () => {
    expect(guestGroupOf([{ state: 'queued', reason: null }])).toBe('inProgress');
    expect(guestGroupOf([{ state: 'queued', reason: null, held: 'credits' }])).toBe('held');
    expect(guestGroupOf([{ state: 'not_sent', reason: 'failed' }])).toBe('failed');
    expect(guestGroupOf([{ channel: 'sms', state: 'bounced', reason: null }])).toBe('failed');
    expect(guestGroupOf([{ channel: 'whatsapp', state: 'bounced', reason: null }])).toBe('failed');
    expect(guestGroupOf([{ state: 'not_sent', reason: 'too_late' }])).toBe('tooLate');
  });

  it('counts a delivery still going as in progress and one out of retries as failed', () => {
    expect(receiptGroupOf({ state: 'queued', reason: null })).toBe('inProgress');
    expect(receiptGroupOf({ state: 'not_sent', reason: 'failed' })).toBe('failed');
    expect(receiptGroupOf({ state: 'reported_as_spam', reason: null })).toBe('reached');
  });

  it('leads the legend with who it reached, then the rest in their order', () => {
    const groups = [
      { group: 'tooLate' },
      { group: 'optedOut' },
      { group: 'cant' },
      { group: 'reached' },
    ] as const;

    expect(legendOrder(groups).map((one) => one.group)).toEqual([
      'reached',
      'tooLate',
      'optedOut',
      'cant',
    ]);
  });
});

describe('Before you come’s No email address (sc-159881)', () => {
  const email = (guestId: string) =>
    ({ guestId, channel: 'email', state: 'not_sent', reason: 'no_address' }) as const;
  const groupsOf = (deliveries: Parameters<typeof receiptGroups>[0], noEmail: string[]) =>
    receiptGroups(deliveries, { noEmail }).map(({ group, guests }) => [
      group,
      guests.map((lines) => lines[0]?.guestId),
    ]);
  const deliveries = [
    { guestId: 'ada', channel: 'email', state: 'delivered', reason: null },
    email('dayo'),
    email('efe'),
    email('mei'),
    { guestId: 'kofi', channel: 'sms', state: 'queued', reason: null, held: 'credits' },
    { guestId: 'lola', channel: 'sms', state: 'not_sent', reason: 'too_late', held: 'credits' },
  ] as const;

  it('filters an email-only send and falls back when all three missing addresses are texted', () => {
    const noEmail = ['a', 'b', 'c'];
    const sent = [
      ...Array.from(
        { length: 9 },
        (_, i) =>
          ({ guestId: String(i), channel: 'email', state: 'delivered', reason: null }) as const,
      ),
      ...noEmail.map(email),
    ];
    const who = whoItReached(sent, { noEmail });
    expect(showItems(who)).toEqual([
      { key: 'everyone', count: 12 },
      { key: 'notReached', count: 3 },
      { key: 'noEmail', count: 3 },
      { key: 'reached', count: 9 },
      { key: 'told', count: 0 },
    ]);
    expect(shownGroups(who, 'noEmail')[0]?.guests.map((row) => row.guestId)).toEqual(noEmail);
    const texted = whoItReached([
      ...sent,
      ...noEmail.map(
        (guestId) => ({ guestId, channel: 'sms', state: 'queued', reason: null }) as const,
      ),
    ]);
    expect(showAfter(texted, 'noEmail')).toBe('notReached');
    expect(showItems(texted).some((item) => item.key === 'noEmail')).toBe(false);
  });

  it('groups the two with a mobile number apart from the one with neither, the groups adding up to the audience', () => {
    const groups = groupsOf(deliveries, ['dayo', 'efe']);

    expect(groups).toEqual([
      ['held', ['kofi']],
      ['tooLate', ['lola']],
      ['noEmail', ['dayo', 'efe']],
      ['cant', ['mei']],
      ['reached', ['ada']],
    ]);
    expect(groups.flatMap(([, guests]) => guests)).toHaveLength(6);
  });

  it('moves a guest out once a text goes to them after SMS is switched on', () => {
    const texted = [
      ...deliveries,
      { guestId: 'dayo', channel: 'sms', state: 'sent', reason: null },
      { guestId: 'efe', channel: 'sms', state: 'delivered', reason: null },
    ] as const;

    expect(groupsOf(texted, [])).toEqual([
      ['inProgress', ['dayo']],
      ['held', ['kofi']],
      ['tooLate', ['lola']],
      ['cant', ['mei']],
      ['reached', ['ada', 'efe']],
    ]);
  });

  it('changes nothing for a send with no such guests', () => {
    expect(groupsOf(deliveries, [])).toEqual(groupsOf(deliveries, ['nobody']));
  });
});

describe('Who it reached (sc-3966)', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');

  it('keeps a channel Sent less than 24 hours ago in progress, and reads one Sent 24 hours ago or more Not confirmed', () => {
    const sent = (at: string) => ({ state: 'sent', reason: null, at }) as const;

    expect(receiptGroupOf(sent('2026-12-12T12:00:01Z'), now)).toBe('inProgress');
    expect(receiptGroupOf(sent('2026-12-12T12:00:00Z'), now)).toBe('notConfirmed');
    expect(receiptGroupOf(sent('2026-12-12T12:00:00Z'))).toBe('inProgress');
  });

  it('counts a delivery waiting for 09:00 their time in progress, a text or a WhatsApp notice alike', () => {
    for (const channel of ['sms', 'whatsapp'])
      expect(guestGroupOf([{ channel, state: 'queued', reason: null, held: null }], { now })).toBe(
        'inProgress',
      );
  });

  it('reads each reason into its group: provider_blocked Failed, the two skips Skipped, WhatsApp ineligibility Can’t be told', () => {
    const notSent = (reason: NotSentReason) => receiptGroupOf({ state: 'not_sent', reason });

    expect(
      (
        [
          'provider_blocked',
          'failed',
          'bouncing',
          'complained',
          'unsubscribed',
          'opted_out',
          'no_whatsapp_consent',
          'us_number',
          'too_late',
          'messages_stopped',
          'no_address',
        ] as const
      ).map(notSent),
    ).toEqual([
      'failed',
      'failed',
      'skipped',
      'skipped',
      'optedOut',
      'optedOut',
      'cantBeTold',
      'cantBeTold',
      'tooLate',
      'stopped',
      'cant',
    ]);
  });

  it('counts Reported as spam, Delivered and Read as reached, and a person failing on two channels once', () => {
    expect(receiptGroupOf({ state: 'reported_as_spam', reason: null })).toBe('reached');
    expect(receiptGroupOf({ state: 'read', reason: null })).toBe('reached');
    expect(
      receiptGroups([
        { guestId: 'olu', channel: 'email', state: 'bounced', reason: null },
        { guestId: 'olu', channel: 'sms', state: 'not_sent', reason: 'failed' },
      ]).map(({ group, guests }) => [group, guests.length]),
    ).toEqual([['bounced', 1]]);
  });

  it('counts a person marked as told as reached whatever their channels read, and their groups add up to the audience', () => {
    const deliveries = [
      { guestId: 'olu', channel: 'email', state: 'bounced', reason: null },
      { guestId: 'ada', channel: 'email', state: 'sent', reason: null, at: '2026-12-11T09:00:00Z' },
      { guestId: 'tomas', channel: 'email', state: 'not_sent', reason: 'no_address' },
    ] as const;
    const groups = receiptGroups(deliveries, { now, told: { olu: { by: 'Funmi', at: '' } } });

    expect(groups.map(({ group, guests }) => [group, guests.length])).toEqual([
      ['notConfirmed', 1],
      ['cant', 1],
      ['reached', 1],
    ]);
    expect(groups.reduce((sum, one) => sum + one.guests.length, 0)).toBe(3);
  });
});

describe('whoItReached', () => {
  const now = Date.parse('2026-12-13T09:00:00Z');
  const deliveries = [
    { guestId: 'ada', channel: 'email', state: 'delivered', reason: null },
    { guestId: 'olu', channel: 'email', state: 'bounced', reason: null },
    { guestId: 'olu', channel: 'sms', state: 'bounced', reason: null },
    { guestId: 'kemi', channel: 'email', state: 'bounced', reason: null },
    { guestId: 'kemi', channel: 'email', state: 'queued', reason: null },
    { guestId: 'tomas', channel: 'email', state: 'not_sent', reason: 'no_address' },
    { guestId: 'zara', channel: 'email', state: 'bounced', reason: null },
  ] as const;

  it('counts each person once, by the latest delivery on each channel, with the marked as told in a section of their own', () => {
    const who = whoItReached(deliveries, { now, told: { zara: { by: 'Funmi', at: '' } } });

    expect(
      who.groups
        .filter(({ guests }) => guests.length > 0)
        .map(({ group, guests }) => [group, guests.map((row) => row.guestId)]),
    ).toEqual([
      ['inProgress', ['kemi']],
      ['bounced', ['olu']],
      ['cant', ['tomas']],
      ['told', ['zara']],
      ['reached', ['ada']],
    ]);
    expect(who.groups.find(({ group }) => group === 'inProgress')?.guests[0]?.lines).toHaveLength(
      1,
    );
    expect([who.reached, who.of]).toEqual([2, 5]);
  });

  it('keeps a delivered guest in Marked as told until the mark is undone', () => {
    const mark = { ada: { by: 'Funmi', at: '' } };
    const marked = whoItReached(deliveries, { now, told: mark });
    const undone = whoItReached(deliveries, { now });

    expect(marked.groups.find(({ group }) => group === 'told')?.guests[0]?.guestId).toBe('ada');
    expect(undone.groups.find(({ group }) => group === 'reached')?.guests[0]?.guestId).toBe('ada');
    expect([marked.reached, undone.reached]).toEqual([1, 1]);
    expect([marked.of, undone.of]).toEqual([5, 5]);
  });

  it('groups WhatsApp eligibility reasons separately from missing contact details', () => {
    const who = whoItReached([
      { guestId: 'no-contact', channel: 'whatsapp', state: 'not_sent', reason: 'no_address' },
      { guestId: 'us', channel: 'whatsapp', state: 'not_sent', reason: 'us_number' },
      { guestId: 'no-consent', channel: 'email', state: 'not_sent', reason: 'no_address' },
      {
        guestId: 'no-consent',
        channel: 'whatsapp',
        state: 'not_sent',
        reason: 'no_whatsapp_consent',
      },
      { guestId: 'delivered', channel: 'whatsapp', state: 'not_sent', reason: 'us_number' },
      { guestId: 'delivered', channel: 'email', state: 'delivered', reason: null },
    ]);

    expect(
      shownGroups(who, 'everyone').map(({ group, guests }) => [
        group,
        guests.map(({ guestId }) => guestId),
      ]),
    ).toEqual([
      ['cant', ['no-contact']],
      ['cantBeTold', ['us', 'no-consent']],
      ['reached', ['delivered']],
    ]);
    expect(showItems(who)).toContainEqual({ key: 'cantBeTold', count: 2 });
    expect([who.reached, who.of]).toEqual([1, 4]);
  });

  it.each([
    ['not_sent', 'cantBeTold'],
    ['bounced', 'failed'],
  ] as const)(
    'counts an SMS destination outcome of %s once in %s and preserves email precedence',
    (state, smsGroup) => {
      const sms = (guestId: string) =>
        ({ guestId, channel: 'sms', state, reason: 'sms_destination_unavailable' }) as const;
      const who = whoItReached([
        sms('sade'),
        sms('tola'),
        { guestId: 'tola', channel: 'email', state: 'bounced', reason: null },
        sms('ryan'),
        { guestId: 'ryan', channel: 'email', state: 'delivered', reason: null },
      ]);

      const groupsIn = (filter: Parameters<typeof shownGroups>[1]) =>
        shownGroups(who, filter).map(({ group, guests }) => [
          group,
          guests.map(({ guestId }) => guestId),
        ]);
      expect(groupsIn('everyone')).toEqual([
        ['bounced', ['tola']],
        [smsGroup, ['sade']],
        ['reached', ['ryan']],
      ]);
      expect(groupsIn(smsGroup)).toEqual([[smsGroup, ['sade']]]);
      expect(showItems(who)).toEqual([
        { key: 'everyone', count: 3 },
        { key: 'notReached', count: 2 },
        { key: 'bounced', count: 1 },
        { key: smsGroup, count: 1 },
        { key: 'reached', count: 1 },
        { key: 'told', count: 0 },
      ]);
      expect([who.reached, who.of]).toEqual([1, 3]);
    },
  );

  it('counts a person reached when an earlier round arrived, whatever the latest one on that channel reads', () => {
    const who = whoItReached(
      [
        { guestId: 'olu', channel: 'email', state: 'delivered', reason: null },
        { guestId: 'olu', channel: 'email', state: 'bounced', reason: null },
      ],
      { now },
    );

    expect(who.groups.find(({ group }) => group === 'reached')?.guests).toHaveLength(1);
    expect([who.reached, who.of]).toEqual([1, 1]);
  });

  it('moves a guest with only failed deliveries from Not reached to Reached after a page look', () => {
    const bounced = [
      { guestId: 'ada', channel: 'email', state: 'bounced', reason: null },
      { guestId: 'ada', channel: 'sms', state: 'bounced', reason: null },
      { guestId: 'bisi', channel: 'email', state: 'bounced', reason: null },
    ] as const;
    const before = whoItReached(bounced, { now });
    const after = whoItReached(bounced, { now, pageSeen: { ada: '2026-11-21T13:20:00Z' } });

    expect(showItems(before)).toContainEqual({ key: 'notReached', count: 2 });
    expect(showItems(after)).toContainEqual({ key: 'notReached', count: 1 });
    expect(
      shownGroups(after, 'notReached').flatMap(({ guests }) =>
        guests.map(({ guestId }) => guestId),
      ),
    ).toEqual(['bisi']);
    expect(
      shownGroups(after, 'reached').flatMap(({ guests }) => guests.map(({ guestId }) => guestId)),
    ).toEqual(['ada']);
    expect([after.reached, after.of]).toEqual([1, 2]);
  });

  it('offers the Filter each group with anyone in it, and Reached counts the marked as told', () => {
    const who = whoItReached(deliveries, { now, told: { zara: { by: 'Funmi', at: '' } } });

    expect(showItems(who)).toEqual([
      { key: 'everyone', count: 5 },
      { key: 'notReached', count: 3 },
      { key: 'inProgress', count: 1 },
      { key: 'bounced', count: 1 },
      { key: 'cant', count: 1 },
      { key: 'reached', count: 2 },
      { key: 'told', count: 1 },
    ]);
    expect(shownGroups(who, 'reached').map(({ group }) => group)).toEqual(['told', 'reached']);
    expect(shownGroups(who, 'notReached').map(({ group }) => group)).toEqual([
      'inProgress',
      'bounced',
      'cant',
    ]);
  });

  it('keeps the Filter where the host put it until the group shown drops to zero, then Not reached, then Everyone', () => {
    const marked = whoItReached(deliveries, {
      now,
      told: { olu: { by: 'Funmi', at: '' }, zara: { by: 'Funmi', at: '' } },
    });

    expect(showAfter(marked, 'inProgress')).toBe('inProgress');
    expect(showAfter(marked, 'bounced')).toBe('notReached');
    expect(showAfter(marked, 'told')).toBe('told');

    const everyone = whoItReached(deliveries.slice(0, 1), { now });

    expect(showAfter(everyone, 'bounced')).toBe('everyone');
  });

  it('counts a person no channel was used for On their page only, the last not-reached group, with no lines', () => {
    const untold = [
      { guestId: 'kwame', name: 'Kwame Mensah' },
      { guestId: 'marta', name: 'Marta Silva' },
    ];
    const who = whoItReached([], { now, untold });

    expect([who.reached, who.of]).toEqual([0, 2]);
    expect(
      who.groups
        .filter(({ guests }) => guests.length > 0)
        .map(({ group, guests }) => [group, guests.map((row) => [row.guestId, row.lines])]),
    ).toEqual([
      [
        'pageOnly',
        [
          ['kwame', []],
          ['marta', []],
        ],
      ],
    ]);
    expect(showItems(who)).toEqual([
      { key: 'everyone', count: 2 },
      { key: 'notReached', count: 2 },
      { key: 'pageOnly', count: 2 },
      { key: 'reached', count: 0 },
      { key: 'told', count: 0 },
    ]);
  });

  it('moves a page-only person to In progress once a resend by email goes to them, and to Marked as told once marked', () => {
    const untold = [
      { guestId: 'kwame', name: 'Kwame Mensah' },
      { guestId: 'marta', name: 'Marta Silva' },
      { guestId: 'tomas', name: 'Tomás Ferreira' },
    ];
    const who = whoItReached(
      [{ guestId: 'kwame', name: 'Kwame Mensah', channel: 'email', state: 'queued', reason: null }],
      { now, untold, told: { tomas: { by: 'Funmi', at: '' } } },
    );

    expect(
      who.groups
        .filter(({ guests }) => guests.length > 0)
        .map(({ group, guests }) => [group, guests.map((row) => row.guestId)]),
    ).toEqual([
      ['inProgress', ['kwame']],
      ['pageOnly', ['marta']],
      ['told', ['tomas']],
    ]);
    expect([who.reached, who.of]).toEqual([1, 3]);
  });
});

describe('the fixes Who it reached offers on a row (sc-3966)', () => {
  const email = (
    state: 'bounced' | 'not_sent' | 'delivered',
    reason: NotSentReason | null = null,
  ) => ({
    channel: 'email',
    state,
    reason,
  });
  const sms = (reason: NotSentReason) => ({ channel: 'sms', state: 'not_sent' as const, reason });

  it('offers Fix email address on a bounced, failed or bouncing email, and adds where a line found no address', () => {
    expect(addressFixesOf([email('bounced')])).toEqual(['fixEmail']);
    expect(addressFixesOf([email('not_sent', 'failed')])).toEqual(['fixEmail']);
    expect(addressFixesOf([email('not_sent', 'provider_blocked')])).toEqual(['fixEmail']);
    expect(addressFixesOf([email('not_sent', 'bouncing')])).toEqual(['fixEmail']);
    expect(addressFixesOf([email('not_sent', 'complained')])).toEqual([]);
    expect(addressFixesOf([email('not_sent', 'unsubscribed')])).toEqual([]);
    expect(addressFixesOf([email('not_sent', 'no_address'), sms('no_address')])).toEqual([
      'addEmail',
      'addPhone',
    ]);
    expect(addressFixesOf([email('bounced'), sms('opted_out')])).toEqual(['fixEmail']);
  });

  it('offers the applicable email fix when an SMS destination is closed', () => {
    const skipped = sms('sms_destination_unavailable');

    expect(addressFixesOf([{ ...skipped, lacksEmail: true }])).toEqual(['addEmail']);
    expect(addressFixesOf([email('bounced'), skipped])).toEqual(['fixEmail']);
  });

  it('does not offer a fix again once its address is updated and not sent yet', () => {
    expect(addressFixesOf([email('bounced'), sms('no_address')], ['emailChanged'])).toEqual([
      'addPhone',
    ]);
  });

  it('sends again by email after an email fix, and on each text channel that found no number', () => {
    expect(againChannelsOf('fixEmail', [email('bounced')])).toEqual(['email']);
    expect(againChannelsOf('addPhone', [email('bounced'), sms('no_address')])).toEqual(['sms']);
    expect(
      againChannelsOf('addPhone', [
        { channel: 'whatsapp', state: 'not_sent', reason: 'no_address' },
      ]),
    ).toEqual(['whatsapp']);
  });

  it('saves the guest as they are with only the address changed, and nothing that does not parse', () => {
    const guest = {
      id: 'g_1',
      fullName: 'Olu Bello',
      email: 'olu@gmial.com',
      mobile: '+2348035550142',
      companions: [{ id: 'c_1', fullName: null }],
    } as unknown as Parameters<typeof fixedGuestOf>[0];

    expect(fixedGuestOf(guest, 'fixEmail', ' olu@gmail.com ')).toEqual({
      fullName: 'Olu Bello',
      email: 'olu@gmail.com',
      mobile: { countryCode: 'NG', number: '0803 555 0142' },
      companions: [{ id: 'c_1', fullName: null }],
      allowDuplicate: true,
    });
    expect(fixedGuestOf(guest, 'fixEmail', 'olu@')).toBeNull();
    expect(fixedGuestOf(guest, 'addPhone', '07700 900123')).toBeNull();
    expect(fixedGuestOf(guest, 'addPhone', '+44 7400 123456')?.mobile).toEqual({
      countryCode: 'GB',
      number: '07400 123456',
    });
  });
});

describe('suppressedOf', () => {
  const left = (channel: 'email' | 'sms', reason: NotSentReason) => ({
    cantBeTold: [
      {
        guestId: 'g_olu',
        name: 'Olu Bello',
        reason,
        reasons: [{ channel, reason }],
        smsOff: false,
      },
    ],
  });

  it('names the suppression on the email that stopped the fixed address', () => {
    expect(suppressedOf(left('email', 'unsubscribed'), 'g_olu')).toBe('unsubscribed');
    expect(suppressedOf(left('email', 'complained'), 'g_olu')).toBe('complained');
    expect(suppressedOf(left('email', 'bouncing'), 'g_olu')).toBe('bouncing');
  });

  it('is null for another guest, another channel, or a reason trying again can help', () => {
    expect(suppressedOf(left('email', 'unsubscribed'), 'g_kemi')).toBeNull();
    expect(suppressedOf(left('sms', 'opted_out'), 'g_olu')).toBeNull();
    expect(suppressedOf(left('email', 'failed'), 'g_olu')).toBeNull();
    expect(suppressedOf({ cantBeTold: [] }, 'g_olu')).toBeNull();
  });
});
