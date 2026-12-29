import type { PayerSending } from '@soirely/api-client';
import { sendsFirst } from '@soirely/domain';

/** What a payer's Send offers in the app (sc-1300): nothing for anyone who may not send, the connection line without one, else the first send or Send again. */
export type SendOffer = 'none' | 'offline' | 'first' | 'again';

/** Send is offered only with a connection and the figures current; a press in flight stays the primary, busy. */
export function sendOffer(sending: PayerSending | null, live: boolean, busy: boolean): SendOffer {
  if (sending == null) return 'none';
  if (!live) return 'offline';

  return sendsFirst(sending) || busy ? 'first' : 'again';
}

/** A press goes out only when Send is offered and no other press is in flight: never queued, and never sharing a link it cannot check. */
export function sendGoesOut(
  sending: PayerSending | null,
  live: boolean,
  inFlight: boolean,
): boolean {
  const offer = sendOffer(sending, live, false);

  return !inFlight && (offer === 'first' || offer === 'again');
}

/** The line in place of Send names the strip's cause: a refresh that failed waits for the figures, no connection for one (sc-168874). */
export function heldLineKey(
  notUpdated: boolean,
): 'eventBudget.payers.whenCurrent' | 'eventBudget.payers.needsConnection' {
  return notUpdated ? 'eventBudget.payers.whenCurrent' : 'eventBudget.payers.needsConnection';
}
