import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { LIMIT_ORDER, SHOWN_FEATURES } from './comparePlans.ts';
import { NO_RATE_PAIRS, steadyPath } from './pricing.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

afterEach(() => __setConfig(tested));

async function open(path: string, title = 'Pricing') {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  await screen.findByRole('heading', { level: 1, name: title });
}

function plan(name: string) {
  return within(screen.getByRole('region', { name }));
}

/** Leaves out the form of the prices held only for its height, which nobody sees (sc-219436). */
const SEEN = { ignore: '.pr-form-room *' };

/** The paragraphs of a plan, as read: an amount and its words sit in separate spans. */
function lines(name: string): string[] {
  return [...screen.getByRole('region', { name }).querySelectorAll('p')]
    .filter((one) => one.closest('.pr-form-room') == null)
    .map((one) => one.textContent ?? '');
}

/** A row's value as read: the other word, held only for its width, is hidden. */
function valueOf(name: HTMLElement): string {
  const value = name.nextElementSibling?.cloneNode(true) as HTMLElement;
  for (const room of value.querySelectorAll('[aria-hidden="true"]')) room.remove();
  return value.textContent ?? '';
}

const SUBJECT = 'mailto:support@soirely.com?subject=';

describe('Pricing (sc-131639)', () => {
  it('opens on the United Kingdom for en-GB: £ with VAT, and the introductory offer leading Enterprise (sc-197107)', async () => {
    await open('/demo/pricing?state=gb');

    expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'Country' }).value).toBe(
      'United Kingdom',
    );
    const names = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);
    expect(names).toEqual(['Free', 'Solo', 'Agency', 'Enterprise']);

    expect(lines('Free').slice(0, 1)).toEqual(['£0 a month']);
    expect(plan('Free').getByRole('link', { name: 'Get started' })).toBeDefined();
    expect(lines('Solo')).toEqual(['£46.80 a month', 'or £468 a year', 'Prices include VAT.']);
    expect(lines('Agency')).toEqual(['£118.80 a month', 'or £1,188 a year', 'Prices include VAT.']);
    for (const name of ['Solo', 'Agency']) {
      expect(plan(name).getByRole('link', { name: 'Get started' }).getAttribute('href')).toBe(
        '/demo/create-account',
      );
      expect(plan(name).queryByText(/Introductory offer/u)).toBeNull();
    }
    expect(lines('Enterprise')).toEqual([
      'Introductory offer: 40% off',
      '£143.28 a month',
      'or £1,432.80 a year',
      'For an organisation’s first Enterprise contract, of up to 12 months, that starts on or before 15 April 2027.',
      'After 15 April 2027, new contracts are £238.80 a month or £2,388 a year.',
      'Sold by contract',
      'Prices include VAT.',
      'support@soirely.com',
    ]);
    expect(plan('Enterprise').getByText('£143.28').className).toBe('pr-amount');
    expect(plan('Enterprise').getByText('£238.80').className).toBe('pr-whole');
    expect(document.querySelector('.pr-plan-enterprise s, .pr-plan-enterprise del')).toBeNull();
    expect(plan('Enterprise').getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      `${SUBJECT}Soirely%20Enterprise%2C%20introductory%20offer%2C%20United%20Kingdom`,
    );
  });

  it('shows the United States before sales tax, with no tax line, and the introductory offer (sc-158800)', async () => {
    await open('/demo/pricing?state=us');

    expect(lines('Enterprise').slice(0, 6)).toEqual([
      'Introductory offer: 40% off',
      '$149.40 plus sales tax a month',
      'or $1,494 plus sales tax a year',
      'For an organisation’s first Enterprise contract, of up to 12 months, that starts on or before 15 April 2027.',
      'After 15 April 2027, new contracts are $249 plus sales tax a month or $2,490 plus sales tax a year.',
      'Sold by contract',
    ]);
    expect(plan('Enterprise').getByText('$149.40').className).toBe('pr-amount');
  });

  it('shows no Enterprise amount, no percentage and no tax line in GB with no total with VAT (sc-197107)', async () => {
    await open('/demo/pricing?state=no-rate');

    expect(lines('Enterprise')).toEqual([
      'Introductory offer',
      'For an organisation’s first Enterprise contract, of up to 12 months, that starts on or before 15 April 2027.',
      'Sold by contract',
      'support@soirely.com',
    ]);
    expect(lines('Solo').slice(0, 2)).toEqual(['£39 plus VAT a month', 'or £390 plus VAT a year']);
    expect(screen.queryByText(/Prices include/)).toBeNull();
    expect(plan('Enterprise').getByRole('link', { name: 'Talk to us' })).toBeDefined();
  });

  it('keeps the month’s amounts and wording when only the annual total with VAT is missing (sc-197107)', async () => {
    await open('/demo/pricing?state=no-rate-year');

    expect(lines('Enterprise')).toEqual([
      'Introductory offer',
      '£143.28 a month',
      'For an organisation’s first Enterprise contract, of up to 12 months, that starts on or before 15 April 2027.',
      'After 15 April 2027, new contracts are £238.80 a month.',
      'Sold by contract',
      'Prices include VAT.',
      'support@soirely.com',
    ]);
  });

  it('keeps the year’s amounts, with no “or”, when only the monthly total with VAT is missing (sc-197107)', async () => {
    await open('/demo/pricing?state=no-rate-month');

    expect(lines('Enterprise')).toEqual([
      'Introductory offer',
      '£1,432.80 a year',
      'For an organisation’s first Enterprise contract, of up to 12 months, that starts on or before 15 April 2027.',
      'After 15 April 2027, new contracts are £2,388 a year.',
      'Sold by contract',
      'Prices include VAT.',
      'support@soirely.com',
    ]);
  });

  it('shows the standard card with no Enterprise amount after the offer in GB with no total with VAT', async () => {
    await open('/demo/pricing?state=no-rate-after');

    expect(lines('Enterprise')).toEqual(['Sold by contract', 'support@soirely.com']);
  });

  it('shows the offer with no percentage, no amounts and no tax line where the list price is not published', async () => {
    await open('/demo/pricing?state=unpublished');

    expect(lines('Enterprise')).toEqual([
      'Introductory offer',
      'For an organisation’s first Enterprise contract, of up to 12 months, that starts on or before 15 April 2027.',
      'Sold by contract',
      'support@soirely.com',
    ]);
    expect(plan('Enterprise').getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      `${SUBJECT}Soirely%20Enterprise%2C%20introductory%20offer%2C%20United%20Kingdom`,
    );
  });

  it('shows France with no amount on any plan while euro prices are held, and keeps each plan’s button and rows (sc-202137)', async () => {
    await open('/demo/pricing?state=eur-held&browser=en-FR&signUp=closed');

    for (const name of ['Free', 'Solo', 'Agency']) {
      expect(lines(name)).toEqual([]);
      expect(plan(name).getByRole('link', { name: 'Get started' }).getAttribute('href')).toBe(
        '/demo/sign-up-closed',
      );
      expect(plan(name).getByText('Live events')).toBeDefined();
    }
    expect(lines('Enterprise')).toEqual(['Sold by contract', 'support@soirely.com']);
    expect(plan('Enterprise').getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      `${SUBJECT}Soirely%20Enterprise%2C%20France`,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/are not sold in/)).toBeNull();
  });

  it('shows prices again when a country not billed in euros is chosen while they are held (sc-202137)', async () => {
    await open('/demo/pricing?state=eur-held&browser=en-FR');

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'united k' } });
    fireEvent.click(within(screen.getByRole('listbox')).getAllByRole('option')[0]!);

    expect(lines('Solo')[0]).toMatch(/^£/);
    expect(lines('Enterprise')[0]).toBe('£238.80 a month');
  });

  it('shows the rows Compare plans names, Unlimited where there is no limit', async () => {
    await open('/demo/pricing?state=gb');

    const free = plan('Free');
    expect(free.getByText('Live events').nextSibling?.textContent).toBe('2');
    expect(free.getByText('People per event').nextSibling?.textContent).toBe('100');
    expect(free.getByText('Storage').nextSibling?.textContent).toBe('2 GB');
    expect(valueOf(free.getByText('Audit log'))).toBe('Not included');
    const enterprise = plan('Enterprise');
    expect(enterprise.getByText('Live events').nextSibling?.textContent).toBe('Unlimited');
    expect(enterprise.getByText('Team seats').nextSibling?.textContent).toBe('Unlimited');
    expect(enterprise.getByText('Credits each month').nextSibling?.textContent).toBe('3,000');
    expect(valueOf(enterprise.getByText('Audit log'))).toBe('Included');
    expect(valueOf(free.getByText('Enquiries'))).toBe('Not included');
    expect(valueOf(enterprise.getByText('Enquiries'))).toBe('Included');
  });

  it.each([
    ['gb', 'Pricing', 'People per event', '10,000'],
    ['after-offer', 'Pricing', 'People per event', '10,000'],
    ['fr', 'Tarifs', 'Personnes par événement', '10\u202f000'],
  ])(
    'shows the most an event holds on every paid plan on %s (sc-202137)',
    async (state, title, row, most) => {
      await open(`/demo/pricing?state=${state}`, title);

      for (const name of ['Solo', 'Agency', 'Enterprise']) {
        expect(plan(name).getByText(row).nextSibling?.textContent).toBe(most);
      }
    },
  );

  it.each(['gb', 'loading'])('draws no Branding or API row on %s (sc-215001)', async (state) => {
    await open(`/demo/pricing?state=${state}`);

    for (const one of document.querySelectorAll('.pr-plan')) {
      const rows = [...one.querySelectorAll('.pr-row dt')].map((dt) => dt.textContent);
      expect(rows.slice(-4)).toEqual(['Margin', 'Enquiries', 'Email domains', 'Audit log']);
      expect(rows).not.toContain('Branding');
      expect(rows).not.toContain('API');
    }
  });

  it('holds each feature value at the wider of its two words, loading and loaded (dev4 #140913)', async () => {
    for (const path of ['/demo/pricing?state=fr', '/demo/pricing?state=loading&browser=fr-FR']) {
      await open(path, 'Tarifs');
      const cells = [...document.querySelectorAll('.pr-feature')].map((cell) =>
        [...cell.querySelectorAll('.pr-mark')].map((mark) => mark.textContent),
      );
      expect(cells).toHaveLength(4 * SHOWN_FEATURES.length);
      for (const words of cells) {
        expect(words).toEqual(expect.arrayContaining(['Inclus', 'Non inclus']));
      }
      cleanup();
    }
  });

  it('holds each limit at the width of Unlimited, loading and loaded (sc-219436)', async () => {
    for (const state of ['br-loading', 'br-no-rate']) {
      await open(`/demo/pricing?state=${state}&browser=fr-BR`, 'Tarifs');
      const rooms = [...document.querySelectorAll<HTMLElement>('.pr-limit dd')].map(
        (one) => one.dataset.room,
      );
      expect(rooms).toEqual(Array(4 * LIMIT_ORDER.length).fill('Illimité'));
      cleanup();
    }
  });

  it('opens on the United States for es-419, in Spanish, with no tax line and the offer', async () => {
    await open('/demo/pricing?state=es-419', 'Precios');

    expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'País' }).value).toBe(
      'Estados Unidos',
    );
    expect(screen.queryByText(/incluyen/)).toBeNull();
    expect(screen.getByText(/Oferta de lanzamiento/)).toBeDefined();
    expect(
      lines('Enterprise')
        .slice(1, 3)
        .map((one) => one.replace(/\s/g, ' ')),
    ).toEqual([
      '149,40 US$ más impuesto sobre las ventas al mes',
      'o 1494 US$ más impuesto sobre las ventas al año',
    ]);
    expect(
      plan('Enterprise').getByRole('link', { name: 'Hablar con nosotros' }).getAttribute('href'),
    ).toBe(`${SUBJECT}Soirely%20Enterprise%2C%20oferta%20de%20lanzamiento%2C%20Estados%20Unidos`);
  });

  it('says a country is not sold to in place of both plans’ prices and buttons, and keeps the rows', async () => {
    await open('/demo/pricing?state=not-sold');

    for (const name of ['Free', 'Enterprise']) {
      expect(plan(name).getByText('Soirely’s plans are not sold in Russia.')).toBeDefined();
      expect(plan(name).queryByRole('link')).toBeNull();
      expect(plan(name).getByText('Live events')).toBeDefined();
    }
  });

  it('resolves an en-IQ browser to Iraq, on Paddle’s list, and shows it neither prices nor the offer', async () => {
    await open('/demo/pricing?state=not-sold-iq');

    expect(screen.queryByText(/Introductory offer/)).toBeNull();
    for (const name of ['Free', 'Enterprise']) {
      expect(plan(name).getByText('Soirely’s plans are not sold in Iraq.')).toBeDefined();
      expect(plan(name).queryByRole('link')).toBeNull();
    }
  });

  it('shows the offer through its last day in UTC', async () => {
    await open('/demo/pricing?state=last-day');

    expect(lines('Enterprise')[0]).toBe('Introductory offer: 40% off');
  });

  it('shows the standard card and subject until the release date is recorded', async () => {
    await open('/demo/pricing?state=unreleased');

    expect(screen.queryByText(/Introductory offer/)).toBeNull();
    expect(plan('Enterprise').getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      `${SUBJECT}Soirely%20Enterprise%2C%20United%20Kingdom`,
    );
  });

  it('drops the offer at 00:00 UTC on 16 Apr 2027, with nothing in its place', async () => {
    await open('/demo/pricing?state=after-offer');

    expect(lines('Enterprise')).toEqual([
      '£238.80 a month',
      'or £2,388 a year',
      'Sold by contract',
      'Prices include VAT.',
      'support@soirely.com',
    ]);

    expect(screen.queryByText(/Introductory offer/)).toBeNull();
    expect(plan('Enterprise').getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      `${SUBJECT}Soirely%20Enterprise%2C%20United%20Kingdom`,
    );
  });

  it('changes every price when another country is chosen, with no reload', async () => {
    await open('/demo/pricing?state=gb');

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'nige' } });
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options.map((one) => one.textContent)).toEqual(['Niger', 'Nigeria']);
    fireEvent.click(options[1]!);

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(lines('Enterprise').slice(0, 3)).toEqual([
      'Introductory offer: 40% off',
      '$160.61 a month',
      'or $1,606.05 a year',
    ]);
    expect(lines('Enterprise')[4]).toBe(
      'After 15 April 2027, new contracts are $267.68 a month or $2,676.75 a year.',
    );

    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'France' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(plan('Enterprise').getByText('€274.80')).toBeDefined();
    expect(screen.getByText(/Introductory offer/, SEEN)).toBeDefined();

    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'Cuba' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(plan('Enterprise').getByText('Soirely’s plans are not sold in Cuba.')).toBeDefined();
    expect(screen.queryByText(/Introductory offer/)).toBeNull();
  });

  it('chooses a country by keyboard, and Escape puts the chosen one back', async () => {
    await open('/demo/pricing?state=gb');

    const field = screen.getByRole<HTMLInputElement>('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'nige' } });
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    const nigeria = screen.getByRole('option', { name: 'Nigeria' });
    expect(field.getAttribute('aria-activedescendant')).toBe(nigeria.id);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(field.value).toBe('Nigeria');
    expect(screen.queryByRole('listbox')).toBeNull();

    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'fra' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field.value).toBe('Nigeria');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('returns to the first country after typing with the first row already active', async () => {
    await open('/demo/pricing?state=picker');

    const field = screen.getByRole<HTMLInputElement>('combobox', { name: 'Country' });
    fireEvent.change(field, { target: { value: 'a' } });
    const list = screen.getByRole('listbox');
    expect(screen.getByRole('option', { selected: true })).toBe(screen.getAllByRole('option')[0]);

    list.scrollTop = 200;
    fireEvent.change(field, { target: { value: 'an' } });
    const first = screen.getByRole('option', { selected: true });
    expect(first).toBe(screen.getAllByRole('option')[0]);
    expect(list.scrollTop).toBe(0);

    fireEvent.keyDown(field, { key: 'Enter' });
    expect(field.value).toBe(first.textContent);
  });

  it('says no country matches what was typed, and points at no option', async () => {
    await open('/demo/pricing?state=gb');

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'qqq' } });

    const list = within(screen.getByRole('listbox'));
    expect(list.queryAllByRole('option')).toEqual([]);
    expect(list.getByText('No country matches “qqq”.')).toBeDefined();
    expect(field.getAttribute('aria-activedescendant')).toBeNull();
  });

  it('writes French amounts in the French pattern, with the tax line in French', async () => {
    await open('/demo/pricing?state=fr', 'Tarifs');

    expect(plan('Enterprise').getByText(/^274,80\s€$/)).toBeDefined();
    expect(plan('Enterprise').getByText('Les prix incluent la TVA.', SEEN)).toBeDefined();
  });

  it('holds the plans’ shape while loading, with the Country picker usable', async () => {
    await open('/demo/pricing?state=loading');

    expect(screen.getByRole('status').textContent).toBe('Loading the plans…');
    expect(screen.queryByText('£238.80')).toBeNull();
    fireEvent.click(screen.getByRole('combobox', { name: 'Country' }));
    expect(screen.getByRole('listbox')).toBeDefined();
  });

  it('draws each loading plan with the lines the chosen country will show', async () => {
    await open('/demo/pricing?state=loading');

    const [free, solo, agency, enterprise] = document.querySelectorAll('.pr-plan-loading');
    expect(free?.querySelector('.pr-year')).toBeNull();
    expect(solo?.querySelector('.pr-year')).not.toBeNull();
    expect(solo?.querySelector('.pr-offer')).toBeNull();
    expect(enterprise?.querySelector('.pr-tax')).not.toBeNull();
    expect(enterprise?.querySelector('.pr-offer')).not.toBeNull();
    const terms = (plan: Element | undefined) =>
      [...(plan?.querySelectorAll('.pr-row dt') ?? [])].map((dt) => dt.textContent);
    const loading = [terms(free), terms(solo), terms(agency), terms(enterprise)];

    cleanup();
    await open('/demo/pricing?state=gb');

    const loaded = [...document.querySelectorAll('.pr-plan')].map(terms);
    for (const [i, rows] of loading.entries()) {
      expect(rows).toHaveLength(LIMIT_ORDER.length + SHOWN_FEATURES.length);
      expect(rows).toEqual(loaded[i]);
    }

    cleanup();
    await open('/demo/pricing?state=loading&browser=en-US');

    const us = document.querySelectorAll('.pr-plan-loading')[3];
    expect(us?.querySelector('.pr-tax')).toBeNull();
    expect(us?.querySelector('.pr-offer')).not.toBeNull();
  });

  it('sets a month line’s words under its amount, loading and loaded, before tax and with it (qa2 #142607, sc-218500)', async () => {
    for (const [path, title, expected] of [
      ['?state=es-419', 'Precios', ' más impuesto sobre las ventas al mes'],
      ['?state=loading&browser=es-419', 'Precios', ' más impuesto sobre las ventas al mes'],
      ['?state=gb', 'Pricing', ' a month'],
      ['?state=loading', 'Pricing', ' a month'],
    ] as const) {
      await open(`/demo/pricing${path}`, title);
      const words = [...document.querySelectorAll('.pr-month .pr-month-words')].map((one) =>
        one.textContent?.replace(/\s/g, ' '),
      );
      expect(words).toHaveLength(4);
      expect(words.slice(1)).toEqual(Array(3).fill(expected));
      cleanup();
    }
  });

  it.each([
    ['en', 'Pricing'],
    ['es', 'Precios'],
    ['fr', 'Tarifs'],
    ['pt', 'Preços'],
  ] as const)(
    'gives each price after the offer a line of its own, loading and loaded, in %s (sc-218500)',
    async (lang, title) => {
      const figures = /(?:GBP?|[\d.,\s£])+/gu;
      const read = () =>
        [...document.querySelectorAll('.pr-offer-after')].map((one) => ({
          lead: one.textContent?.split(one.querySelector('.pr-after-price')?.textContent ?? '')[0],
          prices: [...one.querySelectorAll('.pr-after-price')].map((price) =>
            price.textContent?.replace(figures, ''),
          ),
        }));

      await open(steadyPath('loading', lang), title);
      const loading = read();
      cleanup();
      await open(steadyPath('gb', lang), title);

      expect(loading).toHaveLength(1);
      expect(loading[0]?.prices).toHaveLength(2);
      expect(read()).toEqual(loading);
    },
  );

  it.each([
    ['en', 'Pricing', ' plus sales tax a year'],
    ['es', 'Precios', ' más impuesto sobre las ventas al año'],
  ] as const)(
    'sets a before-tax year line’s words, and those after the offer, under the amount, loading and loaded, in %s (sc-218500)',
    async (lang, title, words) => {
      const read = (selector: string) =>
        [...document.querySelectorAll(`${selector} .pr-words-under`)].map((one) =>
          one.textContent?.replace(/\s/g, ' '),
        );

      for (const state of ['loading', 'us']) {
        await open(`/demo/pricing?state=${state}&browser=${lang}-US`, title);
        expect(read('.pr-year')).toEqual(Array(3).fill(words));
        expect(read('.pr-after-price')).toHaveLength(2);
        expect(document.querySelector('.pr-ghost .pr-words-under')).toBeNull();
        cleanup();
      }

      await open(steadyPath('gb', lang), title);
      expect(document.querySelector('.pr-words-under')).toBeNull();
    },
  );

  it('loads the standard Enterprise card once the offer has ended (sc-218500)', async () => {
    await open('/demo/pricing?state=loading-after');

    expect(document.querySelectorAll('.pr-plan-loading')).toHaveLength(4);
    expect(document.querySelector('.pr-offer')).toBeNull();
  });

  it.each([
    ['en', 'Pricing', 'plus sales tax', 'Prices include'],
    ['es', 'Precios', 'más impuesto sobre las ventas', 'Los precios incluyen'],
    ['fr', 'Tarifs', '+ taxe de vente', 'Les prix incluent'],
    ['pt', 'Preços', 'mais imposto sobre vendas', 'Os preços incluem'],
  ] as const)(
    'keeps room for both forms of a price, loading and loaded, where the provider gives no rate, in %s (sc-219436)',
    async (lang, title, plus, included) => {
      const rooms = () =>
        [...document.querySelectorAll('.pr-plan')].map((card) =>
          [...card.querySelectorAll('.pr-form-room')].map((one) => one.textContent),
        );
      const seen = () =>
        [...document.querySelectorAll('.pr-form:not(.pr-form-room)')].map((one) => one.textContent);

      for (const { loading, loaded } of NO_RATE_PAIRS) {
        await open(steadyPath(loading, lang, 'BR'), title);
        const held = rooms();
        expect(held.map((one) => one.length)).toEqual([0, 2, 2, 2]);
        for (const [withTax, before] of held.slice(1)) {
          expect(withTax).toContain(included);
          expect(withTax).not.toContain(plus);
          expect(before).toContain(plus);
          expect(before).not.toContain(included);
        }
        for (const text of seen()) {
          expect(text).not.toContain(plus);
          expect(text).not.toContain(included);
        }
        for (const room of document.querySelectorAll('.pr-form-room')) {
          expect(room.closest('[aria-hidden="true"]')).not.toBeNull();
        }
        cleanup();

        await open(steadyPath(loaded, lang, 'BR'), title);
        expect(rooms()).toEqual(held);
        expect(seen()).toHaveLength(3);
        for (const text of seen()) {
          expect(text).toContain(plus);
          expect(text).not.toContain(included);
        }
        cleanup();
      }
    },
  );

  it('shows Brazil with tax and the tax line when the provider gives a rate, in the same room (sc-219436)', async () => {
    await open('/demo/pricing?state=br-rate-after&browser=en-BR');

    expect(lines('Enterprise')).toEqual([
      '$273.90 a month',
      'or $2,739 a year',
      'Sold by contract',
      'Prices include sales tax.',
      'support@soirely.com',
    ]);
    expect(document.querySelectorAll('.pr-form-room')).toHaveLength(6);
  });

  it.each(['gb', 'loading', 'us', 'not-sold'])(
    'holds no second form where the page knows it before the prices load: %s (sc-219436)',
    async (state) => {
      await open(`/demo/pricing?state=${state}`);

      expect(document.querySelector('.pr-form-room')).toBeNull();
    },
  );

  it('says the plans did not load, and shows no price of its own', async () => {
    await open('/demo/pricing?state=failed');

    expect(screen.getByRole('alert').textContent).toBe(
      'The plans did not load. Reload the page to try again.',
    );
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('keeps Enterprise’s offer terms and Talk to us under the alert when only the prices failed (sc-197107, lead #197752)', async () => {
    await open('/demo/pricing?state=failed-offer');

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('The plans did not load. Reload the page to try again.');
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual([
      'Enterprise',
    ]);
    const card = screen.getByRole('region', { name: 'Enterprise' });
    expect(alert.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lines('Enterprise')).toEqual([
      'Introductory offer',
      'For an organisation’s first Enterprise contract, of up to 12 months, that starts on or before 15 April 2027.',
      'support@soirely.com',
    ]);
    expect(card.textContent).not.toMatch(/%|£|Sold by contract/u);
    expect(plan('Enterprise').getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      `${SUBJECT}Soirely%20Enterprise%2C%20introductory%20offer%2C%20United%20Kingdom`,
    );
  });

  it('leaves the alert alone when the prices failed and an unsold country is chosen (sc-197107, lead #7941)', async () => {
    await open('/demo/pricing?state=failed-offer');

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'Iraq' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(screen.getByRole('alert').textContent).toBe(
      'The plans did not load. Reload the page to try again.',
    );
    expect(screen.queryByRole('region', { name: 'Enterprise' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Talk to us' })).toBeNull();
  });

  it('shows no earlier country’s offer while the chosen country’s offer is pending (sc-197107, lead #7941)', async () => {
    await open('/demo/pricing?state=failed-offer-pending');

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'France' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(screen.getByRole('alert').textContent).toBe(
      'The plans did not load. Reload the page to try again.',
    );
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(screen.queryByText(/Introductory offer/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Talk to us' })).toBeNull();
  });
});

describe('The Pricing header (sc-197107, qa4 #198258)', () => {
  it('keeps Sign in at the 44 px button height, as the product does', async () => {
    await open('/demo/pricing?state=gb');

    const signIn = within(screen.getByRole('banner')).getByRole('link', { name: 'Sign in' });
    expect(signIn.className).toBe('button');
  });
});

describe('The Pricing footer (sc-201508)', () => {
  it('puts Refund policy after Terms and Privacy', async () => {
    await open('/demo/pricing?state=gb');

    const links = within(screen.getByRole('contentinfo')).getAllByRole('link');
    expect(links.map((one) => [one.textContent, one.getAttribute('href')])).toEqual([
      ['Terms', '/demo/terms'],
      ['Privacy', '/demo/privacy'],
      ['Refund policy', '/demo/refund-policy'],
    ]);
  });
});

describe('The front page’s header with Pricing (sc-131639)', () => {
  it('puts Pricing beside Sign in, and changes nothing else', async () => {
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/demo/front-pricing'] })}
      />,
    );
    const header = within(await screen.findByRole('banner'));

    const pricing = header.getByRole('link', { name: 'Pricing' });
    const signIn = header.getByRole('link', { name: 'Sign in' });
    expect(pricing.getAttribute('href')).toBe('/demo/pricing');
    expect(pricing.nextElementSibling).toBe(signIn);
    expect(header.getByRole('combobox', { name: 'Language' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Get started' }).getAttribute('href')).toBe(
      '/demo/create-account',
    );
  });
});
