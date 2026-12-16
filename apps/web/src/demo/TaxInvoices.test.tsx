import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { A_STATES } from './planBillingA.ts';
import {
  SAMPLE_INVOICES,
  TI_PAGES,
  TI_STATES,
  amount,
  filtered,
  invoiceDate,
  rowOf,
  startCountry,
  taxCountries,
} from './taxInvoices.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const ANSWER = { timeout: 4000 };

async function billing(query: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/settings/plan-and-billing${query}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Plan and billing' }, FIRST_LOAD);
}

const taxCard = () =>
  screen
    .getByRole('heading', { level: 2, name: 'Tax and invoices' })
    .closest('section') as HTMLElement;

describe('Tax and invoices (sc-3940): the sample', () => {
  it('links every state, each one an A state of Plan and billing', () => {
    const linked = TI_PAGES.flatMap((page) => page.states.map((one) => one.to));

    for (const state of TI_STATES) {
      expect(A_STATES).toContain(state);
      expect(linked.some((to) => to.includes(`state=${state}`))).toBe(true);
    }
  });

  it('lists only countries that offer a tax ID, in the reader’s order, the account’s chosen when it offers one', () => {
    const names = taxCountries('en-US').map((one) => one.name);

    expect(names).not.toContain('United States');
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en-US')));
    expect(startCountry('AU')).toBe('AU');
    expect(startCountry('US')).toBe('');
  });

  it('gives a country with no row the default row: USD, with tax, no tax ID, sold', () => {
    expect(rowOf('JP')).toEqual({
      currency: 'USD',
      taxName: 'salesTax',
      withTax: true,
      taxId: false,
      sold: true,
    });
  });

  it('filters due or failed, and paid without the refunded', () => {
    expect(filtered(SAMPLE_INVOICES, 'open').map((one) => one.status)).toEqual(['due', 'failed']);
    expect(filtered(SAMPLE_INVOICES, 'paid').every((one) => one.status === 'paid')).toBe(true);
    expect(SAMPLE_INVOICES.length).toBeGreaterThan(20);
  });

  it('writes the date with its year', () => {
    expect(invoiceDate('2025-07-02', 'en-US')).toBe('Jul 2, 2025');
  });

  it('writes an amount in the shown language’s number tag, never the browser’s region (sc-39398)', () => {
    expect(amount(273.9, 'USD', 'en-GB')).toBe('$273.90');
    expect(amount(49, 'AUD', 'en-GB')).toBe('A$49.00');
  });
});

