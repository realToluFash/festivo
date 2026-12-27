import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import {
  BA_PAGES,
  BA_STATES,
  ORGS,
  baStartOf,
  keepsHere,
  ordered,
  paidFor,
  rowDate,
} from './billingAccount.ts';
import { A_STATES } from './planBillingA.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const AT = '/demo/settings/plan-and-billing';

async function billing(query: string, heading = 'Plan and billing') {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: heading }, FIRST_LOAD);
}

const card = (name: string) =>
  screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement;
const account = () => card('On this account');

describe('On this account (sc-3944): the rules', () => {
  it('links every state, each one an A state of Plan and billing', () => {
    const linked = BA_PAGES.flatMap((page) => page.states.map((one) => one.to));

    for (const state of BA_STATES) {
      expect(A_STATES).toContain(state);
      expect(
        linked.some((to) => to.includes(`state=${state}&`) || to.endsWith(`state=${state}`)),
      ).toBe(true);
    }
  });

  it('puts this organisation first, then the others by name', () => {
    const rows = ordered(baStartOf('ba-lines').rows, 'lagos', 'en-US');

    expect(rows.map((row) => row.org.name)).toEqual([
      'Lagos Supper Club',
      'Acme Events',
      'Èkó Nights',
      'Ìrè Events',
      'Oduduwa Weddings',
    ]);
  });

  it('counts a leaving organisation as paid for until its renewal, and a joining one not yet', () => {
    expect(paidFor(baStartOf('ba-lines').rows)).toBe(3);
    expect(paidFor(baStartOf('a').rows)).toBe(1);
  });

  it('offers Keep it on this account to the side that asked only', () => {
    const fromIre = { org: ORGS.acme, line: { kind: 'leaves', askedFrom: 'ire' } } as const;
    const fromAcme = { org: ORGS.acme, line: { kind: 'leaves', askedFrom: 'acme' } } as const;

    expect(keepsHere(fromIre, 'ire')).toBe(true);
    expect(keepsHere(fromIre, 'lagos')).toBe(true);
    expect(keepsHere(fromIre, 'acme')).toBe(false);
    expect(keepsHere(fromAcme, 'acme')).toBe(true);
    expect(keepsHere(fromAcme, 'ire')).toBe(false);
  });

  it('writes the year only when it is not this year’s', () => {
    expect(rowDate('2026-12-14', 'en-US')).toBe('Dec 14');
    expect(rowDate('2027-01-20', 'en-US')).toBe('Jan 20, 2027');
  });
});

