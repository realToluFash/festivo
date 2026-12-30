import { type CrewItem } from '@soirely/api-client';
import { wallOfZoned } from '@soirely/domain';

import { screenTime } from '../screen/roomScreen.ts';

export function crewDayName(day: string, locale: string): string {
  const name = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${day}T12:00:00Z`));

  return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
}

/** A start past midnight carries its weekday, since it sits under the event day before, as on the Schedule. */
export function crewTime(item: Pick<CrewItem, 'startsAt'>, day: string, locale: string): string {
  const time = screenTime(item.startsAt, locale);
  const date = wallOfZoned(item.startsAt).slice(0, 10);

  if (date === day) return time;
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'short' }).format(
    new Date(`${date}T12:00:00Z`),
  );

  return `${weekday} ${time}`;
}

export function underTitle(item: Pick<CrewItem, 'place' | 'role'>): string {
  return [item.place, item.role].filter((part) => part != null && part.trim() !== '').join(' · ');
}
