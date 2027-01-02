import { type Guest, byName, stateOf } from '../guestList/guestListRules.ts';
import { ANSWERS } from './newDatesSample.ts';

export const FIRST_SHOWN = 2;
/** How long the open list waits before one more guest says yes. */
export const ANSWER_ARRIVES_MS = 3000;

export interface DatesTally {
  agreed: number;
  waiting: readonly Guest[];
}

/** A guest and their companions are one party. Only Coming guests count; those asked stand before those not asked yet, and a yes with nothing against it was given for the current dates. */
export function datesTally(guests: readonly Guest[]): DatesTally {
  const coming = byName(guests.filter((guest) => stateOf(guest) === 'coming'));
  const at = (wanted: Guest['dates']) =>
    coming.filter((guest) => (guest.dates ?? 'agreed') === wanted);

  return { agreed: at('agreed').length, waiting: [...at('asked'), ...at('notAsked')] };
}

export function withAnswer(guests: readonly Guest[]): readonly Guest[] {
  return guests.map((guest) =>
    guest.name === ANSWERS ? { ...guest, dates: 'agreed' as const } : guest,
  );
}
