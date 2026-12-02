/** Leave and Remove ask for the list of what the person leads before their Ask opens (sc-120407): the row checks, then the Ask opens whole, or failed. */
export type LeadsCheck = 'idle' | 'checking' | 'in' | 'notLoaded';

export type CheckStep = 'tap' | 'in' | 'failed' | 'tryAgain' | 'close' | 'left';

export const CHECK_MS = 1200;

const NEXT: Record<CheckStep, Partial<Record<LeadsCheck, LeadsCheck>>> = {
  tap: { idle: 'checking' },
  in: { checking: 'in' },
  failed: { checking: 'notLoaded' },
  tryAgain: { notLoaded: 'checking' },
  close: { checking: 'idle', in: 'idle', notLoaded: 'idle' },
  left: { checking: 'idle' },
};

export function nextCheck(now: LeadsCheck, step: CheckStep): LeadsCheck {
  return NEXT[step][now] ?? now;
}
