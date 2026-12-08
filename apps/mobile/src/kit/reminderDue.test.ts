import type { DueNow, DueNowRow, PaymentPaid, ScheduledPayment } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  duePaymentOf,
  reminderRowState,
  reminderSettled,
  stillMarked,
  withPaid,
} from './reminderDue.ts';

const paid: PaymentPaid = {
  amount: '840.00',
  paidOn: '2026-12-08',
  reference: null,
  at: '2026-12-08T09:00:00Z',
  by: { id: 'u1', name: 'Ama Owusu' },
  difference: '0.00',
};

const payment = (over: Partial<ScheduledPayment> = {}): ScheduledPayment => ({
  id: 'p1',
  description: 'Deposit',
  amount: '840.00',
  dueOn: '2026-12-10',
  overdue: false,
  addedAsPaid: false,
  paid: null,
  cancelled: null,
  ...over,
});

const row = (paymentId: string, now: ScheduledPayment | null): DueNowRow => ({
  paymentId,
  eventId: 'e1',
  vendor: 'Bloom & Wild',
  description: 'Deposit',
  amount: '840.00',
  payment: now,
});

const sheet = (rows: DueNowRow[]): DueNow => ({
  sentOn: '2026-12-07',
  readOnly: false,
  events: [{ id: 'e1', name: 'Wedding', currency: 'GBP', today: '2026-12-08' }],
  rows,
});

describe("a reminder's Due now in the app (sc-102309)", () => {
  it('reads each row as it now stands: owed, paid since, cancelled, or no longer on the schedule', () => {
    const none = new Set<string>();
    expect(reminderRowState(row('p1', payment()), none)).toBe('owed');
    expect(reminderRowState(row('p1', payment({ paid })), none)).toBe('paid');
    expect(
      reminderRowState(
        row('p1', payment({ cancelled: { at: '2026-12-01T00:00:00Z', by: null, reason: null } })),
        none,
      ),
    ).toBe('cancelled');
    expect(reminderRowState(row('p1', null), none)).toBe('removed');
  });

  it('reads a row marked on this sheet as marked only while it is still paid', () => {
    const here = new Set(['p1']);
    expect(reminderRowState(row('p1', payment({ paid })), here)).toBe('marked');
    expect(reminderRowState(row('p1', payment()), here)).toBe('owed');
  });

  it('has nothing left to pay once every row is paid, cancelled or removed, marked ones counting as paid', () => {
    const rows = [row('p1', payment({ paid })), row('p2', null)];
    expect(reminderSettled(sheet(rows), new Set(['p1']))).toBe(true);
    expect(reminderSettled(sheet([...rows, row('p3', payment({ id: 'p3' }))]), new Set())).toBe(
      false,
    );
    expect(reminderSettled(sheet([]), new Set())).toBe(false);
  });

  it('drops the mark, and so the Undo, from a row a fresh read shows unpaid', () => {
    const here = new Set(['p1', 'p2']);
    const read = sheet([row('p1', payment({ paid })), row('p2', payment({ id: 'p2' }))]);
    expect([...stillMarked(read, here)]).toEqual(['p1']);
    const same = new Set(['p1']);
    expect(stillMarked(read, same)).toBe(same);
  });

  it('shows a payment paid as the server answered, before the read that follows', () => {
    const before = sheet([row('p1', payment()), row('p2', null)]);
    const after = withPaid(before, 'p1', paid);
    expect(after.rows[0]?.payment?.paid).toEqual(paid);
    expect(after.rows[1]?.payment).toBeNull();
    expect(withPaid(after, 'p1', null).rows[0]?.payment?.paid).toBeNull();
  });

  it("gives Mark paid's form the payment as it now stands, and nothing for one removed", () => {
    expect(duePaymentOf(row('p1', payment({ amount: '900.00', overdue: true })))).toMatchObject({
      id: 'p1',
      vendor: 'Bloom & Wild',
      amount: '900.00',
      overdue: true,
    });
    expect(duePaymentOf(row('p1', null))).toBeNull();
  });
});
