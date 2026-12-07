/** Leave's and Remove's opener before their Ask: resting, checking what the person leads on its own row, or the list failed and its Ask says so (sc-120407). */
export type LeadsCheck = 'idle' | 'checking' | 'notLoaded';

/** Where a state link opens the opener: checking and held, or with the failed Ask open. */
export type LeadsCheckStart = 'checking' | 'notLoaded' | null;

/** The first tap checks; a second while it checks opens nothing more. */
export function tapped(now: LeadsCheck): LeadsCheck {
  return now === 'idle' ? 'checking' : now;
}

/** The list came in or failed: in, the Ask opens whole and the opener rests; failed, the failed Ask opens. Only a check still running is answered. */
export function answered(now: LeadsCheck, cameIn: boolean): { check: LeadsCheck; opens: boolean } {
  if (now !== 'checking') return { check: now, opens: false };

  return cameIn ? { check: 'idle', opens: true } : { check: 'notLoaded', opens: false };
}

/** Try again is the first tap again: the failed Ask closes and the opener checks on its own row. */
export function triedAgain(now: LeadsCheck): LeadsCheck {
  return now === 'notLoaded' ? 'checking' : now;
}

/** Gone elsewhere while it checks: no Ask opens afterwards. */
export function left(now: LeadsCheck): LeadsCheck {
  return now === 'checking' ? 'idle' : now;
}

export function checkFrom(start: LeadsCheckStart): LeadsCheck {
  return start ?? 'idle';
}

/** As Organisation's sends. A state link that opens checking holds 30 s so the flow's scroll reaches the row before the Ask opens. */
export const CHECK_MS = 1200;
export const CHECK_HELD_MS = 30000;
