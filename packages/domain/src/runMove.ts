import type { MoveTo, Schedule, ScheduleItem } from '@soirely/api-client';

import { eventDayOf, trackKeyOf, wallOfZoned, wallPlusMinutes } from './runOfShow.ts';
import { type RunCollision, runTrack } from './runTimes.ts';
import { runItemOf } from './runWords.ts';

/** sc-3894's Move on one track: the places an item may go and the planned starts a place changes, worked out as the API works them out. */
export type MovePlace =
  { kind: 'after'; id: string; title: string } | { kind: 'start' } | { kind: 'end' };

/** One planned start a move changes, wall-clock `YYYY-MM-DDTHH:mm` in the event's zone. */
export interface MoveChange {
  id: string;
  title: string;
  from: string;
  to: string;
}

export function isStarted(item: ScheduleItem): boolean {
  return item.startedAt != null || item.skipped;
}

/** By planned start; items that start together keep the order the API lists them in, which is the order Move put them in. */
export function byPlannedStart(
  a: Pick<ScheduleItem, 'startsAt'>,
  b: Pick<ScheduleItem, 'startsAt'>,
): number {
  const one = wallOfZoned(a.startsAt);
  const other = wallOfZoned(b.startsAt);

  return one === other ? 0 : one < other ? -1 : 1;
}

/** The item's track (its place, on its event day) in the order the API keeps it: by planned start, then as the API lists those that start together. */
export function moveTrack(items: readonly ScheduleItem[], id: string): ScheduleItem[] {
  const item = items.find((one) => one.id === id);

  if (item == null) return [];
  const key = trackKey(item);

  return items.filter((one) => trackKey(one) === key).sort(byPlannedStart);
}

/** After {item} from the last done, running or skipped item onwards, leaving out the item, the one before it and the track's last (To the end is that place); To the start while nothing has started; To the end unless already last; never a place where nothing would change. An item an out-of-order start passed over has none. */
export function movePlaces(items: readonly ScheduleItem[], id: string): MovePlace[] {
  const track = moveTrack(items, id);
  const at = track.findIndex((one) => one.id === id);
  const moved = track[at];

  if (moved == null || isStarted(moved)) return [];
  const last = lastStarted(track);

  if (at < last) return [];
  const final = track.length - 1;
  const after: MovePlace[] = track
    .map((one, k) => ({ one, k }))
    .filter(({ k }) => k >= last && k !== at && k !== at - 1 && k !== final)
    .map(({ one }) => ({ kind: 'after', id: one.id, title: one.title }));

  const places: MovePlace[] = [
    ...(last === -1 && at !== 0 ? [{ kind: 'start' } as const] : []),
    ...after,
    ...(at !== final ? [{ kind: 'end' } as const] : []),
  ];

  return places;
}

export function offeredPlace(
  items: readonly ScheduleItem[],
  id: string,
  chosen: MovePlace | null,
): MovePlace | null {
  return chosen == null
    ? null
    : (movePlaces(items, id).find((place) => samePlace(place, chosen)) ?? null);
}

export function canMove(items: readonly ScheduleItem[], id: string): boolean {
  return movePlaces(items, id).length > 0;
}

export function samePlace(a: MovePlace, b: MovePlace): boolean {
  return a.kind === b.kind && (a.kind !== 'after' || (b.kind === 'after' && a.id === b.id));
}

/** The ripple: the item starts when the one it is placed after ends (To the start: at the first item's start), and every item between its old and new places moves by its length. Fixed-time items never move. Sorted by new start. */
export function moveChanges(
  items: readonly ScheduleItem[],
  id: string,
  place: MovePlace,
): MoveChange[] {
  const track = moveTrack(items, id);
  const at = track.findIndex((one) => one.id === id);
  const moved = track[at];

  if (moved == null) return [];
  const to =
    place.kind === 'start'
      ? -1
      : place.kind === 'end'
        ? track.length - 1
        : track.findIndex((one) => one.id === place.id);

  if (to === -1 && place.kind === 'after') return [];
  const by = moved.lengthMinutes ?? 0;
  const next = new Map<string, string>();
  const startOf = (item: ScheduleItem): string => wallOfZoned(item.startsAt);
  const endOf = (item: ScheduleItem, start: string): string =>
    wallPlusMinutes(start, item.lengthMinutes ?? 0);

  if (to > at) {
    track.forEach((one, k) => {
      if (k > at && k <= to && !one.fixedTime) next.set(one.id, wallPlusMinutes(startOf(one), -by));
    });
    const before = track[to] as ScheduleItem;
    next.set(moved.id, endOf(before, next.get(before.id) ?? startOf(before)));
  } else {
    track.forEach((one, k) => {
      if (k > to && k < at && !one.fixedTime) next.set(one.id, wallPlusMinutes(startOf(one), by));
    });
    const before = track[to];
    next.set(
      moved.id,
      before == null ? startOf(track[0] as ScheduleItem) : endOf(before, startOf(before)),
    );
  }

  return track
    .flatMap((one) => {
      const start = next.get(one.id);

      return start == null || start === startOf(one)
        ? []
        : [{ id: one.id, title: one.title, from: startOf(one), to: start }];
    })
    .sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
}

