import { type Counting, countdownNow } from '@soirely/domain';

/** The messages whose ten seconds counted down on this screen: only they say they are queued as they send (sc-161763). */
const countedHere = new Set<string>();
/** The messages whose queued line has been said, so it is said once per send. */
const saidHere = new Set<string>();

/** Its countdown is drawn here: it counts down here only while its ten seconds are still running, not when drawn from an old read after its 0 (sc-165308). */
export function countdownHere(message: Counting): void {
  if (!countdownNow(message).sending) countedHere.add(message.id);
}

export function skipQueued(id: string): void {
  countedHere.delete(id);
}

/** Whether a message sending now went through its ten seconds here, rather than being found sending on opening it. */
export function queuedHere(id: string): boolean {
  return countedHere.has(id);
}

/** Whether its queued line has been said on this screen. */
export function queuedSaid(id: string): boolean {
  return saidHere.has(id);
}

/** True the first time only. */
export function sayQueued(id: string): boolean {
  if (saidHere.has(id)) return false;
  saidHere.add(id);

  return true;
}

/** Leaving Messages, or the conversation they are in, ends every message's claim to its queued line (sc-165308). */
export function forgetQueued(): void {
  countedHere.clear();
  saidHere.clear();
}

/** Long enough for a screen reader to finish the queued line before the receipt replaces it. */
export const SAID_APART_MS = 1500;

/** Whether a message already done as it reads as sent still reads as sending: its countdown ran here and its queued line is not yet said (sc-165308). */
export function heldAsSending(id: string): boolean {
  return countedHere.has(id) && !saidHere.has(id);
}

/** Whether a message reads as sending: Soirely says so, or it is held while its queued line is said, for as long as it still claims that line (sc-165308). */
export function readsAsSending(id: string, sending: boolean, telling: boolean): boolean {
  return sending || (telling && countedHere.has(id));
}

/** Lets a held message read as sent once its queued line has had time to be said; returns what stops that. */
export function releaseOnceSaid(release: () => void): () => void {
  const timer = setTimeout(release, SAID_APART_MS);

  return () => clearTimeout(timer);
}
