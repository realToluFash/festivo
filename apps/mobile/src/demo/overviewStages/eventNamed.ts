import { formatEventDate } from '@soirely/domain';

import type { SampleEvent } from '../events/EventsSample.ts';

type Language = 'en' | 'es' | 'fr' | 'pt';

export const LOCALE: Readonly<Record<Language, string>> = {
  en: 'en-GB',
  es: 'es-ES',
  fr: 'fr-FR',
  pt: 'pt-PT',
};
const ROW_TALL = 150;

/** An event's full name and its first day where the event is, the day never split and the dot never first on a line. */
export function eventNamed(
  {
    name,
    startsAt,
    timeZone,
  }: Pick<SampleEvent, 'name' | 'timeZone'> & { startsAt: string | null },
  language: Language,
): string {
  if (startsAt == null) return name;
  const day = formatEventDate(startsAt, timeZone, LOCALE[language], false);

  return `${name}\u00a0· ${day.replaceAll(' ', '\u00a0')}`;
}

/** Whether the event may stay under the bar: a row of the list still has to fit under it (sc-190512, #217007). */
export function staysUnderBar(line: number, room: number, scale: number, row = ROW_TALL): boolean {
  return room - line >= row * scale;
}
