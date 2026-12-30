import {
  type PickedPerson,
  type ReviewRow,
  nameKey,
  numberFields,
  pastedGuestReview,
  reviewRowsOf,
  rowProblems,
  savedAs,
  toFix,
} from '@soirely/domain';

import { type Guest, type GuestState, byName, stateOf } from '../guestList/guestListRules.ts';

export const ORG_COUNTRY = 'GB';

export interface Row extends ReviewRow {
  anyway: boolean;
  open: boolean;
}

export type ListEntry =
  | { kind: 'guest'; name: string; state: GuestState; group: string | null }
  | { kind: 'companion'; name: string; host: string };

export type Listed = ReadonlyMap<string, readonly ListEntry[]>;

export function listedOf(guests: readonly Guest[]): Listed {
  const names = new Map<string, ListEntry[]>();
  const add = (entry: ListEntry) => {
    const key = nameKey(entry.name);
    if (key === '') return;
    const same = names.get(key);
    if (same == null) names.set(key, [entry]);
    else same.push(entry);
  };
  for (const guest of guests)
    add({ kind: 'guest', name: guest.name, state: stateOf(guest), group: guest.group });
  for (const guest of guests)
    for (const companion of guest.companions)
      if (companion.name != null)
        add({ kind: 'companion', name: companion.name, host: guest.name });

  return names;
}

export type Match =
  { kind: 'list'; entries: readonly ListEntry[] } | { kind: 'pick'; firstRow: number };

export function matchesOf(rows: readonly Row[], listed: Listed): (Match | null)[] {
  const firstAt = new Map<string, number>();

  return rows.map((row, at) => {
    const key = nameKey(row.name);
    if (key === '') return null;
    const entries = listed.get(key);
    if (entries != null) return { kind: 'list', entries };
    const first = firstAt.get(key);
    if (first != null) return { kind: 'pick', firstRow: first };
    firstAt.set(key, at + 1);

    return null;
  });
}

export type Problems = Pick<ReturnType<typeof rowProblems>, 'name' | 'number' | 'email'>;

export interface Judged {
  row: Row;
  place: number;
  match: Match | null;
  included: boolean;
  problems: Problems;
  /** Only an included row can hold up the save. */
  fix: boolean;
}

export function judged(rows: readonly Row[], listed: Listed): Judged[] {
  const matches = matchesOf(rows, listed);

  return rows.map((row, at) => {
    const match = matches[at] ?? null;
    const included = match == null || row.anyway;
    const problems = rowProblems(row, [], []);

    return { row, place: at + 1, match, included, problems, fix: included && toFix(problems) };
  });
}

export interface Summary {
  fix: number;
  listed: number;
  same: number;
  guests: number;
  places: number;
  people: number;
}

export function summaryOf(all: readonly Judged[]): Summary {
  const included = all.filter((one) => one.included);
  const places = included.reduce((sum, one) => sum + one.row.places, 0);

  return {
    fix: all.filter((one) => one.fix).length,
    listed: all.filter((one) => one.match?.kind === 'list').length,
    same: all.filter((one) => one.match?.kind === 'pick').length,
    guests: included.length,
    places,
    people: included.length + places,
  };
}

/** After an edit or a removal: a row no longer matched loses its tick, and one newly matched starts left out and open. */
function settled(before: readonly Row[], after: readonly Row[], listed: Listed): Row[] {
  const was = new Map(matchesOf(before, listed).map((match, at) => [before[at]?.key, match]));
  const now = matchesOf(after, listed);

  return after.map((row, at) => {
    if (now[at] == null) return row.anyway ? { ...row, anyway: false } : row;

    return was.get(row.key) == null ? { ...row, anyway: false, open: true } : row;
  });
}

export function changed(
  rows: readonly Row[],
  key: string,
  next: Partial<Omit<Row, 'key'>>,
  listed: Listed,
): Row[] {
  const after = rows.map((row) => {
    if (row.key !== key) return row;
    const renamed = next.name != null && nameKey(next.name) !== nameKey(row.name);

    return { ...row, ...(renamed ? { anyway: false } : {}), ...next };
  });

  return settled(rows, after, listed);
}

export function removed(rows: readonly Row[], key: string, listed: Listed): Row[] {
  return settled(
    rows,
    rows.filter((row) => row.key !== key),
    listed,
  );
}

/** The last row removed, with what puts it back where it was. */
export interface Gone {
  row: Row;
  at: number;
  matched: boolean;
  said: RemoveSaid;
}

export function goneFrom(rows: readonly Row[], key: string, listed: Listed): Gone | null {
  const at = rows.findIndex((row) => row.key === key);
  const row = rows[at];

  return row == null
    ? null
    : { row, at, matched: matchesOf(rows, listed)[at] != null, said: removeSaid(rows, at) };
}

