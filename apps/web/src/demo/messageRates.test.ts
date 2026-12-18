import { formatLongDate } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { countryOptions } from './pricing.ts';
import {
  IN_FORCE,
  PROVIDER_PAGES,
  RATES_PAGES,
  RATES_STATES,
  RATES_WORDS,
  RISE_CARD,
  type RateCard,
  STAND_IN,
  TODAY,
  type World,
  creditsFor,
  figureAt,
  ORG_ZONE,
  rateOf,
  ratesOf,
  ratesStartOf,
  ruleFigures,
  whatsAppRiseDay,
  worldOf,
} from './messageRates.ts';

const figures = (world: World, country: string) =>
  ratesOf(world, country).map((rate) => [rate.key, rate.figure]);

const lines = (world: World, country: string, key: 'sms' | 'utility' | 'marketing') =>
  rateOf(world, country, key).changes.map((change) => [change.from.slice(0, 10), change.figure]);

const card = (name: string, applies: string, more: Partial<RateCard> = {}): RateCard => ({
  ...STAND_IN,
  name,
  applies,
  loaded: TODAY.now,
  ...more,
});

describe('Message rates (sc-149077): the formula', () => {
  it('rounds the provider’s price ÷ 0.0063 up to whole credits', () => {
    expect(creditsFor(84_200)).toBe(14);
    expect(creditsFor(96_800)).toBe(16);
    expect(creditsFor(6300)).toBe(1);
    expect(creditsFor(6301)).toBe(2);
  });

  it('writes the divisor and the example for the reader’s locale', () => {
    expect(ruleFigures('en', 'en-GB')).toEqual({
      divisor: '0.0063',
      price: 'USD\u00a00.0842',
      credits: '14 credits',
    });
    expect(ruleFigures('fr', 'fr-FR')).toEqual({
      divisor: '0,0063',
      price: '0,0842\u00a0USD',
      credits: '14 crédits',
    });
  });
});

describe('Message rates: each cell', () => {
  it('shows the unit-cost version’s figure for a listed cell: United Kingdom 9, 5 and 12', () => {
    expect(figures(TODAY, 'GB')).toEqual([
      ['sms', 9],
      ['utility', 5],
      ['marketing', 12],
    ]);
  });

  it('prices a WhatsApp cell the version leaves out from the card in force: Germany 9 and 22', () => {
    expect(figures(TODAY, 'DE')).toEqual([
      ['sms', 18],
      ['utility', 9],
      ['marketing', 22],
    ]);
    expect(figureAt(TODAY, 'DE', 'utility', TODAY.now).source).toBe('version');
    expect(figureAt(TODAY, 'DE', 'marketing', TODAY.now).source).toBe('card');
  });

  it('shows no figure for an unlisted SMS cell: Australia by the rule, WhatsApp 2 and 14', () => {
    expect(figures(TODAY, 'AU')).toEqual([
      ['sms', null],
      ['utility', 2],
      ['marketing', 14],
    ]);
  });

  it('shows no figure for a WhatsApp cell with no card in force', () => {
    const none = worldOf('rates-no-card');

    expect(figures(none, 'DE')).toEqual([
      ['sms', 18],
      ['utility', 9],
      ['marketing', null],
    ]);
    expect(figures(none, 'AU')).toEqual([
      ['sms', null],
      ['utility', null],
      ['marketing', null],
    ]);
  });

  it('shows a card loaded late from its load, never before', () => {
    const late = card('Late', '2026-12-01T00:00:00Z', {
      loaded: '2026-12-11T09:00:00Z',
      marketing: { apac: 96_800 },
    });
    const world: World = { ...TODAY, cards: [STAND_IN, late] };

    expect(figureAt(world, 'AU', 'marketing', '2026-12-05T00:00:00Z').figure).toBe(14);
    expect(figureAt(world, 'AU', 'marketing', TODAY.now).figure).toBe(16);
    expect(rateOf(world, 'AU', 'marketing').changes).toEqual([]);
  });

  it('shows nothing of a card not loaded yet', () => {
    const coming = card('Not loaded', '2026-12-13T00:00:00Z', {
      loaded: '2026-12-12T00:00:00Z',
      marketing: { apac: 96_800 },
    });

    expect(lines({ ...TODAY, cards: [STAND_IN, coming] }, 'AU', 'marketing')).toEqual([]);
  });
});

