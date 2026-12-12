import {
  ApiError,
  type MoveUndo,
  type Schedule,
  type ScheduleItem,
  asSchedule,
} from '@soirely/api-client';
import {
  type LaterRow,
  type MoveChange,
  type MoveOpen,
  type MovePlace,
  type MoveStep,
  type NightItem,
  type NightView,
  formatWallClock,
  movePlaces,
  nightMoveRow,
  refusedChanges,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

export type MoveRefusal =
  | { kind: 'stale'; schedule: Schedule }
  | { kind: 'gone' }
  | { kind: 'outside'; outside: MoveChange[] }
  | { kind: 'offline' };

export type NotUndone = { title: string; deleted: boolean } | 'any' | 'offline';

export interface NightMoved {
  undo: MoveUndo[];
  count: number;
  key: string;
  /** Each moved item's title as it was, so a refused Undo can name one deleted since. */
  titles: Record<string, string>;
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

/** The chosen item's panel: its Later row, or wherever the item now is while its Move is open. */
export function nightChosenRow<I extends NightItem>(
  view: NightView<I> | null,
  items: readonly I[],
  chosen: string | null,
  moving: MoveOpen | null,
): LaterRow<I> | null {
  if (view == null || chosen == null) return null;

  return moving?.id === chosen
    ? nightMoveRow(view, items, chosen)
    : (view.later.find((row) => row.item.id === chosen) ?? null);
}

/** Where leaving a deleted item's Move lands: its neighbour's row in Later, else Later's heading (null), since Now and Next have no row there (#154583). */
export function goneLandsOn<I extends NightItem>(
  later: readonly LaterRow<I>[],
  back: string | null,
): string | null {
  return back != null && later.some((row) => row.item.id === back) ? back : null;
}

/** What the sheet moves focus for: a new step, place or 412, not each render of the same one. */
export function nightMoveShown(step: MoveStep): string {
  if (step.kind === 'deleted') return 'deleted';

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
  if (error.status === 409 || error.status === 404) return { kind: 'gone' };
  if (error.is('move_outside'))
    return {
      kind: 'outside',
      outside: refusedChanges(schedule.items, error.problem.movedOutside ?? []),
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
