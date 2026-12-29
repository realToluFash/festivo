import i18next from 'i18next';
import { afterAll, describe, expect, it } from 'vitest';

import { cardFigure, wholeMoney } from '../routes/app/events/budgetArea.ts';
import {
  LONG_BUDGET,
  LONG_COSTS,
  LONG_PAGES,
  LONG_PAYERS,
  LONG_QUOTE,
  bandOf,
  longBudget,
  longQuote,
  partsOf,
  piecesOf,
} from './longAmounts.ts';

const { t } = i18next;
const LANGUAGES = [
  ['en', 'en-GB'],
  ['es', 'es-ES'],
  ['fr', 'fr-FR'],
  ['pt', 'pt-PT'],
] as const;

describe('a long amount on a budget card (sc-215667)', () => {
  afterAll(() => i18next.changeLanguage('en'));

  it('has the AC’s event: two coming, one still to reply', () => {
    expect(longBudget('nine')).toMatchObject({
      confirmed: '108639999.00',
      potential: '108734999.00',
      perHead: { confirmed: { heads: 2 }, potential: { heads: 3 } },
    });
    expect(longBudget('huge')).toMatchObject({
      confirmed: '999999999999.00',
      potential: '999999999999.00',
    });
    expect(longBudget('small').confirmed).toBe('1234.00');
    expect(longQuote('nine')).toBe('108639999.00');
  });

  it('is two pieces for a range and one for a single amount, losing no word, in every language', async () => {
    for (const [language, locale] of LANGUAGES) {
      await i18next.changeLanguage(language);
      for (const cost of ['nine', 'break'] as const) {
        const { figure } = cardFigure(t, longBudget(cost), locale);
        const pieces = piecesOf(t, figure);

        expect(pieces).toHaveLength(2);
        expect(pieces.join(' ')).toBe(figure);
        expect(pieces.flatMap(partsOf).join('')).toBe(pieces.join(''));
        for (const piece of pieces) expect(partsOf(piece).at(-1)).toMatch(/^\d{3}(\D*)$/u);
      }
      const { figure } = cardFigure(t, longBudget('huge'), locale);
      expect(piecesOf(t, figure)).toEqual([figure]);
    }
  });

  it('keeps the joining word with the amount after it', async () => {
    await i18next.changeLanguage('es');
    const { figure } = cardFigure(t, longBudget('nine'), 'es-ES');

    expect(piecesOf(t, figure).map((piece) => piece.replaceAll(/\s/gu, ' '))).toEqual([
      'De 108.639.999 GBP',
      'a 108.734.999 GBP',
    ]);
  });

  it('takes the size’s row from the longest piece', () => {
    const of = (length: number) => bandOf(['x', 'x'.repeat(length)]);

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
    expect(bandOf([wholeMoney('1234.00', 'GBP', 'es-ES')])).toBe('is-12');
  });

  it('links every state from the demo’s home', () => {
    const linked = LONG_PAGES.flatMap((page) => page.states.map(({ to }) => to.split('state=')[1]));

    expect(linked.toSorted()).toEqual(
      [LONG_PAYERS, LONG_BUDGET, LONG_COSTS, LONG_QUOTE]
        .flatMap((one) => Object.keys(one))
        .toSorted(),
    );
  });
});
