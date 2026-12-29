import { describe, expect, it } from 'vitest';

import { LANGUAGES } from '../writeToGuests/writeWords.ts';
import { coverWordsIn, describeCount } from './coverEditorWords.ts';

describe('the cover sheet’s words', () => {
  it('says when guests lose the whole picture before what they lose, in each language', () => {
    expect(LANGUAGES.map((language) => coverWordsIn(language).noViewer)).toEqual([
      'After you save, guests can’t open the whole picture from their invitation.',
      'Si guarda, los invitados no podrán abrir la foto entera desde su invitación.',
      'Si vous enregistrez, la photo entière ne s’ouvre plus depuis l’invitation.',
      'Ao guardar, o convite já não abre a fotografia inteira.',
    ]);
  });

  it('starts the sentence with the words that must be in view, in each language', () => {
    for (const language of LANGUAGES) {
      const { noViewer, loses } = coverWordsIn(language);
      expect(noViewer.startsWith(loses)).toBe(true);
    }
  });

  it('finds every word it takes from the app’s catalogue', () => {
    for (const language of LANGUAGES) {
      for (const words of Object.values(coverWordsIn(language))) {
        expect(words).not.toMatch(/^event[A-Z]\w+\./);
      }
    }
    expect(coverWordsIn('fr').save).toBe('Enregistrer');
    expect(coverWordsIn('pt').title).toBe('Fotografia de capa');
  });

  it('counts a description in the language’s own words', () => {
    expect(describeCount('en', 12, 300)).toBe('12 of 300 characters');
    expect(describeCount('es', 12, 300)).toBe('12 de 300 caracteres');
  });
});
