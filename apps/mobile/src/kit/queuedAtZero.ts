/** The messages whose ten seconds counted down on this screen: only they say they are queued as they send (sc-161763). */
const countedHere = new Set<string>();
/** The messages whose queued line has been said, so it is said once per send. */
const saidHere = new Set<string>();

export function countdownHere(id: string): void {
  countedHere.add(id);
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

/** Lets a held message read as sent once its queued line has had time to be said; returns what stops that. */
export function releaseOnceSaid(release: () => void): () => void {
  const timer = setTimeout(release, SAID_APART_MS);

  return () => clearTimeout(timer);
}
