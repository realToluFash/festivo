import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';

import { BUYER_FEATURES, PLAN_FEATURE_ORDER } from '../../planFeatures.ts';
import { cssRule, mediaBlock, stylesheet } from '../../test-styles.ts';
import { routes } from '../index.tsx';
import { startCountry, taxInDoubt } from './pricing.ts';

const LIMITS = {
  liveEvents: 1,
  peoplePerEvent: 50,
  teamSeats: 1,
  email: 100,
  assistantDrafts: 20,
  storageBytes: 1_000_000_000,
  credits: 0,
};

function pricing(country: string, over: Record<string, unknown> = {}) {
  const gb = country === 'GB';

  return {
    country,
    sold: true,
    currency: gb ? 'GBP' : 'USD',
    tax: gb ? { name: 'vat', shown: 'included' } : { name: 'sales_tax', shown: 'plus' },
    features: ['seating', 'budget'],
    offer: { discountBasisPoints: 4000, months: 12, lastStart: '2027-05-16' },
    plans: [
      {
        plan: 'free',
        sales: 'self_serve',
        price: { month: 0, year: 0 },
        foundingPrice: null,
        limits: LIMITS,
        features: ['seating'],
      },
      {
        plan: 'enterprise',
        sales: 'contract',
        price: gb ? { month: 23880, year: 238800 } : { month: 24900, year: 249000 },
        foundingPrice: gb ? { month: 14328, year: 143280 } : { month: 14940, year: 149400 },
        limits: { ...LIMITS, liveEvents: null },
        features: ['seating', 'budget'],
      },
    ],
    ...over,
  };
}

function fourPlanPricing(country: string, over: Record<string, unknown> = {}) {
  const response = pricing(country);
  const [free, enterprise] = response.plans;
  const gb = country === 'GB';

  return {
    ...response,
    plans: [
      free,
      {
        ...free,
        plan: 'solo',
        price: gb ? { month: 4680, year: 46800 } : { month: 4900, year: 49000 },
      },
      {
        ...free,
        plan: 'agency',
        price: gb ? { month: 11880, year: 118800 } : { month: 12900, year: 129000 },
      },
      enterprise,
    ],
    ...over,
  };
}

function answering(answer: (country: string) => unknown) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const country = new URL(String(input), 'http://api.test').searchParams.get('country') ?? '';

    return new Response(JSON.stringify(answer(country)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

const OFFER = pricing('').offer;

function loadingPrices(offer: typeof OFFER | null = OFFER) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = new URL(String(input), 'http://api.test');
    if (url.pathname === '/api/pricing/offer') {
      return Promise.resolve(new Response(JSON.stringify({ offer })));
    }

    return new Promise(() => {});
  });
}

function open(languages: readonly string[]) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(languages[0] ?? 'en');

  return render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/pricing'] })} />,
  );
}

function plan(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

function valueOf(name: HTMLElement): string {
  const value = name.nextElementSibling?.cloneNode(true) as HTMLElement;
  for (const room of value.querySelectorAll('[aria-hidden="true"]')) room.remove();
  return value.textContent ?? '';
}

function featureCells(): string[][] {
  return [...document.querySelectorAll('.pr-feature')].map((cell) =>
    [...cell.querySelectorAll('.pr-mark')].map((mark) => mark.textContent ?? ''),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 0, 31) });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Where the Country picker starts (sc-131639)', () => {
  it('is the region of the browser’s first language, else the United States', () => {
    expect(startCountry(['en-GB', 'fr-FR'])).toBe('GB');
    expect(startCountry(['en-NG'])).toBe('NG');
    expect(startCountry(['en'])).toBe('US');
    expect(startCountry(['es-419'])).toBe('US');
    expect(startCountry([])).toBe('US');
  });
});

describe('The tax a price may come with or before (sc-219436)', () => {
  it('is countries.yaml’s name for it wherever prices are sold with tax, except the United Kingdom', () => {
    const table = readFileSync(
      join(import.meta.dirname, '../../../../../services/api/config/billing/countries.yaml'),
      'utf8',
    );
    const rows = Array.from(
      table.matchAll(/^\s*([A-Z]{2}): \{.*tax_name: (\w+), with_tax: (\w+),.*sold: (\w+) \}/gmu),
      ([, country = '', name = '', withTax, sold]) =>
        [country, withTax === 'true' && sold === 'true' && country !== 'GB' ? name : null] as const,
    );

    expect(rows.length).toBeGreaterThan(50);
    expect(rows.map(([country]) => [country, taxInDoubt(country)])).toEqual(rows);
    expect(table).toMatch(/^default: .*tax_name: sales_tax, with_tax: true,.*sold: true/mu);
    expect(taxInDoubt('BR')).toBe('sales_tax');
  });
});

