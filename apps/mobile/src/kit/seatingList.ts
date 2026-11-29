import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import {
  type FloorItem,
  type WaitingParty,
  floorItems,
  freeAt,
  groupOf,
  inReadingOrder,
  seatsOf,
  takenAt,
  waitingParties,
} from '@soirely/domain';

export type ListTab = 'space' | 'full' | 'all';

export interface ListRow {
  item: FloorItem;
  id: string;
  seats: number;
  taken: number;
  free: number;
  seated: string[];
}

export function listRows(plan: SeatingPlan): ListRow[] {
  return inReadingOrder(floorItems(plan)).map((item) => {
    const id = item.one.id;
    const here = plan.guests
      .filter((guest) => guest.seat?.id === id)
      .sort((a, b) => (a.seat?.seat ?? 0) - (b.seat?.seat ?? 0));
    const place =
      item.kind === 'seat'
        ? { id, seats: 1, unusableSeats: item.one.unusable ? [1] : [] }
        : { id, seats: item.one.seats, unusableSeats: item.one.unusableSeats };

    return {
      item,
      id,
      seats: seatsOf(item),
      taken: takenAt(plan, id),
      free: freeAt(plan, place),
      seated: here.map((guest) => guest.fullName ?? ''),
    };
  });
}

export function tabRows(rows: readonly ListRow[], tab: ListTab): ListRow[] {
  if (tab === 'all') return [...rows];
  return rows.filter((row) => (tab === 'space' ? row.free > 0 : row.free === 0));
}

export function openingTab(rows: readonly ListRow[]): ListTab {
  return rows.some((row) => row.free > 0) ? 'space' : 'all';
}

export interface TrayChip {
  group: string | null;
  count: number;
}

/** Chips only while the tray's parties fall in two or more groups, No group counting as one and coming last (sc-4016). */
export function trayChips(parties: readonly WaitingParty[]): TrayChip[] {
  const counts = new Map<string | null, number>();

  for (const party of parties) {
    const group = groupOf(party);

    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  if (counts.size < 2) return [];

  const named = [...counts].filter(([group]) => group != null);
  const none = counts.get(null);

  return [
    ...named.map(([group, count]) => ({ group, count })),
    ...(none == null ? [] : [{ group: null, count: none }]),
  ];
}

export function withoutSeat(guests: readonly SeatingGuest[]): {
  coming: number;
  undecided: number;
  parties: WaitingParty[];
} {
  const parties = waitingParties(guests);
  const people = (party: WaitingParty) => 1 + party.companions.length;

  return {
    parties,
    coming: parties
      .filter((party) => party.lead.reply === 'coming')
      .reduce((sum, party) => sum + people(party), 0),
    undecided: parties
      .filter((party) => party.lead.reply !== 'coming')
      .reduce((sum, party) => sum + people(party), 0),
  };
}

export function seatOfGuest(
  plan: SeatingPlan,
  guestId: string,
): { place: string; seat: number } | null {
  const seat = plan.guests.find((guest) => guest.id === guestId)?.seat;

  return seat == null ? null : { place: seat.id, seat: seat.seat };
}
