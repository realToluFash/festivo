import type { DuePayment, EventQuotes, ScheduledPayment } from '@soirely/api-client';

import { dueSoonestFirst } from './budgetView.ts';

/** A Due now row as it now stands: still owed, paid (by whom, if they are still on Soirely), cancelled, or gone from the schedule. */
export type DueNowState =
  | { kind: 'owed'; payment: DuePayment }
  | { kind: 'paid'; amount: string; paidOn: string; by: string | null }
  | { kind: 'cancelled' }
  | { kind: 'gone' };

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

export function dueNowState(quotes: EventQuotes, id: string): DueNowState {
  const owed = quotes.due.find((payment) => payment.id === id);
  if (owed != null) return { kind: 'owed', payment: owed };
  const payment = scheduled(quotes, id);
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

/** Nothing left to pay once every row is paid, cancelled or removed; rows marked in the sheet count as paid. */
export function dueNowSettled(
  quotes: EventQuotes,
  ids: readonly string[],
  marked: readonly string[],
): boolean {
  return (
    ids.length > 0 &&
    ids.every((id) => marked.includes(id) || dueNowState(quotes, id).kind !== 'owed')
  );
}