/** Its own Include anyway comes back with it, unless its name has only now been found on the list or in the pick. */
export function putBack(rows: readonly Row[], { row, at, matched }: Gone, listed: Listed): Row[] {
  const after = [...rows.slice(0, at), row, ...rows.slice(at)];
  const kept = matched && matchesOf(after, listed)[at] != null;

  return settled(rows, after, listed).map((one) => (kept && one.key === row.key ? row : one));
}

export interface Reading {
  rows: Row[];
  lastKept: string | null;
}

export function reviewed(rows: readonly ReviewRow[], listed: Listed): Row[] {
  const all = judged(
    rows.map((row) => ({
      ...row,
      ...fieldsOf(row.numbers[row.numberAt]?.number ?? ''),
      anyway: false,
      open: false,
    })),
    listed,
  );

  return all.map(({ row, fix, match }) => ({ ...row, open: fix || match != null }));
}

export function readContacts(
  people: readonly PickedPerson[],
  listed: Listed,
  places: Readonly<Record<string, number>> = {},
): Reading {
  const { rows } = reviewRowsOf(people, ORG_COUNTRY);
  const placed = rows.map((row) => ({ ...row, places: places[row.name] ?? row.places }));

  return { rows: reviewed(placed, listed), lastKept: null };
}

export function readPasted(text: string, listed: Listed): Reading {
  const { rows, lastKept } = pastedGuestReview(text, ORG_COUNTRY);

  return { rows: reviewed(rows, listed), lastKept };
}

/** The field holds what follows the country's code, as the boards draw it beside the code. */
export function fieldsOf(written: string): Pick<Row, 'country' | 'number'> {
  const fields = numberFields(written, ORG_COUNTRY);
  const saved = savedAs(fields);

  return saved == null ? fields : { ...fields, number: saved.replace(/^\+\d+\s*/u, '') };
}

export type RemoveSaid =
  | { kind: 'name'; name: string }
  | { kind: 'nameAndRow'; name: string; row: number }
  | { kind: 'row'; row: number };

/** The names more than one row has, as they are compared. */
export function sharedNames(rows: readonly Row[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const row of rows) {
    const key = nameKey(row.name);
    if (seen.has(key)) shared.add(key);
    seen.add(key);
  }

  return shared;
}

export function removeSaid(
  rows: readonly Row[],
  at: number,
  shared: ReadonlySet<string> = sharedNames(rows),
): RemoveSaid {
  const name = rows[at]?.name.trim() ?? '';
  const key = nameKey(name);
  if (key === '') return { kind: 'row', row: at + 1 };

  return shared.has(key) ? { kind: 'nameAndRow', name, row: at + 1 } : { kind: 'name', name };
}

export interface Visited {
  key: string;
  /** Kept because the row itself can be removed before Next is pressed again. */
  at: number;
}

export function visit(all: readonly Judged[], key: string): Visited {
  return { key, at: all.findIndex((one) => one.row.key === key) };
}

export function nextToFix(all: readonly Judged[], last: Visited | null): string | null {
  const waiting = all
    .map((one, at) => ({ key: one.row.key, at, fix: one.fix }))
    .filter((one) => one.fix);
  if (last == null) return waiting[0]?.key ?? null;
  const at = all.findIndex((one) => one.row.key === last.key);
  const from = at === -1 ? last.at : at + 1;

  return (waiting.find((one) => one.at >= from) ?? waiting[0])?.key ?? null;
}

const LIST_KEEPS = 240;

/** The bar and the foot stay in place while the list between them keeps its least height; under that the review scrolls as one column. */
export function inOneColumn({ room, bar, foot }: Record<'room' | 'bar' | 'foot', number>): boolean {
  return room - bar - foot < LIST_KEEPS;
}

/** The first of `tops`, from the highest, with room for everything down to `foot`. Where none has: the last, or `foot` itself at the room's end. */
export function landsAt(
  tops: readonly number[],
  foot: number,
  room: number,
  toFoot = false,
): number | null {
  return tops.find((top) => foot - top <= room) ?? (toFoot ? foot - room : tops.at(-1)) ?? null;
}

const ASK_SIDE = 20;
const ASK_WIDE = 400;
const ASK_STEP = 120;

/** What a question can be wide in a window `across` wide, least first. */
export function askWidths(across: number): readonly [number, ...number[]] {
  const most = across - 2 * ASK_SIDE;
  if (most <= ASK_WIDE) return [most];
  const from = Math.floor(ASK_WIDE / ASK_STEP) + 1;
  const steps = Array.from(
    { length: Math.max(0, Math.ceil(most / ASK_STEP) - from) },
    (_unused, at) => (from + at) * ASK_STEP,
  );

  return [ASK_WIDE, ...steps, most];
}

/** The least of them at which the question stands whole in `room`, by how tall each was laid out, and the first where none does. Null until enough of them are. */
export function askWidth(
  widths: readonly [number, ...number[]],
  tall: Readonly<Record<number, number>>,
  room: number,
): number | null {
  const at = widths.find((width) => (tall[width] ?? 0) <= room);
  if (at == null) return widths[0];

  return tall[at] == null ? null : at;
}