describe('Pricing (sc-131639)', () => {
  it('offers Solo and Agency at both intervals and keeps the founding offer on Enterprise', async () => {
    answering((country) => fourPlanPricing(country));
    open(['en-US']);

    await screen.findByRole('region', { name: 'Enterprise' });
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Free', 'Solo', 'Agency', 'Enterprise']);
    expect(plan('Solo').textContent).toContain('$49 plus sales tax a month');
    expect(plan('Solo').textContent).toContain('or $490 plus sales tax a year');
    expect(plan('Agency').textContent).toContain('$129 plus sales tax a month');
    expect(plan('Agency').textContent).toContain('or $1,290 plus sales tax a year');
    for (const name of ['Solo', 'Agency']) {
      expect(
        within(plan(name)).getByRole('link', { name: 'Get started' }).getAttribute('href'),
      ).toBe('/register');
      expect(within(plan(name)).queryByText(/Introductory offer/u)).toBeNull();
    }
    expect(within(plan('Enterprise')).getByText(/Introductory offer/u)).toBeDefined();
  });

  it('shows Enterprise with VAT, the tax line and the founding offer in the United Kingdom', async () => {
    const asked = answering((country) => pricing(country));
    open(['en-GB']);

    const enterprise = await screen.findByRole('region', { name: 'Enterprise' });

    expect(
      asked.mock.calls.some(([input]) => String(input).includes('/api/pricing?country=GB')),
    ).toBe(true);
    expect(enterprise.textContent).toContain('£238.80 a month');
    expect(enterprise.textContent).toContain('or £2,388 a year');
    expect(enterprise.textContent).toContain('Sold by contract');
    expect(enterprise.textContent).toContain('Prices include VAT.');
    expect(enterprise.textContent).toContain('Introductory offer: 40% off');
    expect(enterprise.textContent).toContain('£143.28 a month');
    expect(enterprise.textContent).toContain('or £1,432.80 a year');
    expect(enterprise.textContent).toContain('starts on or before 16 May 2027.');
    expect(within(enterprise).getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      'mailto:support@soirely.com?subject=Soirely%20Enterprise%2C%20introductory%20offer%2C%20United%20Kingdom',
    );
    expect(enterprise.textContent).toContain('support@soirely.com');
    expect(within(enterprise).getByText('Unlimited')).toBeDefined();

    const free = plan('Free');
    expect(free.textContent).toContain('£0 a month');
    expect(free.textContent).not.toContain('a year');
    expect(free.textContent).not.toContain('Prices include');
    expect(within(free).getByRole('link', { name: 'Get started' }).getAttribute('href')).toBe(
      '/register',
    );
    expect(valueOf(within(free).getByText('Budget'))).toBe('Not included');
    expect(valueOf(within(free).getByText('Seating'))).toBe('Included');
  });

  it.each([
    ['en', 'en-GB', 'Introductory offer', '16 May 2027', 'After'],
    ['es', 'es-ES', 'Oferta de lanzamiento', '16 de mayo de 2027', 'Después'],
    ['fr', 'fr-FR', 'Offre de lancement', '16 mai 2027', 'Après'],
    ['pt', 'pt-PT', 'Oferta de lançamento', '16 de maio de 2027', 'Depois'],
  ])(
    'renders the introductory price and terms in %s',
    async (lang, browser, heading, date, after) => {
      await i18next.changeLanguage(lang);
      try {
        answering((country) => pricing(country, { currency: 'GBP' }));
        open([browser]);

        const enterprise = await screen.findByRole('region', { name: 'Enterprise' });
        const block = enterprise.querySelector('.pr-offer');
        expect(block?.textContent).toContain(heading);
        expect(block?.textContent).toContain('40');
        expect(block?.textContent).toContain('12');
        expect(block?.textContent).toContain(date);
        expect(block?.querySelector('.pr-offer-after')?.textContent).toContain(after);
        expect(block?.querySelector('.pr-offer-after')?.querySelectorAll('.pr-whole')).toHaveLength(
          3,
        );
        expect(block?.textContent).not.toMatch(/pricing\.|\{\{/u);
      } finally {
        await act(async () => {
          await i18next.changeLanguage('en');
        });
      }
    },
  );

  it('shows the price before sales tax with no tax line, and the founding offer, in the United States (sc-158854)', async () => {
    answering((country) => pricing(country));
    open(['en']);

    const enterprise = await screen.findByRole('region', { name: 'Enterprise' });

    expect(enterprise.textContent).toContain('$249 plus sales tax a month');
    expect(enterprise.textContent).toContain('or $2,490 plus sales tax a year');
    expect(enterprise.textContent).not.toContain('Prices include');
    expect(enterprise.textContent).toContain('Introductory offer: 40% off');
    expect(enterprise.textContent).toContain('$149.40');
    expect(within(enterprise).getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      'mailto:support@soirely.com?subject=Soirely%20Enterprise%2C%20introductory%20offer%2C%20United%20States',
    );
    expect(plan('Free').textContent).toContain('$0 a month');
  });

  it('changes every price when another country is chosen', async () => {
    const asked = answering((country) => pricing(country));
    open(['en']);
    await screen.findByRole('region', { name: 'Enterprise' });

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'united k' } });
    fireEvent.click(screen.getByRole('option', { name: 'United Kingdom' }));

    expect((await screen.findByRole('region', { name: 'Enterprise' })).textContent).toContain(
      '£238.80 a month',
    );
    expect(String(asked.mock.calls.at(-1)?.[0])).toContain('country=GB');
  });

  it('keeps the prices and asks nothing when the country already shown is chosen (qa7 #160525)', async () => {
    const asked = answering((country) => pricing(country));
    open(['en-GB']);
    await screen.findByRole('region', { name: 'Enterprise' });
    const before = asked.mock.calls.length;

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'united k' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    fireEvent.click(field);
    fireEvent.click(screen.getByRole('option', { name: 'United Kingdom' }));

    expect(screen.queryByRole('status')).toBeNull();
    expect(plan('Enterprise').textContent).toContain('£238.80 a month');
    expect(asked.mock.calls.length).toBe(before);
  });

  it('keeps loading until the prices come when the country already shown is chosen first (qa7 #160525)', async () => {
    let answer: (response: Response) => void = () => undefined;
    const asked = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    open(['en-GB']);

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.click(screen.getByRole('option', { name: 'United Kingdom' }));
    expect(screen.getByRole('status').textContent).toBe('Loading the plans…');
    expect(asked).toHaveBeenCalledTimes(2);

    await act(async () => {
      answer(
        new Response(JSON.stringify(pricing('GB')), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    expect((await screen.findByRole('region', { name: 'Enterprise' })).textContent).toContain(
      '£238.80 a month',
    );
  });

  it('says no country matches what was typed', async () => {
    answering((country) => pricing(country));
    open(['en']);

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'Atlantis' } });

    expect(screen.getByText('No country matches “Atlantis”.')).toBeDefined();
  });

  describe('the Country picker’s keys (sc-153875)', () => {
    function picker(): HTMLInputElement {
      answering((country) => pricing(country));
      open(['en-GB']);

      return screen.getByRole<HTMLInputElement>('combobox', { name: 'Country' });
    }

    const press = (field: HTMLElement, key: string) => fireEvent.keyDown(field, { key });
    const type = (field: HTMLElement, value: string) => {
      fireEvent.click(field);
      fireEvent.change(field, { target: { value } });
    };

    function expectClosedOn(field: HTMLInputElement, name: string) {
      expect(field.value).toBe(name);
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(field.getAttribute('aria-activedescendant')).toBeNull();
    }

    it.each<[string, string, (field: HTMLElement) => void]>([
      [
        'Enter',
        'France',
        (field) => {
          type(field, 'fra');
          press(field, 'Enter');
        },
      ],
      [
        'a click',
        'France',
        (field) => {
          type(field, 'fra');
          fireEvent.click(screen.getByRole('option', { name: 'France' }));
        },
      ],
      [
        'Escape',
        'United Kingdom',
        (field) => {
          fireEvent.click(field);
          press(field, 'ArrowDown');
          press(field, 'ArrowDown');
          press(field, 'Escape');
        },
      ],
      [
        'leaving the field',
        'United Kingdom',
        (field) => {
          type(field, 'ger');
          fireEvent.blur(field);
        },
      ],
    ])('keep the country on Enter once %s has closed the list', (_, name, closeList) => {
      const field = picker();

      closeList(field);
      expectClosedOn(field, name);

      press(field, 'Enter');
      press(field, 'Enter');
      expectClosedOn(field, name);
    });

    it('open the list on Down with no country highlighted, then start at the first', () => {
      const field = picker();
      type(field, 'fra');
      press(field, 'Escape');

      press(field, 'ArrowDown');
      expect(screen.getByRole('listbox')).toBeDefined();
      expect(field.getAttribute('aria-activedescendant')).toBeNull();

      press(field, 'ArrowDown');
      const [first] = screen.getAllByRole('option');
      expect(field.getAttribute('aria-activedescendant')).toBe(first?.id);

      press(field, 'Enter');
      expectClosedOn(field, 'Afghanistan');
    });

    it('scroll the list no further than the highlighted country needs', () => {
      const scrolled: [string, unknown][] = [];
      vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (
        this: Element,
        how,
      ) {
        scrolled.push([this.id, how]);
      });

      const field = picker();
      fireEvent.click(field);
      expect(scrolled).toEqual([]);

      for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp']) {
        press(field, key);
        expect(scrolled.at(-1)).toEqual([
          field.getAttribute('aria-activedescendant'),
          { block: 'nearest' },
        ]);
      }
      expect(scrolled).toHaveLength(3);

      const list = screen.getByRole('listbox');
      const second = screen.getAllByRole('option')[1];
      if (second == null) throw new Error('fewer than two countries');
      list.scrollTop = 20;
      fireEvent.mouseMove(second, { clientX: 30, clientY: 70 });
      expect(field.getAttribute('aria-activedescendant')).toBe(second.id);
      expect(scrolled).toHaveLength(3);
      expect(list.scrollTop).toBe(20);

      type(field, 'a');
      const first = screen.getByRole('option', { selected: true });
      expect(first).toBe(screen.getAllByRole('option')[0]);
      expect(list.scrollTop).toBe(0);

      list.scrollTop = 200;
      type(field, 'an');
      expect(screen.getByRole('option', { selected: true })).toBe(screen.getAllByRole('option')[0]);
      expect(list.scrollTop).toBe(0);
      expect(scrolled).toHaveLength(5);
    });

    it('brings the highlighted endpoint back after the list is wheeled away', () => {
      const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
      const field = picker();
      type(field, 'a');

      const list = screen.getByRole('listbox');
      const options = screen.getAllByRole('option');
      const first = options[0];
      const last = options.at(-1);
      if (first == null || last == null || first === last) {
        throw new Error('fewer than two countries match a');
      }
      expect(field.getAttribute('aria-activedescendant')).toBe(first.id);

      fireEvent.wheel(list, { deltaY: 200 });
      list.scrollTop = 200;
      scroll.mockClear();
      press(field, 'ArrowUp');
      expect(field.getAttribute('aria-activedescendant')).toBe(first.id);
      expect(list.scrollTop).toBe(0);
      expect(scroll.mock.contexts).toEqual([first]);

      for (let index = 1; index < options.length; index += 1) press(field, 'ArrowDown');
      expect(field.getAttribute('aria-activedescendant')).toBe(last.id);

      fireEvent.wheel(list, { deltaY: -200 });
      list.scrollTop = 0;
      scroll.mockClear();
      press(field, 'ArrowDown');
      expect(field.getAttribute('aria-activedescendant')).toBe(last.id);
      expect(scroll.mock.contexts).toEqual([last]);
      expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
      press(field, 'Enter');
      expectClosedOn(field, last.textContent ?? '');
    });

    it('shade only the active country, which a pointer makes active by moving onto it and not by resting under a scroll (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      const options = () => screen.getAllByRole('option');
      const shaded = () => options().filter((option) => option.classList.contains('is-active'));
      const third = options()[2];
      if (third == null) throw new Error('fewer than three countries match a');

      fireEvent.mouseMove(third, { clientX: 40, clientY: 90 });
      expect(shaded()).toEqual([third]);
      expect(field.getAttribute('aria-activedescendant')).toBe(third.id);

      for (let step = 0; step < 20; step += 1) {
        press(field, 'ArrowDown');
        fireEvent.mouseMove(options()[step + 2] ?? third, { clientX: 40, clientY: 90 });
        expect(shaded()).toHaveLength(1);
        expect(shaded()[0]?.id).toBe(field.getAttribute('aria-activedescendant'));
        expect(shaded()[0]).toBe(options()[step + 3]);
      }

      const chosen = shaded()[0]?.textContent;
      fireEvent.mouseLeave(screen.getByRole('listbox'));
      expect(shaded()[0]?.textContent).toBe(chosen);
      press(field, 'Enter');
      expectClosedOn(field, chosen ?? '');
    });

    it('keep the country Down reached while the pointer moves off the list across the row it rested on (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      const options = () => screen.getAllByRole('option');
      const [, second, third] = options();
      if (second == null || third == null) throw new Error('fewer than three countries match a');

      fireEvent.mouseMove(second, { clientX: 40, clientY: 60 });
      press(field, 'ArrowDown');
      press(field, 'ArrowDown');
      const reached = options()[3];
      expect(field.getAttribute('aria-activedescendant')).toBe(reached?.id);

      fireEvent.mouseMove(second, { clientX: 120, clientY: 62 });
      fireEvent.mouseMove(second, { clientX: 300, clientY: 64 });
      fireEvent.mouseLeave(second);
      fireEvent.mouseLeave(screen.getByRole('listbox'));
      expect(options().filter((option) => option.classList.contains('is-active'))).toEqual([
        reached,
      ]);
      press(field, 'Enter');
      expectClosedOn(field, reached?.textContent ?? '');
    });

    it('let the pointer take the active row again once it reaches another row after Down (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      const options = () => screen.getAllByRole('option');
      const [, second, third] = options();
      if (second == null || third == null) throw new Error('fewer than three countries match a');

      fireEvent.mouseMove(second, { clientX: 40, clientY: 60 });
      press(field, 'ArrowDown');
      fireEvent.mouseMove(second, { clientX: 80, clientY: 62 });
      expect(field.getAttribute('aria-activedescendant')).toBe(third.id);

      fireEvent.mouseLeave(second);
      fireEvent.mouseMove(third, { clientX: 80, clientY: 90 });
      fireEvent.mouseLeave(third);
      fireEvent.mouseMove(second, { clientX: 80, clientY: 60 });
      expect(field.getAttribute('aria-activedescendant')).toBe(second.id);
    });

    it('keep the country Down reached when its scroll brings another row under a still pointer that then leaves (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      const options = () => screen.getAllByRole('option');
      const [, second, third] = options();
      if (second == null || third == null) throw new Error('fewer than three countries match a');

      fireEvent.mouseMove(second, { clientX: 40, clientY: 60 });
      press(field, 'ArrowDown');
      press(field, 'ArrowDown');
      const reached = options()[3];
      fireEvent.mouseLeave(second, { clientX: 40, clientY: 60 });
      fireEvent.mouseEnter(third, { clientX: 40, clientY: 60 });
      fireEvent.mouseMove(third, { clientX: 300, clientY: 62 });
      expect(field.getAttribute('aria-activedescendant')).toBe(reached?.id);

      fireEvent.mouseLeave(third, { clientX: 400, clientY: 62 });
      press(field, 'Enter');
      expectClosedOn(field, reached?.textContent ?? '');
    });

    it('keep the country a Down after a scroll reached while the still pointer then moves inside its row (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      const options = () => screen.getAllByRole('option');
      const [, second, third] = options();
      if (second == null || third == null) throw new Error('fewer than three countries match a');

      fireEvent.mouseMove(second, { clientX: 40, clientY: 60 });
      press(field, 'ArrowDown');
      press(field, 'ArrowDown');
      fireEvent.mouseLeave(second, { clientX: 40, clientY: 60 });
      fireEvent.mouseEnter(third, { clientX: 40, clientY: 60 });
      press(field, 'ArrowDown');
      const reached = options()[4];
      fireEvent.mouseMove(third, { clientX: 300, clientY: 62 });
      expect(field.getAttribute('aria-activedescendant')).toBe(reached?.id);

      fireEvent.mouseLeave(third, { clientX: 400, clientY: 62 });
      press(field, 'Enter');
      expectClosedOn(field, reached?.textContent ?? '');
    });

    it('keep the country Down reached when its scroll brings a row under a pointer resting on the field (sc-163970)', () => {
      const field = picker();
      fireEvent.mouseMove(field, { clientX: 40, clientY: 60 });
      type(field, 'a');
      const options = () => screen.getAllByRole('option');
      press(field, 'ArrowDown');
      press(field, 'ArrowDown');
      press(field, 'ArrowDown');
      const reached = options()[3];
      const row = options()[1];
      if (reached == null || row == null) throw new Error('fewer than four countries match a');

      fireEvent.mouseEnter(row, { clientX: 40, clientY: 60 });
      fireEvent.mouseMove(row, { clientX: 300, clientY: 62 });
      expect(field.getAttribute('aria-activedescendant')).toBe(reached.id);

      fireEvent.mouseLeave(row, { clientX: 400, clientY: 62 });
      fireEvent.mouseLeave(screen.getByRole('listbox'));
      press(field, 'Enter');
      expectClosedOn(field, reached.textContent ?? '');
    });

    it('keep the country Down reached when the list opened under a still pointer and then scrolled (sc-163970)', () => {
      const field = picker();
      fireEvent.mouseMove(document.body, { clientX: 40, clientY: 60 });
      fireEvent.focus(field);
      type(field, 'a');
      const options = () => screen.getAllByRole('option');
      const [, second, third] = options();
      if (second == null || third == null) throw new Error('fewer than three countries match a');

      fireEvent.mouseEnter(second, { clientX: 40, clientY: 60 });
      press(field, 'ArrowDown');
      press(field, 'ArrowDown');
      press(field, 'ArrowDown');
      const reached = options()[3];
      fireEvent.mouseLeave(second, { clientX: 40, clientY: 60 });
      fireEvent.mouseEnter(third, { clientX: 40, clientY: 60 });
      fireEvent.mouseMove(third, { clientX: 300, clientY: 62 });
      expect(field.getAttribute('aria-activedescendant')).toBe(reached?.id);

      fireEvent.mouseLeave(third, { clientX: 400, clientY: 62 });
      press(field, 'Enter');
      expectClosedOn(field, reached?.textContent ?? '');
    });

    it('keep the first match typing chose while a resting pointer moves inside its row (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      const options = () => screen.getAllByRole('option');
      const third = options()[2];
      if (third == null) throw new Error('fewer than three countries match a');

      fireEvent.mouseMove(third, { clientX: 40, clientY: 90 });
      fireEvent.change(field, { target: { value: 'an' } });
      const first = options()[0];
      const row = options()[2];
      if (row == null) throw new Error('fewer than three countries match an');
      fireEvent.mouseMove(row, { clientX: 300, clientY: 92 });
      expect(field.getAttribute('aria-activedescendant')).toBe(first?.id);

      fireEvent.mouseLeave(row, { clientX: 400, clientY: 92 });
      press(field, 'Enter');
      expectClosedOn(field, first?.textContent ?? '');
    });

    it('let a pointer reach the row it rested on before typing emptied the list and filled it again (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      const third = screen.getAllByRole('option')[2];
      if (third == null) throw new Error('fewer than three countries match a');

      fireEvent.mouseMove(third, { clientX: 40, clientY: 90 });
      fireEvent.change(field, { target: { value: 'azzzz' } });
      expect(screen.queryAllByRole('option')).toEqual([]);
      fireEvent.change(field, { target: { value: 'a' } });

      const row = screen.getAllByRole('option')[2];
      if (row == null) throw new Error('fewer than three countries match a');
      fireEvent.mouseEnter(row, { clientX: 400, clientY: 92 });
      fireEvent.mouseMove(row, { clientX: 400, clientY: 92 });
      expect(field.getAttribute('aria-activedescendant')).toBe(row.id);
      press(field, 'Enter');
      expectClosedOn(field, row.textContent ?? '');
    });

    it('let a pointer that left the list take the row it rested on again when it comes back to it (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      const options = () => screen.getAllByRole('option');
      const [, second] = options();
      if (second == null) throw new Error('fewer than two countries match a');

      fireEvent.mouseMove(second, { clientX: 40, clientY: 60 });
      press(field, 'ArrowDown');
      press(field, 'ArrowDown');
      fireEvent.mouseLeave(second, { clientX: 400, clientY: 60 });
      fireEvent.mouseMove(second, { clientX: 80, clientY: 60 });
      expect(field.getAttribute('aria-activedescendant')).toBe(second.id);
    });

    it('forget the row a click chose once the list closes, so a pointer reaching it after a reopen takes it (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      const fourth = screen.getAllByRole('option')[3];
      if (fourth == null) throw new Error('fewer than four countries match a');

      fireEvent.mouseMove(fourth, { clientX: 40, clientY: 100 });
      fireEvent.click(fourth);
      expect(screen.queryByRole('listbox')).toBeNull();

      press(field, 'ArrowDown');
      press(field, 'ArrowDown');
      const row = screen.getAllByRole('option')[3];
      if (row == null) throw new Error('fewer than four countries');
      fireEvent.mouseMove(row, { clientX: 80, clientY: 100 });
      expect(field.getAttribute('aria-activedescendant')).toBe(row.id);
    });

    it('make the row a moving pointer reaches the one Enter takes (sc-163970)', () => {
      const field = picker();
      type(field, 'a');
      press(field, 'ArrowDown');
      const fifth = screen.getAllByRole('option')[4];
      if (fifth == null) throw new Error('fewer than five countries match a');

      fireEvent.mouseMove(fifth, { clientX: 40, clientY: 200 });
      expect(field.getAttribute('aria-activedescendant')).toBe(fifth.id);
      press(field, 'Enter');
      expectClosedOn(field, fifth.textContent ?? '');
    });
  });

  it('shows the refusal in place of the prices and buttons where the plans are not sold, and keeps the rows', async () => {
    answering((country) =>
      pricing(country, {
        sold: false,
        offer: null,
        plans: pricing(country).plans.map((one) => ({ ...one, price: null, foundingPrice: null })),
      }),
    );
    open(['ru-RU']);

    const enterprise = await screen.findByRole('region', { name: 'Enterprise' });

    expect(enterprise.textContent).toContain('Soirely’s plans are not sold in Russia.');
    expect(within(enterprise).queryByRole('link')).toBeNull();
    expect(enterprise.textContent).not.toContain('Introductory offer');
    expect(enterprise.textContent).not.toContain('Prices include');
    expect(enterprise.textContent).toContain('Live events');
  });

  it('shows Sold by contract alone and the offer without amounts when the list price is withheld', async () => {
    answering((country) =>
      pricing(country, {
        plans: pricing(country).plans.map((one) =>
          one.plan === 'enterprise' ? { ...one, price: null, foundingPrice: null } : one,
        ),
      }),
    );
    open(['en-GB']);

    const enterprise = await screen.findByRole('region', { name: 'Enterprise' });

    expect(enterprise.textContent).toContain('Sold by contract');
    expect(within(enterprise).getByText('Introductory offer')).toBeDefined();
    expect(enterprise.textContent).not.toContain('40%');
    expect(enterprise.textContent).not.toContain('£');
    expect(enterprise.textContent).not.toContain('Prices include');
    expect(
      within(enterprise).getByRole('link', { name: 'Talk to us' }).getAttribute('href'),
    ).toContain('introductory%20offer');
  });

  it('says the plans did not load when the prices fail', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    open(['en-GB']);

    expect(
      await screen.findByText('The plans did not load. Reload the page to try again.'),
    ).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Enterprise' })).toBeNull();
  });

  it('shows only the confirmed Enterprise offer and contact when prices are rate-limited', async () => {
    let answerOffer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = new URL(String(input), 'http://api.test');
      if (url.pathname === '/api/pricing/offer') {
        return new Promise<Response>((resolve, reject) => {
          answerOffer = resolve;
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        });
      }

      return Promise.resolve(new Response(null, { status: 429 }));
    });
    open(['en-GB']);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('The plans did not load. Reload the page to try again.');
    expect(screen.queryByRole('region', { name: 'Enterprise' })).toBeNull();

    await act(() => {
      answerOffer(Response.json({ offer: pricing('GB').offer }));
    });

    const enterprise = screen.getByRole('region', { name: 'Enterprise' });
    expect(
      alert.compareDocumentPosition(enterprise) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Enterprise']);
    expect(within(enterprise).getByText('Introductory offer')).toBeDefined();
    expect(enterprise.textContent).toContain(
      'For an organisation’s first Enterprise contract, of up to 12 months, that starts on or before 16 May 2027.',
    );
    expect(enterprise.textContent).not.toMatch(/%|£|After|Sold by contract|Prices include/u);
    expect(enterprise.querySelector('dl')).toBeNull();
    expect(within(enterprise).getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      'mailto:support@soirely.com?subject=Soirely%20Enterprise%2C%20introductory%20offer%2C%20United%20Kingdom',
    );

    function chooseCountry(name: string) {
      const field = screen.getByRole('combobox', { name: 'Country' });
      fireEvent.click(field);
      fireEvent.change(field, { target: { value: name } });
      fireEvent.click(screen.getByRole('option', { name }));
    }

    chooseCountry('France');
    await screen.findByRole('alert');
    expect(screen.queryByRole('region', { name: 'Enterprise' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Talk to us' })).toBeNull();
    await act(() => {
      answerOffer(Response.json({ offer: pricing('FR').offer }));
    });

    expect(screen.getByRole('alert').textContent).toBe(alert.textContent);
    const franceEnterprise = screen.getByRole('region', { name: 'Enterprise' });
    expect(within(franceEnterprise).getByText('Introductory offer')).toBeDefined();
    expect(
      within(franceEnterprise).getByRole('link', { name: 'Talk to us' }).getAttribute('href'),
    ).toBe(
      'mailto:support@soirely.com?subject=Soirely%20Enterprise%2C%20introductory%20offer%2C%20France',
    );

    chooseCountry('Iraq');
    await screen.findByRole('alert');
    await act(() => {
      answerOffer(Response.json({ offer: null }));
    });
    expect(screen.getByRole('alert')).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Enterprise' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Talk to us' })).toBeNull();
  });

  it.each([
    [
      { month: 23880, year: null },
      { month: 14328, year: null },
      '£143.28 a month',
      '£238.80 a month',
    ],
    [
      { month: null, year: 238800 },
      { month: null, year: 143280 },
      '£1,432.80 a year',
      '£2,388 a year',
    ],
    [null, null, null, null],
  ])(
    'shows only matching VAT-inclusive periods for GB Enterprise (%j)',
    async (price, foundingPrice, intro, standard) => {
      answering((country) =>
        pricing(country, {
          tax: { name: 'vat', shown: 'plus' },
          plans: pricing(country).plans.map((one) =>
            one.plan === 'enterprise' ? { ...one, price, foundingPrice } : one,
          ),
        }),
      );
      open(['en-GB']);

      const enterprise = await screen.findByRole('region', { name: 'Enterprise' });
      expect(within(enterprise).getByText('Introductory offer')).toBeDefined();
      expect(enterprise.textContent).not.toContain('40%');
      expect(enterprise.textContent).not.toContain('plus VAT');
      if (intro != null) {
        expect(enterprise.textContent).toContain(intro);
        expect(enterprise.textContent).toContain(
          `After 16 May 2027, new contracts are ${standard}.`,
        );
        expect(enterprise.textContent).toContain('Prices include VAT.');
      } else {
        expect(enterprise.textContent).not.toContain('£');
        expect(enterprise.textContent).not.toContain('Prices include VAT.');
      }
      expect(within(enterprise).getByRole('link', { name: 'Talk to us' })).toBeDefined();
    },
  );

  it('shows the regular Enterprise card when the cutoff is unset', async () => {
    answering((country) => pricing(country, { offer: null }));
    open(['en-GB']);

    const enterprise = await screen.findByRole('region', { name: 'Enterprise' });
    expect(enterprise.querySelector('.pr-offer')).toBeNull();
    expect(enterprise.textContent).toContain('£238.80 a month');
    expect(within(enterprise).getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      'mailto:support@soirely.com?subject=Soirely%20Enterprise%2C%20United%20Kingdom',
    );
  });

  it('expires the offer and updates the subject on an open page at UTC midnight', async () => {
    vi.setSystemTime(new Date('2027-05-16T23:59:59Z'));
    answering((country) => pricing(country));
    open(['en-GB']);

    const enterprise = await screen.findByRole('region', { name: 'Enterprise' });
    expect(enterprise.querySelector('.pr-offer')).not.toBeNull();
    act(() => {
      vi.setSystemTime(new Date('2027-05-17T00:00:00Z'));
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => expect(enterprise.querySelector('.pr-offer')).toBeNull());
    expect(enterprise.textContent).toContain('£238.80 a month');
    expect(
      within(enterprise).getByRole('link', { name: 'Talk to us' }).getAttribute('href'),
    ).not.toContain('introductory');
  });

  it('draws each loading plan with the lines and rows the country will show, so nothing moves when they arrive', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 7) });
    const shape = (plans: Element[]) =>
      plans.map((one) => ({
        lines: [...one.querySelectorAll('.pr-price > p')].map((line) => line.className),
        offer: one.querySelector('.pr-offer') != null,
        talk: one.querySelector('.pr-talk') != null,
        rows: [...one.querySelectorAll('.pr-row dt')].map((dt) => dt.textContent),
      }));
    loadingPrices();
    const loading = open(['en-GB']);
    await act(async () => {});
    const before = shape([...document.querySelectorAll('.pr-plan-loading')]);
    loading.unmount();
    vi.restoreAllMocks();

    answering((country) =>
      fourPlanPricing(country, { features: [...PLAN_FEATURE_ORDER].reverse() }),
    );
    open(['en-GB']);
    await screen.findByRole('region', { name: 'Enterprise' });

    expect(before).toEqual(shape([...document.querySelectorAll('.pr-plan')]));
    for (const card of before) {
      expect(card.rows.slice(-14)).toEqual([
        'Service floor',
        'Guest list',
        'Seating',
        'Invitations',
        'Budget',
        'Vendors',
        'SMS',
        'WhatsApp',
        'Assistant',
        'Guest data deletion',
        'Margin',
        'Enquiries',
        'Email domains',
        'Audit log',
      ]);
      expect(card.rows).toHaveLength(21);
    }
    expect(before[1]?.lines).toEqual(['pr-month', 'pr-year', 'pr-tax']);
    expect(before[2]?.lines).toEqual(['pr-month', 'pr-year', 'pr-tax']);
    expect(before.map((card) => card.offer)).toEqual([false, false, false, true]);
  });

  it('holds each feature value at the wider of its two words, loading and loaded (dev4 #140913)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
    const loading = open(['en-GB']);
    const whileLoading = featureCells();
    loading.unmount();
    vi.restoreAllMocks();

    answering((country) => pricing(country));
    open(['en-GB']);
    await screen.findByRole('region', { name: 'Enterprise' });

    expect(whileLoading).toHaveLength(4 * BUYER_FEATURES.length);
    for (const words of whileLoading) {
      expect(words).toEqual(expect.arrayContaining(['Included', 'Not included']));
    }
    expect(featureCells()).toHaveLength(4);
    for (const words of featureCells()) {
      expect(words).toEqual(expect.arrayContaining(['Included', 'Not included']));
    }
  });

  it('draws no tax line, and the offer, on a loading Enterprise in the United States (sc-158854)', async () => {
    loadingPrices();
    open(['en-US']);
    await act(async () => {});

    const enterprise = document.querySelector('.pr-plan-enterprise.pr-plan-loading');
    expect(enterprise?.querySelector('.pr-tax')).toBeNull();
    expect(enterprise?.querySelector('.pr-offer')).not.toBeNull();
    expect(enterprise?.querySelector('.pr-month')?.textContent).toContain('plus sales tax');
  });

  it('draws no offer on a loading Enterprise in Iraq or Cuba, where plans are not sold (sc-158854)', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));

    for (const language of ['en-IQ', 'en-CU']) {
      const loading = open([language]);
      expect(
        document.querySelector('.pr-plan-enterprise.pr-plan-loading')?.querySelector('.pr-offer'),
      ).toBeNull();
      loading.unmount();
    }
  });

  async function loadingThenLoaded<T>(
    language: string,
    read: () => T,
    offer: typeof OFFER | null = OFFER,
  ): Promise<[T, T]> {
    loadingPrices(offer);
    const loading = open([language]);
    await act(async () => {});
    if (offer != null) {
      await waitFor(() =>
        expect(document.querySelector('.pr-plan-loading .pr-offer')).not.toBeNull(),
      );
    }
    const whileLoading = read();
    loading.unmount();
    vi.restoreAllMocks();

    answering((country) => fourPlanPricing(country, { offer }));
    const loaded = open([language]);
    await screen.findByRole('region', { name: 'Enterprise' });
    const onceLoaded = read();
    loaded.unmount();
    vi.restoreAllMocks();

    return [whileLoading, onceLoaded];
  }

  const textsOf = (selector: string) => () =>
    [...document.querySelectorAll(selector)].map((one) => one.textContent);

  it.each([
    ['en-US', ' plus sales tax a month'],
    ['en-GB', ' a month'],
  ])(
    'sets a month line’s words under its amount in %s, loading and loaded (qa2 #142607, sc-218500)',
    async (language, words) => {
      const [loading, loaded] = await loadingThenLoaded(
        language,
        textsOf('.pr-month .pr-month-words'),
      );

      expect(loading).toHaveLength(4);
      expect(loading.slice(1)).toEqual(Array(3).fill(words));
      expect(loaded).toEqual([' a month', ...Array<string>(3).fill(words)]);
    },
  );

  it('sets a before-tax year line’s words, and those after the offer, under the amount, loading and loaded (sc-218500)', async () => {
    const year = await loadingThenLoaded('en-US', textsOf('.pr-year .pr-words-under'));
    const after = await loadingThenLoaded('en-US', textsOf('.pr-after-price .pr-words-under'));

    for (const words of year) expect(words).toEqual(Array(3).fill(' plus sales tax a year'));
    for (const words of after) {
      expect(words).toEqual([' plus sales tax a month ', ' plus sales tax a year.']);
    }
    expect(await loadingThenLoaded('en-GB', textsOf('.pr-words-under'))).toEqual([[], []]);
  });

  it.each(['en', 'es', 'fr', 'pt'])(
    'gives each price after the offer a line of its own, loading and loaded, in %s (sc-218500)',
    async (lang) => {
      await i18next.changeLanguage(lang);
      try {
        const figures = /[\d.,\s£]+|GBP?/gu;
        const [loading, loaded] = await loadingThenLoaded(`${lang}-GB`, () =>
          textsOf('.pr-offer-after .pr-after-price')().map((one) => one?.replace(figures, '')),
        );

        expect(loading).toHaveLength(2);
        expect(loaded).toEqual(loading);
      } finally {
        await act(async () => {
          await i18next.changeLanguage('en');
        });
      }
    },
  );

  describe('where only the prices say whether they come with tax (sc-219436)', () => {
    const rooms = () =>
      [...document.querySelectorAll('.pr-plan')].map((card) =>
        [...card.querySelectorAll('.pr-form-room')].map((one) => one.textContent ?? ''),
      );
    const seen = () =>
      [...document.querySelectorAll('.pr-form:not(.pr-form-room)')].map(
        (one) => one.textContent ?? '',
      );

    it.each([
      ['en', 'plus sales tax', 'Prices include'],
      ['es', 'más impuesto sobre las ventas', 'Los precios incluyen'],
      ['fr', '+ taxe de vente', 'Les prix incluent'],
      ['pt', 'mais imposto sobre vendas', 'Os preços incluem'],
    ])(
      'keeps the same room for both forms, loading and loaded with no rate, in %s',
      async (lang, plus, included) => {
        await i18next.changeLanguage(lang);
        try {
          for (const offer of [OFFER, null]) {
            const [loading, loaded] = await loadingThenLoaded(
              `${lang}-BR`,
              () => ({
                rooms: rooms(),
                seen: seen(),
                hidden: [...document.querySelectorAll('.pr-form-room')].every(
                  (one) => one.getAttribute('aria-hidden') === 'true',
                ),
                offer: document.querySelector('.pr-form:not(.pr-form-room) .pr-offer') != null,
              }),
              offer,
            );

            expect(loading.rooms.map((one) => one.length)).toEqual([0, 2, 2, 2]);
            for (const [withTax, before] of loading.rooms.slice(1)) {
              expect(withTax).toContain(included);
              expect(withTax).not.toContain(plus);
              expect(before).toContain(plus);
              expect(before).not.toContain(included);
            }
            expect(loaded.rooms).toEqual(loading.rooms);
            expect([loading.hidden, loaded.hidden]).toEqual([true, true]);
            expect([loading.offer, loaded.offer]).toEqual(Array(2).fill(offer != null));

            expect(loading.seen).toHaveLength(3);
            for (const text of loading.seen) {
              expect(text).not.toContain(plus);
              expect(text).not.toContain(included);
            }
            expect(loaded.seen).toHaveLength(3);
            for (const text of loaded.seen) {
              expect(text).toContain(plus);
              expect(text).not.toContain(included);
            }
          }
        } finally {
          await act(async () => {
            await i18next.changeLanguage('en');
          });
        }
      },
    );

    it('shows the prices with tax and the tax line in the same room when a rate is supplied', async () => {
      answering((country) =>
        fourPlanPricing(country, { tax: { name: 'sales_tax', shown: 'included' } }),
      );
      open(['en-BR']);
      await screen.findByRole('region', { name: 'Enterprise' });

      expect(rooms().map((one) => one.length)).toEqual([0, 2, 2, 2]);
      for (const text of seen()) {
        expect(text).toContain('Prices include sales tax.');
        expect(text).not.toContain('plus sales tax');
      }
    });

    it.each(['en-GB', 'en-US', 'en-CA', 'en-CU'])(
      'keeps no second form in %s, where the page knows before the prices load',
      async (language) => {
        expect(await loadingThenLoaded(language, () => rooms().flat())).toEqual([[], []]);
      },
    );

    it('keeps no room for prices that are withheld', async () => {
      answering((country) => {
        const response = fourPlanPricing(country);

        return {
          ...response,
          plans: response.plans.map((one) => ({ ...one, price: null, foundingPrice: null })),
        };
      });
      open(['en-BR']);
      await screen.findByRole('region', { name: 'Enterprise' });

      expect(rooms().flat()).toEqual([]);
    });
  });

  it('holds each limit at the width of Unlimited, loading and loaded (sc-219436)', async () => {
    const held = await loadingThenLoaded('en-BR', () =>
      [...document.querySelectorAll<HTMLElement>('.pr-limit dd')].map((one) => one.dataset.room),
    );

    for (const words of held) expect(words).toEqual(Array(4 * 7).fill('Unlimited'));
  });

  it('shows placeholders while the prices load, and gives up after 10 seconds', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    open(['en-GB']);

    expect(screen.getByRole('status').textContent).toBe('Loading the plans…');
    expect(screen.getByRole('combobox', { name: 'Country' })).toBeDefined();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(screen.getByText('The plans did not load. Reload the page to try again.')).toBeDefined();
  });
});