describe('Message rates: coming changes, earliest first', () => {
  it('shows a future card’s rise: Australia’s marketing from 13 December, 16', () => {
    expect(rateOf(worldOf('rates-rise'), 'AU', 'marketing').figure).toBe(14);
    expect(lines(worldOf('rates-rise'), 'AU', 'marketing')).toEqual([['2026-12-13', 16]]);
  });

  it('shows a fall too', () => {
    expect(rateOf(worldOf('rates-fall'), 'AU', 'marketing').figure).toBe(16);
    expect(lines(worldOf('rates-fall'), 'AU', 'marketing')).toEqual([['2027-01-01', 14]]);
  });

  it('shows two coming changes to one rate, each its own line, earliest first', () => {
    expect(lines(worldOf('rates-two'), 'AU', 'marketing')).toEqual([
      ['2026-12-13', 16],
      ['2027-01-01', 14],
    ]);
  });

  it('shows a pending unit-cost version’s change', () => {
    const pending = { ...IN_FORCE, name: 'next', from: '2026-12-26T00:00:00Z', sms: { GB: 10 } };

    expect(lines({ ...TODAY, versions: [IN_FORCE, pending] }, 'GB', 'sms')).toEqual([
      ['2026-12-26', 10],
    ]);
  });

  it('reads a change that leaves no figure as by the rule: Germany’s SMS', () => {
    expect(lines(worldOf('rates-no-figure'), 'DE', 'sms')).toEqual([['2026-12-15', null]]);
    expect(RATES_WORDS.en.fromRule('15 December 2026')).toBe(
      'From 15 December 2026: priced by the rule below.',
    );
  });

  it('adds no line for a card whose price rounds to the same credits', () => {
    const same = card('Same', '2026-12-13T00:00:00Z', { marketing: { apac: 84_000 } });

    expect(lines({ ...TODAY, cards: [STAND_IN, same] }, 'AU', 'marketing')).toEqual([]);
  });

  it('adds no line for a card that changes only cells the version lists', () => {
    const listed = card('Listed', '2026-12-13T00:00:00Z', { utility: { de: 200_000 } });
    const world: World = { ...TODAY, cards: [STAND_IN, listed] };

    expect(lines(world, 'DE', 'utility')).toEqual([]);
    expect(whatsAppRiseDay(world)).toBeNull();
  });
});

