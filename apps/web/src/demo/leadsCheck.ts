/** Leave and Remove ask for the list of what the person leads before their Ask opens (sc-120407): the row checks, then the Ask opens whole. A list that fails opens the Ask's own notLoaded phase, and its Try again taps the row again. */
export type LeadsCheck = 'idle' | 'checking';

export type CheckStep = 'tap' | 'in' | 'left';

export const CHECK_MS = 1200;

const NEXT: Record<CheckStep, Partial<Record<LeadsCheck, LeadsCheck>>> = {
  tap: { idle: 'checking' },
  in: { checking: 'idle' },
  left: { checking: 'idle' },
};

export function nextCheck(now: LeadsCheck, step: CheckStep): LeadsCheck {
  return NEXT[step][now] ?? now;
}
