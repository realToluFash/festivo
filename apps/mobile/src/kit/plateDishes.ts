import type { SeatPlateOptions } from '@soirely/domain';

/** Change a plate's dishes for a table: read, unread when the read failed, or not tried for want of a connection. */
export type PlatesRead = SeatPlateOptions[] | 'unread' | 'offline';

export type PlateDishesState = PlatesRead | 'notAsked' | 'reading';

/** A form that opens on Change a plate, kept through a turn that remounted it, reads the dishes again from the start. */
export const dishesOnOpen = (kind: string | null): PlateDishesState =>
  kind === 'plate' ? 'reading' : 'notAsked';

/** The New dish's place holds the unread line and Try again, and the seats show no reasons, since both come from the read. */
export const dishesUnread = (dishes: PlateDishesState): boolean =>
  dishes === 'unread' || dishes === 'offline';

/** What a Try again answer leaves: offline it reads nothing and the form's connection line shows; a good read is said aloud, as the button it was on goes away. */
export function afterReadAgain(
  was: PlateDishesState,
  answer: PlatesRead,
): { dishes: PlateDishesState; offline: boolean; say: 'read' | 'offline' | null } {
  if (answer === 'offline') return { dishes: was, offline: true, say: 'offline' };
  if (answer === 'unread') return { dishes: answer, offline: false, say: null };

  return { dishes: answer, offline: false, say: 'read' };
}
