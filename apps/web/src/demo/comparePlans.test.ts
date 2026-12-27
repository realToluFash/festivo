import { describe, expect, it } from 'vitest';

import {
  CATALOGUE,
  COMPARE_WORDS,
  ENTERPRISE_METER,
  FREE_METER,
  MID_PERIOD,
  TALK_WINDOW_MS,
  answerTalk,
  buyerOf,
  catalogueOf,
  changesFor,
  limitCell,
  moveDue,
  priceLines,
  renewalAfter,
  seesPlans,
  stepOf,
  taxLine,
  yearlyDue,
} from './comparePlans.ts';

describe('Compare plans › the catalogue and what changes (sc-3935)', () => {
  it('offers Talk to us on a contract plan and Upgrade only on a self-serve one', () => {
    expect(stepOf(catalogueOf(false).enterprise, 'free')).toBe('talk');
    expect(stepOf(catalogueOf(true).enterprise, 'free')).toBe('upgrade');
    expect(stepOf(CATALOGUE.free, 'enterprise')).toBe('downgrade');
    expect(stepOf(CATALOGUE.free, 'free')).toBe('current');
  });

  it('moves up from Solo with a step, down from Agency through Downgrade, only in the interval billed (sc-181853)', () => {
    expect(stepOf(CATALOGUE.agency, 'solo')).toBe('move_up');
    expect(stepOf(CATALOGUE.solo, 'agency')).toBe('downgrade');
    expect(stepOf(CATALOGUE.agency, 'solo', 'year', 'month')).toBe('other_interval');
    expect(stepOf(CATALOGUE.solo, 'agency', 'year', 'year')).toBe('downgrade');
    expect(stepOf(CATALOGUE.agency, 'solo', 'year', 'month', true, true)).toBe('renewing');
    expect(stepOf(CATALOGUE.solo, 'agency', 'month', 'year', true, true)).toBe('renewing');
    expect(stepOf(CATALOGUE.agency, 'solo', 'month', 'month', false)).toBe('elsewhere');
    expect(stepOf(CATALOGUE.solo, 'agency', 'month', 'month', false)).toBe('elsewhere');
    expect(stepOf(CATALOGUE.free, 'agency', 'month', 'month', false)).toBe('downgrade');
    expect(moveDue(CATALOGUE.solo, CATALOGUE.agency, 'USD', 'month', MID_PERIOD)).toEqual({
      due: 40,
      days: 15,
    });
    expect(renewalAfter('2026-12-13', 'month')).toBe('2027-01-13');
    expect(
      moveDue(CATALOGUE.solo, CATALOGUE.agency, 'USD', 'month', '2027-01-13', MID_PERIOD),
    ).toEqual({ due: 80, days: 31 });
  });

  it('reads Enterprise as sold by contract with or without its From line, in the account’s currency', () => {
    expect(priceLines(catalogueOf(false).enterprise, 'GBP', 'en-GB', 'en')).toEqual({
      main: 'From £238.80 a month',
      under: 'Sold by contract',
    });
    expect(priceLines(catalogueOf(false, false).enterprise, 'USD', 'en-US', 'en')).toEqual({
      main: 'Sold by contract',
      under: null,
    });
    expect(priceLines(catalogueOf(true).enterprise, 'EUR', 'en-GB', 'en').under).toBe(
      'or €2,748 a year',
    );
  });

  it('follows the buyer: with tax and a line under the table, or before tax and no line (sc-3940, 2 Dec)', () => {
    const enterprise = catalogueOf(true).enterprise;
    expect(priceLines(enterprise, 'GBP', 'en-GB', 'en', buyerOf('GBP', false))).toEqual({
      main: '£238.80 a month',
      under: 'or £2,388 a year',
    });
    expect(taxLine(buyerOf('GBP', false), 'en')).toBe('Prices include VAT.');
    expect(priceLines(enterprise, 'GBP', 'en-GB', 'en', buyerOf('GBP', true)).main).toBe(
      '£199 plus VAT a month',
    );
    expect(taxLine(buyerOf('GBP', true), 'en')).toBeNull();
    expect(priceLines(enterprise, 'USD', 'en-US', 'en', buyerOf('USD', false)).main).toBe(
      '$249 plus sales tax a month',
    );
    expect(taxLine(buyerOf('USD', false), 'en')).toBeNull();
  });

  it('writes a price of 0 with nothing after it, with or without a tax ID', () => {
    for (const taxId of [false, true]) {
      expect(priceLines(CATALOGUE.free, 'GBP', 'en-GB', 'en', buyerOf('GBP', taxId)).main).toBe(
        '£0 a month',
      );
      expect(priceLines(CATALOGUE.free, 'USD', 'en-US', 'en', buyerOf('USD', taxId)).main).toBe(
        '$0 a month',
      );
    }
  });

  it('writes Unlimited as a word, never a number', () => {
    expect(limitCell(CATALOGUE.enterprise, 'liveEvents', 'en-US', 'en')).toBe('Unlimited');
    expect(limitCell(CATALOGUE.enterprise, 'seats', 'fr-FR', 'fr')).toBe('Illimité');
    expect(limitCell(CATALOGUE.free, 'storageGb', 'en-US', 'en')).toBe('2 GB');
  });

  it('writes storage in the locale’s unit, as Plan and billing does (qa4 #117485)', () => {
    expect(limitCell(CATALOGUE.free, 'storageGb', 'fr-FR', 'fr')).toBe('2\u202fGo');
    expect(limitCell(CATALOGUE.enterprise, 'storageGb', 'fr-FR', 'fr')).toBe('100\u202fGo');
  });

  it('says nothing changes under the plan the organisation is on', () => {
    expect(changesFor(CATALOGUE.free, CATALOGUE.free, FREE_METER, 'en-US', 'en')).toEqual([
      'Nothing. This is the plan Ire Events is on.',
    ]);
  });

  it('names a downgrade’s effects in the organisation’s numbers, and deletes nothing', () => {
    const lines = changesFor(CATALOGUE.free, CATALOGUE.enterprise, ENTERPRISE_METER, 'en-US', 'en');
    expect(lines[0]).toMatch(/^You have 7 live events; this plan allows 2\./u);
    expect(lines[1]).toBe(
      '3 of your events have more than 100 people. They keep every guest; you can’t add more to them.',
    );
    expect(lines).toContain(
      'These Enterprise settings switch off and keep their values: Email domains.',
    );
  });

  it('joins lists the locale’s way, as the product does (ux #116936)', () => {
    const up = changesFor(CATALOGUE.enterprise, CATALOGUE.free, FREE_METER, 'en-US', 'en');
    expect(up.find((line) => line.startsWith('Each month includes'))).toMatch(
      /instead of 2,500, 5, 2 GB, and 50\.$/u,
    );
    const fr = changesFor(CATALOGUE.enterprise, CATALOGUE.free, FREE_METER, 'fr-FR', 'fr');
    expect(fr.find((line) => line.startsWith('Chaque mois comprend'))).toMatch(
      /, 5, 2\u202fGo et 50\.$/u,
    );
  });

  it('gives the people line only when an event is over 100', () => {
    const lines = changesFor(
      CATALOGUE.free,
      CATALOGUE.enterprise,
      { ...ENTERPRISE_METER, overPeople: 0 },
      'en-US',
      'en',
    );
    expect(lines.join(' ')).not.toMatch(/more than 100 people/u);
  });

  it('sends one Talk to us in 24 hours and gives the first one’s time to a repeat', () => {
    const first = 1_000_000;
    expect(answerTalk(null, first)).toEqual({ sent: first });
    expect(answerTalk(first, first + 60_000)).toEqual({ already: first });
    expect(answerTalk(first, first + TALK_WINDOW_MS)).toEqual({ sent: first + TALK_WINDOW_MS });
  });

  it('prices a switch to yearly as the year less what is left of the month', () => {
    expect(yearlyDue(CATALOGUE.enterprise, 'USD', '2026-12-02')).toBe(2456.8);
    expect(yearlyDue(CATALOGUE.enterprise, 'USD', '2026-12-28')).toBe(2241);
  });

  it('names the plan the organisation is on when the yearly charge is refused (pm #104937)', () => {
    expect(COMPARE_WORDS.en.yearlyRefused('Studio')).toContain('stays on Studio, monthly.');
    expect(COMPARE_WORDS.fr.yearlyRefused('Studio')).toContain('reste sur Studio, au mois.');
  });

  it('gives See plans to billing.manage alone', () => {
    expect(seesPlans(null, null)).toBe(true);
    expect(seesPlans('julien', null)).toBe(false);
    expect(seesPlans(null, 'lead')).toBe(false);
    expect(seesPlans('ana', null)).toBe(false);
    expect(seesPlans('kemi', null)).toBe(false);
    expect(seesPlans('folake', null)).toBe(true);
  });
});
