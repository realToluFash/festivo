import type { SeatingPlan } from '@soirely/api-client';
import {
  type ChairState,
  type SeatCard,
  guestFirstName,
  listFormat,
  pendingSeatRows,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

/** The assistant's proposed chairs, by place and seat, each with the name it reads (sc-147449). */
export type ProposedSeats = ReadonlyMap<string, string>;

export const NO_PROPOSED: ProposedSeats = new Map();

const at = (placeId: string, seat: number) => `${placeId}:${seat}`;

/** Only while the event has no Auto-seat proposal of its own, which reads as free in the app (sc-4019, sc-4027). A companion with no name of their own reads as their lead's guest. */
export function proposedSeatsOf(
  t: TFunction,
  card: SeatCard | null,
  plan: SeatingPlan | null,
): ProposedSeats {
  if (plan == null || plan.proposal != null) return NO_PROPOSED;
  const rows = pendingSeatRows(card, plan);
  if (rows.length === 0) return NO_PROPOSED;
  const byId = new Map(plan.guests.map((guest) => [guest.id, guest]));
  const seats = new Map<string, string>();

  for (const row of rows)
    for (const one of row.seats) {
      const guest = byId.get(one.guestId);
      const own = guest?.fullName ?? card?.names[one.guestId] ?? '';
      const lead = guest?.leadId == null ? null : byId.get(guest.leadId);
      const name =
        own.trim() !== ''
          ? guestFirstName(own)
          : t('guestList.guestOf', { host: lead?.fullName ?? guest?.household ?? '' });
      seats.set(at(row.tableId, one.seat), name);
    }

  return seats;
}

export function proposedAt(seats: ProposedSeats, placeId: string, seat: number): string | null {
  return seats.get(at(placeId, seat)) ?? null;
}

function proposedOf(seats: ProposedSeats, placeId: string): { seat: number; name: string }[] {
  return [...seats]
    .flatMap(([key, name]) => {
      const split = key.lastIndexOf(':');

      return key.slice(0, split) === placeId ? [{ seat: Number(key.slice(split + 1)), name }] : [];
    })
    .sort((a, b) => a.seat - b.seat);
}

/** The names proposed at one place, in seat order. */
export function proposedAtPlace(seats: ProposedSeats, placeId: string): string[] {
  return proposedOf(seats, placeId).map((one) => one.name);
}

export function proposedSeatsAt(seats: ProposedSeats, placeId: string): number[] {
  return proposedOf(seats, placeId).map((one) => one.seat);
}

/** A table's proposed chairs in words, under its name on a Tables card and a List row: "Proposed: Sophie, Marc". */
export function proposedLine(
  t: TFunction,
  locale: string,
  seats: ProposedSeats,
  placeId: string,
): string | null {
  const names = proposedAtPlace(seats, placeId);
  if (names.length === 0) return null;

  return t('seatAssist.proposedChair', {
    name: listFormat(locale, { type: 'unit', style: 'short' }).format(names),
  });
}

/** A free chair the assistant proposed reads "Proposed: {first name}"; any other chair reads as it is (null). */
export function proposedChairWord(
  t: TFunction,
  seats: ProposedSeats,
  placeId: string,
  seat: number,
  state: ChairState,
): string | null {
  const name = state === 'empty' ? proposedAt(seats, placeId, seat) : null;

  return name == null ? null : t('seatAssist.proposedChair', { name });
}

/** A place's name as it is heard while chairs are proposed at it: "Table 4, 2 proposed". It is seen plain. */
export function proposedPlaceSaid(
  t: TFunction,
  seats: ProposedSeats,
  placeId: string,
  name: string,
): string {
  const count = proposedAtPlace(seats, placeId).length;

  return count === 0 ? name : t('seatAssist.tableProposedCount', { name, count });
}
