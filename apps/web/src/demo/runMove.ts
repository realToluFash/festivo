import { useEffect } from 'react';

/** sc-3894's Move on one track: the places an item may go, the ripple a place causes, and what refuses it. Times are whole minutes on any one clock. */
export interface Slot {
  id: string;
  title: string;
  start: number;
  length: number | null;
  fixed: boolean;
  /** Done, running or skipped. */
  started: boolean;
  /** A running item's actual start: sc-1404 counts it through the clock once it passes its length. */
  since?: number;
  /** A done item's actual end. */
  ended?: number;
  /** Skipped takes no time. */
  skipped?: boolean;
}

export type Place =
  { kind: 'after'; id: string; title: string } | { kind: 'start' } | { kind: 'end' };

export interface Change {
  id: string;
  title: string;
  from: number;
  to: number;
}

export interface Collision {
  before: string;
  fixed: string;
  at: number;
}

export type MoveStep =
  /** `changed`: a 412, a 409 or a live update took the chosen place away, so the places show again under the amber line. */
  | { kind: 'places'; changed?: boolean }
  | {
      kind: 'changes';
      place: Place;
      changes: Change[];
      collisions: Collision[];
      stale: boolean;
      /** Move was pressed and the request never reached the API. */
      offline?: boolean;
    }
  | { kind: 'outside'; place: Place; changes: Change[]; outside: Change[] }
  /** The moved item itself was deleted under an open Move, by a live update or a 412: the line and the way out only. */
  | { kind: 'deleted'; title: string };

export const MW = {
  move: 'Move',
  moveOf: (title: string) => `Move ${title}`,
  head: (title: string) => `Move ${title}`,
  lead: (title: string) =>
    `Move ‘${title}’. Everything after it shifts with it. Nothing starts on its own.`,
  places: 'Where it goes',
  after: (title: string) => `After ${title}`,
  toStart: 'To the start',
  toEnd: 'To the end',
  leaveIt: 'Leave it',
  moves: (n: number) => `Moves ${n} ${n === 1 ? 'item' : 'items'}:`,
  changeSaid: (title: string, from: string, to: string) => `${title}, ${from} to ${to}`,
  confirm: 'Move',
  cancel: 'Cancel · Esc',
  stale:
    'Someone changed the schedule after this list was shown. Nothing was moved. This is what moves now.',
  placesChanged:
    'Someone changed the schedule after this list was shown. Nothing was moved. These are the places now.',
  noPlaceLeft: 'No place is left for it now.',
  deleted: (title: string) => `${title} was deleted after Move was opened. Nothing was moved.`,
  noTimes: 'No times change.',
  offline: 'Not moved. Check your connection and try again.',
  outside: (n: number) =>
    n === 1
      ? 'Not moved. 1 item would start outside the event’s times:'
      : `Not moved. ${n} items would start outside the event’s times:`,
  outsideWhy: (window: string | null) =>
    window == null
      ? 'A day’s items start before 05:00 the next morning. Nothing was moved.'
      : `Starts have to be between ${window}, and before 05:00 the next morning. Nothing was moved.`,
  collision: (before: string, fixed: string, at: string) =>
    `${before} would run into ${fixed} at ${at}`,
  fixedStays: 'Fixed time: it keeps its start.',
  moved: (n: number) => `${n} ${n === 1 ? 'item' : 'items'} moved.`,
  undoOpen: 'Undo is open for 10 seconds.',
  undone: 'Move undone. Every time is back as it was.',
  undoRefused: (title: string) =>
    `Not undone. ${title} changed after the move, so the move stands.`,
  undoDeleted: (title: string) =>
    `Not undone. ${title} was deleted after the move, so the move stands.`,
  undoOffline: 'Not undone. Check your connection and try again.',
  placeAfter: 'Move after this',
  placeFirst: 'To the start',
  status: { done: 'Done', running: 'Now', skipped: 'Skipped' },
} as const;

const endOf = (slot: Slot, start = slot.start): number => start + (slot.length ?? 0);

function lastStarted(track: readonly Slot[]): number {
  let last = -1;
  track.forEach((slot, at) => {
    if (slot.started) last = at;
  });

  return last;
}

