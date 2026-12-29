import type { SeatingMove } from '@soirely/api-client';
import type { ListWorld } from '@soirely/domain';

/** A saved list on its way to Seating's bar, with what its one Undo needs: the moves, and the names the check knew. */
export interface SavedList {
  words: string;
  moves: SeatingMove[];
  world: Pick<ListWorld, 'people' | 'places'>;
}

/** Held in the module's memory, not the browser's history: the Undo goes with a reload, as Seating's others do. */
let saved: { eventId: string; list: SavedList } | null = null;

export function leaveSavedList(eventId: string, list: SavedList): void {
  saved = { eventId, list };
}

export function savedListOf(eventId: string): SavedList | null {
  return saved?.eventId === eventId ? saved.list : null;
}

export function forgetSavedList(): void {
  saved = null;
}

/** How Close hands Seating the way back in, to focus it. */
export const LIST_CLOSED = { seatListClosed: true } as const;

export function listClosed(state: unknown): boolean {
  return typeof state === 'object' && state != null && 'seatListClosed' in state;
}
