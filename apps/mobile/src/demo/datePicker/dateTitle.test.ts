import { describe, expect, it } from 'vitest';

import { fieldCity, zoneShown, zonesIn } from '../editPart/partLines.ts';
import { EVENT } from './datePickerStates.ts';
import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { dateTitle } from '../../kit/dateTitle.ts';

const over = (language: Language, zone: string) => {
  const speech = speechIn(language);

  return dateTitle(speech.t, {
    city: fieldCity(speech, zone),
    zone,
    locale: speech.locale,
    none: 'Starts',
  });
};

describe('the title over an event’s date', () => {
  it.each<[Language, string]>([
    ['en', 'Buenos Aires time'],
    ['es', 'Hora de Buenos Aires'],
    ['fr', 'Heure de Buenos Aires'],
    ['pt', 'Hora de Buenos Aires'],
  ])('is its city’s time: %s', (language, title) => {
    expect(over(language, 'America/Argentina/Buenos_Aires')).toBe(title);
  });

  it('has the city as the form’s Time zone field has it, with its article', () => {
    expect(over('fr', 'Asia/Tehran')).toBe('Heure de Téhéran');
    expect(over('fr', 'Africa/Accra')).toBe('Heure d’Accra');
    expect(over('es', 'Europe/London')).toBe('Hora de Londres');
    expect(over('pt', 'America/New_York')).toBe('Hora de Nova Iorque');
    expect(
      dateTitle(speechIn('fr').t, {
        city: 'Le Caire',
        zone: 'Africa/Cairo',
        locale: 'fr-FR',
        none: '',
      }),
    ).toBe('Heure du Caire');
    expect(
      dateTitle(speechIn('pt').t, {
        city: 'Cairo',
        zone: 'Africa/Cairo',
        locale: 'pt-PT',
        none: '',
      }),
    ).toBe('Hora do Cairo');
  });

  it.each<Language>(['en', 'es', 'fr', 'pt'])('names the field’s own city: %s', (language) => {
    const speech = speechIn(language);
    for (const { id } of zonesIn(language))
      expect(zoneShown(speech, { ...EVENT, zone: id })).toContain(
        `${fieldCity(speech, id) ?? ''} (UTC`,
      );
    expect(fieldCity(speechIn('es'), 'Europe/Lisbon')).toBe('Lisboa');
  });

  it.each<Language>(['en', 'es', 'fr', 'pt'])('is the date’s own with no zone: %s', (language) => {
    expect(over(language, '')).toBe('Starts');
  });
});
