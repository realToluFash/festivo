import type { SeatingNote, SeatingNotes, SeatingPlan } from '@soirely/api-client';
import { type TFunction } from 'i18next';
import { type FloorItem, floorItems, itemName } from './seatingItems.ts';

export type NoteState = 'kept' | 'broken' | 'waiting';

export interface Broken {
  note: SeatingNote;
  places: FloorItem[];
  words: string;
}

export const NO_NOTES: SeatingNotes = { notes: [], guests: [] };

/** Where a guest's own seat is: a table, a row, or a single seat, each a table here as on Tables (sc-4003). A seat held for a companion is the companion's, never the guest's. */
export function placeOf(plan: SeatingPlan, guestId: string): FloorItem | null {
  const seat = plan.guests.find((guest) => guest.id === guestId)?.seat;

  if (seat == null) return null;
  return (
    floorItems(plan).find((item) => item.kind === seat.kind && item.one.id === seat.id) ?? null
  );
}

export function stateOf(
  plan: SeatingPlan,
  note: SeatingNote,
): { state: NoteState; places: FloorItem[] } {
  const one = placeOf(plan, note.guestId);
  const other = placeOf(plan, note.otherGuestId);

  if (one == null || other == null) return { state: 'waiting', places: [] };
  const same = one.kind === other.kind && one.one.id === other.one.id;
  const broken = note.kind === 'apart' ? same : !same;

  return { state: broken ? 'broken' : 'kept', places: same ? [one] : [one, other] };
}

export function nameIn(book: SeatingNotes, guestId: string): string {
  return book.guests.find((guest) => guest.id === guestId)?.fullName ?? '';
}

export function otherIn(note: SeatingNote, guestId: string): string {
  return note.guestId === guestId ? note.otherGuestId : note.guestId;
}

export function brokenWords(
  t: TFunction,
  book: SeatingNotes,
  note: SeatingNote,
  places: readonly FloorItem[],
): string {
  const [one, two] = places;
  const a = nameIn(book, note.guestId);
  const b = nameIn(book, note.otherGuestId);

  if (note.kind === 'apart')
    return t('seating.noteBrokenApart', { a, b, table: one == null ? '' : itemName(t, one) });
  return t('seating.noteBrokenTogether', {
    a,
    b,
    tableA: one == null ? '' : itemName(t, one),
    tableB: two == null ? '' : itemName(t, two),
  });
}

export function brokenNotes(t: TFunction, plan: SeatingPlan, book: SeatingNotes): Broken[] {
  return book.notes.flatMap((note) => {
    const { state, places } = stateOf(plan, note);

    return state === 'broken' ? [{ note, places, words: brokenWords(t, book, note, places) }] : [];
  });
}

/** Each place's broken notes; a Together broken across two tables is on both. */
export function brokenByPlace(t: TFunction, plan: SeatingPlan, book: SeatingNotes) {
  const byPlace = new Map<string, Broken[]>();

  for (const one of brokenNotes(t, plan, book))
    for (const item of one.places)
      byPlace.set(item.one.id, [...(byPlace.get(item.one.id) ?? []), one]);
  return byPlace;
}

/** The floor plan's short words: Apart or Together for one broken note, "{n} notes" for more. */
export function tagWords(t: TFunction, broken: readonly Broken[]): string {
  const [first] = broken;

  if (broken.length === 1 && first != null) return shortWords(t, first.note.kind);
  return t('seating.noteTag', { count: broken.length });
}

export function shortWords(t: TFunction, kind: SeatingNote['kind']): string {
  return t(kind === 'together' ? 'seating.noteTogetherShort' : 'seating.noteApartShort');
}

export function kindWords(t: TFunction, kind: SeatingNote['kind']): string {
  return t(kind === 'together' ? 'seating.noteTogether' : 'seating.noteApart');
}

/** "Together with Imran Khan", said whole so no word is joined to a name in code. */
export function noteWith(t: TFunction, kind: SeatingNote['kind'], name: string): string {
  return t(kind === 'together' ? 'seating.noteTogetherWith' : 'seating.noteApartFrom', { name });
}

export function notesOf(book: SeatingNotes, guestId: string): SeatingNote[] {
  return book.notes.filter((note) => note.guestId === guestId || note.otherGuestId === guestId);
}

export function joining(book: SeatingNotes, one: string, other: string): SeatingNote | null {
  return (
    book.notes.find(
      (note) =>
        (note.guestId === one && note.otherGuestId === other) ||
        (note.guestId === other && note.otherGuestId === one),
    ) ?? null
  );
}

function plain(text: string): string {
  return text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase();
}

/** Every guest and named companion who can hold a note, but the guest themselves, matched without accents and in name order. */
export function offered(book: SeatingNotes, self: string, search: string, locale: string) {
  const q = plain(search.trim());

  return book.guests
    .filter((guest) => guest.id !== self && (q === '' || plain(guest.fullName).includes(q)))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, locale));
}

export function canHoldNote(book: SeatingNotes, guestId: string): boolean {
  return book.guests.some((guest) => guest.id === guestId);
}
