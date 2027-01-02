import { describe, expect, it } from 'vitest';

import {
  AGENCY_METER,
  CATALOGUE,
  COMPARE_WORDS,
  ENTERPRISE_METER,
  FEATURE_ORDER,
  FREE_METER,
  MID_PERIOD,
  PLAN_ORDER,
  SHOWN_FEATURES,
  SOLO_METER,
  TALK_WINDOW_MS,
  answerTalk,
  buyerOf,
  catalogueOf,
  changesFor,
  limitCell,
  moveDue,
  overFree,
  priceLines,
  renewalAfter,
  seesPlans,
  stepOf,
  taxLine,
  yearlyDue,
} from './comparePlans.ts';
import { CEILING } from './eventCeiling.ts';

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

  it('gives the paid plans the most people an event holds, as Pricing does (sc-223959)', () => {
    const row = (locale: string, lang: 'en' | 'fr') =>
      PLAN_ORDER.map((key) => limitCell(CATALOGUE[key], 'peoplePerEvent', locale, lang));

    expect(row('en-GB', 'en')).toEqual(['100', '10,000', '10,000', '10,000']);
    expect(row('fr-FR', 'fr')).toEqual(['100', ...Array(3).fill('10\u202f000')]);
  });

  it.each(['solo', 'agency', 'enterprise'] as const)(
    'gives the most an event holds on %s, and promises no event more room (sc-223959, CAP-01)',
    (key) => {
      const lines = (people: readonly number[], locale: string, lang: 'en' | 'fr') => {
        const meter = { ...FREE_METER, overPeople: overFree(people) };

        return changesFor(CATALOGUE[key], CATALOGUE.free, meter, locale, lang);
      };
      const full = [CEILING];
      const mixed = [100, 101, CEILING];

      expect(lines(full, 'en-GB', 'en')).toContain(
        '1 of your events has more than 100 people. Each event on this plan can have up to 10,000 people, including companion places.',
      );
      expect(lines(mixed, 'en-GB', 'en')).toContain(
        '2 of your events have more than 100 people. Each event on this plan can have up to 10,000 people, including companion places.',
      );
      expect(lines(full, 'fr-FR', 'fr')).toContain(
        '1 de vos événements compte plus de 100 personnes. Avec ce forfait, chaque événement peut compter jusqu’à 10\u202f000 personnes, places d’accompagnants comprises.',
      );
      expect(lines(mixed, 'fr-FR', 'fr')).toContain(
        '2 de vos événements comptent plus de 100 personnes. Avec ce forfait, chaque événement peut compter jusqu’à 10\u202f000 personnes, places d’accompagnants comprises.',
      );
    },
  );

  it('writes storage in the locale’s unit, as Plan and billing does (qa4 #117485)', () => {
    expect(limitCell(CATALOGUE.free, 'storageGb', 'fr-FR', 'fr')).toBe('2\u202fGo');
    expect(limitCell(CATALOGUE.enterprise, 'storageGb', 'fr-FR', 'fr')).toBe('100\u202fGo');
  });

  it('says another event cannot be made live, for one live event and for several (sc-190495)', () => {
    expect(changesFor(CATALOGUE.free, CATALOGUE.solo, SOLO_METER, 'en-US', 'en')[0]).toBe(
      'You have 4 live events; this plan allows 2. All 4 stay live; you cannot make another event live until you’re under 2.',
    );
    expect(COMPARE_WORDS.en.eventsOver(1, '1', '0')).toBe(
      'You have 1 live event; this plan allows 0. It stays live; you cannot make another event live until you’re under 0.',
    );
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

  it('shows a buyer 14 features, and keeps Branding and API in the catalogue (sc-215001)', () => {
    expect(SHOWN_FEATURES).toEqual([
      'service_floor',
      'guest_list',
      'seating',
      'invitations',
      'budget',
      'vendors',
      'sms_channel',
      'whatsapp_channel',
      'assistant',
      'guest_data_deletion',
      'margin',
      'enquiries',
      'email_domains',
      'audit_log',
    ]);
    expect(FEATURE_ORDER).toHaveLength(16);
    expect(CATALOGUE.agency.features).toContain('branding');
    expect(CATALOGUE.enterprise.features).toEqual(expect.arrayContaining(['branding', 'api']));
  });

  it('names what a move adds without Branding or API, and drops the line when nothing is left (sc-215001)', () => {
    const adds = (to: keyof typeof CATALOGUE, from: keyof typeof CATALOGUE) =>
      changesFor(CATALOGUE[to], CATALOGUE[from], SOLO_METER, 'en-US', 'en').filter((line) =>
        line.startsWith('Adds'),
      );
    expect(adds('agency', 'free')).toEqual(['Adds Margin and Enquiries.']);
    expect(adds('agency', 'solo')).toEqual([]);
    expect(adds('enterprise', 'agency')).toEqual(['Adds Email domains and Audit log.']);
  });

  it('never names Branding or API, whichever way the move goes and whatever is set (sc-215001)', () => {
    const set = { ...AGENCY_METER, settings: ['branding', 'email_domains', 'api'] as const };
    for (const lang of ['en', 'fr'] as const) {
      const { branding, api } = COMPARE_WORDS[lang].features;
      for (const to of PLAN_ORDER) {
        for (const from of PLAN_ORDER) {
          const lines = changesFor(CATALOGUE[to], CATALOGUE[from], set, 'en-US', lang);
          expect(lines.join('\n'), `${from} to ${to}`).not.toMatch(
            new RegExp(`${branding}|\\b${api}\\b`, 'u'),
          );
          expect(lines.every((line) => line.trim() !== '')).toBe(true);
        }
      }
    }
    expect(changesFor(CATALOGUE.free, CATALOGUE.enterprise, set, 'en-US', 'en')).toContain(
      'These Enterprise settings switch off and keep their values: Email domains.',
    );
    expect(changesFor(CATALOGUE.enterprise, CATALOGUE.free, set, 'en-US', 'en')).toContain(
      'These settings come back on with the values they kept: Email domains.',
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
