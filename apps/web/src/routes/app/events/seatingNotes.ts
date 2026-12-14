import type {
  MeasurementSystem,
  SeatingNote,
  SeatingNoteKind,
  SeatingNotes,
  SeatingPlan,
} from '@soirely/api-client';
import { type TFunction } from 'i18next';
import { checkNeeds } from './roomFeatures.ts';
import { type FloorItem, floorItems, itemName } from './seatingItems.ts';

export type NoteState = 'kept' | 'broken' | 'waiting';

/** A Together or Apart note, or a guest's access need the room does not meet (sc-4010). */
export type BrokenKind = SeatingNoteKind | 'needs';

export interface Broken {
  /** The note's id, or `need:{need}:{guestId}`. */
  id: string;
  kind: BrokenKind;
  places: FloorItem[];
  words: string;
  /** A broken need's guest and its line without the name, as the Notes tab sets them apart. */
  need?: { guestId: string; name: string; line: string };
}

/** How a broken need is measured and said: the organisation's units, in the shown language. */
export interface NeedsReading {
  system: MeasurementSystem;
  locale: string;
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

/** The Together and Apart notes as before, then the access needs, in the guest list's order. */
export function brokenNotes(
  t: TFunction,
  plan: SeatingPlan,
  book: SeatingNotes,
  reading: NeedsReading,
): Broken[] {
  const notes = book.notes.flatMap((note): Broken[] => {
    const { state, places } = stateOf(plan, note);

    return state === 'broken'
      ? [
          {
            id: note.id,
            kind: note.kind,
            places,
            words: brokenWords(t, book, note, places),
          },
        ]
      : [];
  });
  const needs = checkNeeds(t, plan, book, reading.system, reading.locale).flatMap(
    (check): Broken[] => {
      if (check.state !== 'broken' || check.place == null) return [];
      const name = nameIn(book, check.guestId);

      return [
        {
          id: needId(check.need, check.guestId),
          kind: 'needs',
          places: [check.place],
          words: t('seating.needOf', { name, need: check.line }),
          need: { guestId: check.guestId, name, line: check.line },
        },
      ];
    },
  );

  return [...notes, ...needs];
}

export function needId(need: string, guestId: string): string {
  return `need:${need}:${guestId}`;
}

/** Each place's broken notes; a Together broken across two tables is on both. */
export function brokenByPlace(
  t: TFunction,
  plan: SeatingPlan,
  book: SeatingNotes,
  reading: NeedsReading,
) {
  const byPlace = new Map<string, Broken[]>();

  for (const one of brokenNotes(t, plan, book, reading))
    for (const item of one.places)
      byPlace.set(item.one.id, [...(byPlace.get(item.one.id) ?? []), one]);
  return byPlace;
}

/** The floor plan's short words: Apart, Together or Needs for one broken note, "{n} notes" for more. */
export function tagWords(t: TFunction, broken: readonly Broken[]): string {
  const [first] = broken;

  if (broken.length === 1 && first != null) return shortWords(t, first.kind);
  return t('seating.noteTag', { count: broken.length });
}

export function shortWords(t: TFunction, kind: BrokenKind): string {
  if (kind === 'needs') return t('seating.noteNeedsShort');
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
