import {
  ApiError,
  type MoveUndo,
  type Schedule,
  type ScheduleItem,
  asSchedule,
} from '@soirely/api-client';
import {
  type MoveChange,
  type MovePlace,
  type RunCollision,
  formatWallClock,
  moveChanges,
  moveCollisions,
  timedPlaces,
  movedOutside,
  offeredPlace,
  wallOfZoned,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

export interface NightMoving {
  itemId: string;
  place: MovePlace | null;
  stale: boolean;
  /** The 422's own list, when the API refused what the device worked out as fitting. */
  refused: MoveChange[] | null;
}

export type NightMoveStep =
  | { kind: 'places'; places: MovePlace[] }
  | {
      kind: 'changes';
      place: MovePlace;
      changes: MoveChange[];
      collisions: RunCollision<ScheduleItem & { planned: string }>[];
      stale: boolean;
    }
  | { kind: 'outside'; place: MovePlace; outside: MoveChange[] };

export type MoveRefusal =
  | { kind: 'stale'; schedule: Schedule }
  | { kind: 'outside'; outside: MoveChange[] }
  | { kind: 'other' };

export interface NightMoved {
  undo: MoveUndo[];
  count: number;
  key: string;
  /** Each moved item's title as it was, so a refused Undo can name one deleted since. */
  titles: Record<string, string>;
}

/** Move on a chosen Later item: only for someone who manages the run of show, and only where a place is offered. */
export function nightMovePlaces(
  items: readonly ScheduleItem[],
  itemId: string,
  manage: boolean,
): MovePlace[] {
  return manage ? timedPlaces(items, itemId) : [];
}

/** What the open Move shows from the schedule as it stands; null once the item is gone or has no place left. A chosen place Move no longer offers goes back to the places. */
export function nightMoveStep(schedule: Schedule, moving: NightMoving): NightMoveStep | null {
  const items = schedule.items;
  const item = items.find((one) => one.id === moving.itemId);

  if (item == null) return null;
  if (moving.place != null && moving.refused != null && moving.refused.length > 0)
    return { kind: 'outside', place: moving.place, outside: moving.refused };
  const place = offeredPlace(items, item.id, moving.place);

  if (place == null) {
    const places = timedPlaces(items, item.id);

    return places.length === 0 ? null : { kind: 'places', places };
  }
  const changes = moveChanges(items, item.id, place);
  const outside = movedOutside(schedule, item, changes);

  return outside.length > 0
    ? { kind: 'outside', place, outside }
    : {
        kind: 'changes',
        place,
        changes,
        collisions: moveCollisions(schedule, item.id, changes),
        stale: moving.stale,
      };
}

/** What the sheet moves focus for: a new step, place or 412, not each render of the same one. */
export function nightMoveShown(step: NightMoveStep): string {
  return step.kind === 'places'
    ? 'places'
    : `${step.kind}.${placeKey(step.place)}.${step.kind === 'changes' && step.stale ? 'stale' : ''}`;
}

export function movedTitles(schedule: Schedule, undo: readonly MoveUndo[]): Record<string, string> {
  return Object.fromEntries(
    undo.flatMap((one) => {
      const item = schedule.items.find((was) => was.id === one.id);

      return item == null ? [] : [[one.id, item.title]];
    }),
  );
}

export function moveRefusalOf(error: unknown, schedule: Schedule): MoveRefusal {
  if (!(error instanceof ApiError)) return { kind: 'other' };
  if (error.status === 412) {
    const now = asSchedule(error.problem.schedule);

    return now == null ? { kind: 'other' } : { kind: 'stale', schedule: now };
  }
  if (error.is('move_outside'))
    return {
      kind: 'outside',
      outside: (error.problem.movedOutside ?? []).map((one) => {
        const was = schedule.items.find((item) => item.id === one.id);

        return {
          id: one.id,
          title: one.title,
          from: was == null ? wallOfZoned(one.startsAt) : wallOfZoned(was.startsAt),
          to: wallOfZoned(one.startsAt),
        };
      }),
    };

  return { kind: 'other' };
}

/** The title of the item that changed after the move, when Undo was refused for it, from the move's own titles so a deleted item is still named. */
export function undoRefusedTitle(error: unknown, titles: Record<string, string>): string | null {
  if (!(error instanceof ApiError) || !error.is('move_undo_stale')) return null;
  const changed = error.problem.changedItem;

  return changed == null ? null : (titles[changed] ?? null);
}

export function movedKey(undo: readonly MoveUndo[]): string {
  return undo.map((one) => `${one.id}.${one.version}`).join();
}

export function placeWords(place: MovePlace, t: TFunction): string {
  if (place.kind === 'start') return t('night.moveToStart');
  if (place.kind === 'end') return t('night.moveToEnd');

  return t('night.moveAfter', { title: place.title });
}

export function placeKey(place: MovePlace): string {
  return place.kind === 'after' ? place.id : place.kind;
}

export function changeSaid(change: MoveChange, locale: string, t: TFunction): string {
  return t('night.moveChangeSaid', {
    title: change.title,
    from: formatWallClock(change.from, locale),
    to: formatWallClock(change.to, locale),
  });
}
