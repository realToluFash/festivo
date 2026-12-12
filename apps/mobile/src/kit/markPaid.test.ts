import { ApiError } from '@soirely/api-client';
import { markProblems, paymentRefusal, sentAmount } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { differenceWords, failureWords, markWords, refusalWords, undoFailure } from './markPaid.ts';

const i18n = createInstance();
const t = i18n.t.bind(i18n);

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

function refused(
  code: string,
  status: number,
  violations: { propertyPath: string; message: string; code: string }[] = [],
  detail?: string,
) {
  const problem = {
    type: `https://soirely.com/errors/${code}`,
    title: 'No.',
    status,
    violations,
    ...(detail == null ? {} : { detail }),
  };

  return new ApiError(problem, new Response(JSON.stringify(problem), { status }));
}

const at = { language: 'en' as const, currency: 'GBP', today: '2026-12-07' };

describe('Mark paid, before anything is sent (sc-88)', () => {
  it('takes an amount above 0 at the currency’s decimals, today or earlier, and a short reference', () => {
    expect(
      markProblems(
        markWords(t),
        { amount: '840.00', paidOn: '2026-12-07', reference: 'INV-1' },
        at,
      ),
    ).toEqual({});
    expect(sentAmount('1,240.50', 'en', 'GBP')).toBe('1240.50');
  });

  it('refuses 0, a date ahead and a reference over 100, in the app’s words', () => {
    const problems = markProblems(
      markWords(t),
      { amount: '0', paidOn: '2026-12-08', reference: 'x'.repeat(101) },
      at,
    );

    expect(problems).toEqual({
      amount: 'Enter the amount as a number above 0, like 3,500.50.',
      paidOn: 'The date paid cannot be in the future. Choose today or an earlier date.',
      reference: 'Shorten the reference to 100 characters or fewer.',
    });
  });

  it('refuses a blank date paid, as the web does', () => {
    expect(markProblems(markWords(t), { amount: '840.00', paidOn: '', reference: '' }, at)).toEqual(
      { paidOn: 'Enter the date it was paid.' },
    );
  });

  it('says by how much a different amount differs', () => {
    expect(differenceWords(t, '840.00', '800.00', 'GBP', 'en-GB')).toBe(
      '£40.00 less than scheduled',
    );
    expect(differenceWords(t, '840.00', '900.50', 'GBP', 'en-GB')).toBe(
      '£60.50 more than scheduled',
    );
    expect(differenceWords(t, '840.00', '840', 'GBP', 'en-GB')).toBeNull();
  });
});

describe('the five refusals, in sc-88’s words', () => {
  it('already paid, in the server’s words naming who', () => {
    const error = refused('payment_already_paid', 409, [], 'Ana has already marked this paid.');

    expect(paymentRefusal(error)).toBe('paid');
    expect(refusalWords(t, 'paid', error, 'British pounds')).toBe(
      'Ana has already marked this paid.',
    );
  });

  it('cancelled', () => {
    expect(paymentRefusal(refused('payment_cancelled', 409))).toBe('cancelled');
  });

  it('another currency', () => {
    const error = refused('validation_failed', 422, [
      { propertyPath: 'currency', message: 'Wrong.', code: 'payment_currency' },
    ]);

    expect(paymentRefusal(error)).toBe('currency');
    expect(refusalWords(t, 'currency', error, 'British pounds')).toBe(
      'Enter the amount in British pounds, the currency this event uses.',
    );
  });

  it('keeps the form, in the server’s words, for a date in the future when the device’s clock is ahead, as the web does', () => {
    const error = refused('validation_failed', 422, [
      { propertyPath: 'paidOn', message: 'Ahead.', code: 'payment_date_in_future' },
    ]);

    expect(paymentRefusal(error)).toBeNull();
    expect(failureWords(t, error)).toBe('Ahead.');
  });

  it('not on the plan', () => {
    expect(paymentRefusal(refused('plan_required', 403))).toBe('plan');
    expect(refusalWords(t, 'plan', null, '')).toBe(
      'Payments cannot be marked paid on this organisation’s plan, so nothing has changed.',
    );
  });

  it('keeps the form for anything else, in the server’s words or the connection’s', () => {
    const before = refused('validation_failed', 422, [
      { propertyPath: 'paidOn', message: 'Paid before the quote.', code: 'other' },
    ]);

    expect(paymentRefusal(before)).toBeNull();
    expect(failureWords(t, before)).toBe('Paid before the quote.');
    expect(failureWords(t, new Error('offline'))).toMatch(/^Not saved\./u);
  });
});

describe('an Undo that did not go through (sc-93)', () => {
  it('says so on its row, in the connection’s words or the refusal’s', () => {
    expect(undoFailure(t, new Error('offline'), 'British pounds')).toMatch(/^Not saved\./u);
    expect(undoFailure(t, refused('plan_required', 403), 'British pounds')).toBe(
      'Payments cannot be marked paid on this organisation’s plan, so nothing has changed.',
    );
  });
});
