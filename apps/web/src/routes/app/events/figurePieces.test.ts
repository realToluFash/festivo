import i18next from 'i18next';
import { afterAll, describe, expect, it } from 'vitest';

import { wholeMoney, wholeRange } from './budgetArea.ts';
import { figureGroups } from './exactMoney.ts';
import { figureBand, figurePieces } from './figurePieces.ts';

const { t } = i18next;
const NINE = { confirmed: '108639999.00', potential: '108734999.00' };
const BREAKS = { confirmed: '1000000189999.00', potential: '1000000284999.00' };
const HUGE = '999999999999.00';
const LANGUAGES = [
  ['en', 'en-GB'],
  ['es', 'es-ES'],
  ['fr', 'fr-FR'],
  ['pt', 'pt-PT'],
] as const;

describe('a card’s large amount (sc-215667)', () => {
  afterAll(() => i18next.changeLanguage('en'));

  it('is two pieces for a range and one for a single amount, losing no word, in every language', async () => {
    for (const [language, locale] of LANGUAGES) {
      await i18next.changeLanguage(language);
      for (const pair of [NINE, BREAKS]) {
        const figure = wholeRange(t, pair, 'GBP', locale);
        const pieces = figurePieces(t, figure);

        expect(pieces).toHaveLength(2);
        expect(pieces.join(' ')).toBe(figure);
        expect(pieces.flatMap(figureGroups).join('')).toBe(pieces.join(''));
        for (const piece of pieces) expect(figureGroups(piece).at(-1)).toMatch(/^\d{3}(\D*)$/u);
      }
      for (const one of [wholeMoney(HUGE, 'GBP', locale), t('budget.notCounted')])
        expect(figurePieces(t, one)).toEqual([one]);
    }
  });

  it('keeps the joining word with the amount after it', async () => {
    await i18next.changeLanguage('es');
    const figure = wholeRange(t, NINE, 'GBP', 'es-ES');

    expect(figurePieces(t, figure).map((piece) => piece.replaceAll(/\s/gu, ' '))).toEqual([
      'De 108.639.999 GBP',
      'a 108.734.999 GBP',
    ]);
  });

  it('takes the size’s row from the longest piece', () => {
    const of = (length: number) => figureBand(['x', 'x'.repeat(length)]);

    expect([12, 13, 15, 16, 18, 19, 22, 23, 30, 31].map(of)).toEqual([
      'is-12',
      'is-15',
      'is-15',
      'is-18',
      'is-18',
      'is-22',
      'is-22',
      'is-30',
      'is-30',
      'is-over',
    ]);
    expect(figureBand([wholeMoney('1234.00', 'GBP', 'es-ES')])).toBe('is-12');
  });
});
