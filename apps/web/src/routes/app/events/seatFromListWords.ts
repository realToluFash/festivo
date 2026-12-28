import type { AssignUndone, SeatingMove, SeatingPlan } from '@soirely/api-client';
import { type ListCheck, type ListPlanChange, type ListWorld, listFormat } from '@soirely/domain';
import { type TFunction } from 'i18next';

import { currentLocale } from '../../../i18n/index.ts';

export function listed(names: readonly string[]): string {
  return listFormat(currentLocale(), { style: 'long', type: 'conjunction' }).format(names);
}

/** Items that hold an "and" of their own, or many names, set apart by commas alone. */
export function listedApart(items: readonly string[]): string {
  return listFormat(currentLocale(), { style: 'long', type: 'unit' }).format(items);
}

export function changeWords(t: TFunction, change: ListPlanChange): string {
  switch (change.kind) {
    case 'gone':
      return t('seatFromList.changeGone', { table: change.table });
    case 'renamed':
      return t('seatFromList.changeRenamed', { table: change.table, to: change.to });
    case 'filled':
      return t('seatFromList.changeFilled', { count: change.more, table: change.table });
    case 'crowded':
      return t('seatFromList.changeCrowded', {
        table: change.table,
        fit: t('seatFromList.overAfter', {
          people: t('guestSeating.people', { count: change.people }),
          count: change.chairs,
        }),
      });
    case 'notComing':
      return t('seatFromList.changeNotComing', { name: change.who });
    case 'removed':
      return t('seatFromList.changeRemoved', { name: change.who });
    case 'moved':
      return t('seatFromList.changeMoved', { name: change.who, table: change.table });
    case 'unseated':
      return t('seatFromList.changeUnseated', { name: change.who });
  }
}

export function doneWords(
  t: TFunction,
  check: Pick<ListCheck, 'changed' | 'usedTables' | 'left'>,
): string {
  const tables = t('seatFromList.doneTables', { count: check.usedTables.length });

  return [
    t('seatFromList.done', { count: check.changed.length, tables }),
    ...(check.left.length === 0 ? [] : [t('seatFromList.doneLeft', { count: check.left.length })]),
  ].join(' ');
}

/** Someone an Undo left where they are: `taken` names the table their old chair is at, null when their own seat changed since. */
export interface ListStay {
  who: string;
  /** Null once they have no seat. */
  at: string | null;
  taken: string | null;
}

export function undoneWords(t: TFunction, back: number, stays: readonly ListStay[]): string {
  const groups = new Map<string, ListStay[]>();

  for (const stay of stays) {
    const key = JSON.stringify([stay.at, stay.taken]);
    groups.set(key, [...(groups.get(key) ?? []), stay]);
  }

  return [
    t('guestSeating.undone', { count: back }),
    ...[...groups.values()].flatMap((group) => {
      const [first] = group;
      const names = listed(group.map((one) => one.who));

      if (first == null) return [];
      if (first.at == null)
        return group.map((one) => t('seatFromList.changeUnseated', { name: one.who }));
      return first.taken == null
        ? [t('seatFromList.staysChanged', { count: group.length, names, at: first.at })]
        : [
            t('guestSeating.stays', {
              count: group.length,
              names,
              at: first.at,
              from: first.taken,
            }),
          ];
    }),
  ].join(' ');
}

/** Who the API's Undo left, by the names and places the save knew. */
export function staysOf(
  world: Pick<ListWorld, 'people' | 'places'>,
  moves: readonly SeatingMove[],
  answer: Pick<AssignUndone, 'stayed' | 'changed'>,
  after: SeatingPlan | null,
  placesAfter: ListWorld['places'],
): ListStay[] {
  const names = new Map(world.people.map((one) => [one.id, one.name]));
  const place = (id: string | undefined): string =>
    id == null ? '' : (placesAfter[id] ?? world.places[id] ?? '');
  const changed = new Set(answer.changed);
  const stayed = new Set(answer.stayed);

  return moves.flatMap(({ guestId, from, to }): ListStay[] => {
    const who = names.get(guestId) ?? '';

    if (changed.has(guestId)) {
      const at = after?.guests.find((guest) => guest.id === guestId)?.seat;
      return [{ who, at: at == null ? null : place(at.id), taken: null }];
    }
    return stayed.has(guestId) ? [{ who, at: place(to?.id), taken: place(from?.id) }] : [];
  });
}
