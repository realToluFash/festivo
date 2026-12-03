import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import type { ZoneLine } from '../../../zoneCities.ts';
import { zoneWords } from './messagesLater.ts';

const AT = '2026-11-05T09:00:00Z';

const PORTUGUESE: readonly (readonly [string, string, string])[] = [
  ['Africa/Cairo', 'Cairo', 'do'],
  ['Europe/Vatican', 'Vaticano', 'do'],
  ['Africa/Djibouti', 'Jibuti', 'do'],
  ['Asia/Kuwait', 'Koweit', 'do'],
  ['Asia/Bahrain', 'Barém', 'do'],
  ['Asia/Qatar', 'Catar', 'do'],
  ['Asia/Brunei', 'Brunei', 'do'],
  ['Europe/Luxembourg', 'Luxemburgo', 'do'],
  ['America/Panama', 'Panamá', 'do'],
  ['Pacific/Tahiti', 'Taiti', 'do'],
  ['America/Recife', 'Recife', 'do'],
  ['Europe/Monaco', 'Mónaco', 'do'],
  ['America/Belize', 'Belize', 'do'],
  ['America/El_Salvador', 'Salvador', 'do'],
  ['Atlantic/Madeira', 'Madeira', 'da'],
  ['America/Bahia', 'Baía', 'da'],
  ['America/Bahia_Banderas', 'Bahia Banderas', 'da'],
  ['America/Guyana', 'Guiana', 'da'],
  ['America/Jamaica', 'Jamaica', 'da'],
  ['America/Martinique', 'Martinica', 'da'],
  ['America/Dominica', 'Domínica', 'da'],
  ['America/Costa_Rica', 'Costa Rica', 'da'],
  ['America/Guatemala', 'Guatemala', 'da'],
  ['Indian/Reunion', 'Reunião', 'da'],
  ['Pacific/Easter', 'Ilha da Páscoa', 'da'],
  ['Europe/Isle_of_Man', 'Ilha de Man', 'da'],
  ['Atlantic/South_Georgia', 'Geórgia do Sul', 'da'],
  ['America/Mexico_City', 'Cidade do México', 'da'],
  ['Asia/Ho_Chi_Minh', 'Cidade de Ho Chi Minh', 'da'],
  ['Australia/Lord_Howe', 'Ilha de Lord Howe', 'da'],
  ['Indian/Christmas', 'Ilha do Natal', 'da'],
  ['Indian/Mauritius', 'Maurícia', 'da'],
  ['Atlantic/Canary', 'Canárias', 'das'],
  ['Indian/Maldives', 'Maldivas', 'das'],
  ['Indian/Comoro', 'Comores', 'das'],
  ['Atlantic/Faroe', 'Faroé', 'das'],
  ['Atlantic/Bermuda', 'Bermudas', 'das'],
  ['Pacific/Galapagos', 'Galápagos', 'das'],
  ['Pacific/Marquesas', 'Marquesas', 'das'],
  ['Pacific/Fiji', 'Fiji', 'das'],
  ['America/Cayman', 'Caimão', 'das'],
  ['Indian/Cocos', 'Ilhas Cocos', 'das'],
  ['Indian/Kerguelen', 'Kerguelen', 'das'],
  ['Pacific/Gambier', 'Gambier', 'das'],
  ['Pacific/Chatham', 'Chatham', 'das'],
  ['Pacific/Pitcairn', 'Ilhas Pitcairn', 'das'],
  ['Atlantic/Azores', 'Açores', 'dos'],
  ['Europe/Lisbon', 'Lisboa', 'de'],
  ['Europe/Amsterdam', 'Amesterdão', 'de'],
  ['America/New_York', 'Nova Iorque', 'de'],
  ['Europe/Moscow', 'Moscovo', 'de'],
  ['Europe/London', 'Londres', 'de'],
  ['Africa/Lagos', 'Lagos', 'de'],
  ['America/Guadeloupe', 'Guadalupe', 'de'],
];

function line(city: string, language: string, timeZone: string): ZoneLine {
  return {
    city,
    timeZone,
    language,
    lang: undefined,
    t: i18next.getFixedT(language),
    dateLocale: language,
  };
}

describe('the event’s city on Later and a Scheduled row (sc-120018)', () => {
  it('reads the city it is given in the French words round it, eliding where French does', () => {
    expect(zoneWords(line('Lisbonne', 'fr', 'Europe/Lisbon'), AT, true)).toBe('heure de Lisbonne');
    expect(zoneWords(line('Amsterdam', 'fr', 'Europe/Amsterdam'), AT, true)).toBe(
      'heure d’Amsterdam',
    );
    expect(zoneWords(line('Helsinki', 'fr', 'Europe/Helsinki'), AT, true)).toBe('heure d’Helsinki');
    expect(zoneWords(line('Hong Kong', 'fr', 'Asia/Hong_Kong'), AT, true)).toBe(
      'heure de Hong Kong',
    );
    expect(zoneWords(line('Le Caire', 'fr', 'Africa/Cairo'), AT, true)).toBe('heure du Caire');
  });

  it('keeps the city whole in English', () => {
    expect(zoneWords(line('Lisbon', 'en', 'Europe/Lisbon'), AT, true)).toBe('Lisbon time');
  });

  it('reads « de » with the article each zone takes in Portuguese, and its pt_PT city whole (sc-122847, sc-122966)', () => {
    for (const [zone, city, de] of PORTUGUESE) {
      expect(zoneWords(line(city, 'pt', zone), AT, true)).toBe(`hora ${de} ${city}`);
    }
  });
});
