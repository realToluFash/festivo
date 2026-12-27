import { useMemo, useSyncExternalStore } from 'react';
import { cancelRefusal, type GuestMessageDetails } from '@soirely/api-client';
import { countdownRunOut } from '@soirely/domain';

export type CancelOutcome = 'cancelled' | 'went';

/** A follow-up's Cancel that Soirely has not answered for sure: still counting, unconfirmed, or known to have gone and waiting for a read of it as sent. */
export interface OpenCancel<Draft = unknown> {
  eventId: string;
  message: GuestMessageDetails;
  /** What was in the box when Send was pressed. */
  draft: Draft | undefined;
  tries: number;
  stage: 'counting' | 'unconfirmed' | 'went';
  outcome: CancelOutcome | null;
  said: boolean;
}

export type OpenCancels<Draft = unknown> = ReadonlyMap<string, OpenCancel<Draft>>;

const WATCH_MS = 250;

/** Outside the page, so an answer that comes after the host has left Messages is there when they come back. */
let open: OpenCancels = new Map();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

function put(id: string, next: OpenCancel | null): void {
  const now = new Map(open);
  if (next == null) now.delete(id);
  else now.set(id, next);
  open = now;
  for (const listener of listeners) listener();
}

/** What a refusal says for certain; null when Soirely may have stopped the message or not. */
export function certainOutcome(error: unknown): CancelOutcome | null {
  const refusal = cancelRefusal(error, false);

  return refusal === 'cancelled' || refusal === 'went' ? refusal : null;
}

export function openCancel(
  kept: Pick<OpenCancel, 'eventId' | 'message' | 'draft' | 'tries'>,
): void {
  const { id } = kept.message;
  const over = countdownRunOut(kept.message);

  put(id, { ...kept, stage: over ? 'unconfirmed' : 'counting', outcome: null, said: false });
  if (over) return;

  const watch = setInterval(() => {
    if (open.get(id)?.message !== kept.message || open.get(id)?.stage !== 'counting')
      clearInterval(watch);
    else if (countdownRunOut(kept.message)) cancelRanOut(id);
  }, WATCH_MS);
}

export function cancelRanOut(id: string): void {
  const one = open.get(id);
  if (one?.stage === 'counting') put(id, { ...one, stage: 'unconfirmed' });
}

/** False when this Cancel is not open; the first outcome stands. */
export function settleCancel(id: string, outcome: CancelOutcome): boolean {
  const one = open.get(id);
  if (one == null) return false;
  if (one.outcome == null) put(id, { ...one, outcome });

  return true;
}

export function cancelRead(message: Pick<GuestMessageDetails, 'id' | 'state'>): void {
  if (message.state === 'sent') {
    if (open.get(message.id)?.stage === 'went') closeCancel(message.id);
    else settleCancel(message.id, 'went');
  } else if (message.state === 'cancelled' || message.state === 'scheduled')
    settleCancel(message.id, 'cancelled');
}

export function cancelWent(id: string): void {
  const one = open.get(id);
  if (one != null) put(id, { ...one, stage: 'went', outcome: 'went' });
}

export function cancelSaid(id: string): void {
  const one = open.get(id);
  if (one != null && !one.said) put(id, { ...one, said: true });
}

export function closeCancel(id: string): void {
  if (open.has(id)) put(id, null);
}

export function forgetCancels(): void {
  open = new Map();
  for (const listener of listeners) listener();
}

export function isUnconfirmed(one: OpenCancel | undefined): boolean {
  return one?.stage === 'unconfirmed';
}

/** The message with no Cancel left, before Soirely has been read as sending it; null while it still counts down. */
export function pastCountdown(one: OpenCancel | undefined): GuestMessageDetails | null {
  return one == null || one.stage === 'counting'
    ? null
    : { ...one.message, state: 'sent', sending: true };
}

export function useOpenCancels<Draft>(eventId: string): OpenCancels<Draft> {
  const all = useSyncExternalStore(
    subscribe,
    () => open,
    () => open,
  );

  return useMemo(
    () => new Map([...all].filter(([, one]) => one.eventId === eventId)) as OpenCancels<Draft>,
    [all, eventId],
  );
}
