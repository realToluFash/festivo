import { describe, expect, it } from 'vitest';
import { legendOrder, receiptGroupOf, receiptGroups } from './receipt.ts';

describe('receiptGroups', () => {
  it('puts each guest in their group, in Who it reached order, keeping the order within each', () => {
    const deliveries = [
      { name: 'Abena Mensah', state: 'delivered', reason: null },
      { name: 'Joaquín Ruiz', state: 'not_sent', reason: 'no_address' },
      { name: 'Kemi Bello', state: 'not_sent', reason: 'bouncing' },
      { name: 'Lars Johansson', state: 'not_sent', reason: 'unsubscribed' },
      { name: 'Tomás Ferreira', state: 'bounced', reason: null },
      { name: 'Zainab Bello', state: 'sent', reason: null },
    ] as const;

    expect(
      receiptGroups(deliveries).map(({ group, deliveries: people }) => [
        group,
        people.map((one) => one.name),
      ]),
    ).toEqual([
      ['bounced', ['Tomás Ferreira']],
      ['notSent', ['Kemi Bello']],
      ['optedOut', ['Lars Johansson']],
      ['cant', ['Joaquín Ruiz']],
      ['reached', ['Abena Mensah', 'Zainab Bello']],
    ]);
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
