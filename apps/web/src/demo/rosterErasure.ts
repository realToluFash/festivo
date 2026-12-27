import type { Draft } from './roster.ts';

/** Time to put the focus back in the form before the update the demo sends arrives. */
export const UPDATE_MS = 3000;

export const UPDATE_WORDS = {
  line: 'Erase this event’s staffing while this page is open.',
  send: 'Send the update in 3 seconds',
  coming: 'The update arrives in 3 seconds. Put the focus where you want it.',
};

/** Anything typed or chosen since the form opened, so a draft typed and cleared again is untouched. */
export function draftChanged(draft: Draft, opened: Draft): boolean {
  return (Object.keys(opened) as (keyof Draft)[]).some((field) => draft[field] !== opened[field]);
}
