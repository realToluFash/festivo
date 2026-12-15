import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

const FIRST_LOAD = { timeout: 45_000 };
const AT = '/demo/settings/plan-and-billing';

async function billing(query: string, title = 'Plan and billing') {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: title }, FIRST_LOAD);
}

const view = () => screen.getByRole('dialog', { name: 'Message rates' });

const rows = () =>
  within(view())
    .getAllByRole('listitem')
    .filter((item) => item.classList.contains('mr-rate'))
    .map((item) => item.textContent);

function credits(): HTMLElement {
  return screen
    .getByRole('heading', { level: 2, name: 'Credits' })
    .closest('section') as HTMLElement;
}

describe('Message rates in the web demo (sc-149077)', { timeout: 60_000 }, () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('shows Australia’s three rates, SMS by the rule, and the rule’s two links in a new tab', async () => {
    await billing('?state=rates-au');

    expect(rows()).toEqual([
      'SMS, Australia, per partPriced by the rule below',
      'WhatsApp, Australia, per message2 credits',
      'WhatsApp, Australia, per marketing message14 credits',
    ]);
    const links = within(view()).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('target'))).toEqual(['_blank', '_blank']);
    expect(
      within(view()).getByRole('link', { name: 'Twilio’s SMS prices (opens in a new tab)' }),
    ).toBe(links[0]);
    expect(within(view()).getByText(/the price ÷ 0\.0063, rounded up/)).toBeDefined();
    expect(within(view()).queryByRole('button', { name: /buy|add credits/i })).toBeNull();
  });

  it('shows two coming changes to one rate, earliest first', async () => {
    await billing('?state=rates-two');

    expect(rows()[2]).toMatch(/14 credits.*From .*2026: 16 credits.*From .*2027: 14 credits/);
  });

  it('picks another country by typing', async () => {
    await billing('?state=rates');
    const picker = within(view()).getByRole('combobox', { name: 'Country' });

    expect((picker as HTMLInputElement).value).toBe('United Kingdom');
    fireEvent.change(picker, { target: { value: 'nigeria' } });
    fireEvent.keyDown(picker, { key: 'Enter' });
    expect((picker as HTMLInputElement).value).toBe('Nigeria');
    expect(rows()).toEqual([
      'SMS, Nigeria, per part62 credits',
      'WhatsApp, Nigeria, per message2 credits',
      'WhatsApp, Nigeria, per marketing message10 credits',
    ]);
  });

  it('leaves the country alone on a second Enter once the list has closed', async () => {
    await billing('?state=rates');
    const picker = within(view()).getByRole<HTMLInputElement>('combobox', { name: 'Country' });

    fireEvent.change(picker, { target: { value: 'nigeria' } });
    fireEvent.keyDown(picker, { key: 'Enter' });
    fireEvent.keyDown(picker, { key: 'Enter' });
    expect(picker.value).toBe('Nigeria');
    expect(picker.getAttribute('aria-activedescendant')).toBeNull();
    expect(rows()[0]).toBe('SMS, Nigeria, per part62 credits');
  });

  it('keeps the country when Escape closes the list, and Enter then picks nothing', async () => {
    await billing('?state=rates');
    const picker = within(view()).getByRole<HTMLInputElement>('combobox', { name: 'Country' });

    fireEvent.click(picker);
    fireEvent.keyDown(picker, { key: 'ArrowDown' });
    fireEvent.keyDown(picker, { key: 'ArrowDown' });
    fireEvent.keyDown(picker, { key: 'Escape' });
    expect(picker.getAttribute('aria-expanded')).toBe('false');
    expect(picker.getAttribute('aria-activedescendant')).toBeNull();
    fireEvent.keyDown(picker, { key: 'Enter' });
    expect(picker.value).toBe('United Kingdom');
    expect(view()).toBeDefined();
  });

  it('scrolls the active country into view as the arrows move', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    try {
      await billing('?state=rates');
      const picker = within(view()).getByRole('combobox', { name: 'Country' });

      fireEvent.click(picker);
      for (let i = 0; i < 8; i += 1) fireEvent.keyDown(picker, { key: 'ArrowDown' });
      const active = within(view()).getByRole('option', { selected: true });
      expect(picker.getAttribute('aria-activedescendant')).toBe(active.id);
      expect(scrolled.mock.contexts.at(-1)).toBe(active);
      expect(scrolled).toHaveBeenLastCalledWith({ block: 'nearest' });
    } finally {
      scrolled.mockRestore();
    }
  });

  it('opens rates-search on "aus" with Australia active, and Enter chooses it', async () => {
    await billing('?state=rates-search');
    const picker = within(view()).getByRole<HTMLInputElement>('combobox', { name: 'Country' });
    const options = within(view()).getAllByRole('option');

    expect(picker.value).toBe('aus');
    expect(options.map((option) => option.textContent)).toEqual(['Australia', 'Austria']);
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(picker, { key: 'Enter' });
    expect(picker.value).toBe('Australia');
    expect(rows()[1]).toBe('WhatsApp, Australia, per message2 credits');
  });

  it('says it did not load in an alert, and Try again loads it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await billing('?state=rates-failed');
      const alert = within(view()).getByRole('alert');

      expect(alert.textContent).toMatch('Message rates did not load.');
      expect(alert.textContent).toMatch('Nothing about your plan has changed.');
      expect(within(view()).queryByRole('link')).toBeNull();
      fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
      expect(within(view()).getByRole('status').textContent).toMatch('Loading message rates…');
      expect(within(view()).queryByRole('link')).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(rows()).toHaveLength(3);
      expect(within(view()).getAllByRole('link')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts Message rates on the Credits card and opens the view on the organisation’s country', async () => {
    await billing('?state=a');

    expect(within(credits()).queryByText(/WhatsApp rates for some countries/)).toBeNull();
    fireEvent.click(within(credits()).getByRole('button', { name: 'Message rates' }));
    expect(
      (within(view()).getByRole('combobox', { name: 'Country' }) as HTMLInputElement).value,
    ).toBe('United Kingdom');
  });

  it('warns of a WhatsApp rise beside sc-3934’s note, and not of a fall', async () => {
    await billing('?state=a-wa-both');

    expect(credits().textContent).toMatch(/Credit costs change on/);
    expect(credits().textContent).toMatch(
      /WhatsApp rates for some countries change on (13 December 2026|December 13, 2026)\./,
    );
  });

  it('gives no line for a card that only lowers rates', async () => {
    await billing('?state=a-wa-fall');

    expect(within(credits()).queryByText(/WhatsApp rates for some countries/)).toBeNull();
    expect(within(credits()).getByRole('button', { name: 'Message rates' })).toBeDefined();
  });

  it('shows Message rates to an Administrator too', async () => {
    await billing('?state=a&as=julien');

    expect(within(credits()).getByRole('button', { name: 'Message rates' })).toBeDefined();
  });

  it('ends the packs’ note with the country sentence and Message rates', async () => {
    await billing('?state=packs');

    expect(screen.getByText(/What a message costs depends on the country\.$/)).toBeDefined();
    const [onCard, inPacks] = within(credits()).getAllByRole('button', { name: 'Message rates' });
    fireEvent.click(inPacks as HTMLElement);
    expect(view()).toBeDefined();
    expect(onCard).toBeDefined();
  });

  it('keeps Message rates on the Credits card before Add credits while the packs are open', async () => {
    await billing('?state=packs');

    const [onCard] = within(credits()).getAllByRole('button', { name: 'Message rates' });
    const add = within(credits()).getByRole('button', { name: 'Add credits' });
    expect(
      (onCard as HTMLElement).compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('returns focus to the packs’ Message rates when the view started open closes', async () => {
    await billing('?state=packs_rates');

    fireEvent.click(within(view()).getByRole('button', { name: 'Close' }));

    const [, inPacks] = within(credits()).getAllByRole('button', { name: 'Message rates' });
    await waitFor(() => expect(document.activeElement).toBe(inPacks));
  });

  it('returns focus to the card’s Message rates after opening from it', async () => {
    await billing('?state=packs');
    const [onCard] = within(credits()).getAllByRole('button', { name: 'Message rates' });

    fireEvent.click(onCard as HTMLElement);
    fireEvent.click(within(view()).getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(document.activeElement).toBe(onCard));
  });

  it('names the card’s Message rates in the page’s language', async () => {
    await billing('?state=none&lang=fr', 'Forfait et facturation');

    const crédits = screen
      .getByRole('heading', { level: 2, name: 'Crédits' })
      .closest('section') as HTMLElement;
    expect(within(crédits).getByRole('button', { name: 'Tarifs des messages' })).toBeDefined();
  });
});
