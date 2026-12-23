import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { seatingFrameWordsOf } from './seatingFrameWords.ts';
import { COLOURS } from './SeatingSample.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: {
      en: { translation: en },
      es: { translation: es },
      fr: { translation: fr },
      pt: { translation: pt },
    },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

describe('Seating’s summary line and Print follow the frame’s locale (sc-3983, qa’s #195768)', () => {
  it('reads the French frame in the app’s fr words', () => {
    const words = seatingFrameWordsOf('fr', i18n.getFixedT('fr'));

    expect(words.summary(13, 84, 96, 36)).toBe('13 tables · 84 sur 96 placés · 36 places libres');
    expect(words.print).toBe('Imprimer');
  });

  it('keeps the demo’s English in the English frame', () => {
    const words = seatingFrameWordsOf('en', i18n.getFixedT('en'));

    expect(words.summary(13, 84, 96, 36)).toBe('13 tables · 84 of 96 seated · 36 seats free');
    expect(words.print).toBe('Print');
  });

  it.each([
    ['en', 'Cancel', 'Add section'],
    ['es', 'Cancelar', 'Añadir zona'],
    ['fr', 'Annuler', 'Ajouter une zone'],
    ['pt', 'Cancelar', 'Adicionar zona'],
  ] as const)('reads Add a section’s buttons in the %s frame (sc-202773)', (lang, cancel, add) => {
    const words = seatingFrameWordsOf(lang, i18n.getFixedT(lang));

    expect(words.cancel).toBe(cancel);
    expect(words.addSection).toBe(add);
  });

  it.each([
    ['en', 'Floor plan', 'Tables', 'List'],
    ['es', 'Plano', 'Mesas', 'Lista'],
    ['fr', 'Plan', 'Tables', 'Liste'],
    ['pt', 'Planta', 'Mesas', 'Lista'],
  ] as const)('names the three views in the %s frame (sc-203089)', (lang, plan, tables, list) => {
    const { views } = seatingFrameWordsOf(lang, i18n.getFixedT(lang));

    expect(views).toEqual({ 'Floor plan': plan, Tables: tables, List: list });
  });

  it.each([
    ['en', ['Blue', 'Purple', 'Plum', 'Wine', 'Rose', 'Brown', 'Olive', 'Teal']],
    [
      'es',
      ['Azul', 'Morado', 'Ciruela', 'Vino', 'Rosa', 'Marrón', 'Verde oliva', 'Verde petróleo'],
    ],
    ['fr', ['Bleu', 'Violet', 'Prune', 'Bordeaux', 'Rose', 'Marron', 'Vert olive', 'Bleu canard']],
    [
      'pt',
      ['Azul', 'Roxo', 'Ameixa', 'Vinho', 'Rosa', 'Castanho', 'Verde-azeitona', 'Verde-petróleo'],
    ],
  ] as const)('names the eight section colours in the %s frame (sc-203932)', (lang, names) => {
    const { colours } = seatingFrameWordsOf(lang, i18n.getFixedT(lang));

    expect(COLOURS.map(([name]) => colours[name])).toEqual(names);
  });
});