describe('On this account (sc-3944): the card', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('sits after Usage this period and before Credits, one row with Add an organisation', async () => {
    await billing('?state=a');

    const headings = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);
    expect(headings.indexOf('On this account')).toBe(headings.indexOf('Usage this period') + 1);
    expect(headings.indexOf('Credits')).toBe(headings.indexOf('On this account') + 1);
    expect(within(account()).getByText('Only this organisation is on this account.')).toBeDefined();
    expect(within(account()).queryByRole('button', { name: /Pay separately/ })).toBeNull();
    expect(within(account()).getByRole('button', { name: 'Add an organisation' })).toBeDefined();
    expect(within(card('Credits')).getByText('3,000 credits included each period')).toBeDefined();
  });

  it('shares the method and credits across three, naming this organisation’s allowance', async () => {
    await billing('?state=ba-three-acme');

    expect(
      within(account()).getByText(
        '3 organisations share this account’s payment method and credits, all in USD.',
      ),
    ).toBeDefined();
    const names = within(account())
      .getAllByRole('listitem')
      .map((row) => row.querySelector('.desk-row-name')?.textContent);
    expect(names).toEqual(['Acme Events', 'Ìrè Events', 'Lagos Supper Club']);
    expect(
      within(card('Credits')).getByText('Acme Events includes 3,000 credits each month'),
    ).toBeDefined();
    for (const name of ['Credits', 'Payment method'])
      expect(
        within(card(name)).getByText('This account’s, shared by the 3 organisations on it'),
      ).toBeDefined();
  });

  it('shows the rest of the page as Acme Events’ from Acme Events: its plan, its renewal, the organisation in use', async () => {
    await billing('?state=ba-three-acme');

    expect(screen.getByText('$2,490 a year, renews Jan 20, 2027')).toBeDefined();
    expect(screen.queryByText(/renews Dec 2, 2026/)).toBeNull();
    expect(screen.getByRole('button', { name: /^Organisation: Acme Events,/ })).toBeDefined();
  });

  it('shows billing.read the rows and nothing to press', async () => {
    await billing('?state=ba-keep&as=julien');

    expect(within(account()).getByText('Pays separately from Jan 20, 2027')).toBeDefined();
    expect(within(account()).queryAllByRole('button')).toHaveLength(0);
  });

  it('cancels a join at once, and the row goes', async () => {
    await billing('?state=ba-lines');

    fireEvent.click(
      within(account()).getByRole('button', {
        name: 'Pay separately: Oduduwa Weddings won’t join',
      }),
    );

    expect(within(account()).queryByText('Oduduwa Weddings')).toBeNull();
    expect(
      within(account()).getByText('Oduduwa Weddings won’t join this account. Nothing was charged.'),
    ).toBeDefined();
  });

  it('puts the line in place of Add with no payment method, or an open payment, and nothing on a contract', async () => {
    await billing('?state=a-free');
    expect(
      within(account()).getByText('Add a payment method to pay for other organisations here.'),
    ).toBeDefined();
  });

  it('has no Add and no line on a contract', async () => {
    await billing('?state=a-contract');
    expect(within(account()).queryByRole('button', { name: 'Add an organisation' })).toBeNull();
    expect(
      within(account()).queryByText(/to add an organisation|other organisations here/),
    ).toBeNull();
  });

  it('asks before adding, with Now and From for a currency change', async () => {
    await billing('?state=ba-ask-currency');

    const ask = screen.getByRole('alertdialog', { name: 'Add Maison Lumière to this account?' });
    expect(within(ask).getByText('Enterprise at EUR 229 a month')).toBeDefined();
    expect(within(ask).getByText('Enterprise at USD 249 a month')).toBeDefined();
    expect(within(ask).getByText('From Jan 6, 2027')).toBeDefined();
  });

  it('asks for an organisation billed yearly with its yearly price', async () => {
    await billing('?state=ba-ask-yearly');

    const ask = screen.getByRole('alertdialog', { name: 'Add Harbour Lights to this account?' });
    expect(within(ask).getByText('It stays on Enterprise at USD 2,490 a year.')).toBeDefined();
    expect(within(ask).queryByText(/a month/)).toBeNull();
  });

  it('asks for a yearly organisation changing currency with Now and From a year', async () => {
    await billing('?state=ba-ask-yearly-currency');

    const ask = screen.getByRole('alertdialog', { name: 'Add Casa do Porto to this account?' });
    expect(within(ask).getByText('Enterprise at EUR 2,290 a year')).toBeDefined();
    expect(within(ask).getByText('Enterprise at USD 2,490 a year')).toBeDefined();
    expect(within(ask).getByText('From Feb 1, 2027')).toBeDefined();
  });

  it('asks the same yearly question in French, a year and never a month', async () => {
    await billing('?state=ba-ask-yearly-currency&lang=fr', 'Forfait et facturation');

    const ask = screen.getByRole('alertdialog', { name: 'Ajouter Casa do Porto à ce compte ?' });
    expect(within(ask).getByText(/^Entreprise à EUR 2\s290 par an$/u)).toBeDefined();
    expect(within(ask).getByText(/^Entreprise à USD 2\s490 par an$/u)).toBeDefined();
    expect(within(ask).queryByText(/par mois/u)).toBeNull();
  });

  it('adds an organisation from the list, and its row arrives with its date', async () => {
    await billing('?state=ba-three');
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(within(account()).getByRole('button', { name: 'Add an organisation' }));
    const list = screen.getByRole('dialog', { name: 'Add an organisation' });
    fireEvent.click(within(list).getByRole('button', { name: /Oduduwa Weddings/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Oduduwa Weddings' }));
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(within(account()).getByText('Joins on Dec 14')).toBeDefined();
    expect(
      within(account()).getByText('Oduduwa Weddings joins this account on Dec 14.'),
    ).toBeDefined();
  });

  it('says an organisation with an open payment joins once it is settled, on its row and in the status', async () => {
    await billing('?state=ba-three');
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(within(account()).getByRole('button', { name: 'Add an organisation' }));
    const list = screen.getByRole('dialog', { name: 'Add an organisation' });
    fireEvent.click(within(list).getByRole('button', { name: /Èkó Nights/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Èkó Nights' }));
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(within(account()).getByText('Joins once its open payment is settled')).toBeDefined();
    expect(within(account()).getByRole('status').textContent).toBe(
      'Èkó Nights joins this account once its open payment is settled.',
    );
    expect(within(account()).queryByText(/is on this account now/)).toBeNull();
  });

  it('says a refusal in the question, with Close and no way on', async () => {
    await billing('?state=ba-add-403');

    const ask = screen.getByRole('alertdialog');
    expect(
      within(ask).getByText(
        'Only someone who manages billing in both organisations can add Oduduwa Weddings here. Nothing has changed.',
      ),
    ).toBeDefined();
    expect(
      within(ask)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Close']);
  });

  it('says the leaving organisation is on Free from its renewal, with no way round it', async () => {
    await billing('?state=ba-leave');

    const ask = screen.getByRole('alertdialog', { name: 'Let Acme Events pay separately?' });
    expect(
      within(ask).getByText(
        'From Jan 20, 2027, its next renewal, Acme Events pays on its own, on Free from that date.',
      ),
    ).toBeDefined();
    expect(within(ask).queryByText(/payment method is added/)).toBeNull();
  });

  it('confirms Pay separately, and the side that asked can keep it', async () => {
    await billing('?state=ba-leave');
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(screen.getByRole('button', { name: 'Take Acme Events off this account' }));
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(within(account()).getByText('Pays separately from Jan 20, 2027')).toBeDefined();
    fireEvent.click(
      within(account()).getByRole('button', { name: 'Keep it on this account: Acme Events' }),
    );
    expect(within(account()).queryByText('Pays separately from Jan 20, 2027')).toBeNull();
    expect(
      within(account()).getByText(
        'Acme Events stays on this account. Nothing changes on Jan 20, 2027.',
      ),
    ).toBeDefined();
  });

  it('offers Pay separately only while another organisation would stay to pay', async () => {
    await billing('?state=ba-left');
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(
      within(account()).getByRole('button', { name: 'Pay separately for Lagos Supper Club…' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Take Lagos Supper Club off this account' }),
    );
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(within(account()).getAllByText(/^Pays separately from/)).toHaveLength(2);
    expect(within(account()).queryByRole('button', { name: /^Pay separately for/ })).toBeNull();
  });

  it('names only the organisations staying when this one asks to pay separately', async () => {
    await billing('?state=ba-lines');

    fireEvent.click(
      within(account()).getByRole('button', { name: 'Pay separately for Ìrè Events…' }),
    );

    expect(
      within(screen.getByRole('alertdialog')).getByText(
        'The credits stay on this account, with Lagos Supper Club, which keep them.',
      ),
    ).toBeDefined();
  });

  it('offers the other side nothing to press', async () => {
    await billing('?state=ba-keep-other');

    expect(within(account()).getByText('Pays separately from Jan 20, 2027')).toBeDefined();
    expect(
      within(account()).queryByRole('button', { name: 'Keep it on this account: Acme Events' }),
    ).toBeNull();
  });

  it('says a refused Keep on the card, with no action left on the row', async () => {
    await billing('?state=ba-keep-403');

    expect(within(account()).getByRole('alert').textContent).toContain(
      'Only someone who manages billing in an organisation staying on this account can keep Acme Events on it.',
    );
    expect(
      within(account()).queryByRole('button', { name: 'Keep it on this account: Acme Events' }),
    ).toBeNull();
  });

  it('words a refused Keep for whoever chose Pay separately, not for whose page it is', async () => {
    await billing('?state=ba-keep-403-other');

    expect(within(account()).getByRole('alert').textContent).toContain(
      'Only someone who manages billing in Acme Events can keep it on this account.',
    );
  });

  it('words a refused Keep from the leaving side for a staying organisation that asked', async () => {
    await billing('?state=ba-keep-403-other-acme');

    expect(within(account()).getByRole('alert').textContent).toContain(
      'Only someone who manages billing in an organisation staying on this account can keep Acme Events on it.',
    );
  });

  it('says a join refused for a contract in its own words', async () => {
    await billing('?state=ba-add-409-contract');

    const ask = screen.getByRole('alertdialog');
    expect(within(ask).getByRole('alert').textContent).toContain(
      'Oduduwa Weddings is now paid by invoice under a contract, so it cannot join this account.',
    );
    expect(within(ask).getByRole('button', { name: 'Close' })).toBeDefined();
  });

  it('names each organisation on an invoice list holding several', async () => {
    await billing('?state=invoices-orgs');

    const tax = card('Tax and invoices');
    expect(within(tax).getAllByText('Enterprise · Acme Events').length).toBeGreaterThan(0);
    expect(within(tax).getByText('5,000 credits')).toBeDefined();
  });
});

describe('Pay separately, an organisation on Free (sc-138979)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('asks with no date and no renewal, from now', async () => {
    await billing('?state=ba-free-leave');

    const ask = screen.getByRole('alertdialog', { name: 'Let Ireti Studio pay separately?' });
    expect(within(ask).getByText('Ireti Studio pays on its own from now, on Free.')).toBeDefined();
    expect(
      within(ask).getByText('The credits stay on this account, with its balance.'),
    ).toBeDefined();
    expect(within(ask).queryByText(/renewal|From ,/)).toBeNull();
    expect(within(ask).getByRole('button', { name: 'Keep it on this account' })).toBeDefined();
  });

  it('names the organisations keeping the credits when asked from its own row', async () => {
    await billing('?state=ba-free-leave-self');

    expect(
      within(screen.getByRole('alertdialog')).getByText(
        'The credits stay on this account, with Ìrè Events and Acme Events, which keep them.',
      ),
    ).toBeDefined();
  });

  it('takes the row off at once from another organisation, with nothing to keep', async () => {
    await billing('?state=ba-free-leave');
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(screen.getByRole('button', { name: 'Take Ireti Studio off this account' }));
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(within(account()).getByRole('status').textContent).toBe(
      'Ireti Studio now pays separately.',
    );
    expect(within(account()).queryByText('Ireti Studio')).toBeNull();
    expect(within(account()).queryByText(/^Pays separately from/)).toBeNull();
    expect(
      within(account()).queryByRole('button', { name: /^Keep it on this account/ }),
    ).toBeNull();
    expect(document.activeElement?.textContent).toBe('On this account');
  });

  it('shows the organisation that left its own account, on Free, with no payment method', async () => {
    await billing('?state=ba-free-leave-self');
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(screen.getByRole('button', { name: 'Take Ireti Studio off this account' }));
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(within(account()).getByText('Only this organisation is on this account.')).toBeDefined();
    expect(within(account()).getByRole('status').textContent).toBe(
      'Ireti Studio now pays separately.',
    );
    expect(
      within(card('Payment method')).getByText(
        'No payment method. You’ll add one when you change plan.',
      ),
    ).toBeDefined();
    expect(within(card('Payment method')).queryByText(/^This account’s, shared by/)).toBeNull();
  });

  it('refuses a Keep sent from a page left open, dated the moment it left', async () => {
    await billing('?state=ba-free-keep-409');

    expect(within(account()).getByRole('alert').textContent).toContain(
      'Ireti Studio has paid separately since Dec 1. To pay for it here again, use Add an organisation. Nothing has changed.',
    );
  });

  it('still keeps a paid organisation waiting for its renewal', async () => {
    await billing('?state=ba-leave');

    expect(
      within(screen.getByRole('alertdialog')).getByText(
        'From Jan 20, 2027, its next renewal, Acme Events pays on its own, on Free from that date.',
      ),
    ).toBeDefined();
  });
});
