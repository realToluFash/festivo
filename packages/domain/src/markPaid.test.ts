import { describe, expect, it } from 'vitest';

import { draftToMark, markProblems, sentAmount } from './markPaid.ts';

const t = (key: string, values?: Record<string, string | number>) =>
  values == null || Object.keys(values).length === 0 ? key : `${key} ${JSON.stringify(values)}`;

const AT = { language: 'en', currency: 'GBP', today: '2026-12-07' } as const;

describe('Mark paid', () => {
  it('starts from the amount scheduled, written to be typed again, and today', () => {
    expect(draftToMark({ amount: '1240.5' }, 'fr', 'GBP', '2026-12-07')).toEqual({
      amount: '1 240,50',
      paidOn: '2026-12-07',
      reference: '',
    });
  });

  it('sends an amount above 0 at the currency’s decimals, and nothing else', () => {
    expect(sentAmount('1,240.50', 'en', 'GBP')).toBe('1240.50');
    expect(sentAmount('0', 'en', 'GBP')).toBeNull();
    expect(sentAmount('ten', 'en', 'GBP')).toBeNull();
  });

  it('takes the other decimal mark a region’s keypad types, by sc-93’s 9 Dec rule', () => {
    expect(sentAmount('1000.00', 'fr', 'EUR')).toBe('1000.00');
    expect(sentAmount('1.000', 'fr', 'EUR')).toBeNull();
  });

  it('refuses a bad amount, a blank or later date and a reference over 100', () => {
    expect(markProblems(t, { amount: '0', paidOn: '', reference: 'r'.repeat(101) }, AT)).toEqual({
      amount: 'enterAmount {"example":"3,500.50"}',
      paidOn: 'datePaidBlank',
      reference: 'referenceTooLong {"count":100}',
    });
    expect(markProblems(t, { amount: '1', paidOn: '2026-12-08', reference: '' }, AT)).toEqual({
      paidOn: 'datePaidAhead',
    });
    expect(
      markProblems(t, { amount: '840', paidOn: '2026-12-07', reference: 'r'.repeat(100) }, AT),
    ).toEqual({});
  });

  it('gives a currency with no decimals a whole example', () => {
    expect(
      markProblems(
        t,
        { amount: '', paidOn: '2026-12-07', reference: '' },
        { ...AT, currency: 'JPY' },
      ),
    ).toEqual({ amount: 'enterAmount {"example":"3,500"}' });
  });
});
