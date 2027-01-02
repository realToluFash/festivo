import { describe, expect, it } from 'vitest';

import { PAYERS } from '../budget/BudgetSample.ts';
import {
  bandWords,
  cardOf,
  categoriesOf,
  dueLine,
  dueNowLine,
  exact,
  headlineOf,
  markedLine,
  payerOf,
  payersLine,
  payersTotal,
  planRowsOf,
  sublineOf,
} from './budgetPageLines.ts';
import { startOf } from './budgetPageRules.ts';
import { type Language, STORY_WORDS, speechIn, story } from './budgetPageWords.ts';

const LANGUAGES: readonly Language[] = ['en', 'es', 'fr', 'pt'];
const en = speechIn('en');
const plain = (words: string) => words.replace(/[\u00a0\u202f]/gu, ' ');

describe('the figures on the boards', () => {
  const book = startOf('inUse');

  it('has the headline and the ceiling', () => {
    const { figure, notPriced, perHead, ceiling } = headlineOf(en, book);

    expect(figure).toBe('£19,730 to £23,060');
    expect(notPriced).toBe('2 costs not priced yet');
    expect(perHead.map(({ value, line }) => `${value}, ${line}`)).toEqual([
      '£205.52, 96 coming',
      '£173.38, 133 coming',
    ]);
    expect(ceiling?.sentence).toBe(
      'Settled, it is £19,730. If everyone comes, it would be £23,060 against £22,000.',
    );
    expect(headlineOf(en, startOf('oneFigure')).figure).toBe('£11,090');
  });

  it('has the plan, before and once all is settled', () => {
    expect(planRowsOf(en, book).map(({ value }) => value)).toEqual([
      '£19,730.00',
      '£18,900.00',
      '£4,310.00',
      '£13,090.00',
    ]);
    expect(planRowsOf(en, startOf('nothingDue')).map(({ value }) => value)).toContain('£17,400.00');
  });

  it('has each cost, and never £0 for one not priced', () => {
    const flowers = categoriesOf(en, book).find(({ key }) => key === 'Flowers');

    expect(flowers?.costs.map(({ value, line }) => `${value}: ${line}`)).toEqual([
      '£850.00: A fixed amount',
      'Not counted: £45.00 a table · Nothing yet · No seating plan yet',
      'Not priced: No price yet',
    ]);
    expect(categoriesOf(en, startOf('ceilings')).map(({ state }) => state)).toEqual([
      'overIf',
      null,
      'within',
      'close',
      'over',
      null,
    ]);
  });

  it('has who is paying', () => {
    expect(payersLine(en, book)).toBe('4 payers · £900 has no payer yet');
    expect(payersTotal(en, book).figure).toBe('£18,830 to £22,160');
    const obi = payerOf(en, book, PAYERS[1] as (typeof PAYERS)[number]);
    expect(obi.share).toBe('£10,620.00 to £12,285.00');
    expect(obi.link).toBe('Opened 3 times. Last on Monday 2 Nov at 21:14.');
    expect(obi.rows.map(({ value }) => value)).toEqual(['£3,150.00', '£7,470.00 to £9,135.00']);
  });
});

describe('the lines on the boards', () => {
  it('says how old saved figures are', () => {
    expect(bandWords(en, 'offline', 'figures')).toBe(
      'No connection. Figures as of 09:32, 9 minutes ago.',
    );
    expect(bandWords(en, 'notUpdated', 'payments')).toBe(
      'The payments did not update. Payments as of 09:32, 9 minutes ago.',
    );
    expect(bandWords(en, 'live', 'figures')).toBeNull();
  });

  it('says a payment’s day, what was marked and by whom', () => {
    expect(dueLine(en, 'bloom-balance')).toBe('Balance · Due Fri 30 Oct');
    expect(markedLine(en, startOf('marked'), 'bloom-balance')).toBe(
      'Marked paid: £840.00 on Tuesday 3 November.',
    );
    expect(dueNowLine(en, startOf('dueDone'), 'bloom-balance')).toBe(
      'Balance · Overdue since Fri 30 Oct · Adaeze & Tunde’s wedding · Paid by Julien Moreau on 3 Nov',
    );
  });

  it('has the two reminders as they were sent', () => {
    expect(cardOf(en, 'two')).toEqual({
      title: '1 payment overdue, 2 due in the next 3 days',
      rows: [
        'Bloom & Co · Adaeze & Tunde’s wedding · £840.00 · was due Fri 30 Oct · Overdue · last reminder',
        'Floristería Lirio · Gala Fundación Lucía · €1,200.00 · due Wed 4 Nov',
        'Savour Kitchen · Adaeze & Tunde’s wedding · £4,500.00 · due Wed 4 Nov',
      ],
      last: 'This is the last reminder about Bloom & Co: Balance.',
      foot: '1 Nov',
    });
    expect(cardOf(en, 'one').foot).toBe('Adaeze & Tunde’s wedding · 1 Nov');
    expect(sublineOf(en, 'one')).toBe('From the reminder sent 1 Nov · 2 payments');
    expect(sublineOf(en, 'two')).toBe('From the reminder sent 1 Nov · 3 payments across 2 events');
  });

  it('writes money and days as French does', () => {
    const fr = speechIn('fr');

    expect(plain(headlineOf(fr, startOf('inUse')).figure)).toBe('De 19 730 £GB à 23 060 £GB');
    expect(dueLine(fr, 'bloom-balance')).toBe('Balance · À régler le ven. 30 oct.');
    expect(exact(speechIn('fr', 'US'), 84000)).toBe(exact(fr, 84000));
  });
});

it.each(LANGUAGES)('has every word of its own in %s, each told apart by vendor', (language) => {
  expect(Object.keys(STORY_WORDS[language])).toEqual(Object.keys(STORY_WORDS.en));
  const speech = speechIn(language);
  const undo = (what: string) => story(speech, 'undoSaid', { vendor: 'Savour Kitchen', what });

  expect(undo('Second instalment')).toContain('Savour Kitchen, Second instalment');
  expect(undo('Second instalment')).not.toBe(undo('Third instalment'));
  expect(JSON.stringify(cardOf(speech, 'two'))).not.toMatch(/\{\{|budgetPage\./u);
});
