import { listedZoneCity, zoneCityBook } from '@soirely/domain';
import { useEffect, useState } from 'react';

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

/** "Lisbonne" for Europe/Lisbon in French: the event's city as Account names the zone, in the shown language (sc-120018). */
export function useZoneCity(timeZone: string): string {
  const language = useShownLanguage();
  const [attempt, again] = useState(0);
  const cities = zoneCities.known(language);

  useEffect(() => {
    if (cities != null) return undefined;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    zoneCities.ask(language).then(
      () => live && again((count) => count + 1),
      () => {
        if (live) retry = setTimeout(() => again((count) => count + 1), RETRY_MS);
      },
    );

    return () => {
      live = false;
      clearTimeout(retry);
    };
  }, [language, cities, attempt]);

  return listedZoneCity(timeZone, cities);
}
