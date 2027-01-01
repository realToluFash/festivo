import {
  ApiError,
  type ColleagueRing,
  type SeatNowAt,
  type SeatingChair,
  type SeatingPlan,
  type SeatingPlaceKind,
  ringsOnChair,
} from '@soirely/api-client';
import { type WaitingParty, chairStateOf, peopleInParty, seatedAt } from '@soirely/domain';

import type { ListRow } from './seatingList.ts';

export type RefusalKey =
  | 'seating.tableFull'
  | 'seating.race'
  | 'seating.raceSeated'
  | 'seating.undoRefused'
  | 'seating.notSaved';

export type SeatRefusal =
  | { kind: 'short'; free: number; party: number }
  | { kind: 'said'; key: RefusalKey; nowAt?: SeatNowAt };

/** What a refused Seat here says, or the party choice it opens (sc-4013). */
export function seatRefusal(error: unknown, party: WaitingParty): SeatRefusal {
  const said = (key: RefusalKey): SeatRefusal => ({ kind: 'said', key });

  if (!(error instanceof ApiError)) return said('seating.notSaved');
  if (error.is('seating_table_full')) return said('seating.tableFull');
  if (error.is('seating_table_short'))
    return {
      kind: 'short',
      free: error.problem.free ?? 0,
      party: error.problem.party ?? peopleInParty(party),
    };
  if (error.is('seating_seat_taken')) {
    const nowAt = error.problem.nowAt;

    return nowAt == null
      ? said('seating.race')
      : { kind: 'said', key: 'seating.raceSeated', nowAt };
  }
  return said('seating.notSaved');
}

export function undoRefusal(error: unknown): RefusalKey {
  return error instanceof ApiError && error.is('seating_undo_stale')
    ? 'seating.undoRefused'
    : 'seating.notSaved';
}

/** Null when nobody moved: the guest was picked onto their own place (sc-145124). */
export function seatedKey(moved: {
  moves: readonly unknown[];
  apart: boolean;
}): 'seating.seatedOne' | 'seating.seatedApart' | 'seating.seatedParty' | null {
  if (moved.moves.length === 0) return null;
  if (moved.moves.length === 1) return 'seating.seatedOne';
  return moved.apart ? 'seating.seatedApart' : 'seating.seatedParty';
}

/** The tables, rows and seats a picked party fits at whole, which the room card lights. */
export function fitting(rows: readonly ListRow[], party: WaitingParty): string[] {
  return rows.filter((row) => row.free >= peopleInParty(party)).map((row) => row.id);
}

export function moveTargets(rows: readonly ListRow[], from: string): ListRow[] {
  return rows.filter((row) => row.id !== from && row.free > 0);
}

export function unusableAt(row: ListRow): readonly number[] {
  const { item } = row;

  if (item.kind === 'seat') return item.one.unusable ? [1] : [];
  return item.one.unusableSeats;
}

/** Each chair of a place in order, its state and every colleague who chose it, uncapped as the Seats sheet shows them (sc-139836). */
export function sheetChairs(plan: SeatingPlan, row: ListRow, rings: readonly ColleagueRing[] = []) {
  const count = row.item.kind === 'seat' ? 1 : row.item.one.seats;
  const unusable = unusableAt(row);

  return Array.from({ length: count }, (_, index) => ({
    seat: index + 1,
    ...chairStateOf(plan, row.id, index + 1, unusable.includes(index + 1)),
    choosers: ringsOnChair(rings, index + 1),
  }));
}

/** The chairs on a Tables card that take a tap of their own: the picked guest's own chair, then, while someone is picked, every chair another guest sits in, to offer the swap (sc-187723). */
export function cardChairTargets(
  plan: SeatingPlan,
  row: ListRow,
  held: SeatingChair | null,
  picking: boolean,
): { seat: number; mine: boolean }[] {
  const own = held?.id === row.id ? held.seat : null;
  const taken = picking
    ? sheetChairs(plan, row)
        .filter(({ seat, guest }) => guest != null && seat !== own)
        .map(({ seat }) => ({ seat, mine: false }))
    : [];

  return own == null ? taken : [{ seat: own, mine: true }, ...taken];
}

/** Who a Mark unusable would sit on: refused before it is sent (sc-4000). */
export function inTheWay(plan: SeatingPlan, row: ListRow, seat: number) {
  return seatedAt(plan, row.id, seat);
}

export function toggledUnusable(row: ListRow, seat: number): number[] {
  const unusable = unusableAt(row);

  return unusable.includes(seat)
    ? unusable.filter((one) => one !== seat)
    : [...unusable, seat].sort((a, b) => a - b);
}

export function placeKind(row: ListRow): SeatingPlaceKind {
  return row.item.kind;
}
