import { describe, expect, it } from 'vitest';
import { guestGroupOf, legendOrder, receiptGroupOf, receiptGroups } from './receipt.ts';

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
      ['bounced', ['Tomás Ferreira']],
      ['notSent', ['Kemi Bello']],
      ['optedOut', ['Lars Johansson']],
      ['cant', ['Joaquín Ruiz']],
      ['reached', ['Abena Mensah', 'Zainab Bello']],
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
    expect(guestGroupOf([{ state: 'not_sent', reason: 'too_late' }])).toBe('notSent');
  });

  it('counts a delivery still going as in progress and one out of retries as failed', () => {
    expect(receiptGroupOf({ state: 'queued', reason: null })).toBe('inProgress');
    expect(receiptGroupOf({ state: 'not_sent', reason: 'failed' })).toBe('failed');
    expect(receiptGroupOf({ state: 'reported_as_spam', reason: null })).toBe('reached');
  });

  it('leads the legend with who it reached, then the rest in their order', () => {
    const groups = [
      { group: 'notSent' },
      { group: 'optedOut' },
      { group: 'cant' },
      { group: 'reached' },
    ] as const;

    expect(legendOrder(groups).map((one) => one.group)).toEqual([
      'reached',
      'notSent',
      'optedOut',
      'cant',
    ]);
  });
});