describe('The front page (sc-131639)', () => {
  it('has a Pricing link beside Sign in that opens /pricing', () => {
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />);

    expect(
      within(screen.getByRole('banner'))
        .getByRole('link', { name: 'Pricing' })
        .getAttribute('href'),
    ).toBe('/pricing');
  });
});

describe('The plans’ buttons (sc-131639)', () => {
  const PRICING = stylesheet(import.meta.dirname, 'pricing.css');

  it('lets the four-plan column set its desktop width (sc-181851)', () => {
    expect(cssRule('.auth-column-wide')).toContain('max-width: none');
    expect(cssRule('.pr-four-column', PRICING)).toContain('max-width: 1200px');
  });

  it('keeps each price after the offer, and a before-tax price’s words, on lines of their own (sc-218500)', () => {
    expect(cssRule('.pr-after-price,\n.pr-words-under', PRICING)).toContain('display: block');
    expect(cssRule('.pr-month-words', PRICING)).toContain('flex-basis: 100%');
    expect(cssRule('.pr-feature-room', PRICING)).toContain('display: grid');
  });

  it('lay both forms of a price in one cell, and hold a limit’s value on one line (sc-219436)', () => {
    expect(cssRule('.pr-form', PRICING)).toContain('grid-area: 1 / 1');
    expect(cssRule('.pr-form-room', PRICING)).toContain('visibility: hidden');
    expect(cssRule('.pr-limit dd', PRICING)).toContain('white-space: nowrap');
    expect(cssRule('.pr-limit dd::after', PRICING)).toContain('content: attr(data-room)');
  });

  it('are the button’s own 44 at a desk, though the sign-in column makes its buttons 40', () => {
    expect(cssRule('.auth-column .button')).toContain('--buttonHit: var(--sizeControlDesktop)');
    expect(cssRule('.pr-plan .button.pr-go', PRICING)).toContain('--buttonHit: var(--sizeHit)');
  });

  it('are 48 on a phone', () => {
    expect(cssRule('.pr-plan .button.pr-go', mediaBlock('(width <= 40rem)', PRICING))).toContain(
      '--buttonHit: var(--sizeHitPhonePrimary)',
    );
  });
});