export type RowEnd = 'next' | 'skip' | null;

export interface Fixing {
  /** How many rows still need a fix. */
  left: number;
  /** Every row that has needed one, fixed since or not. */
  needed: ReadonlySet<string>;
  /** The last row left to fix. */
  last: string | null;
}

/** What a row ends with in one column. A row keeps its way on once it is fixed, for as long as it is open. */
export function rowEnd({ row, fix }: Judged, { left, needed, last }: Fixing): RowEnd {
  if (fix) return left > 1 ? 'next' : 'skip';
  if (!row.open || !needed.has(row.key)) return null;
  if (left > 0) return 'next';

  return row.key === last ? 'skip' : null;
}

export function offeredAt(row: Pick<Row, 'numbers' | 'number' | 'country' | 'numberAt'>) {
  if (row.number.trim() === '') return null;
  const saved = savedAs(row);
  const holds = (at: number) => {
    const offered = row.numbers[at];
    if (offered == null) return false;
    const fields = fieldsOf(offered.number);

    return saved == null
      ? fields.country === row.country && fields.number === row.number.trim()
      : savedAs(fields) === saved;
  };
  if (holds(row.numberAt)) return row.numberAt;
  const at = row.numbers.findIndex((_, index) => holds(index));

  return at === -1 ? null : at;
}

export function numberChosen(row: Row, at: number): Partial<Row> {
  const offered = row.numbers[at];
  if (offered == null) return {};

  return { numberAt: at, ...fieldsOf(offered.number) };
}

export interface Batch {
  key: string;
  rows: readonly Row[];
}

export type Trouble = 'refused' | 'offline' | 'noRoom';

export type Saving =
  | { at: 'review'; trouble: Trouble | null }
  | { at: 'adding'; batch: Batch; again: boolean }
  | { at: 'unconfirmed'; batch: Batch; replay: boolean }
  | { at: 'added'; batch: Batch };

export const REVIEWING: Saving = { at: 'review', trouble: null };

/** What came back: `running` is the first save still going, `spent` is its key no longer safe to send again. */
export type Reply = 'saved' | 'refused' | 'noRoom' | 'unsent' | 'lost' | 'running' | 'spent';

export function batchOf(all: readonly Judged[], key: string): Batch {
  return { key, rows: all.filter((one) => one.included).map((one) => one.row) };
}

/** Add pressed. A save whose answer never came is sent again as itself, with the key and the rows it had. */
export function sent(saving: Saving, batch: () => Batch): Saving {
  if (saving.at === 'review') return { at: 'adding', batch: batch(), again: false };
  if (saving.at === 'unconfirmed' && saving.replay)
    return { at: 'adding', batch: saving.batch, again: true };

  return saving;
}

export function answered(saving: Saving, reply: Reply): Saving {
  if (saving.at !== 'adding') return saving;
  const { batch, again } = saving;
  if (reply === 'saved') return { at: 'added', batch };
  if (reply === 'refused' || reply === 'noRoom') return { at: 'review', trouble: reply };
  if (reply === 'unsent' && !again) return { at: 'review', trouble: 'offline' };

  return { at: 'unconfirmed', batch, replay: reply !== 'spent' };
}

export function locked(saving: Saving): boolean {
  return saving.at !== 'review';
}

export type Leaving = 'close' | 'discard' | 'unconfirmed' | 'wait';

/** `people` counts the rows and any of the pick still to come after them. */
export function leaving(saving: Saving, people: number): Leaving {
  if (saving.at === 'adding') return 'wait';
  if (saving.at === 'unconfirmed') return 'unconfirmed';

  return saving.at === 'review' && people > 0 ? 'discard' : 'close';
}

/** Where a review was opened. */
export type From = 'form' | 'list';

/** Return to Guests, on a save nobody has confirmed, means the list; a discarded review goes back to where it was opened. */
export function leftFor(leaving: Leaving, from: From): From {
  return leaving === 'unconfirmed' ? 'list' : from;
}

export function madeFrom({ key, rows }: Batch): Guest[] {
  return rows.map((row, at) => ({
    id: `${key}.${at + 1}`,
    name: row.name.trim(),
    reply: 'noReply',
    invited: false,
    group: null,
    allergies: [],
    needs: [],
    companions: Array.from({ length: row.places }, (_unused, nth) => ({
      id: `${key}.${at + 1}.${nth + 1}`,
      name: null,
      allergies: [],
    })),
    changed: false,
  }));
}

/** The event's guests with a save among them. One that comes again is answered as the first was and makes nobody. */
export function received(guests: readonly Guest[], batch: Batch): readonly Guest[] {
  const made = madeFrom(batch);

  return guests.some((one) => one.id === made[0]?.id) ? guests : byName([...guests, ...made]);
}

export function peopleAdded(guests: readonly Guest[]): number {
  return guests.reduce((sum, guest) => sum + 1 + guest.companions.length, 0);
}
