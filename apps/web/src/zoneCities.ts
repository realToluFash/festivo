import { formattingLocale, listedZoneCity, zoneCityBook } from '@soirely/domain';
import { type TFunction, getFixedT } from 'i18next';
import { useEffect, useMemo, useState } from 'react';

import { api } from './api.ts';
import { currentLocale, prepareLanguagesWith, useShownLanguage } from './i18n/index.ts';

const RETRY_MS = 5000;
const START_WAIT_MS = 1500;
const CHANGE_WAIT_MS = 3000;

const zoneCities = zoneCityBook(async (language) => api.timezones(language));

/** On signing in, where the lines live: asks for the cities in the language shown, and in each language before it is shown, so no line names the city in the language it left. */
export async function startZoneCities(): Promise<void> {
  prepareLanguagesWith((language) =>
    zoneCities.known(language) == null ? zoneCities.ready(language, CHANGE_WAIT_MS) : undefined,
  );
  await zoneCities.ready(currentLocale(), START_WAIT_MS);
}

/** A line that names the event's city, and the language it is written in: the shown one once its cities have come, until then the one whose city it has, so the city and its words never differ. */
export interface ZoneLine {
  city: string;
  timeZone: string;
  language: string;
  /** The line's language while the screen shows another, so a screen reader reads it in its own voice (WCAG 2.2 SC 3.1.2); unset once they match. */
  lang: string | undefined;
  t: TFunction;
  dateLocale: string;
}

/** "Lisbonne" for Europe/Lisbon in French: the event's city as Account names the zone, and the language of the line that names it (sc-120018). */
export function useZoneCity(timeZone: string): ZoneLine {
  const shown = useShownLanguage();
  const [attempt, again] = useState(0);
  const cities = zoneCities.known(shown);
  const language = zoneCities.lineLanguage(shown);

  useEffect(() => {
    if (cities != null) return undefined;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    zoneCities.ask(shown).then(
      () => live && again((count) => count + 1),
      () => {
        if (live) retry = setTimeout(() => again((count) => count + 1), RETRY_MS);
      },
    );

    return () => {
      live = false;
      clearTimeout(retry);
    };
  }, [shown, cities, attempt]);

  const city = listedZoneCity(timeZone, zoneCities.known(language));

  return useMemo(
    () => ({
      city,
      timeZone,
      language,
      lang: language === shown ? undefined : language,
      t: getFixedT(language),
      dateLocale: formattingLocale(language, navigator.language),
    }),
    [city, timeZone, language, shown],
  );
}
