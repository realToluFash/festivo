import { describe, expect, it } from 'vitest';

import {
  FOUNDING_WORDS,
  LAST_START,
  STAFF_SAMPLES,
  addMonths,
  catalogueFor,
  foundingFor,
  foundingRefusal,
  termEnd,
} from './foundingOffer.ts';

const first = (start: string, end: string) =>
  foundingFor({ start, end, currency: 'USD', hadContract: false, lastStart: LAST_START });

describe('the founding offer in the staff form (sc-197107)', () => {
  it('reads the fixture’s last start date from the public page’s constant', () => {
    expect(LAST_START).toBe('2027-04-15');
  });

  it('applies to a first 12-month contract starting on 14 or 15 April, not on 16 April', () => {
    expect(first('2027-04-14', '2028-04-13').kind).toBe('applies');
    expect(first('2027-04-15', '2028-04-14').kind).toBe('applies');
    expect(first('2027-04-16', '2028-04-15')).toEqual({
      kind: 'not',
      reasons: ['after_cutoff'],
      catalogue: { months: 12, amount: 2490 },
    });
  });

  it('refuses a repeat contract and a 13-month term even on 15 April', () => {
    const repeat = foundingFor({
      start: '2027-04-15',
      end: '2028-04-14',
      currency: 'USD',
      hadContract: true,
      lastStart: LAST_START,
    });
    expect(repeat).toMatchObject({ kind: 'not', reasons: ['had_contract'] });
    expect(first('2027-04-15', '2028-05-14')).toEqual({
      kind: 'not',
      reasons: ['too_long'],
      catalogue: null,
    });
  });

  it('offers nothing with no last start date set', () => {
    const none = foundingFor({
      start: '2027-04-15',
      end: '2028-04-14',
      currency: 'USD',
      hadContract: false,
      lastStart: null,
    });
    expect(none).toMatchObject({ kind: 'not', reasons: ['no_cutoff'] });
  });

  it('names a catalogue price for exactly 1 or 12 months only, in the billing currency', () => {
    expect(catalogueFor('2027-04-15', '2027-05-14', 'GBP')).toEqual({ months: 1, amount: 199 });
    expect(catalogueFor('2027-04-15', '2028-04-14', 'GBP')).toEqual({ months: 12, amount: 1990 });
    expect(first('2027-04-15', '2027-05-31')).toEqual({ kind: 'applies', catalogue: null });
    expect(FOUNDING_WORDS.catalogue(null, 'USD')).toBe(
      'None for this term. Enter the approved whole-term standard price.',
    );
    expect(FOUNDING_WORDS.catalogue({ months: 12, amount: 1990 }, 'GBP')).toBe(
      '£1,990 for 12 months, before invoice tax.',
    );
  });

  it('ends a term of whole months the day before, or on the last day of a month too short for the date', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(termEnd('2027-04-15', 12)).toBe('2028-04-14');
    expect(termEnd('2027-01-28', 1)).toBe('2027-02-27');
    expect(termEnd('2027-01-29', 1)).toBe('2027-02-28');
    expect(termEnd('2027-01-31', 1)).toBe('2027-02-28');
    expect(termEnd('2027-03-31', 1)).toBe('2027-04-30');
    expect(termEnd('2027-04-30', 1)).toBe('2027-05-29');
    expect(termEnd('2028-02-29', 12)).toBe('2029-02-28');
    expect(catalogueFor('2027-01-31', '2027-02-28', 'GBP')).toEqual({ months: 1, amount: 199 });
    expect(catalogueFor('2027-01-31', '2027-02-27', 'GBP')).toBeNull();
  });

  it('waits for both dates', () => {
    expect(first('', '2028-04-14').kind).toBe('no_dates');
    expect(first('2027-04-15', '2027-04-15').kind).toBe('no_dates');
  });

  it('judges every sample the way its demo link names it', () => {
    const kind = (state: keyof typeof STAFF_SAMPLES) => {
      const { form, currency, hadContract, lastStart } = STAFF_SAMPLES[state];
      return foundingFor({ start: form.start, end: form.end, currency, hadContract, lastStart })
        .kind;
    };
    expect(kind('founding')).toBe('applies');
    expect(kind('founding_last_day')).toBe('applies');
    expect(kind('founding_month_gb')).toBe('applies');
    expect(kind('founding_year_gb')).toBe('applies');
    expect(kind('founding_partial')).toBe('applies');
    expect(kind('founding_after')).toBe('not');
    expect(kind('founding_13')).toBe('not');
    expect(kind('founding_repeat')).toBe('not');
    expect(kind('founding_refused')).toBe('not');
    expect(kind('founding_none')).toBe('not');
    expect(kind('filled')).toBe('not');
    expect(kind('blank')).toBe('no_dates');
  });

  it('refuses Founding customer as the reason when the offer does not apply, naming why', () => {
    const { form, currency, hadContract, lastStart } = STAFF_SAMPLES.founding_refused;
    const founding = foundingFor({
      start: form.start,
      end: form.end,
      currency,
      hadContract,
      lastStart,
    });
    expect(foundingRefusal(form, founding, 'Ire Events', lastStart)).toBe(
      'The founding offer does not apply, so Founding customer cannot be the reason. Ire Events has had an Enterprise contract.',
    );
    expect(
      foundingRefusal(
        { ...form, discountReason: ' founding customer ' },
        founding,
        'Ire Events',
        lastStart,
      ),
    ).not.toBeNull();
  });

  it('accepts a negotiated discount with another reason, and Founding customer where the offer applies', () => {
    const { form, currency, hadContract, lastStart } = STAFF_SAMPLES.founding_refused;
    const not = foundingFor({ start: form.start, end: form.end, currency, hadContract, lastStart });
    expect(
      foundingRefusal(
        { ...form, discountReason: 'Agreed by Folake, 2 April' },
        not,
        'Ire Events',
        lastStart,
      ),
    ).toBeNull();
    expect(foundingRefusal({ ...form, discount: '' }, not, 'Ire Events', lastStart)).toBeNull();
    const yes = foundingFor({
      start: form.start,
      end: form.end,
      currency,
      hadContract: false,
      lastStart,
    });
    expect(foundingRefusal(form, yes, 'Ire Events', lastStart)).toBeNull();
  });

  it('names only the first reason, in the staff API’s order: no cutoff, late start, too long, repeat', () => {
    const repeatLate = foundingFor({
      start: '2027-04-16',
      end: '2028-05-15',
      currency: 'USD',
      hadContract: true,
      lastStart: LAST_START,
    });
    expect(repeatLate.kind === 'not' && repeatLate.reasons).toEqual([
      'after_cutoff',
      'too_long',
      'had_contract',
    ]);
    const form = { ...STAFF_SAMPLES.founding_refused.form, start: '2027-04-16', end: '2028-05-15' };
    expect(foundingRefusal(form, repeatLate, 'Ire Events', LAST_START)).toBe(
      'The founding offer does not apply, so Founding customer cannot be the reason. It starts after 15 April 2027, the last start date for the founding offer.',
    );
  });

  it('refuses Founding customer at any percentage but 40 on a contract the offer covers', () => {
    const { form, lastStart } = STAFF_SAMPLES.founding_not_forty;
    const yes = first(form.start, form.end);
    expect(form.discount).toBe('30');
    expect(foundingRefusal(form, yes, 'Ire Events', lastStart)).toBe(FOUNDING_WORDS.notForty);
    expect(foundingRefusal({ ...form, discount: '60' }, yes, 'Ire Events', lastStart)).toBe(
      FOUNDING_WORDS.notForty,
    );
    expect(foundingRefusal({ ...form, discount: '40' }, yes, 'Ire Events', lastStart)).toBeNull();
    expect(
      foundingRefusal(
        { ...form, discountReason: 'Agreed by Folake, 2 April' },
        yes,
        'Ire Events',
        lastStart,
      ),
    ).toBeNull();
  });

  it('leaves the partial term’s base to enter, with the one founding discount already recorded', () => {
    const { form } = STAFF_SAMPLES.founding_partial;
    expect(form.price).toBe('');
    expect(form.discount).toBe('40');
    expect(form.discountReason).toBe('Founding customer');
  });
});