/** After {item} from the last done, running or skipped item onwards, leaving out the item, the one before it and the track's last (To the end is that place); To the start while nothing has started; To the end unless already last. An item an out-of-order start passed over has none: every place would take the started item into the ripple. */
export function placesFor(track: readonly Slot[], id: string): Place[] {
  const at = track.findIndex((slot) => slot.id === id);
  const moved = track[at];

  if (moved == null || moved.started) return [];

  const last = lastStarted(track);
  if (at < last) return [];
  const from = Math.max(last, 0);
  const after: Place[] = track
    .slice(from)
    .filter((_, k) => from + k !== at && from + k !== at - 1 && from + k !== track.length - 1)
    .map((slot) => ({ kind: 'after', id: slot.id, title: slot.title }));

  return [
    ...(last === -1 && at !== 0 ? [{ kind: 'start' } as const] : []),
    ...after,
    ...(at !== track.length - 1 ? [{ kind: 'end' } as const] : []),
  ];
}

export function canMove(track: readonly Slot[], id: string): boolean {
  return placesFor(track, id).length > 0;
}

export function samePlace(a: Place, b: Place): boolean {
  return a.kind === b.kind && (a.kind !== 'after' || (b.kind === 'after' && a.id === b.id));
}

export function placeWords(place: Place): string {
  return place.kind === 'start'
    ? MW.toStart
    : place.kind === 'end'
      ? MW.toEnd
      : MW.after(place.title);
}

/** The ripple: the item starts when the one it is placed after ends (To the start: at the first item's start), and every item between its old and new places moves by its length. Fixed-time items never move. */
export function changesFor(track: readonly Slot[], id: string, place: Place): Change[] {
  const at = track.findIndex((slot) => slot.id === id);
  const moved = track[at];

  if (moved == null) return [];

  const to =
    place.kind === 'start'
      ? -1
      : place.kind === 'end'
        ? track.length - 1
        : track.findIndex((slot) => slot.id === place.id);
  const by = moved.length ?? 0;
  const next = new Map<string, number>();

  if (to > at) {
    for (const slot of track.slice(at + 1, to + 1))
      if (!slot.fixed) next.set(slot.id, slot.start - by);
    const before = track[to] as Slot;
    next.set(moved.id, endOf(before, next.get(before.id) ?? before.start));
  } else {
    for (const slot of track.slice(to + 1, at)) if (!slot.fixed) next.set(slot.id, slot.start + by);
    const before = track[to];
    next.set(moved.id, before == null ? (track[0] as Slot).start : endOf(before));
  }

  return track
    .flatMap((slot) => {
      const time = next.get(slot.id);

      return time == null || time === slot.start
        ? []
        : [{ id: slot.id, title: slot.title, from: slot.start, to: time }];
    })
    .sort((a, b) => a.to - b.to);
}

export function applied(track: readonly Slot[], changes: readonly Change[]): Slot[] {
  return track
    .map((slot) => {
      const change = changes.find((one) => one.id === slot.id);

      return change == null ? slot : { ...slot, start: change.to };
    })
    .sort((a, b) => a.start - b.start);
}

/** The toast's count: the moved item counts even when only its place in the order changed. */
export function movedCount(changes: readonly Change[], id: string): number {
  return changes.length + (changes.some((one) => one.id === id) ? 0 : 1);
}

/** The move a toast offers to undo: the item moved, by the title it had then, and its count among this visit's moves. */
export interface MoveMade {
  id: string;
  title: string;
  changes: Change[];
  no: number;
}

/** The title Undo names once `id` changes after `move`: the moved item counts even when it kept its time. */
export function touchedBy(move: MoveMade | null, id: string): string | null {
  if (move == null) return null;
  if (move.id === id) return move.title;

  return move.changes.find((one) => one.id === id)?.title ?? null;
}

/** A toast per move, so a second move restarts the count even when no time changed. */
export function moveKey(move: MoveMade): string {
  return `${move.id}|${move.no}`;
}

/** What stops an Undo: an item the move changed was edited, started, skipped or marked done since, or deleted, named from the move's own list; or the request never reached the API. */
export type NotUndone = { title: string; deleted: boolean } | 'offline';

export function notUndoneWords(why: NotUndone): string {
  return why === 'offline'
    ? MW.undoOffline
    : why.deleted
      ? MW.undoDeleted(why.title)
      : MW.undoRefused(why.title);
}

/** The order after a move: the moved item directly after its place, ahead of any item that starts when it does (pm, 12 Dec). Ids not on the track keep their positions. */
export function reorder<T extends { id: string }>(
  list: readonly T[],
  id: string,
  place: Place,
  track: readonly Slot[],
): T[] {
  const moved = list.find((one) => one.id === id);
  if (moved == null) return [...list];
  const rest = list.filter((one) => one.id !== id);
  const ids = track.map((slot) => slot.id).filter((one) => one !== id);
  const anchor =
    place.kind === 'start' ? null : place.kind === 'end' ? (ids.at(-1) ?? null) : place.id;
  const at =
    anchor == null
      ? rest.findIndex((one) => one.id === ids[0])
      : rest.findIndex((one) => one.id === anchor) + 1;

  return [...rest.slice(0, at), moved, ...rest.slice(at)];
}

