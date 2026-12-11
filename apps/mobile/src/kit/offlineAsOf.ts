import { fallsOnEarlierDay, formatDay, formatTimeOfDay } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** "Offline · as of 18:42" in the locale's format, with the day for what was read on an earlier one. */
export function offlineAsOf(t: TFunction, at: Date, now: Date, locale: string): string {
  return fallsOnEarlierDay(at, now)
    ? t('offline.asOfDay', { day: formatDay(at, locale), time: formatTimeOfDay(at, locale) })
    : t('offline.asOf', { time: formatTimeOfDay(at, locale) });
}
