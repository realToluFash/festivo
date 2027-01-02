import { describe, expect, it } from 'vitest';

import { refundAmountOf } from './supportRefundAmount.ts';

describe('refundAmountOf', () => {
  it('sends the decimal comma an agent types in French as the dot the API takes', () => {
    expect(refundAmountOf('49,50', 'EUR', 'fr', 10_000)).toEqual({ amount: '49.50' });
  });

  it('reads the other decimal mark too', () => {
    expect(refundAmountOf('49.50', 'EUR', 'pt-BR', 10_000)).toEqual({ amount: '49.50' });
    expect(refundAmountOf('49.5', 'USD', 'en', 10_000)).toEqual({ amount: '49.50' });
  });

  it('says a negative or zero amount must be more than 0', () => {
    expect(refundAmountOf('-5', 'USD', 'en', 10_000)).toEqual({ problem: 'amountMore' });
    expect(refundAmountOf('-5,00', 'EUR', 'es', 10_000)).toEqual({ problem: 'amountMore' });
    expect(refundAmountOf('0', 'USD', 'en', 10_000)).toEqual({ problem: 'amountMore' });
  });

  it('refuses a blank, an unreadable or a too-precise amount', () => {
    expect(refundAmountOf('  ', 'USD', 'en', 10_000)).toEqual({ problem: 'amountBlank' });
    expect(refundAmountOf('abc', 'USD', 'en', 10_000)).toEqual({ problem: 'amountLike' });
    expect(refundAmountOf('1.234', 'USD', 'en', 10_000)).toEqual({ problem: 'amountLike' });
  });

  it('refuses more than is left on the payment', () => {
    expect(refundAmountOf('100,01', 'EUR', 'fr', 10_000)).toEqual({ problem: 'amountLeft' });
    expect(refundAmountOf('100,00', 'EUR', 'fr', 10_000)).toEqual({ amount: '100.00' });
  });
});
