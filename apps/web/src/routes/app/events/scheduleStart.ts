import type { ChosenEarlierItem, EarlierItem, Schedule, ScheduleSource } from '@soirely/api-client';
import type { TFunction } from 'i18next';

import { sourceDay } from './budgetTemplates.ts';
import { eventAreaPath } from './EventNav.tsx';
import { type Table, lastsCell, placeOf, tablesOn } from './scheduleArea.ts';

export function startSchedulePath(eventId: string): string {
  return `${eventAreaPath(eventId, 'schedule')}/start-from`;
}

/** What Schedule is handed when Start from an earlier schedule comes back to it. */
export type StartArrival = { kind: 'added'; count: number; day: string } | { kind: 'filled' };

export function arrivalOf(state: unknown): StartArrival | null {
  const raw = (state as { startedFrom?: unknown } | null)?.startedFrom;
  const one = (raw ?? {}) as Record<string, unknown>;
  if (one.kind === 'filled') return { kind: 'filled' };

  return one.kind === 'added' && typeof one.count === 'number' && typeof one.day === 'string'
    ? { kind: 'added', count: one.count, day: one.day }
    : null;
}

export interface Choice {
  unticked: ReadonlySet<string>;
  used: ReadonlySet<string>;
}

export const EVERY_ITEM: Choice = { unticked: new Set(), used: new Set() };

export function toggled(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);

  return next;
}

export const isTicked = (one: EarlierItem, choice: Choice): boolean =>
  one.leftOut == null && !choice.unticked.has(one.id);

export const tickedOf = (items: readonly EarlierItem[], choice: Choice): EarlierItem[] =>
  items.filter((one) => isTicked(one, choice));

export const isUsed = (one: EarlierItem, choice: Choice): boolean =>
  one.ranMinutes != null && choice.used.has(one.id);

export const chosenOf = (items: readonly EarlierItem[], choice: Choice): ChosenEarlierItem[] =>
  tickedOf(items, choice).map((one) => ({ id: one.id, asItRan: isUsed(one, choice) }));

export interface Overrun {
  minutes: number;
  next: string;
}

/** Only an adopted length warns, and only against the next ticked item in its place (AC 8). */
export function overrunOf(
  one: EarlierItem,
  items: readonly EarlierItem[],
  choice: Choice,
  main: string,
): Overrun | null {
  if (one.ranMinutes == null || !isUsed(one, choice) || !isTicked(one, choice)) return null;
  const track = tickedOf(items, choice).filter(
    (each) => placeOf(each, main) === placeOf(one, main),
  );
  const next = track[track.findIndex((each) => each.id === one.id) + 1];
  if (next == null) return null;
  const between = (Date.parse(next.startsAt) - Date.parse(one.startsAt)) / 60_000;
  const minutes = one.ranMinutes - between;

  return minutes > 0 ? { minutes, next: next.title } : null;
}

/** The items that can come across, by event day and place, as Schedule lays them out. */
export function previewDays(
  items: readonly EarlierItem[],
  main: string,
): { day: string; tables: Table<EarlierItem>[] }[] {
  const open = items.filter((one) => one.leftOut == null);

  return [...new Set(open.map((one) => one.day))]
    .sort()
    .map((day) => ({ day, tables: tablesOn(open, day, main) }));
}

export function sourceSays(t: TFunction, source: ScheduleSource, locale: string): string {
  return [
    sourceDay(source.startsOn, locale),
    source.city,
    t('schedule.items', { count: source.items }),
  ]
    .filter((one) => one != null && one !== '')
    .join(' · ');
}

export function lengthLine(t: TFunction, one: EarlierItem, used: boolean): string {
  const planned = one.lengthMinutes;
  if (one.ranMinutes == null) return lastsCell(planned, t);
  const ran = lastsCell(one.ranMinutes, t);

  return used
    ? [
        t('scheduleStart.asRan', { length: ran }),
        planned == null
          ? t('scheduleStart.wasNotPlanned')
          : t('scheduleStart.wasPlanned', { length: lastsCell(planned, t) }),
      ].join(' · ')
    : [
        planned == null
          ? t('scheduleStart.notPlanned')
          : t('scheduleStart.planned', { length: lastsCell(planned, t) }),
        t('scheduleStart.ran', { length: ran }),
      ].join(' · ');
}

export interface Sent {
  count: number;
  day: string;
  items: { title: string; startsAt: string; lengthMinutes: number | null }[];
}

export function sentOf(items: readonly EarlierItem[], choice: Choice): Sent {
  const ticked = tickedOf(items, choice);

  return {
    count: ticked.length,
    day: ticked.map((one) => one.day).sort()[0] ?? '',
    items: ticked.map((one) => ({
      title: one.title,
      startsAt: one.startsAt,
      lengthMinutes: isUsed(one, choice) ? one.ranMinutes : one.lengthMinutes,
    })),
  };
}

/** Whether the schedule holds exactly what an unanswered Add sent: it was saved, and only its answer was lost. */
export function holdsWhatWasSent(schedule: Schedule, sent: Sent): boolean {
  const key = (one: Sent['items'][number]) =>
    JSON.stringify([one.title, one.startsAt, one.lengthMinutes]);

  return (
    JSON.stringify(schedule.items.map(key).sort()) === JSON.stringify(sent.items.map(key).sort())
  );
}