describe('Message rates: the Credits card’s line', () => {
  it('names the day a loaded card raises a WhatsApp rate a send would be charged', () => {
    expect(whatsAppRiseDay(worldOf('a-wa-rise'))).toBe(RISE_CARD.applies);
    expect(formatLongDate(RISE_CARD.applies, 'en-GB', ORG_ZONE)).toBe('13 December 2026');
    expect(RATES_WORDS.en.whatsAppRise('13 December 2026')).toBe(
      'WhatsApp rates for some countries change on 13 December 2026.',
    );
  });

  it('gives no line for a card that only lowers rates, nor with no coming card', () => {
    expect(whatsAppRiseDay(worldOf('a-wa-fall'))).toBeNull();
    expect(whatsAppRiseDay(TODAY)).toBeNull();
  });

  it('names the earliest of two raising cards', () => {
    const later = card('Later', '2027-02-01T00:00:00Z', { utility: { apac: 30_000 } });
    const sooner = card('Sooner', '2026-12-20T00:00:00Z', { marketing: { apac: 96_800 } });

    expect(whatsAppRiseDay({ ...TODAY, cards: [STAND_IN, later, sooner] })).toBe(sooner.applies);
  });

  it('names the rise’s day with two coming cards, one up and one down', () => {
    expect(whatsAppRiseDay(worldOf('a-wa-two'))).toBe(RISE_CARD.applies);
  });

  it('leaves a pending unit-cost version’s rise to sc-3934’s note', () => {
    const pending = {
      ...IN_FORCE,
      name: 'next',
      from: '2026-12-26T00:00:00Z',
      utility: { ...IN_FORCE.utility, GB: 9 },
    };

    expect(whatsAppRiseDay({ ...TODAY, versions: [IN_FORCE, pending] })).toBeNull();
  });

  it('gives no line when a pending version drops a listed cell to a card already in force', () => {
    const pricier = card('In force', STAND_IN.applies, { utility: { de: 90_000 } });
    const dropsDe = {
      ...IN_FORCE,
      name: 'next',
      from: '2026-12-26T00:00:00Z',
      utility: Object.fromEntries(
        Object.entries(IN_FORCE.utility).filter(([country]) => country !== 'DE'),
      ),
    };
    const world: World = { ...TODAY, versions: [IN_FORCE, dropsDe], cards: [pricier] };

    expect(lines(world, 'DE', 'utility')).toEqual([['2026-12-26', 15]]);
    expect(whatsAppRiseDay(world)).toBeNull();
  });

  it('gives a first card a line in the view and none on the Credits card (#153696)', () => {
    const first: World = { ...TODAY, cards: [RISE_CARD] };

    expect(figures(first, 'AU')).toEqual([
      ['sms', null],
      ['utility', null],
      ['marketing', null],
    ]);
    expect(lines(first, 'AU', 'utility')).toEqual([['2026-12-13', 2]]);
    expect(lines(first, 'AU', 'marketing')).toEqual([['2026-12-13', 16]]);
    expect(whatsAppRiseDay(first)).toBeNull();
  });
});

describe('Message rates: the picker and the words', () => {
  it('lists every ISO 3166-1 country named and sorted in the reader’s language', () => {
    const en = countryOptions('en', '');
    const fr = countryOptions('fr', '');

    expect(en.length).toBe(fr.length);
    expect(en.length).toBeGreaterThan(240);
    expect(fr.find((one) => one.code === 'DE')?.name).toBe('Allemagne');
    expect(countryOptions('en', 'aus').map((one) => one.code)).toEqual(['AU', 'AT']);
  });

  it('words each rate as sc-3934’s rise note names them', () => {
    const w = RATES_WORDS.en;

    expect([
      w.rate.sms('Australia'),
      w.rate.utility('Australia'),
      w.rate.marketing('Australia'),
    ]).toEqual([
      'SMS, Australia, per part',
      'WhatsApp, Australia, per message',
      'WhatsApp, Australia, per marketing message',
    ]);
    expect([
      w.credits(1, 'en'),
      w.credits(14, 'en'),
      w.from('13 December 2026', '16 credits'),
    ]).toEqual(['1 credit', '14 credits', 'From 13 December 2026: 16 credits']);
    expect(RATES_WORDS.fr.credits(1, 'fr')).toBe('1 crédit');
  });

  it('opens on the organisation’s country, and each state on its own', () => {
    expect(ratesStartOf('rates')?.country).toBe('GB');
    expect(ratesStartOf('rates-ng')?.country).toBe('NG');
    expect(ratesStartOf('rates-search')?.typed).toBe('aus');
    expect(ratesStartOf('a-wa-rise')).toBeNull();
  });

  it('links every state from the demo’s list', () => {
    const linked = RATES_PAGES.flatMap((page) => page.states.map((one) => one.to));

    const states = linked.map((to) => new URL(to, 'https://demo').searchParams.get('state'));

    for (const state of RATES_STATES) expect(states).toContain(state);
  });

  it('links the two price lists the Terms’ clause 6.4(c) names', () => {
    expect(PROVIDER_PAGES).toEqual({
      twilio: 'https://www.twilio.com/en-us/sms/pricing/us',
      meta: 'https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing',
    });
  });
});
