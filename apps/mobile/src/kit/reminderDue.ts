import type { DueNow, DueNowRow, DuePayment, PaymentPaid } from '@soirely/api-client';

/** A reminder's row as Due now shows it: marked on this sheet, still owed, or settled since the reminder (sc-102309). */
export type ReminderRowState = 'marked' | 'owed' | 'paid' | 'cancelled' | 'removed';

export function reminderRowState(
  row: DueNowRow,
  markedHere: ReadonlySet<string>,
): ReminderRowState {
  if (markedHere.has(row.paymentId) && row.payment?.paid != null) return 'marked';
  if (row.payment == null) return 'removed';
  if (row.payment.paid != null) return 'paid';
  if (row.payment.cancelled != null) return 'cancelled';

  return 'owed';
}

/** Nothing left to pay from this reminder: every row paid, cancelled or removed, those marked here included. */
export function reminderSettled(sheet: DueNow, markedHere: ReadonlySet<string>): boolean {
  return (
    sheet.rows.length > 0 && sheet.rows.every((row) => reminderRowState(row, markedHere) !== 'owed')
  );
}

/** Rows marked here that a fresh read shows are no longer paid lose their mark, and so their Undo. */
export function stillMarked(sheet: DueNow, markedHere: ReadonlySet<string>): ReadonlySet<string> {
  const kept = new Set(
    [...markedHere].filter(
      (id) => sheet.rows.find((row) => row.paymentId === id)?.payment?.paid != null,
    ),
  );

  return kept.size === markedHere.size ? markedHere : kept;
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

/** What Mark paid's form reads a reminder's row as: the payment as it now stands. */
export function duePaymentOf(row: DueNowRow): DuePayment | null {
  if (row.payment == null) return null;

  return {
    id: row.paymentId,
    quoteId: '',
    vendor: row.vendor,
    description: row.payment.description,
    amount: row.payment.amount,
    dueOn: row.payment.dueOn,
    overdue: row.payment.overdue,
  };
}

/** A day as "14 Oct" in the reader's locale: the day the reminder went and the day a payment was paid. */
export function monthDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}
