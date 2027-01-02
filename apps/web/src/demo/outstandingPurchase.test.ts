import { describe, expect, it } from 'vitest';

import {
  PURCHASE_CASES,
  PURCHASE_PAGES,
  isReadOnly,
  outcomeOf,
  outstandingWords,
  paymentBecomes,
  purchaseStartOf,
} from './outstandingPurchase.ts';

const start = (query: string) => purchaseStartOf(new URLSearchParams(query))!;

describe('an outstanding purchase (sc-223490): the rules', () => {
  it('links every case, and every link opens one', () => {
    const links = PURCHASE_PAGES.flatMap((page) => page.states.map((one) => one.to));

    for (const to of links)
      expect(purchaseStartOf(new URL(to, 'http://x').searchParams)).not.toBeNull();
    for (const one of PURCHASE_CASES)
      expect(
        links.some((to) => new RegExp(`state=purchase-(read-only-)?${one}(&|$)`).test(to)),
      ).toBe(true);
  });

  it('leaves other states to the pages that own them', () => {
    expect(purchaseStartOf(new URLSearchParams('state=invoices-contract-ended'))).toBeNull();
    expect(purchaseStartOf(new URLSearchParams('state=purchase-nothing'))).toBeNull();
  });

  it('is read-only until either payment is confirmed', () => {
    const { seen } = start('state=purchase-read-only-solo-due');

    expect(isReadOnly(seen)).toBe(true);
    expect(isReadOnly({ ...seen, enterprise: 'paid' })).toBe(false);
    const confirmed = paymentBecomes(seen, 'confirmed');
    expect(isReadOnly(confirmed)).toBe(false);
    expect(confirmed.enterprise).toBe('due');
  });

  it('tells a confirmed purchase from one that ended, and says nothing while it is held', () => {
    const { seen } = start('state=purchase-agency-processing');

    expect(outcomeOf(seen)).toBeNull();
    expect(outcomeOf(paymentBecomes(seen, 'confirmed'))).toEqual({
      kind: 'confirmed',
      plan: 'agency',
    });
    expect(outcomeOf(paymentBecomes(seen, 'ended'))).toEqual({ kind: 'ended' });
  });

  it('names the plan alone when the interval is unknown', () => {
    const w = outstandingWords('en');

    expect(w.title(start('state=purchase-solo-no-interval').seen.held!)).toBe(
      'The first payment for Solo is due.',
    );
    expect(w.title(start('state=purchase-agency-failed').seen.held!)).toBe(
      'The first payment for Agency (billed yearly) failed.',
    );
  });

  it.each(['en', 'es', 'fr', 'pt'] as const)('leaves no placeholder in %s', (lang) => {
    const w = outstandingWords(lang);
    const held = start('state=purchase-solo-due').seen.held!;
    const said = [
      w.notOpened,
      w.title(held),
      w.starts(held),
      w.payName(held),
      ...Object.values(w.checkOr()),
      ...Object.values(w.boxHeld(held)),
      w.boxOther('agency', held),
      w.outcome({ kind: 'confirmed', plan: 'solo' }, 'Ìrè Events'),
      w.outcome({ kind: 'ended' }, 'Ìrè Events'),
    ].join(' ');

    expect(said).not.toMatch(/[{}<>]/);
  });
});