describe('Tax and invoices (sc-3940): the card', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('sits below Payment method, with no tax ID and Add a tax ID for an Owner', async () => {
    await billing('?state=tax-none');

    const headings = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);
    expect(headings.indexOf('Tax and invoices')).toBe(headings.indexOf('Payment method') + 1);
    expect(within(taxCard()).getByText('No tax ID added.')).toBeDefined();
    fireEvent.click(within(taxCard()).getByRole('button', { name: 'Add a tax ID' }));

    expect(within(taxCard()).queryByRole('button', { name: 'Add a tax ID' })).toBeNull();
    const country = within(taxCard()).getByLabelText('Country') as HTMLSelectElement;
    expect(country.value).toBe('AU');
    expect(document.activeElement).toBe(country);
  });

  it('checks both fields at the field before sending', async () => {
    await billing('?state=tax-form');

    fireEvent.change(within(taxCard()).getByLabelText('Country'), { target: { value: '' } });
    fireEvent.click(within(taxCard()).getByRole('button', { name: 'Add tax ID' }));

    expect(within(taxCard()).getByText('Choose a country.')).toBeDefined();
    expect(within(taxCard()).getByText('Enter the tax ID.')).toBeDefined();
    expect(document.activeElement).toBe(within(taxCard()).getByLabelText('Country'));
  });

  it('holds the form while it checks, then shows the labelled values', async () => {
    await billing('?state=tax-form');

    fireEvent.change(within(taxCard()).getByLabelText('Tax ID'), {
      target: { value: '51 824 753 556' },
    });
    const add = within(taxCard()).getByRole('button', { name: 'Add tax ID' });
    add.focus();
    fireEvent.click(add);

    expect(add.textContent).toBe('Checking…');
    expect(add.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(add);
    expect(
      within(taxCard()).getByRole('button', { name: 'Cancel' }).getAttribute('aria-disabled'),
    ).toBe('true');
    expect((within(taxCard()).getByLabelText('Tax ID') as HTMLInputElement).readOnly).toBe(true);
    expect(await within(taxCard()).findByText('51 824 753 556', {}, ANSWER)).toBeDefined();
    expect(within(taxCard()).getByText('GST')).toBeDefined();
    expect(within(taxCard()).getByText('Australia')).toBeDefined();
    expect(within(taxCard()).getByRole('button', { name: 'Remove…' })).toBeDefined();
  });

  it('gives focus back to Add tax ID when a stand-in fails the check, and holds the next check too', async () => {
    await billing('?state=tax-checking');

    const failed = within(taxCard()).getByRole('button', { name: 'The connection fails' });
    failed.focus();
    fireEvent.click(failed);

    expect(within(taxCard()).getByRole('alert').textContent).toBe('That did not work. Try again.');
    const add = within(taxCard()).getByRole('button', { name: 'Add tax ID' });
    expect(document.activeElement).toBe(add);
    fireEvent.click(add);

    expect(add.textContent).toBe('Checking…');
    await new Promise((done) => window.setTimeout(done, 1500));
    expect(add.textContent).toBe('Checking…');
    fireEvent.click(within(taxCard()).getByRole('button', { name: 'It rejects the number' }));
    expect(within(taxCard()).getByLabelText('Tax ID').getAttribute('aria-invalid')).toBe('true');
  });

  it('says a rejected number at the field, with the tax’s name', async () => {
    await billing('?state=tax-rejected');

    expect(
      within(taxCard()).getByText('This GST number is not recognised for the country you chose.'),
    ).toBeDefined();
    expect(within(taxCard()).getByLabelText('Tax ID').getAttribute('aria-invalid')).toBe('true');
  });

  it('keeps what was typed when it could not be checked, or did not work', async () => {
    await billing('?state=tax-unchecked');

    expect(within(taxCard()).getByRole('alert').textContent).toBe(
      'The GST number could not be checked just now. Nothing was saved. Try again in a few minutes.',
    );
    expect((within(taxCard()).getByLabelText('Tax ID') as HTMLInputElement).value).toBe(
      '51 824 753 556',
    );
  });

  it('carries the tax ID it holds to Compare plans, so the plans are priced for the same buyer', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/settings/plan-and-billing?state=tax-form'],
    });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1, name: 'Plan and billing' }, FIRST_LOAD);
    fireEvent.click(screen.getByRole('button', { name: 'Change plan' }));
    expect(router.state.location.search).toBe('?state=compare_enterprise');

    await router.navigate('/demo/settings/plan-and-billing?state=tax-form');
    await screen.findByRole('heading', { level: 2, name: 'Tax and invoices' }, FIRST_LOAD);
    fireEvent.change(within(taxCard()).getByLabelText('Tax ID'), {
      target: { value: '51 824 753 556' },
    });
    fireEvent.click(within(taxCard()).getByRole('button', { name: 'Add tax ID' }));
    await within(taxCard()).findByRole('button', { name: 'Remove…' }, ANSWER);
    fireEvent.click(screen.getByRole('button', { name: 'Change plan' }));
    expect(router.state.location.search).toBe('?state=compare_enterprise&taxid=1');
  });

  it('asks before removing, holds Keep it and Escape while it removes, then reads No tax ID added', async () => {
    await billing('?state=tax-remove');

    const ask = screen.getByRole('alertdialog', { name: 'Remove this tax ID?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove' }));

    expect(within(ask).getByRole('button', { name: 'Removing…' })).toBeDefined();
    expect(within(ask).getByRole('button', { name: 'Keep it' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    fireEvent.keyDown(ask, { key: 'Escape' });
    expect(screen.getByRole('alertdialog', { name: 'Remove this tax ID?' })).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'It removes the tax ID' }));

    expect(await within(taxCard()).findByText('No tax ID added.', {}, ANSWER)).toBeDefined();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('ends a held remove with no answer as did not work, focus on Remove, and Remove again removes', async () => {
    await billing('?state=tax-remove');

    const ask = screen.getByRole('alertdialog', { name: 'Remove this tax ID?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove' }));
    const none = within(ask).getByRole('button', { name: 'No answer comes' });
    none.focus();
    fireEvent.click(none);

    expect(within(ask).getByText('That did not work. Try again.')).toBeDefined();
    const again = within(ask).getByRole('button', { name: 'Remove' });
    await waitFor(() => expect(document.activeElement).toBe(again));
    fireEvent.keyDown(ask, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('ends a Remove pressed again after a failure as removed', async () => {
    await billing('?state=tax-remove-failed');

    const ask = screen.getByRole('alertdialog', { name: 'Remove this tax ID?' });
    expect(within(ask).getByText('That did not work. Try again.')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove' }));

    expect(await within(taxCard()).findByText('No tax ID added.', {}, ANSWER)).toBeDefined();
  });

  it('lists 20 invoices, newest first, then Show more until there are no more', async () => {
    await billing('?state=invoices');

    const rows = () => within(taxCard()).getAllByRole('button', { name: /^Download invoice / });
    expect(rows()).toHaveLength(20);
    expect(within(taxCard()).getByText('Nov 2, 2026')).toBeDefined();
    for (const word of ['Paid', 'Due', 'Failed']) {
      expect(within(taxCard()).getAllByText(word).length).toBeGreaterThan(0);
    }
    expect(within(taxCard()).getAllByRole('button', { name: /^Pay now, invoice / })).toHaveLength(
      2,
    );
    fireEvent.click(within(taxCard()).getByRole('button', { name: 'Show more' }));

    await waitFor(() => expect(rows()).toHaveLength(SAMPLE_INVOICES.length), ANSWER);
    expect(within(taxCard()).getByText('Refunded')).toBeDefined();
    expect(within(taxCard()).queryByRole('button', { name: 'Show more' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(rows()[20]), ANSWER);
    expect(within(taxCard()).getByRole('status', { name: '' }).textContent).toBe(
      `${SAMPLE_INVOICES.length - 20} more invoices shown.`,
    );
  });

  it('says when the next page did not load, keeps Show more, and loads on the next press', async () => {
    await billing('?state=invoices-more-failed');

    const rows = () => within(taxCard()).getAllByRole('button', { name: /^Download invoice / });
    fireEvent.click(within(taxCard()).getByRole('button', { name: 'Show more' }));

    expect((await within(taxCard()).findByRole('alert', {}, ANSWER)).textContent).toBe(
      'More invoices did not load. Try again in a moment.',
    );
    expect(rows()).toHaveLength(20);

    fireEvent.click(within(taxCard()).getByRole('button', { name: 'Show more' }));

    await waitFor(() => expect(rows()).toHaveLength(SAMPLE_INVOICES.length), ANSWER);
    expect(within(taxCard()).queryByRole('alert')).toBeNull();
  });

  it('applies a filter to every invoice, and says when none match with the filters kept', async () => {
    await billing('?state=invoices-filter-empty');

    expect(within(taxCard()).getByText('No invoices match this filter.')).toBeDefined();
    const all = within(taxCard()).getByRole('button', { name: 'All' });
    expect(all.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(all);
    expect(within(taxCard()).queryByText('No invoices match this filter.')).toBeNull();
  });

  it('shows no filters on an empty list', async () => {
    await billing('?state=invoices-empty');

    expect(
      within(taxCard()).getByText('No invoices yet. They’ll appear here after your first payment.'),
    ).toBeDefined();
    expect(within(taxCard()).queryByRole('group', { name: 'Show' })).toBeNull();
  });

  it('says on the row when a download failed, Download still there', async () => {
    await billing('?state=download-failed');

    const first = SAMPLE_INVOICES[0]?.number ?? '';
    expect(within(taxCard()).getByRole('alert').textContent).toBe(
      'This invoice could not be downloaded. Try again.',
    );
    expect(
      within(taxCard()).getByRole('button', { name: `Download invoice ${first}` }),
    ).toBeDefined();
  });

  it('says on the row when Pay now could not open the payment, and Pay now again clears it', async () => {
    await billing('?state=pay-failed');

    const first = SAMPLE_INVOICES[0]?.number ?? '';
    expect(within(taxCard()).getByRole('alert').textContent).toBe(
      'This invoice could not be opened for payment. Try again.',
    );
    fireEvent.click(within(taxCard()).getByRole('button', { name: `Pay now, invoice ${first}` }));
    expect(within(taxCard()).queryByRole('alert')).toBeNull();
  });

  it('names every kind of invoice, and gives a contract’s no Pay now', async () => {
    await billing('?state=invoices-kinds');

    for (const what of [
      'Enterprise contract',
      'Enterprise, monthly',
      'Onboarding session',
      '5,000 credits',
      'Enterprise, yearly',
    ]) {
      expect(within(taxCard()).getAllByText(what).length).toBeGreaterThan(0);
    }
    expect(
      within(taxCard()).queryByRole('button', { name: 'Pay now, invoice SOI-2026-0152' }),
    ).toBeNull();
    expect(
      within(taxCard()).getByRole('button', { name: 'Pay now, invoice SOI-2026-0149' }),
    ).toBeDefined();
  });

  it('reads a card renewal cancelled for a contract Cancelled, with no Pay now (sc-174735)', async () => {
    await billing('?state=invoices-contract-cancelled');

    const table = within(taxCard()).getByRole('table');
    const cancelled = within(table).getByText('SOI-2026-0152').closest('tr');
    if (cancelled == null) throw new Error('no row for SOI-2026-0152');
    expect(within(cancelled).getByText('Cancelled')).toBeDefined();
    expect(within(cancelled).getByText('Enterprise, monthly')).toBeDefined();
    expect(within(cancelled).getAllByRole('button')).toHaveLength(1);
    expect(
      within(taxCard()).queryByRole('button', { name: 'Pay now, invoice SOI-2026-0152' }),
    ).toBeNull();
    expect(
      within(taxCard()).getByRole('button', { name: 'Pay now, invoice SOI-2026-0145' }),
    ).toBeDefined();
    for (const status of ['Paid', 'Due', 'Failed', 'Refunded']) {
      expect(within(table).getAllByText(status).length).toBeGreaterThan(0);
    }
  });

  it('keeps a Cancelled payment out of Due or failed, since nothing is owed (sc-174735)', async () => {
    await billing('?state=invoices-contract-cancelled');

    fireEvent.click(within(taxCard()).getByRole('button', { name: 'Due or failed' }));

    const table = within(taxCard()).getByRole('table');
    expect(within(table).getByText('SOI-2026-0145')).toBeDefined();
    expect(within(table).queryByText('SOI-2026-0152')).toBeNull();
  });

  it('keeps five columns at 1280: Number under Date, Pay now under Status (sc-118807)', async () => {
    await billing('?state=invoices-kinds');

    const table = within(taxCard()).getByRole('table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(5);
    const failed = within(table).getByText('SOI-2026-0149').closest('tr');
    if (failed == null) throw new Error('no row for SOI-2026-0149');
    const cells = within(failed).getAllByRole('cell');
    expect(cells[0]?.textContent).toContain('SOI-2026-0149');
    expect(
      within(cells[3] as HTMLElement).getByRole('button', {
        name: 'Pay now, invoice SOI-2026-0149',
      }),
    ).toBeDefined();
  });

  it('reads the product’s French, Payer under Échouée (sc-118807)', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/settings/plan-and-billing?state=invoices-kinds&lang=fr'],
    });
    render(<RouterProvider router={router} />);
    const heading = await screen.findByRole(
      'heading',
      { level: 2, name: 'Taxes et factures' },
      FIRST_LOAD,
    );
    const card = heading.closest('section') as HTMLElement;

    const pay = within(card).getByRole('button', {
      name: 'Payer maintenant la facture SOI-2026-0149',
    });
    expect(pay.textContent).toBe('Payer');
    expect(within(card).getByRole('columnheader', { name: 'Objet' })).toBeDefined();
  });

  it('shows no control on the card that did not load, and Try again loads it', async () => {
    await billing('?state=tax-invoices-failed');

    expect(within(taxCard()).getByRole('alert').textContent).toContain(
      'Tax and invoices did not load.',
    );
    expect(
      within(taxCard()).queryByRole('button', { name: /Download|Pay now|Remove/u }),
    ).toBeNull();
    fireEvent.click(within(taxCard()).getByRole('button', { name: 'Try again' }));
    expect(await within(taxCard()).findByText('51 824 753 556', {}, ANSWER)).toBeDefined();
  });

  it('gives billing.read the values and the list, with Download and no change control', async () => {
    await billing('?state=billing-read&as=julien');

    expect(within(taxCard()).getByText('51 824 753 556')).toBeDefined();
    expect(within(taxCard()).queryByRole('button', { name: 'Remove…' })).toBeNull();
    expect(within(taxCard()).queryByRole('button', { name: /^Pay now/u })).toBeNull();
    expect(within(taxCard()).getAllByRole('button', { name: /^Download invoice / })).toHaveLength(
      20,
    );
  });
});
