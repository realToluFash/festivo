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
