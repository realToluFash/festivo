import { firstName } from './firstName.ts';
import type { FloorRead, ServiceFlags, ServiceTableRead } from './serviceFloor.ts';
import type { ServicePhase } from './serviceFreshness.ts';
import type { NextView } from './serviceNext.ts';

/** A section's queue as Floor reads it (sc-36033): its places by key, in the order Next offers them. */
export interface SectionQueueRead {
  section: { id: string; name: string };
  places: string[];
  version: number;
  changed: { by: { id: string; name: string }; at: string } | null;
}

export interface QueueBoardRead {
  phase: ServicePhase;
  sections: QueueBoardSection[];
}

export interface QueueBoardSection {
  id: string;
  name: string;
  version: number;
  /** An order was created at one of its tables this service, of any course. */
  ordered: boolean;
  places: QueuePlaceRead[];
  people: QueuePerson[];
}

export interface QueuePlaceRead {
  key: string;
  kind: 'table' | 'row' | 'block';
  name: string | null;
  seats: string[];
  seated: number;
  /** Next would offer an order here. Not the same as `toServe` above 0: a guest who took What's ready, now still goes on a tray while the line counts them in `choice`. */
  offered: boolean;
  /** Guests whose order is To serve and isn't held, on a tray or waiting for a choice, of any course. */
  toServe: number;
  owed: number;
  owedSince: string | null;
  /** At least one order this event, every one of them Served. */
  served: boolean;
  trays: { id: string; name: string }[];
  /** `choice`: guests of the current course waiting for a choice on an item run out (sc-148469), in none of the line's other counts. */
  course: { due: number; served: number; choice: number; onTray: number; kitchen: number };
  flags: ServiceFlags[];
}

export interface QueuePerson {
  id: string;
  name: string;
  user: string | null;
  tray: { table: string; plates: number } | null;
}

export type QueueMove = 'forward' | 'up' | 'down';

export const QUEUE_MOVES: readonly QueueMove[] = ['forward', 'up', 'down'];

export type QueueTag =
  { kind: 'tray'; waiter: string } | { kind: 'next' } | { kind: 'served' } | { kind: 'owed' };

export type OnItLine =
  | { kind: 'serving'; table: string; plates: number }
  | { kind: 'next'; table: string }
  | { kind: 'none' }
  | { kind: 'notYet' };

/** A read that lands after a move's answer keeps the newer order of any section it is behind on. */
export function newerBoard(was: QueueBoardRead | null, read: QueueBoardRead): QueueBoardRead {
  if (was == null) return read;
  const before = new Map(was.sections.map((section) => [section.id, section]));

  return {
    ...read,
    sections: read.sections.map((section) => {
      const kept = before.get(section.id);

      return kept != null && kept.version > section.version ? kept : section;
    }),
  };
}

export function queueMoveDrawn(move: QueueMove, index: number, count: number): boolean {
  if (count < 2) return false;

  return move === 'down' ? index < count - 1 : index > 0;
}

/** The control focus goes to after a move: the one pressed, else the table's next control still drawn (WCAG 2.2 §2.4.3). */
export function queueFocusAfter(move: QueueMove, index: number, count: number): QueueMove | null {
  const at = QUEUE_MOVES.indexOf(move);
  const order = [...QUEUE_MOVES.slice(at), ...QUEUE_MOVES.slice(0, at).reverse()];

  return order.find((one) => queueMoveDrawn(one, index, count)) ?? null;
}

/** The table Next offers the section from the queue: the first with an order a tray can take. Owed plates go ahead of it, and are tagged so. */
export function queueUpNext(section: Pick<QueueBoardSection, 'places'>): string | null {
  return section.places.find((place) => place.offered)?.key ?? null;
}

/** What a tray from the section would take next: its oldest owed table first, then the queue's order. */
export function sectionNext(section: Pick<QueueBoardSection, 'places'>): string | null {
  const owed = section.places
    .filter((place) => place.owed > 0)
    .sort((a, b) => (a.owedSince ?? '').localeCompare(b.owedSince ?? ''));

  return owed[0]?.key ?? queueUpNext(section);
}

export function queueTags(
  section: Pick<QueueBoardSection, 'places'>,
  place: QueuePlaceRead,
): QueueTag[] {
  const tags: QueueTag[] = [];
  const tray = place.trays[0];

  if (tray != null) tags.push({ kind: 'tray', waiter: firstName(tray.name) });
  else if (queueUpNext(section) === place.key) tags.push({ kind: 'next' });
  if (place.served) tags.push({ kind: 'served' });
  if (place.owed > 0) tags.push({ kind: 'owed' });

  return tags;
}