/** The changes that would start outside the event's times, or past 05:00 into the next event day: the API refuses a move with any. */
export function movedOutside(
  schedule: Schedule,
  item: ScheduleItem,
  changes: readonly MoveChange[],
): MoveChange[] {
  const day = eventDayOf(wallOfZoned(item.startsAt));
  const earliest = wallOfZoned(schedule.earliest);
  const latest = wallOfZoned(schedule.latest);

  return changes.filter(
    (change) => change.to < earliest || change.to > latest || eventDayOf(change.to) !== day,
  );
}

export function withChanges(
  items: readonly ScheduleItem[],
  changes: readonly MoveChange[],
): ScheduleItem[] {
  return items.map((item) => {
    const change = changes.find((one) => one.id === item.id);

    return change == null ? item : { ...item, startsAt: `${change.to}${item.startsAt.slice(16)}` };
  });
}

/** The track as the move leaves it: the item directly after its place, then by new start, so it runs ahead of an item it now starts together with. */
export function movedTrack(
  items: readonly ScheduleItem[],
  id: string,
  place: MovePlace,
  changes: readonly MoveChange[],
): ScheduleItem[] {
  const track = moveTrack(items, id);
  const moved = track.find((one) => one.id === id);

  if (moved == null) return [];
  const rest = track.filter((one) => one.id !== id);
  const to =
    place.kind === 'start'
      ? 0
      : place.kind === 'end'
        ? rest.length
        : rest.findIndex((one) => one.id === place.id) + 1;

  return moveTrack(withChanges([...rest.slice(0, to), moved, ...rest.slice(to)], changes), id);
}

/** The fixed-time collisions the move brings or makes longer at `now`, by fixed item and overrun: one no longer than the track already has is left to the run view, whichever item now runs into it. */
export function moveCollisions(
  schedule: Schedule,
  id: string,
  place: MovePlace,
  changes: readonly MoveChange[],
  now: string,
): RunCollision<ScheduleItem & { planned: string }>[] {
  const collisionsOf = (track: readonly ScheduleItem[]) =>
    runTrack(track.map(runItemOf), now, schedule.timeZone).collisions;
  const already = collisionsOf(moveTrack(schedule.items, id));

  return collisionsOf(movedTrack(schedule.items, id, place, changes)).filter(
    (one) => !already.some((was) => was.fixed.id === one.fixed.id && was.overrun >= one.overrun),
  );
}

export function moveRequest(
  items: readonly ScheduleItem[],
  id: string,
  place: MovePlace,
): { place: MoveTo; seen: { id: string; version: number }[] } {
  return {
    place: place.kind === 'after' ? { to: 'after', after: place.id } : { to: place.kind },
    seen: moveTrack(items, id).map((one) => ({ id: one.id, version: one.version })),
  };
}

export function placeAmongTies(items: readonly ScheduleItem[], id: string): number {
  const track = moveTrack(items, id);
  const start = wallOfZoned(track.find((one) => one.id === id)?.startsAt ?? '');

  return Math.max(
    0,
    track.filter((one) => wallOfZoned(one.startsAt) === start).findIndex((one) => one.id === id),
  );
}

/** The track's versions an open Move was worked out from: a live update that changes them has changed what Move shows. */
export function moveSeen(items: readonly ScheduleItem[], id: string): string {
  return moveTrack(items, id)
    .map((one) => `${one.id}.${String(one.version)}`)
    .join();
}

