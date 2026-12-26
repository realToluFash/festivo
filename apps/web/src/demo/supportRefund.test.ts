import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';
import type { Invoice } from './supportBilling.ts';
import {
  BLANK_REFUND,
  type EcbRates,
  type Payment,
  atOnceUpTo,
  canRefund,
  centsOf,
  checkRefund,
  leftOf,
  lookOf,
  paymentOf,
  refundAuditLine,
  refundStateOf,
  refusalAt,
  statusWords,
  waitsForApproval,
} from './supportRefund.ts';

const RATES: EcbRates = { day: '2026-12-11', usd: 1.25, gbp: 0.8 };

const PAID: Invoice = {
  id: 'p',
  number: '2026-10-0291',
  issued: '2026-10-14',
  total: 249,
  status: 'paid',
};

function paid(patch: Partial<Payment> = {}): Payment {
  return { ...paymentOf(PAID, 'USD'), ...patch };
}

describe('refunds in the support console (sc-147456)', () => {
  it('knows its own states and nothing else', () => {
    expect(refundStateOf('refundAwaiting')).toBe('refundAwaiting');
    expect(refundStateOf('grant')).toBeNull();
    expect(refundStateOf(null)).toBeNull();
  });

  it('waits for a second agent only above USD 100, at the day’s ECB rate for EUR and GBP', () => {
    expect(waitsForApproval(10_000, 'USD', RATES)).toBe(false);
    expect(waitsForApproval(10_001, 'USD', RATES)).toBe(true);
    expect(waitsForApproval(8_000, 'EUR', RATES)).toBe(false);
    expect(waitsForApproval(8_001, 'EUR', RATES)).toBe(true);
    expect(waitsForApproval(6_400, 'GBP', RATES)).toBe(false);
    expect(waitsForApproval(6_401, 'GBP', RATES)).toBe(true);
  });

  it('says the most asked of Paddle at once, in whole cents of the payment’s currency', () => {
    expect(atOnceUpTo('USD', RATES)).toBe(10_000);
    expect(atOnceUpTo('EUR', RATES)).toBe(8_000);
    expect(atOnceUpTo('GBP', RATES)).toBe(6_400);
    expect(atOnceUpTo('EUR', { day: '2026-12-11', usd: 1.0842, gbp: 0.8371 })).toBe(9_223);
  });

  it('weighs the USD value rounded to the cent, the figure the approver reads (sc-172063)', () => {
    const pound = { day: '2026-12-11', usd: 1.0842, gbp: 0.8371 };
    const euro = { day: '2026-12-11', usd: 1.0843, gbp: 0.8371 };

    expect(waitsForApproval(7_721, 'GBP', pound)).toBe(false);
    expect(waitsForApproval(7_722, 'GBP', pound)).toBe(true);
    expect(atOnceUpTo('GBP', pound)).toBe(7_721);
    expect(waitsForApproval(9_223, 'EUR', euro)).toBe(false);
    expect(waitsForApproval(9_224, 'EUR', euro)).toBe(true);
    expect(atOnceUpTo('EUR', euro)).toBe(9_223);
  });

  it('refuses Part at 0 or less, in a shape that is not money, or above what is left', () => {
    const part = (amount: string) =>
      checkRefund({ how: 'part', amount, reason: 'r' }, 24_900, 'USD');

    expect(part('').amount).toBe('Enter the amount.');
    expect(part('0').amount).toBe('Enter more than 0.');
    expect(part('-5').amount).toBe('Enter more than 0.');
    expect(part('ten').amount).toBe('Enter an amount like 49.50.');
    expect(part('1,000').amount).toBe('Enter an amount like 49.50.');
    expect(part('49.505').amount).toBe('Enter an amount like 49.50.');
    expect(part('249.01').amount).toBe('Enter $249 or less: that is what is left unrefunded.');
    expect(part('249')).toEqual({});
    expect(part('0.01')).toEqual({});
  });

  it('asks a reason of Full and Part alike, and no amount of Full', () => {
    expect(checkRefund(BLANK_REFUND, 24_900, 'USD')).toEqual({ reason: 'Enter the reason.' });
    expect(checkRefund({ ...BLANK_REFUND, reason: 'r' }, 24_900, 'USD')).toEqual({});
  });

  it('refunds what is left on Full, and the cents typed on Part', () => {
    expect(centsOf({ how: 'full', amount: '', reason: 'r' }, 18_900)).toBe(18_900);
    expect(centsOf({ how: 'part', amount: '60.5', reason: 'r' }, 18_900)).toBe(6_050);
  });

  it('offers Refund on a paid payment until it is refunded in full or one is in flight', () => {
    expect(canRefund(paid())).toBe(true);
    expect(canRefund(paid({ refunded: 6_000 }))).toBe(true);
    expect(canRefund(paid({ refunded: 24_900 }))).toBe(false);
    expect(canRefund(paid({ open: { look: 'requested', cents: 6_000 } }))).toBe(false);
    expect(canRefund(paid({ open: { look: 'awaiting', cents: 24_900 } }))).toBe(false);
    expect(canRefund(paid({ open: { look: 'declined', cents: 6_000 } }))).toBe(true);
    expect(canRefund({ ...paid(), invoice: { ...PAID, status: 'due' } })).toBe(false);
    expect(canRefund({ ...paid(), invoice: { ...PAID, status: 'failed' } })).toBe(false);
  });

  it('counts a declined refund as never asked, and a requested one as spoken for', () => {
    expect(leftOf(paid({ refunded: 6_000, open: { look: 'declined', cents: 4_000 } }))).toBe(
      18_900,
    );
    expect(leftOf(paid({ refunded: 6_000, open: { look: 'requested', cents: 4_000 } }))).toBe(
      14_900,
    );
  });

  it('names each status with its amount, nothing refunded until the webhook says so', () => {
    const words = (payment: Payment) => statusWords(payment, i18next.t);
    expect(words(paid())).toBe('Paid');
    expect(words(paid({ open: { look: 'requested', cents: 6_000 } }))).toBe(
      'Refund requested · $60',
    );
    expect(lookOf(paid({ open: { look: 'requested', cents: 24_900 } }))).toBe('requested');
    expect(words(paid({ refunded: 6_000 }))).toBe('Partly refunded · $60');
    expect(words(paid({ refunded: 24_900 }))).toBe('Refunded');
    expect(words(paid({ open: { look: 'declined', cents: 6_050 } }))).toBe(
      'Refund declined · $60.50',
    );
    expect(words(paid({ open: { look: 'awaiting', cents: 24_900 } }))).toBe(
      'Awaiting approval · $249',
    );
  });

  it('writes the Audit log as Soirely support, never the agent', () => {
    const asked = { cents: 6_000, currency: 'USD' as const, number: '2026-10-0291' };
    const line = refundAuditLine('asked', asked, 'Charged twice');

    expect(line).toBe(
      'Asked Paddle for a refund of $60 of invoice 2026-10-0291 · Soirely support · Reason: Charged twice',
    );
    expect(refundAuditLine('withdrawn', asked, 'Charged twice')).toBe(
      'Withdrew a refund of $60 of invoice 2026-10-0291 · Soirely support · Reason: Charged twice',
    );
    expect(refundAuditLine('declined', asked, 'Charged twice', 'Paid by bank transfer')).toBe(
      'Declined a refund of $60 of invoice 2026-10-0291 · Soirely support · Reason: Charged twice · Declined because: Paid by bank transfer',
    );
  });

  it('refuses at one place per state: saving for a refund in flight, Paddle on asking or on approving', () => {
    const number = '2026-10-0291';
    expect(refusalAt('refundInFlight', 'saving', number)).toBe(
      'A refund of invoice 2026-10-0291 is already asked for and not yet settled, so this one was not saved. Reload the page to see where it stands.',
    );
    expect(refusalAt('refundInFlight', 'asking', number)).toBeNull();
    expect(refusalAt('refundRefused', 'saving', number)).toBeNull();
    expect(refusalAt('refundRefused', 'asking', number)).toContain('Nothing changed.');
    expect(refusalAt('refundRefused', 'approving', number)).toBeNull();
    expect(refusalAt('refundApproveRefused', 'approving', number)).toContain(
      'Nothing changed, and it is still awaiting approval.',
    );
    expect(refusalAt('refundApproveRefused', 'asking', number)).toBeNull();
    expect(refusalAt(null, 'saving', number)).toBeNull();
  });
});

describe('a payment row in a narrow window (sc-208187)', () => {
  const sheet = stylesheet(import.meta.dirname, 'supportRefund.css');

  it('stacks through 768 px and keeps its columns above that', () => {
    const stacked = mediaBlock('(width <= 48rem)', sheet);

    expect(cssRule('.sr-payment', stacked)).toContain(
      'grid-template-columns: minmax(0, 1fr) auto;',
    );
    expect(stacked).toContain('.sr-payment > .sr-acts');
    expect(sheet.match(/@media/gu)).toHaveLength(1);
  });
});
