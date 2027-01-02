import {
  ApiError,
  type DueNow,
  type DueNowRow,
  type PaymentPaid,
  type ScheduledPayment,
} from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  type ReminderDueSeen,
  reminderRows,
  seenDropped,
  seenFailed,
  seenRead,
  seenReading,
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

const row = (paymentId: string, now: ScheduledPayment | null, eventId = 'e1'): DueNowRow => ({
  paymentId,
  eventId,
  vendor: 'Bloom & Wild',
  description: 'Deposit',
  amount: '700.00',
  payment: now,
});

const sheet = (rows: DueNowRow[]): DueNow => ({
  sentOn: '2026-12-07',
  readOnly: false,
  events: [{ id: 'e1', name: 'Wedding', currency: 'GBP', today: '2026-12-08' }],
  rows,
});

const problem = (status: number) =>
  new ApiError({ type: 'about:blank', title: 'No', status } as ConstructorParameters<
    typeof ApiError
  >[0]);

describe("a reminder's Due now in the app (sc-102309)", () => {
  it('reads each row as it now stands: owed, paid since, cancelled, or no longer on the schedule', () => {
    const rows = reminderRows(
      sheet([
        row('owed', payment({ id: 'owed', amount: '900.00', overdue: true })),
        row('paid', payment({ id: 'paid', paid })),
        row(
          'cancelled',
          payment({ cancelled: { at: '2026-12-01T00:00:00Z', by: null, reason: null } }),
        ),
        row('removed', null),
      ]),
    );

    expect(rows.map((one) => one.state.kind)).toEqual(['owed', 'paid', 'cancelled', 'gone']);
    expect(rows[0]?.state).toMatchObject({
      kind: 'owed',
      payment: { id: 'owed', vendor: 'Bloom & Wild', amount: '900.00', overdue: true },
    });
    expect(rows[1]?.state).toEqual({
      kind: 'paid',
      amount: '840.00',
      paidOn: '2026-12-08',
      by: 'Ama Owusu',
    });
  });

  it('reads a removed row as the reminder named it, and leaves out a row on an event it does not list', () => {
    const rows = reminderRows(sheet([row('removed', null), row('elsewhere', payment(), 'e2')]));

    expect(rows.map((one) => one.id)).toEqual(['removed']);
    expect(rows[0]?.was).toEqual({
      description: 'Deposit',
      amount: '700.00',
      dueOn: null,
      overdue: false,
    });
  });

  it('shows a payment paid as the server answered, before the read that follows', () => {
    const before = sheet([row('p1', payment()), row('p2', null)]);
    const after = withPaid(before, 'p1', paid);
    expect(after.rows[0]?.payment?.paid).toEqual(paid);
    expect(after.rows[1]?.payment).toBeNull();
    expect(withPaid(after, 'p1', null).rows[0]?.payment?.paid).toBeNull();
  });
});

describe("a reminder's Due now as it is read (sc-102309, Without a connection)", () => {
  const at = new Date('2026-12-08T09:00:00Z');
  const shown = seenRead(sheet([row('p1', payment())]), at);

  it('answers a 404 with not found, whatever was shown, and says nothing of which', () => {
    expect(seenFailed({ kind: 'loading' }, problem(404))).toEqual({ kind: 'notFound' });
    expect(seenFailed(shown, problem(404))).toEqual({ kind: 'notFound' });
  });

  it('says the payments did not load when nothing was read and the read failed', () => {
    expect(seenFailed({ kind: 'loading' }, problem(500))).toEqual({ kind: 'failed' });
    expect(seenFailed({ kind: 'loading' }, new TypeError('Network request failed'))).toEqual({
      kind: 'failed',
    });
  });

  it('keeps the rows shown and locks Paid and Undo when a read fails after them', () => {
    expect(seenFailed(shown, problem(500))).toMatchObject({
      kind: 'shown',
      live: false,
      getting: false,
      failed: true,
    });
    expect(seenFailed(shown, new TypeError('Network request failed'))).toMatchObject({
      kind: 'shown',
      live: false,
      failed: false,
    });
  });

  it('is no longer live once the line drops, and reconnecting once it reads again', () => {
    const dropped = seenDropped(shown);
    expect(dropped).toMatchObject({ kind: 'shown', live: false });
    expect(seenReading(dropped)).toMatchObject({ live: false, getting: true });
    expect(seenReading(shown)).toBe(shown);
  });

  it('shows loading when it reads again with nothing shown', () => {
    const none: ReminderDueSeen[] = [{ kind: 'failed' }, { kind: 'notFound' }];
    for (const was of none) expect(seenReading(was)).toEqual({ kind: 'loading' });
  });

  it('is live again with the rows a read answered', () => {
    expect(shown).toMatchObject({ kind: 'shown', live: true, getting: false, failed: false, at });
  });
});
