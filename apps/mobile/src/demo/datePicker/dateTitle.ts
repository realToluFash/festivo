import type { TFunction } from 'i18next';

import { cityTime } from '../../kit/scheduledMessages.ts';

/** Over the calendar of an event form’s date: its city’s time, as scheduled messages word it, or the date’s own title where there is no zone (sc-190508). */
export function dateTitle(
  t: TFunction,
  { city, zone, locale, none }: { city: string | null; zone: string; locale: string; none: string },
): string {
  if (city == null) return none;
  const words = cityTime(t, city, zone, locale);

  return `${words.charAt(0).toLocaleUpperCase(locale)}${words.slice(1)}`;
}
