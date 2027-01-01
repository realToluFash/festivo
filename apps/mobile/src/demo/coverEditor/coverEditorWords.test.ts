import { describe, expect, it } from 'vitest';

import { LANGUAGES } from '../writeToGuests/writeWords.ts';
import { coverWordsIn, describeCount, zoomValue } from './coverEditorWords.ts';

describe('the cover sheet’s words', () => {
  it('says when guests lose the whole picture before what they lose, in each language', () => {
    expect(LANGUAGES.map((language) => coverWordsIn(language).noViewer)).toEqual([
      'After you save, guests can’t open the whole picture from their invitation.',
      'Si guarda, los invitados no podrán abrir la foto entera desde su invitación.',
      'Si vous enregistrez, la photo entière ne s’ouvre plus depuis l’invitation.',
      'Ao guardar, o convite já não abre a fotografia inteira.',
    ]);
  });

  it('warns of the zoom in the short words, and of a small photo in its own, in each language', () => {
    expect(LANGUAGES.map((language) => coverWordsIn(language).zoom)).toEqual([
      'May look blurry at this zoom.',
      'Puede verse borrosa con este zoom.',
      'Risque de flou à ce niveau de zoom.',
      'Risco de desfocagem com este zoom.',
    ]);
    expect(LANGUAGES.map((language) => coverWordsIn(language).small)).toEqual([
      'This photo is small, so it may look blurry.',
      'La foto es pequeña y podría verse borrosa.',
      'Cette photo est petite et risque de paraître floue.',
      'A fotografia é pequena e pode parecer desfocada.',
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
    expect(coverWordsIn('pt').title).toBe('Capa');
  });

  it('leaves no English in the other languages, on the screen or spoken', () => {
    const english = coverWordsIn('en');
    const same = LANGUAGES.filter((language) => language !== 'en').flatMap((language) =>
      Object.entries(coverWordsIn(language))
        .filter(([word, words]) => words === english[word as keyof typeof english])
        .map(([word]) => `${language} ${word}`),
    );

    expect(same).toEqual(['fr photo', 'fr violet', 'fr cobalt']);
  });

  it('says the zoom with one percentage, written as the language writes it', () => {
    const spoken = LANGUAGES.map((language) => zoomValue(language, 1.6).replace(/\s/gu, ' '));

    expect(spoken).toEqual(['Zoom 160%', 'Zoom al 160 %', 'Zoom à 160 %', 'Zoom a 160%']);
    expect(zoomValue('en', 1)).toBe('Zoom 100%');
  });

  it('counts a description in the language’s own words', () => {
    expect(describeCount('en', 12, 300)).toBe('12 of 300 characters');
    expect(describeCount('es', 12, 300)).toBe('12 de 300 caracteres');
  });
});
