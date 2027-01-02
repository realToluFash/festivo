import { describe, expect, it } from 'vitest';

import { people, waiterLine } from './HowItsGoingModel.ts';
import { SECTIONS_LANGS, sectionWords, sectionsLangOf } from './SectionWords.ts';

const tray = {
  table: 'Table 9',
  section: 'B',
  plates: 2,
  stage: 'On its way',
  pausedBy: null,
} as const;

describe('the Sections card’s words (sc-223966)', () => {
  it('reads in English as the rest of the demo does', () => {
    const w = sectionWords('en');
    for (const n of [1, 2]) expect(w.title('Section B', n)).toBe(`Section B · ${people(n)}`);
    for (const t of [null, tray]) {
      const waiter = { name: 'Funmi Bakare', home: 'B', asWell: null, tray: t } as const;
      expect(w.waiter(waiter)).toBe(waiterLine(waiter));
    }
    expect([w.served(0, 8), w.leftEach(0)]).toEqual(['0 of 8', '0 left each']);
  });

  it('says nobody is on a section once, in its chip', () => {
    for (const lang of SECTIONS_LANGS)
      expect(sectionWords(lang).title('Section C', 0)).toBe('Section C');
  });

  it('fills every blank in all four languages', () => {
    const said = SECTIONS_LANGS.map((lang) => {
      const w = sectionWords(lang);
      return [
        w.show('Section A'),
        w.title('Section A', 1),
        w.served(8, 8),
        w.leftEach(0),
        w.waiter({ name: 'Funmi Bakare', tray }),
        w.pauseLabel('Funmi Bakare', tray.table),
      ];
    });
    expect(said.flat().join(' ')).not.toMatch(/[{}]|undefined/u);
    expect(said[2]).toContain('Encore 0 par personne');
  });

  it('falls back to English', () => {
    expect(sectionsLangOf('de')).toBe('en');
    expect(sectionsLangOf('pt')).toBe('pt');
  });
});
