import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type ChairState, type FloorItem, initialsOf } from '@soirely/domain';

import { chairPlaces } from '../../kit/seatingRoom.ts';
import { usableChairs } from './seatingRoomRules.ts';

type Seated = ReadonlyMap<number, SeatingGuest>;

const WORKED_OUT = new WeakMap<SeatingPlan, ReadonlyMap<string, Seated>>();
const NOBODY: Seated = new Map();

/** The whole room is drawn at once, and at 1,000 guests looking each chair up in them takes a million steps. */
export function seatedAtPlace(plan: SeatingPlan, id: string): Seated {
  let known = WORKED_OUT.get(plan);
  if (known == null) {
    const places = new Map<string, Map<number, SeatingGuest>>();
    for (const guest of plan.guests) {
      if (guest.seat == null) continue;
      const place = places.get(guest.seat.id) ?? new Map<number, SeatingGuest>();
      places.set(guest.seat.id, place.set(guest.seat.seat, guest));
    }
    known = places;
    WORKED_OUT.set(plan, known);
  }

  return known.get(id) ?? NOBODY;
}

export function spacesOf(item: FloorItem): readonly number[] {
  return item.kind === 'table' ? item.one.wheelchairSpaces : [];
}

/** An item's chairs in seat order, each with who is in it. */
export function chairsIn(
  plan: SeatingPlan,
  item: FloorItem,
): { seat: number; state: ChairState; guest: SeatingGuest | null; space: boolean }[] {
  const seated = seatedAtPlace(plan, item.one.id);
  const usable = new Set(usableChairs(item));
  const spaces = spacesOf(item);

  return chairPlaces(item).map(({ seat }) => {
    const guest = seated.get(seat) ?? null;
    const space = spaces.includes(seat);
    if (guest != null)
      return { seat, state: guest.fullName == null ? 'held' : 'taken', guest, space };

    return { seat, state: usable.has(seat) ? 'empty' : 'unusable', guest, space };
  });
}

export function initialsIn(plan: SeatingPlan, item: FloorItem): (string | null)[] {
  return chairsIn(plan, item).map(({ guest, space }) =>
    guest?.fullName == null || space ? null : initialsOf(guest.fullName),
  );
}
