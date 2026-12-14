import { describe, expect, it } from 'vitest';

import {
  changeValue,
  lastCell,
  limitOf,
  meterCell,
  neverOnEnterprise,
  paddleLink,
  sampleFor,
  signedCredits,
  supportBillingStateOf,
  wholeIn,
} from './supportBilling.ts';

describe('Billing in the support console (sc-3952)', () => {
  it('falls back to every section filled for an unknown state', () => {
    expect(supportBillingStateOf('nope')).toBe('filled');
    expect(supportBillingStateOf('notFound')).toBe('notFound');
  });

  it('knows an organisation never on Enterprise from its plan changes (sc-150569)', () => {
    const free = sampleFor('free', null);
    if (free == null) throw new Error('no Free sample');
    expect(neverOnEnterprise(free)).toBe(true);
    const left = {
      ...free,
      history: [
        ...free.history,
        {
          id: 'x',
          at: '2026-11-01T00:00:00Z',
          kind: 'plan' as const,
          from: 'enterprise',
          to: 'free',
          agent: null,
        },
      ],
    };
    expect(neverOnEnterprise(left)).toBe(false);
    expect(neverOnEnterprise({ ...free, plan: 'enterprise' })).toBe(false);
  });

  it('has no organisation when it is not found', () => {
    expect(sampleFor('notFound', null)).toBeNull();
  });

  it('puts a meter total against the plan’s limit only where the plan has one', () => {
    expect(limitOf('enterprise', 'sms')).toBeNull();
    expect(limitOf('enterprise', 'whatsapp')).toBeNull();
    expect(meterCell('enterprise', 'email', 12_480)).toBe('12,480 of 100,000');
    expect(meterCell('free', 'ai_request', 5)).toBe('5 of 5');
    expect(meterCell('enterprise', 'sms', 1_206)).toBe('1,206');
    expect(meterCell('free', 'storage_bytes', 210_000_000)).toBe('0.2 GB of 2 GB');
  });

  it('shows storage’s last period as the last measurement taken in it', () => {
    expect(lastCell('free', { kind: 'storage_bytes', now: 1, last: 2_140_000_000 })).toBe(
      '2.1 GB of 2 GB',
    );
    expect(lastCell('free', { kind: 'storage_bytes', now: 1, last: null })).toBe('Not measured');
    expect(lastCell('free', { kind: 'email', now: 1, last: 1_212 })).toBe('1,212 of 2,500');
  });

  it('reads each side of a change in words', () => {
    expect(changeValue('plan', 'free')).toBe('Free');
    expect(changeValue('status', 'past_due')).toBe('Past due');
    expect(changeValue('billing_interval', null)).toBe('None');
    expect(changeValue('period_end', '2026-12-14')).toBe('14 Dec 2026');
    expect(changeValue('catalogue_version', '2026-10-19')).toBe('2026-10-19');
  });

  it('links to Paddle’s dashboard on paddle only', () => {
    expect(paddleLink('paddle', 'sub_1')).toBe('https://vendors.paddle.com/subscriptions-v2/sub_1');
    expect(paddleLink('invoice', 'sub_1')).toBeNull();
    expect(paddleLink('manual', null)).toBeNull();
  });

  it('signs credits with a true minus', () => {
    expect(signedCredits(-1_180)).toBe('−1,180');
    expect(signedCredits(3_000)).toBe('+3,000');
  });
});

describe('a whole number in the console’s language (sc-169217)', () => {
  it('reads en grouping, spaces and the plain number alike', () => {
    for (const raw of ['4,000', '4 000', '4000', ' 4,000 ', '12,000', '1,234,567'])
      expect(wholeIn(raw, 'en-GB')).toBe(Number(raw.replace(/[ ,]/gu, '')));
  });

  it('reads es and pt grouping with a point', () => {
    for (const locale of ['es-ES', 'pt-BR']) {
      expect(wholeIn('4.000', locale)).toBe(4000);
      expect(wholeIn('4 000', locale)).toBe(4000);
      expect(wholeIn('4000', locale)).toBe(4000);
    }
  });

  it('reads fr grouping with a space, a no-break space or a narrow no-break space', () => {
    for (const raw of ['4 000', '4\u00A0000', '4\u202F000', '4000'])
      expect(wholeIn(raw, 'fr-FR')).toBe(4000);
  });

  it('refuses a decimal, the other languages’ separator, a misplaced separator and any other character', () => {
    for (const raw of ['4.5', '4.000', '40,00', '4,0000', ',400', '4,,000', '4,000 000'])
      expect(wholeIn(raw, 'en-GB')).toBeNull();
    for (const locale of ['es-ES', 'pt-PT', 'fr-FR']) {
      expect(wholeIn('4,5', locale)).toBeNull();
      expect(wholeIn('4,000', locale)).toBeNull();
    }
    expect(wholeIn('40.00', 'es-ES')).toBeNull();
    expect(wholeIn('4.000', 'fr-FR')).toBeNull();
    for (const raw of ['-4000', '4000a', '4k', '', '+4000'])
      expect(wholeIn(raw, 'en-GB')).toBeNull();
  });

  it('reads a no-break or narrow no-break space in every language', () => {
    for (const locale of ['en-GB', 'es-ES', 'pt-BR'])
      for (const raw of ['4\u00A0000', '4\u202F000']) expect(wholeIn(raw, locale)).toBe(4000);
  });

  it('refuses two kinds of space in one number', () => {
    for (const locale of ['en-GB', 'fr-FR'])
      for (const raw of ['4 000\u00A0000', '4\u00A0000\u202F000', '4\u202F000 000'])
        expect(wholeIn(raw, locale)).toBeNull();
  });

  it('reads a language the console does not offer as English', () => {
    expect(wholeIn('4,000', 'de-DE')).toBe(4000);
    expect(wholeIn('4 000', 'de-DE')).toBe(4000);
    expect(wholeIn('4.000', 'de-DE')).toBeNull();
  });
});
