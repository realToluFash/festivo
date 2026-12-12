import type { ScheduleItem } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { type MovePlace, movePlaces, moveTrack, samePlace } from '@soirely/domain';

export type MoveMark = 'done' | 'running' | 'skipped';

export const DROP_START = 'start';

export function moveMark(one: ScheduleItem): MoveMark | null {
  if (one.skipped) return 'skipped';
  if (one.endedAt != null) return 'done';

  return one.startedAt == null ? null : 'running';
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