export function builtQueue(places: readonly string[], picked: readonly string[]): string[] {
  return [...picked, ...places.filter((key) => !picked.includes(key))];
}

export function pickedAgain(picked: readonly string[], key: string): string[] {
  return picked.includes(key) ? picked.filter((one) => one !== key) : [...picked, key];
}

export function onItLine(section: QueueBoardSection, person: QueuePerson): OnItLine {
  if (!section.ordered) return { kind: 'notYet' };
  if (person.tray != null) return { kind: 'serving', ...person.tray };
  const next = sectionNext(section);

  return next == null ? { kind: 'none' } : { kind: 'next', table: next };
}

export function sectionQueue(read: FloorRead, sectionId: string): SectionQueueRead | null {
  return read.queues?.find((one) => one.section.id === sectionId) ?? null;
}

/** Floor's read with a section's queue as a lead's change announced it, so Next follows the change before the next whole read; an older version changes nothing. */
export function withSectionQueue(read: FloorRead, queue: SectionQueueRead): FloorRead {
  const was = sectionQueue(read, queue.section.id);
  if (read.queues == null || (was != null && was.version >= queue.version)) return read;

  return {
    ...read,
    queues:
      was == null ? [...read.queues, queue] : read.queues.map((one) => (one === was ? queue : one)),
  };
}

/** A fresh read, keeping any section's queue that an announced change has already made newer than the read. */
export function withNewerQueues(read: FloorRead, seen: FloorRead): FloorRead {
  return (seen.queues ?? []).reduce(withSectionQueue, read);
}

export function inQueueOrder<T extends Pick<ServiceTableRead, 'key'>>(
  tables: readonly T[],
  queue: SectionQueueRead | null,
): T[] {
  if (queue == null) return [...tables];
  const at = new Map(queue.places.map((key, index) => [key, index]));
  const place = (table: T) => at.get(table.key) ?? Number.MAX_SAFE_INTEGER;

  return tables
    .map((table, index) => ({ table, index }))
    .sort((a, b) => place(a.table) - place(b.table) || a.index - b.index)
    .map((one) => one.table);
}

export interface QueueFollow {
  seen: { next: string | null; changes: Record<string, string | null> } | null;
  /** "Moved up by {name}" on the table, until its tray starts or a later change makes another table next. */
  moved: QueueMoved | null;
}

export interface QueueMoved {
  by: string;
  table: ServiceTableRead;
}

export const QUEUE_UNFOLLOWED: QueueFollow = { seen: null, moved: null };

/** `told` is set when a lead's change, not the caller's own, made another table next; owed plates, a table passed over and tables coming and going tell nothing. */
export function followQueue(
  was: QueueFollow,
  read: FloorRead,
  view: Pick<NextView, 'tray' | 'offer'>,
): { follow: QueueFollow; told: QueueMoved | null } {
  const next = view.tray == null ? (view.offer?.table ?? null) : null;
  const changes = Object.fromEntries(
    (read.queues ?? []).map((queue) => [queue.section.id, queue.changed?.at ?? null]),
  );
  const seen = { next: next?.key ?? null, changes };
  const told = was.seen == null || next == null ? null : leadsChange(was.seen, read, next, view);
  const kept = was.moved != null && next?.key === was.moved.table.key ? was.moved : null;

  return { follow: { seen, moved: told ?? kept }, told };
}

function leadsChange(
  seen: NonNullable<QueueFollow['seen']>,
  read: FloorRead,
  next: ServiceTableRead,
  view: Pick<NextView, 'offer'>,
): QueueMoved | null {
  if (next.key === seen.next || view.offer?.plates.some((one) => one.owed) === true) return null;
  const touched = new Set([next.key, seen.next]);
  const change = (read.queues ?? [])
    .filter(
      (queue) =>
        queue.changed != null &&
        queue.changed.at !== seen.changes[queue.section.id] &&
        queue.places.some((key) => touched.has(key)),
    )
    .sort((a, b) => (b.changed?.at ?? '').localeCompare(a.changed?.at ?? ''))[0]?.changed;

  return change == null || change.by.id === read.you ? null : { by: change.by.name, table: next };
}