function trackKey(item: ScheduleItem): string {
  return trackKeyOf(wallOfZoned(item.startsAt), item.place);
}

function lastStarted(track: readonly ScheduleItem[]): number {
  let last = -1;
  track.forEach((one, k) => {
    if (isStarted(one)) last = k;
  });

  return last;
}

export interface MoveOpen {
  id: string;
  title: string;
  track: readonly string[];
  place: MovePlace | null;
  stale: boolean;
  refused: MoveChange[] | null;
  offline: boolean;
  seen: string;
  /** The clock reading the preview is judged at, taken when the place was chosen or the schedule last refreshed it, so the warning holds while it is read. */
  now: string;
}

export type MoveStep =
  | { kind: 'places'; places: MovePlace[]; changed: boolean }
  | {
      kind: 'changes';
      place: MovePlace;
      changes: MoveChange[];
      collisions: RunCollision<ScheduleItem & { planned: string }>[];
      stale: boolean;
      offline: boolean;
    }
  | { kind: 'outside'; place: MovePlace; outside: MoveChange[] }
  | { kind: 'deleted'; title: string; back: string | null };

export function moveOpened(
  items: readonly ScheduleItem[],
  id: string,
  place: MovePlace | null,
  now: string,
): MoveOpen {
  return {
    id,
    title: items.find((one) => one.id === id)?.title ?? '',
    track: moveTrack(items, id).map((one) => one.id),
    place,
    stale: false,
    refused: null,
    offline: false,
    seen: moveSeen(items, id),
    now,
  };
}

export function refusedChanges(
  items: readonly ScheduleItem[],
  refused: readonly { id: string; title: string; startsAt: string }[],
): MoveChange[] {
  return refused.map((one) => ({
    id: one.id,
    title: one.title,
    from: wallOfZoned(items.find((item) => item.id === one.id)?.startsAt ?? one.startsAt),
    to: wallOfZoned(one.startsAt),
  }));
}

export function moveUpdated(schedule: Schedule, moving: MoveOpen, now: string): MoveOpen | null {
  const seen = moveSeen(schedule.items, moving.id);

  if (moving.seen !== seen)
    return { ...seenAgain(schedule.items, moving, now), seen, stale: true, offline: false };

  return moveStepOf(schedule, moving) == null ? null : moving;
}

export function seenAgain(items: readonly ScheduleItem[], moving: MoveOpen, now: string): MoveOpen {
  const item = items.find((one) => one.id === moving.id);

  return item == null
    ? { ...moving, now }
    : {
        ...moving,
        title: item.title,
        track: moveTrack(items, item.id).map((one) => one.id),
        now,
      };
}

function backOf(items: readonly ScheduleItem[], moving: MoveOpen): string | null {
  const at = moving.track.indexOf(moving.id);
  const there = (id: string) => items.some((one) => one.id === id);

  return (
    moving.track.slice(at + 1).find(there) ??
    moving.track.slice(0, Math.max(0, at)).reverse().find(there) ??
    null
  );
}

/** What the open Move shows from the schedule as it stands; null once its item has no place left with nothing changed to say so. A chosen place no longer offered goes back to the places, and an item deleted under it says so, with only the way out (#154583). */
export function moveStepOf(schedule: Schedule, moving: MoveOpen): MoveStep | null {
  const items = schedule.items;
  const item = items.find((one) => one.id === moving.id);

  if (item == null) return { kind: 'deleted', title: moving.title, back: backOf(items, moving) };
  if (moving.place != null && moving.refused != null && moving.refused.length > 0)
    return { kind: 'outside', place: moving.place, outside: moving.refused };
  const place = offeredPlace(items, item.id, moving.place);

  if (place == null) {
    const places = movePlaces(items, item.id);

    return places.length === 0 && !moving.stale
      ? null
      : { kind: 'places', places, changed: moving.stale };
  }
  const changes = moveChanges(items, item.id, place);
  const outside = movedOutside(schedule, item, changes);

  return outside.length > 0
    ? { kind: 'outside', place, outside }
    : {
        kind: 'changes',
        place,
        changes,
        collisions: moveCollisions(schedule, item.id, place, changes, moving.now),
        stale: moving.stale,
        offline: moving.offline,
      };
}
