import type { DuePayment, EventQuote, EventQuotes, ScheduledPayment } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  type DueRow,
  dueNowIds,
  dueNowSettled,
  dueNowState,
  keptMarks,
  quoteRows,
  rowPays,
} from './dueNow.ts';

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

const event = { id: 'e1', name: 'Wedding', currency: 'GBP', today: '2026-12-08' };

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
    const rows = quoteRows(now, [due('a', '2026-12-01'), due('b', '2026-12-10')], event);

    expect(dueNowSettled(rows, [])).toBe(false);
    expect(dueNowSettled(rows, ['b'])).toBe(true);
    expect(dueNowSettled([], [])).toBe(false);
  });

  it('keeps what a row read when it opened, for a row no longer owed', () => {
    const [row] = quoteRows(quotes([], []), [due('a', '2026-12-01')], event);

    expect(row).toMatchObject({ id: 'a', vendor: 'Bloom & Wild', event, state: { kind: 'gone' } });
    expect(row?.was).toMatchObject({
      description: 'Deposit',
      amount: '840.00',
      dueOn: '2026-12-01',
    });
  });
});

describe('the marks Due now keeps after a fresh read (sc-102309)', () => {
  const row = (id: string, state: DueRow['state']): DueRow => ({
    id,
    vendor: 'Bloom & Wild',
    event,
    state,
    was: { description: 'Deposit', amount: '840.00', dueOn: null, overdue: false },
  });
  const paidState = { kind: 'paid', amount: '840.00', paidOn: '2026-12-08', by: null } as const;

  it('drops the mark, and so the Undo, from a row the read shows unpaid', () => {
    const rows = [row('p1', paidState), row('p2', { kind: 'gone' })];

    expect(keptMarks(rows, { p1: 1, p2: 2 })).toEqual({ p1: 1 });
  });

  it('gives back the same marks when every marked row is still paid', () => {
    const marks = { p1: 1 };

    expect(keptMarks([row('p1', paidState)], marks)).toBe(marks);
  });
});

describe('rowPays', () => {
  const owed = { kind: 'owed', payment: due('p1', '2026-12-10') } as const;

  it('gives a row whose tap failed its Paid back, to try again', () => {
    const failed = { words: 'Not saved. Check your connection and try again.', refused: false };

    expect(rowPays(owed, false, failed)).toBe(true);
  });

  it('takes Paid away from a row sc-88 refused', () => {
    expect(rowPays(owed, false, { words: 'Already paid.', refused: true })).toBe(false);
  });

  it('shows Paid on a row still owed with nothing said, and not when locked or no longer owed', () => {
    expect(rowPays(owed, false, null)).toBe(true);
    expect(rowPays(owed, true, null)).toBe(false);
    expect(rowPays({ kind: 'cancelled' }, false, null)).toBe(false);
  });
});
