import { describe, expect, it } from 'vitest';

import { amountExample, moneyLanguage, readAmount, readWhole, typedAmount } from './money.ts';

describe('readAmount', () => {
  it.each([
    ['4,500', 'en', 'NGN', '4500.00'],
    ['12.50', 'en', 'GBP', '12.50'],
    ['4 500', 'fr', 'EUR', '4500.00'],
    ['4\u202f500', 'fr', 'EUR', '4500.00'],
    ['12,50', 'fr', 'EUR', '12.50'],
    ['4.500', 'es', 'EUR', '4500.00'],
    ['12,50', 'pt', 'EUR', '12.50'],
    ['4500', 'pt', 'EUR', '4500.00'],
    ['3500', 'en', 'JPY', '3500'],
    ['12.125', 'en', 'KWD', '12.125'],
    ['1000.00', 'fr', 'EUR', '1000.00'],
    ['3 500.50', 'fr', 'EUR', '3500.50'],
    ['12.5', 'fr', 'EUR', '12.50'],
    ['1000.500', 'fr', 'KWD', '1000.500'],
    ['1000.50', 'es', 'EUR', '1000.50'],
    ['1000.50', 'pt', 'EUR', '1000.50'],
    ['1.000', 'es', 'EUR', '1000.00'],
    ['1.000', 'pt', 'EUR', '1000.00'],
    ['1000,50', 'en', 'EUR', '1000.50'],
    ['12,50', 'en', 'GBP', '12.50'],
    ['1,000', 'en', 'EUR', '1000.00'],
  ] as const)('takes %s in %s for %s', (typed, language, currency, amount) => {
    expect(readAmount(typed, language, currency)).toBe(amount);
  });

  it.each([
    ['-5', 'en', 'NGN'],
    ['3,500 naira', 'en', 'NGN'],
    ['1.000', 'fr', 'EUR'],
    ['1.000.50', 'es', 'EUR'],
    ['1.000.50', 'pt', 'EUR'],
    ['3.500,50', 'en', 'EUR'],
    ['1000,505', 'en', 'EUR'],
    ['12,50', 'en', 'JPY'],
    ['3500.50', 'en', 'JPY'],
    ['12.505', 'en', 'NGN'],
    ['1.2345', 'en', 'KWD'],
  ] as const)('refuses %s in %s for %s', (typed, language, currency) => {
    expect(readAmount(typed, language, currency)).toBeNull();
  });
});

describe('amountExample', () => {
  it.each([
    ['en', 'GBP', '12.50'],
    ['fr', 'EUR', '12,50'],
    ['en', 'JPY', '12'],
    ['en', 'KWD', '12.500'],
  ] as const)('is %s %s as %s', (language, currency, example) => {
    expect(amountExample(language, currency)).toBe(example);
  });

  it('writes a stored price back in the language', () => {
    expect(typedAmount('4500.00', 'fr', 'EUR')).toBe('4 500,00');
    expect(typedAmount('3500', 'en', 'JPY')).toBe('3,500');
  });
});

describe('readWhole (sc-169217)', () => {
  it('reads en grouping, spaces and the plain number alike', () => {
    for (const raw of ['4,000', '4 000', '4000', ' 4,000 ', '12,000', '1,234,567'])
      expect(readWhole(raw, 'en')).toBe(Number(raw.replace(/[ ,]/gu, '')));
  });

  it('reads es and pt grouping with a point', () => {
    for (const language of ['es', 'pt'] as const) {
      expect(readWhole('4.000', language)).toBe(4000);
      expect(readWhole('4 000', language)).toBe(4000);
      expect(readWhole('4000', language)).toBe(4000);
    }
  });

  it('reads fr grouping with a space, a no-break space or a narrow no-break space', () => {
    for (const raw of ['4 000', '4\u00A0000', '4\u202F000', '4000'])
      expect(readWhole(raw, 'fr')).toBe(4000);
  });

  it('refuses a decimal, the other languages’ separator, a misplaced separator and any other character', () => {
    for (const raw of ['4.5', '4.000', '40,00', '4,0000', ',400', '4,,000', '4,000 000'])
      expect(readWhole(raw, 'en')).toBeNull();
    for (const language of ['es', 'pt', 'fr'] as const) {
      expect(readWhole('4,5', language)).toBeNull();
      expect(readWhole('4,000', language)).toBeNull();
    }
    expect(readWhole('40.00', 'es')).toBeNull();
    expect(readWhole('4.000', 'fr')).toBeNull();
    for (const raw of ['-4000', '4000a', '4k', '', '+4000'])
      expect(readWhole(raw, 'en')).toBeNull();
  });

  it('reads a leading zero as the API does', () => {
    expect(readWhole('0400', 'en')).toBe(400);
    expect(readWhole('007', 'en')).toBe(7);
    expect(readWhole('0,400', 'en')).toBe(400);
  });

  it('reads a no-break or narrow no-break space in every language', () => {
    for (const language of ['en', 'es', 'pt'] as const)
      for (const raw of ['4\u00A0000', '4\u202F000']) expect(readWhole(raw, language)).toBe(4000);
  });

  it('refuses two kinds of space in one number', () => {
    for (const language of ['en', 'fr'] as const)
      for (const raw of ['4 000\u00A0000', '4\u00A0000\u202F000', '4\u202F000 000'])
        expect(readWhole(raw, language)).toBeNull();
  });

  it('reads a language the console does not offer as English', () => {
    expect(readWhole('4,000', moneyLanguage('de-DE'))).toBe(4000);
    expect(readWhole('4 000', moneyLanguage('de-DE'))).toBe(4000);
    expect(readWhole('4.000', moneyLanguage('de-DE'))).toBeNull();
  });
});