export function restoreOrder<T extends { id: string }>(
  list: readonly T[],
  order: readonly string[],
): T[] {
  const rank = new Map(order.map((id, at) => [id, at]));

  return [...list].sort(
    (a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length),
  );
}

export function undone(changes: readonly Change[]): Change[] {
  return changes.map((change) => ({ ...change, from: change.to, to: change.from }));
}

/** sc-1404's flag at the clock reading `now`, the planned times alone when there is none: a fixed-time item the item before it is expected to still be running at. */
export function collisionsOf(track: readonly Slot[], now = Number.NEGATIVE_INFINITY): Collision[] {
  return overrunsOf(track, now).map(flagOf);
}

interface Overrun {
  before: Slot;
  fixed: Slot;
  overrun: number;
}

/** sc-1404's expected times at the clock reading `now`: a running item runs through `now` once past its length, a done one ended when it did, a skipped one takes no time, a fixed-time item keeps its start, and any other waits for the one before it and for `now`. An item an out-of-order start passed over moves nothing after it. */
function expectedEnds(track: readonly Slot[], now: number): number[] {
  const last = track.reduce(
    (was, slot, at) => (slot.started && slot.skipped !== true ? at : was),
    -1,
  );
  let end = Number.NEGATIVE_INFINITY;

  return track.map((slot, at) => {
    if (slot.skipped === true) return end;
    if (slot.since != null) {
      end = Math.max(slot.since + (slot.length ?? 0), now);
      return end;
    }
    if (slot.started) {
      end = slot.ended ?? endOf(slot);
      return end;
    }
    const own = endOf(slot, slot.fixed ? slot.start : Math.max(slot.start, end, now));
    if (at > last) end = own;

    return own;
  });
}

/** sc-1404's collision: a fixed-time item not yet started that the item before it, waiting or running, is expected to still be running at. */
function overrunsOf(track: readonly Slot[], now: number): Overrun[] {
  const ends = expectedEnds(track, now);

  return track.flatMap((slot, at) => {
    const before = track[at - 1];
    if (!slot.fixed || slot.started || before == null) return [];
    if (before.started && before.since == null) return [];
    const overrun = (ends[at - 1] as number) - slot.start;

    return overrun > 0 ? [{ before, fixed: slot, overrun }] : [];
  });
}

const flagOf = ({ before, fixed }: Overrun): Collision => ({
  before: before.title,
  fixed: fixed.title,
  at: fixed.start,
});

/** pm, 20 Dec: only a fixed-time item whose overrun the move brings or makes longer, whichever item now precedes it, both versions judged at the one clock reading `now`; the rest is left to the run view. */
export function addedCollisions(
  track: readonly Slot[],
  moved: readonly Slot[],
  now = Number.NEGATIVE_INFINITY,
): Collision[] {
  const already = new Map(
    overrunsOf(
      [...track].sort((a, b) => a.start - b.start),
      now,
    ).map((was) => [was.fixed.id, was.overrun]),
  );

  return overrunsOf(moved, now)
    .filter((one) => one.overrun > (already.get(one.fixed.id) ?? 0))
    .map(flagOf);
}

/** What choosing a place shows: the list of changes, or, when a start would fall where `fits` refuses it, the refusal naming each item. `now` is the clock as the place was chosen (pm, 20 Dec, #198385); none judges the plan alone, as before the event. */
export function choose(
  track: readonly Slot[],
  id: string,
  place: Place,
  fits: (start: number) => boolean,
  stale = false,
  now = Number.NEGATIVE_INFINITY,
): MoveStep {
  const changes = changesFor(track, id, place);
  const outside = changes.filter((change) => !fits(change.to));

  if (outside.length > 0) return { kind: 'outside', place, changes, outside };

  return {
    kind: 'changes',
    place,
    changes,
    collisions: addedCollisions(
      track,
      reorder(applied(track, changes), id, place, track).sort((a, b) => a.start - b.start),
      now,
    ),
    stale,
  };
}

/** The night's panel has no dialog around it, so Esc is listened for here. */
export function useEscape(on: boolean, onEscape: () => void): void {
  useEffect(() => {
    if (!on) return;
    const keys = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onEscape();
    };
    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [on, onEscape]);
}
