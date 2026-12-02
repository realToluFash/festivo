import { listedZoneCity } from '@soirely/domain';
import { useEffect, useState } from 'react';

import { api } from './api.ts';
import { useShownLanguage } from './i18n/index.ts';

const asked = new Map<string, Promise<ReadonlyMap<string, string>>>();
const known = new Map<string, ReadonlyMap<string, string>>();

function citiesIn(language: string): Promise<ReadonlyMap<string, string>> {
  const held = asked.get(language);
  if (held != null) return held;
  const pending = api.timezones().then(
    (zones) => {
      const cities = new Map(zones.map((zone) => [zone.id, zone.city]));
      known.set(language, cities);

      return cities;
    },
    (failure: unknown) => {
      asked.delete(language);
      throw failure;
    },
  );
  asked.set(language, pending);

  return pending;
}

/** "Lisbonne" for Europe/Lisbon in French: the event's city as Account names the zone, in the shown language (sc-120018). */
export function useZoneCity(timeZone: string): string {
  const language = useShownLanguage();
  const [, arrived] = useState(0);

  useEffect(() => {
    if (known.has(language)) return undefined;
    let live = true;
    citiesIn(language)
      .then(() => live && arrived((count) => count + 1))
      .catch(() => {});

    return () => {
      live = false;
    };
  }, [language]);

  return listedZoneCity(timeZone, known.get(language) ?? null);
}
