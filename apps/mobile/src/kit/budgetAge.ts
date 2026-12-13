import { formatTimeOfDay } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** The age in the reader's language, counted from the device's now. */
export function ageWords(at: Date, now: Date, locale: string): string {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  const minutes = Math.max(1, Math.floor((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');

  return relative.format(-Math.floor(hours / 24), 'day');
}

/** "Figures as of {time}, {age}.", the time read on the device's clock as the Offline band reads it, never the event's (sc-93, sc-163260). */
export function budgetAsOf(
  t: TFunction,
  at: string | Date,
  now: Date,
  locale: string,
  line: { notUpdated: boolean; of: 'figures' | 'payments' },
): string {
  const family = line.of === 'figures' ? 'eventBudget' : 'eventBudget.dueNow';

  return t(`${family}.${line.notUpdated ? 'notUpdated' : 'asOf'}`, {
    time: formatTimeOfDay(at, locale),
    age: ageWords(new Date(at), now, locale),
  });
}
