import type { DueNowEvent, DuePayment, EventQuotes, ScheduledPayment } from '@soirely/api-client';

import { dueSoonestFirst } from './budgetView.ts';

/** A Due now row as it now stands: still owed, paid (by whom, if they are still on Soirely), cancelled, or gone from the schedule. */
export type DueNowState =
  | { kind: 'owed'; payment: DuePayment }
  | { kind: 'paid'; amount: string; paidOn: string; by: string | null }
  | { kind: 'cancelled' }
  | { kind: 'gone' };

/** One row of Due now, from Everything due (sc-93) or from a reminder (sc-102309), on its own event. */
export interface DueRow {
  id: string;
  vendor: string;
  event: DueNowEvent;
  state: DueNowState;
  /** What a row no longer owed still reads: the payment as the sheet last knew it. */
  was: { description: string; amount: string; dueOn: string | null; overdue: boolean };
}

/** The sheet's rows, fixed when it opens: every payment still owed on the event, soonest first. */
export function dueNowIds(quotes: EventQuotes): string[] {
  return dueSoonestFirst(quotes.due).map((payment) => payment.id);
}

function scheduled(quotes: EventQuotes, id: string): ScheduledPayment | null {
  for (const quote of quotes.quotes) {
    const found = quote.payments.find((payment) => payment.id === id);
    if (found != null) return found;
  }

  return null;
}

/** A row no longer owed: paid, cancelled, or off the schedule. */
export function settledState(payment: ScheduledPayment | null): DueNowState {
  if (payment?.paid != null)
    return {
      kind: 'paid',
      amount: payment.paid.amount,
      paidOn: payment.paid.paidOn,
      by: payment.paid.by?.name ?? null,
    };
  if (payment?.cancelled != null) return { kind: 'cancelled' };

  return { kind: 'gone' };
}

export function dueNowState(quotes: EventQuotes, id: string): DueNowState {
  const owed = quotes.due.find((payment) => payment.id === id);
  if (owed != null) return { kind: 'owed', payment: owed };

  return settledState(scheduled(quotes, id));
}

/** Everything due's rows: the payments fixed when it opened, each as the event's figures now have it. */
export function quoteRows(
  quotes: EventQuotes,
  payments: readonly DuePayment[],
  event: DueNowEvent,
): DueRow[] {
  return payments.map((payment) => ({
    id: payment.id,
    vendor: payment.vendor,
    event,
    state: dueNowState(quotes, payment.id),
    was: payment,
  }));
}

/** Nothing left to pay once every row is paid, cancelled or removed; rows marked in the sheet count as paid. */
export function dueNowSettled(rows: readonly DueRow[], marked: readonly string[]): boolean {
  return (
    rows.length > 0 && rows.every((row) => marked.includes(row.id) || row.state.kind !== 'owed')
  );
}

/** Marks whose row a fresh read shows paid; the rest lose their mark, and so their Undo. The same object when none is lost. */
export function keptMarks<Mark>(
  rows: readonly DueRow[],
  marked: Readonly<Record<string, Mark>>,
): Readonly<Record<string, Mark>> {
  const paid = new Set(rows.filter((row) => row.state.kind === 'paid').map((row) => row.id));
  const lost = Object.keys(marked).filter((id) => !paid.has(id));
  if (lost.length === 0) return marked;
  const kept = { ...marked };
  for (const id of lost) delete kept[id];

  return kept;
}

/** What a tap on a row left on it: a failure keeps Paid to try again; an sc-88 refusal takes it away. */
export interface RowSaid {
  words: string;
  refused: boolean;
}

/** Paid and Paid a different amount: on a row still owed, with Mark paid's rules met, that sc-88 has not refused. */
export function rowPays(state: DueNowState, locked: boolean, said: RowSaid | null): boolean {
  return state.kind === 'owed' && !locked && said?.refused !== true;
}

/** A day as "14 Oct" in the reader's locale: the day a reminder went and the day a payment was paid. */
export function monthDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}
