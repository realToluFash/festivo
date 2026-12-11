import type { Schedule, ScheduleItem } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import {
  type MoveChange,
  type MovePlace,
  type RunCollision,
  moveChanges,
  movePlaces,
  moveTrack,
  movedOutside,
  runItemOf,
  runTrack,
  samePlace,
  wallOfZoned,
  withChanges,
} from '@soirely/domain';

import type { RunItem } from './runArea.ts';

export interface Moving {
  id: string;
  place: MovePlace | null;
  /** A 412 came back: the list shown is the schedule as it now stands. */
  stale: boolean;
  /** The API's 422: each item it would start outside the event's times. */
  refused: readonly { id: string; title: string; startsAt: string }[] | null;
  failed: boolean;
}

export type MoveStep =
  | { kind: 'places'; places: MovePlace[] }
  | {
      kind: 'changes';
      place: MovePlace;
      changes: MoveChange[];
      collisions: RunCollision<RunItem>[];
      stale: boolean;
    }
  | { kind: 'outside'; place: MovePlace; outside: MoveChange[] };

export type MoveMark = 'done' | 'running' | 'skipped';

export const DROP_START = 'start';

export function opened(id: string, place: MovePlace | null): Moving {
  return { id, place, stale: false, refused: null, failed: false };
}

export function moveMark(one: ScheduleItem): MoveMark | null {
  if (one.skipped) return 'skipped';
  if (one.endedAt != null) return 'done';

  return one.startedAt == null ? null : 'running';
}

/** What the open Move shows from the schedule as it stands; null once the item is gone or has no place left. */
export function moveStepOf(schedule: Schedule, moving: Moving): MoveStep | null {
  const items = schedule.items;
  const item = items.find((one) => one.id === moving.id);

  if (item == null) return null;
  const places = movePlaces(items, moving.id);
  const chosen = moving.place;

  if (chosen != null && moving.refused != null)
    return {
      kind: 'outside',
      place: chosen,
      outside: moving.refused.map((one) => ({
        id: one.id,
        title: one.title,
        from: wallOfZoned(items.find((other) => other.id === one.id)?.startsAt ?? one.startsAt),
        to: wallOfZoned(one.startsAt),
      })),
    };
  const place = chosen == null ? null : (places.find((one) => samePlace(one, chosen)) ?? null);

  if (place == null) return places.length === 0 ? null : { kind: 'places', places };
  const changes = moveChanges(items, moving.id, place);
  const outside = movedOutside(schedule, item, changes);

  if (outside.length > 0) return { kind: 'outside', place, outside };

  return {
    kind: 'changes',
    place,
    changes,
    collisions: collisionsAfter(schedule, moving.id, changes),
    stale: moving.stale,
  };
}

/** sc-1404's flag on the planned times the move leaves, read from the event's earliest start so the clock plays no part. */
function collisionsAfter(
  schedule: Schedule,
  id: string,
  changes: readonly MoveChange[],
): RunCollision<RunItem>[] {
  const track = moveTrack(withChanges(schedule.items, changes), id).map(runItemOf);

  return runTrack(track, schedule.earliest, schedule.timeZone).collisions;
}

/** A dragged row's place: After the row it is over, To the end over its track's last row, To the start over its table's head; only a place Move offers. */
export function dropPlace(
  items: readonly ScheduleItem[],
  held: string,
  over: string,
): MovePlace | null {
  const last = moveTrack(items, held).at(-1);
  const under = items.find((one) => one.id === over);
  const want: MovePlace | null =
    over === DROP_START
      ? { kind: 'start' }
      : under == null
        ? null
        : over !== held && last?.id === over
          ? { kind: 'end' }
          : { kind: 'after', id: under.id, title: under.title };

  return want == null
    ? null
    : (movePlaces(items, held).find((place) => samePlace(place, want)) ?? null);
}

export function placeWords(t: TFunction, place: MovePlace): string {
  return place.kind === 'start'
    ? t('runMove.toStart')
    : place.kind === 'end'
      ? t('runMove.toEnd')
      : t('runMove.after', { title: place.title });
}
