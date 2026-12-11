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
  formatWallClock,
  moveChanges,
  movePlaces,
  movedOutside,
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
  | { kind: 'changes'; place: MovePlace; changes: MoveChange[]; stale: boolean }
  | { kind: 'outside'; place: MovePlace; outside: MoveChange[] };

export type MoveRefusal =
  | { kind: 'stale'; schedule: Schedule }
  | { kind: 'outside'; outside: MoveChange[] }
  | { kind: 'other' };

export interface NightMoved {
  undo: MoveUndo[];
  count: number;
  key: string;
}

/** Move on a chosen Later item: only for someone who manages the run of show, and only where a place is offered. */
export function nightMovePlaces(
  items: readonly ScheduleItem[],
  itemId: string,
  manage: boolean,
): MovePlace[] {
  return manage ? movePlaces(items, itemId) : [];
}

export function nightMoveStep(schedule: Schedule, moving: NightMoving): NightMoveStep | null {
  const item = schedule.items.find((one) => one.id === moving.itemId);

  if (item == null) return null;
  if (moving.place == null) return { kind: 'places', places: movePlaces(schedule.items, item.id) };
  if (moving.refused != null && moving.refused.length > 0)
    return { kind: 'outside', place: moving.place, outside: moving.refused };
  const changes = moveChanges(schedule.items, item.id, moving.place);
  const outside = movedOutside(schedule, item, changes);

  return outside.length > 0
    ? { kind: 'outside', place: moving.place, outside }
    : { kind: 'changes', place: moving.place, changes, stale: moving.stale };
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

/** The title of the item that changed after the move, when Undo was refused for it. */
export function undoRefusedTitle(error: unknown, schedule: Schedule | null): string | null {
  if (!(error instanceof ApiError) || !error.is('move_undo_stale')) return null;
  const changed = schedule?.items.find((item) => item.id === error.problem.changedItem);

  return changed?.title ?? null;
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
