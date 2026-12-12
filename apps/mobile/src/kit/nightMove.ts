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
  movePlaces,
  moveSeen,
  movedOutside,
  offeredPlace,
  wallOfZoned,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

export interface NightMoving {
  itemId: string;
  place: MovePlace | null;
  /** A 412, a 409 or a live update came back: what shows is the schedule as it now stands. */
  stale: boolean;
  /** The 422's own list, when the API refused what the device worked out as fitting. */
  refused: MoveChange[] | null;
  /** Move was pressed and the request never reached the API. */
  offline: boolean;
  /** The track's versions what shows was worked out from. */
  seen: string;
}

export type NightMoveStep =
  | { kind: 'places'; places: MovePlace[]; changed: boolean }
  | {
      kind: 'changes';
      place: MovePlace;
      changes: MoveChange[];
      collisions: RunCollision<ScheduleItem & { planned: string }>[];
      stale: boolean;
      offline: boolean;
    }
  | { kind: 'outside'; place: MovePlace; outside: MoveChange[] };

/** `gone`: a 409 for a place or an item the schedule no longer offers, read again before it shows. */
export type MoveRefusal =
  | { kind: 'stale'; schedule: Schedule }
  | { kind: 'gone' }
  | { kind: 'outside'; outside: MoveChange[] }
  | { kind: 'offline' };

/** What stops an Undo: an item the move changed, named from the move's own titles, deleted or changed since; one it cannot name; or the request never reached the API. */
export type NotUndone = { title: string; deleted: boolean } | 'any' | 'offline';

export interface NightMoved {
  undo: MoveUndo[];
  count: number;
  key: string;
  /** Each moved item's title as it was, so a refused Undo can name one deleted since. */
  titles: Record<string, string>;
  /** Each Undo that never reached the API puts the toast up again. */
  tries: number;
}

/** Move on a chosen Later item: only for someone who manages the run of show, and only where a place is offered. */
export function nightMovePlaces(
  items: readonly ScheduleItem[],
  itemId: string,
  manage: boolean,
): MovePlace[] {
  return manage ? movePlaces(items, itemId) : [];
}

export function nightMoving(
  items: readonly ScheduleItem[],
  itemId: string,
  place: MovePlace | null,
): NightMoving {
  return {
    itemId,
    place,
    stale: false,
    refused: null,
    offline: false,
    seen: moveSeen(items, itemId),
  };
}

/** What the open Move shows from the schedule as it stands; null once the item is gone, or has no place left with nothing changed to say so. A chosen place Move no longer offers goes back to the places. */
export function nightMoveStep(schedule: Schedule, moving: NightMoving): NightMoveStep | null {
  const items = schedule.items;
  const item = items.find((one) => one.id === moving.itemId);

  if (item == null) return null;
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
        collisions: moveCollisions(schedule, item.id, changes),
        stale: moving.stale,
        offline: moving.offline,
      };
}

/** What the sheet moves focus for: a new step, place or 412, not each render of the same one. */
export function nightMoveShown(step: NightMoveStep): string {
  return step.kind === 'places'
    ? `places.${step.changed ? 'changed' : ''}`
    : `${step.kind}.${placeKey(step.place)}.${step.kind === 'changes' && step.stale ? 'stale' : ''}.${step.kind === 'changes' && step.offline ? 'offline' : ''}`;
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
  if (!(error instanceof ApiError)) return { kind: 'offline' };
  if (error.status === 412) {
    const now = asSchedule(error.problem.schedule);

    return now == null ? { kind: 'gone' } : { kind: 'stale', schedule: now };
  }
  if (error.status === 409) return { kind: 'gone' };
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

  return { kind: 'offline' };
}

/** Why Undo was refused, from the move's own titles so a deleted item is still named; `now` is the schedule read again after the refusal. */
export function notUndoneOf(
  error: unknown,
  titles: Record<string, string>,
  now: Schedule | null,
): NotUndone {
  if (!(error instanceof ApiError) || !error.is('move_undo_stale')) return 'offline';
  const changed = error.problem.changedItem;
  const title = changed == null ? undefined : titles[changed];

  return title == null
    ? 'any'
    : { title, deleted: now != null && !now.items.some((one) => one.id === changed) };
}

export function notUndoneWords(why: NotUndone, t: TFunction): string {
  if (why === 'offline') return t('night.moveUndoOffline');
  if (why === 'any') return t('night.moveUndoRefusedAny');

  return why.deleted
    ? t('night.moveUndoDeleted', { title: why.title })
    : t('night.moveUndoRefused', { title: why.title });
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
