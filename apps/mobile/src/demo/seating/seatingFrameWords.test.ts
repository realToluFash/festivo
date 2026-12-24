import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { tokens } from '../../theme/tokens.ts';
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

describe('Add a section’s buttons inside Name’s edges (sc-204195)', () => {
  const buttons = readFileSync(join(__dirname, 'SeatingSectionButtons.tsx'), 'utf8');
  const panel = readFileSync(join(__dirname, 'SeatingPanel.tsx'), 'utf8');
  const tablet = readFileSync(join(__dirname, 'SeatingTablet.tsx'), 'utf8');
  const PANEL = 300;
  const PANEL_EDGE = 1;
  const CANCEL_RINGS = 3;

  it('draws the pair the widths below are reckoned from', () => {
    expect(panel).toContain('<SeatingSectionButtons');
    expect(tablet).toContain(
      `panel: { width: ${PANEL}, flexGrow: 0, borderLeftWidth: ${PANEL_EDGE}`,
    );
    expect(buttons).toContain("pair: { flexDirection: 'row', gap: tokens.spaceMd }");
    expect(buttons).toContain('paddingHorizontal: tokens.spaceXl,');
  });

  it.each([
    { lang: 'en', measured: ['Cancel', 'Add section'], width: 134.4 },
    { lang: 'es', measured: ['Cancelar', 'Añadir zona'], width: 148.4 },
    { lang: 'fr', measured: ['Annuler', 'Ajouter une zone'], width: 177.1 },
    { lang: 'pt', measured: ['Cancelar', 'Adicionar zona'], width: 169.6 },
  ] as const)(
    'fits the $lang frame’s labels in one row, at their width in the bundled semibold at 15',
    ({ lang, measured, width }) => {
      const words = seatingFrameWordsOf(lang, i18n.getFixedT(lang));
      const name = PANEL - PANEL_EDGE - 2 * tokens.spaceXl;

      expect([words.cancel, words.addSection], 'a new label needs a new width').toEqual(measured);
      expect(width + 4 * tokens.spaceXl + CANCEL_RINGS + tokens.spaceMd).toBeLessThanOrEqual(name);
    },
  );

  it('still lets Add section go under Cancel above the default text size (sc-202773)', () => {
    expect(buttons).toContain('style={[styles.pair, fontScale > 1 && styles.pairWraps]}');
    expect(buttons).toContain("pairWraps: { flexWrap: 'wrap' }");
  });
});
