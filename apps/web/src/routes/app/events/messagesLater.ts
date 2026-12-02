import { cityContext } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { currentLocale } from '../../../i18n/index.ts';

/** The date and time a moment reads in the event's zone, as a date and a time field hold them. */
export function wallIn(moment: string | number, timeZone: string): { day: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(moment))
      .map((part) => [part.type, part.value]),
  );

  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** "London time (GMT)", or "London time" `short`: the event's zone, as Later and a Scheduled row name it. */
export function zoneWords(
  t: TFunction,
  timeZone: string,
  city: string,
  at: string,
  short = false,
): string {
  const named = t('eventMessages.cityTime', { city, ...cityContext(city) });
  if (short) return named;
  const name = new Intl.DateTimeFormat(currentLocale(), { timeZone, timeZoneName: 'short' })
    .formatToParts(new Date(at))
    .find((part) => part.type === 'timeZoneName')?.value;

  return name == null ? named : `${named} (${name})`;
}
