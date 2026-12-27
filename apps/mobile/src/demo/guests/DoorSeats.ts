import { say } from '../seating/SeatingWords.ts';

/** sc-60684: the door names each person's own seat, in sc-4022's words, from the plan as it is now. sc-202680 adds the table's chair, null where none is saved. */
export type Seat =
  | { kind: 'table'; table: string; chair: number | null; section: string | null }
  | { kind: 'row'; row: string; n: number; section: string | null }
  | { kind: 'single'; seat: string; section: string | null };

/** Whether anyone on the event has a taken seat: until then the door shows no seat line at all. */
export type Seating = 'seated' | 'none';

export const NO_SEAT = 'No seat yet';

export const seatingOf = (value: string | undefined): Seating =>
  value === 'none' ? 'none' : 'seated';

/** The host's own names, never translated; a table with no saved chair drops ", seat {n}", a seat in no section " · {section}". */
export function seatWords(seat: Seat): string {
  if (seat.kind === 'row') {
    return seat.section == null
      ? `Row ${seat.row}, seat ${seat.n}`
      : say.rowSeat(seat.row, seat.n, seat.section);
  }
  const place = seat.kind === 'table' ? tableWords(seat.table, seat.chair) : seat.seat;
  return seat.section == null ? place : `${place} · ${seat.section}`;
}

function tableWords(table: string, chair: number | null): string {
  return chair == null ? table : say.tableSeat(table, chair);
}

const table = (name: string, chair: number | null, section: string | null = null): Seat => ({
  kind: 'table',
  table: name,
  chair,
  section,
});

/** Taken seats on the wedding's plan, by door key. Anyone absent reads No seat yet: a walk-in, a held
 * companion (Adanna, Folasade's guest), a seat freed by Not coming (Camille), an Auto-seat proposal
 * not accepted (Lucía), and the not yet invited. */
const SEATS: Readonly<Record<string, Seat>> = {
  musa: table('Table 2', 3, 'Garden side'),
  'musa.0': table('Table 2', 4, 'Garden side'),
  amaka: table('Table 5', 2, 'Stage side'),
  emeka: { kind: 'single', seat: 'Seat 12', section: 'By the bar' },
  folasade: { kind: 'row', row: 'C', n: 14, section: 'Upper balcony east' },
  ines: table('Table 4', 7, 'Garden side'),
  'ines.0': table('Table 4', 8, 'Garden side'),
  joaquin: table('Table 8', 1, 'By the bar'),
  kwame: table('Table 7', 4),
  marta: table('Table 6', null, 'Garden side'),
  ngozi: table('Table 5', 6, 'Stage side'),
  sophie: table('Table 3', 9, 'Stage side'),
  'sophie.0': table('Table 3', 10, 'Stage side'),
};

/** Seats that changed on another device after this one went offline, as its downloaded list still has them: Inês was in seat 3. */
const DOWNLOADED: Readonly<Record<string, Seat>> = {
  ines: table('Table 4', 3, 'Garden side'),
};

/** The line under a person's name at the door, or null when the event has nobody seated yet; offline, from the downloaded list. */
export function seatLineOf(key: string, seating: Seating, offline = false): string | null {
  if (seating === 'none') return null;
  const seat = (offline ? DOWNLOADED[key] : undefined) ?? SEATS[key];
  return seat == null ? NO_SEAT : seatWords(seat);
}
