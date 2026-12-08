import type { DuePayment, EventQuote, EventQuotes, ScheduledPayment } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { dueNowIds, dueNowSettled, dueNowState } from './dueNow.ts';

const due = (id: string, dueOn: string): DuePayment => ({
  id,
  quoteId: 'q1',
  vendor: 'Bloom & Wild',
  description: 'Deposit',
  amount: '840.00',
  dueOn,
  overdue: false,
});

const scheduled = (id: string, over: Partial<ScheduledPayment> = {}): ScheduledPayment => ({
  id,
  description: 'Deposit',
  amount: '840.00',
  dueOn: '2026-12-10',
  overdue: false,
  addedAsPaid: false,
  paid: null,
  cancelled: null,
  ...over,
});

const quotes = (owed: DuePayment[], payments: ScheduledPayment[]): EventQuotes =>
  ({
    currency: 'GBP',
    timeZone: 'Europe/London',
    entitled: true,
    quotes: [{ id: 'q1', payments } as unknown as EventQuote],
    due: owed,
    totals: { paid: '0', owed: '0', overdue: '0', overdueCount: 0 },
  }) as EventQuotes;

describe('Due now from Everything due (sc-93, Decided 7 Dec 2026)', () => {
  it('lists every payment still owed, soonest first, however many Due next shows', () => {
    const owed = [
      due('d', '2026-12-20'),
      due('a', '2026-11-30'),
      due('c', '2026-12-12'),
      due('b', '2026-12-01'),
    ];

    expect(dueNowIds(quotes(owed, []))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('says how a row now stands: owed, paid by whom, cancelled, or off the schedule', () => {
    const now = quotes(
      [due('owed', '2026-12-10')],
      [
        scheduled('owed'),
        scheduled('paid', {
          paid: {
            amount: '840.00',
            paidOn: '2026-12-06',
            reference: null,
            at: '2026-12-06T10:00:00Z',
            by: { id: 'u1', name: 'Kemi Bello' },
            difference: '0.00',
          },
        }),
        scheduled('cancelled', {
          cancelled: { at: '2026-12-06T10:00:00Z', by: null, reason: null },
        }),
      ],
    );

    expect(dueNowState(now, 'owed').kind).toBe('owed');
    expect(dueNowState(now, 'paid')).toEqual({
      kind: 'paid',
      amount: '840.00',
      paidOn: '2026-12-06',
      by: 'Kemi Bello',
    });
    expect(dueNowState(now, 'cancelled').kind).toBe('cancelled');
    expect(dueNowState(now, 'removed').kind).toBe('gone');
  });

  it('has nothing left to pay once every row is paid, cancelled or removed, its own marks counting as paid', () => {
    const now = quotes([due('b', '2026-12-10')], [scheduled('b')]);

    expect(dueNowSettled(now, ['a', 'b'], [])).toBe(false);
    expect(dueNowSettled(now, ['a', 'b'], ['b'])).toBe(true);
    expect(dueNowSettled(now, [], [])).toBe(false);
  });
});
