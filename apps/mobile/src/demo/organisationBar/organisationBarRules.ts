/** How long the demo's loading state reads invitations and join offers before the fields appear. */
export const READ_MS = 2400;

export type Reading = 'none' | 'held' | 'timed';

/** `?state=loading` reads for READ_MS then shows the fields; `&hold=1` keeps it reading, to press Sign out at leisure. */
export function readingOf(state: string | undefined, hold: string | undefined): Reading {
  if (state !== 'loading') return 'none';

  return hold === '1' ? 'held' : 'timed';
}

/** The step is 3 of 4 after an email sign-up, and 1 of 2 after Google or Apple, as today. */
export function barStep(short: boolean): readonly [number, number] {
  return short ? [1, 2] : [3, 4];
}
