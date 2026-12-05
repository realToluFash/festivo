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

const FRENCH: readonly (readonly [string, string, string])[] = [
  ['Africa/Cairo', 'Le Caire', 'heure du Caire'],
  ['Europe/Vatican', 'Le Vatican', 'heure du Vatican'],
  ['America/Belize', 'Belize', 'heure du Belize'],
  ['Asia/Brunei', 'Brunei', 'heure du Brunei'],
  ['Asia/Qatar', 'Qatar', 'heure du Qatar'],
  ['Asia/Kuwait', 'Koweït', 'heure du Koweït'],
  ['America/Panama', 'Panama', 'heure du Panama'],
  ['Europe/Luxembourg', 'Luxembourg', 'heure du Luxembourg'],
  ['America/Guatemala', 'Guatemala', 'heure du Guatemala'],
  ['America/Costa_Rica', 'Costa Rica', 'heure du Costa Rica'],
  ['America/Guyana', 'Guyana', 'heure du Guyana'],
  ['Atlantic/Cape_Verde', 'Cap-Vert', 'heure du Cap-Vert'],
  ['Asia/Kamchatka', 'Kamtchatka', 'heure du Kamtchatka'],
  ['America/Barbados', 'La Barbade', 'heure de la Barbade'],
  ['America/Jamaica', 'Jamaïque', 'heure de la Jamaïque'],
  ['America/Martinique', 'Martinique', 'heure de la Martinique'],
  ['America/Guadeloupe', 'Guadeloupe', 'heure de la Guadeloupe'],
  ['America/Dominica', 'Dominique', 'heure de la Dominique'],
  ['America/Grenada', 'Grenade', 'heure de la Grenade'],
  ['Atlantic/South_Georgia', 'Géorgie du Sud', 'heure de la Géorgie du Sud'],
  ['Europe/Isle_of_Man', 'Île de Man', 'heure de l’Île de Man'],
  ['Pacific/Easter', 'Île de Pâques', 'heure de l’Île de Pâques'],
  ['Atlantic/Azores', 'Açores', 'heure des Açores'],
  ['Atlantic/Bermuda', 'Bermudes', 'heure des Bermudes'],
  ['Atlantic/Canary', 'Îles Canaries', 'heure des Îles Canaries'],
  ['Atlantic/Faroe', 'Îles Féroé', 'heure des Îles Féroé'],
  ['America/Cayman', 'Caïmans', 'heure des Caïmans'],
  ['Indian/Maldives', 'Maldives', 'heure des Maldives'],
  ['Indian/Comoro', 'Comores', 'heure des Comores'],
  ['Pacific/Marquesas', 'Marquises', 'heure des Marquises'],
  ['Pacific/Fiji', 'Fidji', 'heure des Fidji'],
  ['Pacific/Galapagos', 'Galápagos', 'heure des Galápagos'],
  ['Pacific/Palau', 'Palaos', 'heure des Palaos'],
  ['Indian/Cocos', 'Cocos', 'heure des Cocos'],
  ['Indian/Kerguelen', 'Kerguelen', 'heure des Kerguelen'],
  ['Pacific/Gambier', 'Gambier', 'heure des Gambier'],
  ['Indian/Chagos', 'Chagos', 'heure des Chagos'],
  ['Pacific/Chatham', 'Chatham', 'heure des Chatham'],
  ['Europe/Lisbon', 'Lisbonne', 'heure de Lisbonne'],
  ['Europe/Amsterdam', 'Amsterdam', 'heure d’Amsterdam'],
  ['Indian/Reunion', 'La Réunion', 'heure de La Réunion'],
  ['America/Havana', 'La Havane', 'heure de La Havane'],
  ['Atlantic/Madeira', 'Madère', 'heure de Madère'],
  ['Indian/Mauritius', 'Maurice', 'heure de Maurice'],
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

  it('reads « de » with the article each zone takes in French, the city whole but for La Barbade’s « La » (sc-124580)', () => {
    for (const [zone, city, words] of FRENCH) {
      expect(zoneWords(line(city, 'fr', zone), AT, true)).toBe(words);
    }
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
