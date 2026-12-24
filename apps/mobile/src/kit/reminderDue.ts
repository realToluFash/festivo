import { ApiError, type DueNow, type DueNowRow, type PaymentPaid } from '@soirely/api-client';
import { neverReached } from '@soirely/domain';

import { type DueNowState, type DueRow, settledState } from './dueNow.ts';

export type ReminderDueSeen =
  | { kind: 'loading' }
  /** Nothing read yet, and the read failed: nothing is kept on the device, so there are no rows to show. */
  | { kind: 'failed' }
  /** No such reminder, or nothing left on it the reader holds the budget on: the same answer. */
  | { kind: 'notFound' }
  | {
      kind: 'shown';
      sheet: DueNow;
      /** When the rows were last read. */
      at: Date;
      /** Read since the line last opened: only then are Paid, Paid a different amount and Undo offered. */
      live: boolean;
      getting: boolean;
      /** Soirely answered the last read with an error, not a lost connection. */
      failed: boolean;
    };

export function seenRead(sheet: DueNow, at: Date): ReminderDueSeen {
  return { kind: 'shown', sheet, at, live: true, getting: false, failed: false };
}

/** A read that did not: not found on a 404; otherwise the rows shown stay, Paid and Undo locked, and with none shown it did not load. */
export function seenFailed(was: ReminderDueSeen, error: unknown): ReminderDueSeen {
  if (error instanceof ApiError && error.problem.status === 404) return { kind: 'notFound' };
  if (was.kind !== 'shown') return { kind: 'failed' };

  return { ...was, live: false, getting: false, failed: !neverReached(error) };
}

export function seenReading(was: ReminderDueSeen): ReminderDueSeen {
  if (was.kind !== 'shown') return { kind: 'loading' };

  return was.live ? was : { ...was, getting: true };
}

/** The line dropped or the app went to the background: what is shown is no longer live. */
export function seenDropped(was: ReminderDueSeen): ReminderDueSeen {
  return was.kind === 'shown' && was.live ? { ...was, live: false } : was;
}

function reminderState(row: DueNowRow): DueNowState {
  const payment = row.payment;
  if (payment == null || payment.paid != null || payment.cancelled != null)
    return settledState(payment);

  return {
    kind: 'owed',
    payment: {
      id: row.paymentId,
      quoteId: '',
      vendor: row.vendor,
      description: payment.description,
      amount: payment.amount,
      dueOn: payment.dueOn,
      overdue: payment.overdue,
    },
  };
}

export function reminderRows(sheet: DueNow): DueRow[] {
  return sheet.rows.flatMap((row) => {
    const event = sheet.events.find((one) => one.id === row.eventId);
    if (event == null) return [];

    return [
      {
        id: row.paymentId,
        vendor: row.vendor,
        event,
        state: reminderState(row),
        was: {
          description: row.payment?.description ?? row.description,
          amount: row.payment?.amount ?? row.amount,
          dueOn: row.payment?.dueOn ?? null,
          overdue: row.payment?.overdue ?? false,
        },
      },
    ];
  });
}

/** The sheet with one payment's paid state as the server answered a write, before the read that follows. */
export function withPaid(sheet: DueNow, paymentId: string, paid: PaymentPaid | null): DueNow {
  return {
    ...sheet,
    rows: sheet.rows.map((row) =>
      row.paymentId === paymentId && row.payment != null
        ? { ...row, payment: { ...row.payment, paid } }
        : row,
    ),
  };
}
