import { type TimeZoneOption } from '@soirely/api-client';
import { listedZoneCity, pickerZoneTitle, zoneCityBook } from '@soirely/domain';
import { type TFunction, getFixedT } from 'i18next';
import { useEffect, useMemo, useState } from 'react';

import { api } from './api.ts';
import { currentLocale, prepareLanguagesWith, useShownLanguage } from './i18n/index.ts';
import { dateTitle } from './kit/dateTitle.ts';

const RETRY_MS = 5000;
const START_WAIT_MS = 1500;
const CHANGE_WAIT_MS = 3000;

const zoneCities = zoneCityBook((language) => api.timezones(language));

/** Asks for the cities in the language shown at start, and in each language before it is shown, so no line names the city in the language it left. */
export async function startZoneCities(): Promise<void> {
  prepareLanguagesWith((language) => zoneCities.ready(language, CHANGE_WAIT_MS));
  await zoneCities.ready(currentLocale(), START_WAIT_MS);
}

/** A line that names the event's city, and the language it is written in: the shown one once its cities have come, until then the one whose city it has, so the city and its words never differ. */
export interface ZoneLine {
  city: string;
  language: string;
  /** The line's language while the screen shows another, so a screen reader reads it in its own voice (WCAG 2.2 SC 3.1.2); unset once they match. */
  lang: string | undefined;
  t: TFunction;
}

/** The cities in the shown language once they have come, asking again until they do. */
function useListedCities(shown: string): ReadonlyMap<string, string> | null {
  const [attempt, again] = useState(0);
  const cities = zoneCities.known(shown);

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

  return cities;
}

/** "Lisbonne" for Europe/Lisbon in French: the event's city as Account names the zone, and the language of the line that names it (sc-120018). */
export function useZoneCity(timeZone: string): ZoneLine {
  const shown = useShownLanguage();
  useListedCities(shown);
  const language = zoneCities.lineLanguage(shown);
  const city = listedZoneCity(timeZone, zoneCities.known(language));

  return useMemo(
    () => ({
      city,
      language,
      lang: language === shown ? undefined : language,
      t: getFixedT(language),
    }),
    [city, language, shown],
  );
}

/** The title over an event form's calendar, "Heure de Lisbonne", and the language it is in where the screen shows another; `none` with no zone (sc-221460). */
export function useDateTitle(
  timeZone: string,
): (none: string) => { title: string; lang?: string | undefined } {
  const { city, language, lang, t } = useZoneCity(timeZone);

  return (none) =>
    timeZone.trim() === ''
      ? { title: none }
      : { title: dateTitle(t, { city, zone: timeZone, locale: language, none }), lang };
}

/** The shared time zone list's names in the shown language, as Account's list has them (sc-125903); null until they come, while each zone shows its city alone. */
export function useNamedZones(): { named: readonly TimeZoneOption[] | null; language: string } {
  const shown = useShownLanguage();
  useListedCities(shown);

  return { named: zoneCities.rows(shown), language: shown };
}

/** The held zone as the closed field and General's summary name it: "Lagos (UTC+01:00)", or its city alone while the names are on their way. */
export function useZoneTitle(held: string): string {
  const { named } = useNamedZones();

  return pickerZoneTitle(held, named);
}
