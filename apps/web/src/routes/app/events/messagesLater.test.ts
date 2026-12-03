import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import type { ZoneLine } from '../../../zoneCities.ts';
import { zoneWords } from './messagesLater.ts';

const AT = '2026-11-05T09:00:00Z';

function line(city: string, language: string): ZoneLine {
  return { city, language, t: i18next.getFixedT(language), dateLocale: language };
}

describe('the event’s city on Later and a Scheduled row (sc-120018)', () => {
  it('reads the city it is given in the French words round it, eliding where French does', () => {
    expect(zoneWords(line('Lisbonne', 'fr'), 'Europe/Lisbon', AT, true)).toBe('heure de Lisbonne');
    expect(zoneWords(line('Amsterdam', 'fr'), 'Europe/Amsterdam', AT, true)).toBe(
      'heure d’Amsterdam',
    );
    expect(zoneWords(line('Helsinki', 'fr'), 'Europe/Helsinki', AT, true)).toBe('heure d’Helsinki');
    expect(zoneWords(line('Hong Kong', 'fr'), 'Asia/Hong_Kong', AT, true)).toBe(
      'heure de Hong Kong',
    );
    expect(zoneWords(line('Le Caire', 'fr'), 'Africa/Cairo', AT, true)).toBe('heure du Caire');
  });

  it('keeps the city whole in English', () => {
    expect(zoneWords(line('Lisbon', 'en'), 'Europe/Lisbon', AT, true)).toBe('Lisbon time');
  });
});
