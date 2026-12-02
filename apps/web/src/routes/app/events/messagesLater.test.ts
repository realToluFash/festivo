import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';

import { zoneWords } from './messagesLater.ts';

const AT = '2026-11-05T09:00:00Z';

describe('the event’s city on Later and a Scheduled row (sc-120018)', () => {
  afterEach(async () => {
    await i18next.changeLanguage('en');
  });

  it('reads the city it is given in the French words round it, eliding where French does', async () => {
    await i18next.changeLanguage('fr');
    const t = i18next.t.bind(i18next);

    expect(zoneWords(t, 'Europe/Lisbon', 'Lisbonne', AT, true)).toBe('heure de Lisbonne');
    expect(zoneWords(t, 'Europe/Amsterdam', 'Amsterdam', AT, true)).toBe('heure d’Amsterdam');
    expect(zoneWords(t, 'Europe/Helsinki', 'Helsinki', AT, true)).toBe('heure d’Helsinki');
    expect(zoneWords(t, 'Asia/Hong_Kong', 'Hong Kong', AT, true)).toBe('heure de Hong Kong');
    expect(zoneWords(t, 'Africa/Cairo', 'Le Caire', AT, true)).toBe('heure du Caire');
  });

  it('keeps the city whole in English', () => {
    expect(zoneWords(i18next.t.bind(i18next), 'Europe/Lisbon', 'Lisbon', AT, true)).toBe(
      'Lisbon time',
    );
  });
});
