import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LayersContext } from '../../../layers.ts';
import { openHostedCheckout } from '../../../paddle.ts';
import { TaxInvoices } from './TaxInvoices.tsx';
import { PAGE_SIZE } from './taxInvoices.ts';

vi.mock('../../../paddle.ts', () => ({ openHostedCheckout: vi.fn(async () => undefined) }));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function problem(status: number, body: Record<string, unknown>): Response {
  return new Response(
    JSON.stringify({ type: 'https://soirely.com/errors/x', status, title: 'No', ...body }),
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

const COUNTRIES = [
  { code: 'GB', taxName: 'vat' },
  { code: 'AU', taxName: 'gst' },
];

const NONE = { taxId: null, accountCountryCode: 'GB', countries: COUNTRIES };
const HELD = {
  taxId: { number: 'GB123456789', countryCode: 'GB', taxName: 'vat' },
  accountCountryCode: 'GB',
  countries: COUNTRIES,
};

const invoice = (
  n: number,
  status = 'paid',
  whatFor: Record<string, unknown> = { kind: 'plan', plan: 'enterprise', interval: 'month' },
) => ({
  id: `in_${n}`,
  number: `INV-${n}`,
  issuedAt: '2026-11-02T09:00:00+00:00',
  whatFor,
  total: { amount: 4900, currency: 'USD' },
  status,
});

interface Sent {
  method: string;
  path: string;
  search: string;
  body: unknown;
}

type Answer = (sent: Sent) => Response | Promise<Response>;

function answering(answers: Partial<Record<'tax-id' | 'invoices' | 'pdf' | 'pay', Answer>> = {}) {
  const sent: Sent[] = [];
  const all: Record<string, Answer> = {
    'tax-id': () => json(NONE),
    invoices: () => json({ invoices: [invoice(1)], more: false, any: true }),
    pdf: () => json({ url: 'https://files.example/INV-1.pdf' }),
    pay: () => json({ checkout: { transactionId: 'txn_9' } }),
    ...answers,
  };

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const one: Sent = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      search: url.search,
      body: init?.body == null ? null : JSON.parse(String(init.body)),
    };
    sent.push(one);
    const key = url.pathname.split('/').at(-1)!;

    return all[key]!(one);
  });

  return sent;
}

function show(manages = true, at = '/', cardsLoading = false) {
  const host = document.createElement('div');
  document.body.append(host);

  const tree = (loading: boolean) => (
    <MemoryRouter initialEntries={[at]}>
      <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
        <Link to="#invoices-and-payments">To the list</Link>
        <TaxInvoices organisationId="o1" manages={manages} locale="en" cardsLoading={loading} />
      </LayersContext.Provider>
    </MemoryRouter>
  );
  const shown = render(tree(cardsLoading));

  return { ...shown, cardsLoaded: () => shown.rerender(tree(false)) };
}

async function openForm() {
  fireEvent.click(await screen.findByRole('button', { name: 'Add a tax ID' }));
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(openHostedCheckout).mockClear();
});

describe('Tax and invoices (sc-3940)', () => {
  it('lands a link on the list once the cards above have loaded, and again when pressed on the page (sc-222725)', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    answering();
    const { cardsLoaded } = show(true, '/#invoices-and-payments', true);
    const list = await screen.findByRole('heading', { name: 'Invoices and payments' });
    expect(scrolled).not.toHaveBeenCalled();

    cardsLoaded();
    expect(document.activeElement).toBe(list);
    expect(scrolled).toHaveBeenCalledTimes(1);

    const link = screen.getByRole('link', { name: 'To the list' });
    link.focus();
    fireEvent.click(link);
    expect(document.activeElement).toBe(list);
    expect(scrolled).toHaveBeenCalledTimes(2);
  });

  it('names the organisation on a subscription invoice of an account that pays for several (sc-3944)', async () => {
    answering({
      invoices: () =>
        json({
          invoices: [
            { ...invoice(1), organisation: 'Acme Events' },
            { ...invoice(2, 'paid', { kind: 'credits', count: 5000 }), organisation: null },
          ],
          more: false,
          any: true,
        }),
    });
    show();

    expect(await screen.findByText('Enterprise · Acme Events')).toBeTruthy();
    expect(screen.getByText('5,000 credits')).toBeTruthy();
  });

  it('adds a tax ID the provider accepts, with the account country chosen first', async () => {
    const sent = answering({
      'tax-id': (one) => json(one.method === 'PUT' ? HELD : NONE),
    });
    show();
    await openForm();

    expect((screen.getByLabelText('Country') as HTMLSelectElement).value).toBe('GB');
    fireEvent.change(screen.getByLabelText('Tax ID'), { target: { value: ' GB123456789 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tax ID' }));

    expect(await screen.findByText('GB123456789')).toBeTruthy();
    expect(screen.getByText('VAT')).toBeTruthy();
    expect(screen.getByText('United Kingdom')).toBeTruthy();
    expect(sent.find((one) => one.method === 'PUT')?.body).toEqual({
      countryCode: 'GB',
      number: 'GB123456789',
    });
  });

  it('names what is blank and sends nothing', async () => {
    const sent = answering({ 'tax-id': () => json({ ...NONE, accountCountryCode: 'US' }) });
    show();
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Add tax ID' }));

    expect(screen.getByText('Choose a country.')).toBeTruthy();
    expect(screen.getByText('Enter the tax ID.')).toBeTruthy();
    expect(sent.some((one) => one.method === 'PUT')).toBe(false);
  });

  it('says the number is not recognised, by the tax name of the country chosen', async () => {
    answering({
      'tax-id': (one) =>
        one.method === 'PUT'
          ? problem(422, {
              violations: [{ propertyPath: 'number', code: 'tax_id_rejected', message: 'No' }],
            })
          : json(NONE),
    });
    show();
    await openForm();
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'AU' } });
    fireEvent.change(screen.getByLabelText('Tax ID'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tax ID' }));

    expect(
      await screen.findByText('This GST number is not recognised for the country you chose.'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Tax ID').getAttribute('aria-invalid')).toBe('true');
  });

  it('says the number could not be checked when the provider is silent', async () => {
    answering({
      'tax-id': (one) =>
        one.method === 'PUT' ? problem(503, { reason: 'tax_id_unchecked' }) : json(NONE),
    });
    show();
    await openForm();
    fireEvent.change(screen.getByLabelText('Tax ID'), { target: { value: 'GB1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tax ID' }));

    expect(
      await screen.findByText(
        'The VAT number could not be checked just now. Nothing was saved. Try again in a few minutes.',
      ),
    ).toBeTruthy();
  });

  it('says an add did not work, keeping what was typed, with Add tax ID pressable', async () => {
    let fails = true;
    answering({
      'tax-id': (one) =>
        one.method === 'PUT' ? (fails ? problem(500, {}) : json(HELD)) : json(NONE),
    });
    show();
    await openForm();
    fireEvent.change(screen.getByLabelText('Tax ID'), { target: { value: 'GB123456789' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add tax ID' }));

    expect(await screen.findByText('That did not work. Try again.')).toBeTruthy();
    expect((screen.getByLabelText('Country') as HTMLSelectElement).value).toBe('GB');
    expect((screen.getByLabelText('Tax ID') as HTMLInputElement).value).toBe('GB123456789');
    const add = screen.getByRole('button', { name: 'Add tax ID' });
    expect(add.getAttribute('aria-disabled')).toBe('false');

    fails = false;
    fireEvent.click(add);
    expect(await screen.findByText('GB123456789')).toBeTruthy();
  });

  it('holds the form while the provider checks, and keeps focus on the button', async () => {
    let answer: (response: Response) => void = () => undefined;
    const sent = answering({
      'tax-id': (one) =>
        one.method === 'PUT' ? new Promise<Response>((done) => (answer = done)) : json(NONE),
    });
    show();
    await openForm();
    fireEvent.change(screen.getByLabelText('Tax ID'), { target: { value: 'GB123456789' } });
    const add = screen.getByRole('button', { name: 'Add tax ID' });
    add.focus();
    fireEvent.click(add);

    const checking = await screen.findByRole('button', { name: 'Checking…' });
    expect(checking).toBe(document.activeElement);
    expect(within(checking.closest('form')!).getByRole('status').textContent).toBe('Checking…');
    expect(screen.getByLabelText('Country').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByLabelText('Tax ID').getAttribute('aria-disabled')).toBe('true');
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel.getAttribute('aria-disabled')).toBe('true');

    fireEvent.click(cancel);
    fireEvent.click(checking);
    expect(screen.getByLabelText('Tax ID')).toBeTruthy();
    expect(sent.filter((one) => one.method === 'PUT')).toHaveLength(1);

    answer(json(HELD));
    expect(await screen.findByText('GB123456789')).toBeTruthy();
  });

  it('ends an add with no answer in 10 seconds as could not be checked, and ignores a late one', async () => {
    let answer: (response: Response) => void = () => undefined;
    answering({
      'tax-id': (one) =>
        one.method === 'PUT' ? new Promise<Response>((done) => (answer = done)) : json(NONE),
    });
    show();
    await openForm();
    fireEvent.change(screen.getByLabelText('Tax ID'), { target: { value: 'GB123456789' } });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Add tax ID' }));

    act(() => vi.advanceTimersByTime(9_999));
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(
      screen.getByText(
        'The VAT number could not be checked just now. Nothing was saved. Try again in a few minutes.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add tax ID' })).toBeTruthy();

    vi.useRealTimers();
    answer(json(HELD));
    await act(async () => undefined);
    expect(screen.queryByText('GB123456789')).toBeNull();
  });

  it('holds the ask while it removes: Keep it and Escape do nothing, and it says Removing…', async () => {
    let answer: (response: Response) => void = () => undefined;
    answering({
      'tax-id': (one) =>
        one.method === 'DELETE' ? new Promise<Response>((done) => (answer = done)) : json(HELD),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    const ask = await screen.findByRole('alertdialog');
    expect(within(ask).getByRole('status').textContent).toBe('Removing…');
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it' }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.getByRole('alertdialog')).toBe(ask);

    answer(new Response(null, { status: 204 }));
    expect(await screen.findByText('No tax ID added.')).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('keeps the ask open with a line when a remove did not work, or had no answer in 10 seconds', async () => {
    let silent = false;
    answering({
      'tax-id': (one) =>
        one.method === 'DELETE'
          ? silent
            ? new Promise<Response>(() => undefined)
            : problem(503, {})
          : json(HELD),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    const ask = await screen.findByRole('alertdialog');
    expect(await within(ask).findByText('That did not work. Try again.')).toBeTruthy();
    expect(screen.getByText('GB123456789')).toBeTruthy();

    silent = true;
    vi.useFakeTimers();
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove' }));
    expect(within(ask).queryByText('That did not work. Try again.')).toBeNull();
    act(() => vi.advanceTimersByTime(9_999));
    expect(within(ask).queryByText('That did not work. Try again.')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(within(ask).getByText('That did not work. Try again.')).toBeTruthy();
    expect(screen.getByRole('alertdialog')).toBe(ask);
  });

  it('removes a tax ID once asked, and keeps it on Keep it', async () => {
    const sent = answering({
      'tax-id': (one) =>
        one.method === 'DELETE' ? new Response(null, { status: 204 }) : json(HELD),
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Remove…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.getByText('GB123456789')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(await screen.findByText('No tax ID added.')).toBeTruthy();
    expect(sent.filter((one) => one.method === 'DELETE')).toHaveLength(1);
  });

  it('offers no change to a member who only reads billing', async () => {
    answering({
      'tax-id': () => json(HELD),
      invoices: () => json({ invoices: [invoice(1, 'due')], more: false, any: true }),
    });
    show(false);

    expect(await screen.findByText('GB123456789')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pay now, invoice INV-1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Download invoice INV-1' })).toBeTruthy();
  });

  it('lists invoices, filters them, and shows more by page', async () => {
    const sent = answering({
      invoices: (one) => {
        const query = new URLSearchParams(one.search);
        if (query.get('filter') === 'paid') return json({ invoices: [], more: false, any: true });
        if (query.get('offset') === String(PAGE_SIZE)) {
          return json({ invoices: [invoice(99)], more: false, any: true });
        }

        return json({
          invoices: Array.from({ length: PAGE_SIZE }, (_, n) => invoice(n + 1)),
          more: true,
          any: true,
        });
      },
    });
    show();

    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(PAGE_SIZE + 1);
    expect(within(table).getAllByText('Enterprise, monthly')).toHaveLength(PAGE_SIZE);
    expect(within(table).getAllByText('$49.00')).toHaveLength(PAGE_SIZE);

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('INV-99')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Paid' }));
    expect(await screen.findByText('No invoices match this filter.')).toBeTruthy();
    expect(sent.at(-1)?.search).toContain('filter=paid');
  });

  it('says when the next page did not load, keeps the rows, and loads it on a retry', async () => {
    let fails = 1;
    answering({
      invoices: (one) => {
        const query = new URLSearchParams(one.search);
        if (query.get('offset') === String(PAGE_SIZE)) {
          if (fails-- > 0) return problem(503, { detail: 'Down' });

          return json({ invoices: [invoice(99)], more: false, any: true });
        }

        return json({
          invoices: Array.from({ length: PAGE_SIZE }, (_, n) => invoice(n + 1)),
          more: true,
          any: true,
        });
      },
    });
    show();

    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'More invoices did not load. Try again in a moment.',
    );
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(PAGE_SIZE + 1);

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('INV-99')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('1 more invoice shown.')).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Download invoice INV-99' }),
      ),
    );
  });

  it('clears the failed line when the filter changes', async () => {
    answering({
      invoices: (one) => {
        if (new URLSearchParams(one.search).get('offset') === String(PAGE_SIZE)) {
          return problem(503, { detail: 'Down' });
        }

        return json({
          invoices: Array.from({ length: PAGE_SIZE }, (_, n) => invoice(n + 1)),
          more: true,
          any: true,
        });
      },
    });
    show();

    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await screen.findByRole('alert');

    fireEvent.click(screen.getByRole('button', { name: 'Paid' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says nothing for a next page that fails after the filter changed', async () => {
    let fail: () => void = () => undefined;
    answering({
      invoices: (one) => {
        if (new URLSearchParams(one.search).get('offset') === String(PAGE_SIZE)) {
          return new Promise((settle) => {
            fail = () => settle(problem(503, { detail: 'Down' }));
          });
        }

        return json({
          invoices: Array.from({ length: PAGE_SIZE }, (_, n) => invoice(n + 1)),
          more: true,
          any: true,
        });
      },
    });
    show();

    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Paid' }));
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(4));
    await act(async () => fail());

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
  });

  it('says there are no invoices yet, with no filters', async () => {
    answering({ invoices: () => json({ invoices: [], more: false, any: false }) });
    show();

    expect(
      await screen.findByText('No invoices yet. They’ll appear here after your first payment.'),
    ).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Show' })).toBeNull();
  });

  it('opens the tab in the click, then the PDF in it, and closes it and says so on the row when it cannot', async () => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() };
    const opened = vi.spyOn(window, 'open').mockImplementation(() => tab as unknown as Window);
    let fails = true;
    answering({
      pdf: () => (fails ? problem(503, {}) : json({ url: 'https://files.example/1.pdf' })),
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Download invoice INV-1' }));
    expect(opened).toHaveBeenCalledWith('', '_blank');
    expect(
      await screen.findByText('This invoice could not be downloaded. Try again.'),
    ).toBeTruthy();
    expect(tab.close).toHaveBeenCalledTimes(1);

    fails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Download invoice INV-1' }));
    expect(opened).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(tab.location.href).toBe('https://files.example/1.pdf'));
    expect(tab.opener).toBeNull();
    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('This invoice could not be downloaded. Try again.')).toBeNull();
  });

  it('closes the tab and says so on the row when no PDF comes within 10 seconds, and ignores a late one', async () => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockImplementation(() => tab as unknown as Window);
    let answer: (response: Response) => void = () => undefined;
    answering({ pdf: () => new Promise<Response>((done) => (answer = done)) });
    show();
    const download = await screen.findByRole('button', { name: 'Download invoice INV-1' });
    vi.useFakeTimers();
    fireEvent.click(download);

    act(() => vi.advanceTimersByTime(9_999));
    expect(tab.close).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(screen.getByText('This invoice could not be downloaded. Try again.')).toBeTruthy();

    vi.useRealTimers();
    answer(json({ url: 'https://files.example/1.pdf' }));
    await act(async () => undefined);
    expect(tab.location.href).toBe('');
    expect(screen.getByText('This invoice could not be downloaded. Try again.')).toBeTruthy();
  });

  it('opens nothing in its own tab when the tab was refused and no PDF comes within 10 seconds', async () => {
    vi.spyOn(window, 'open').mockImplementation(() => null);
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      assign,
    } as Location);
    let answer: (response: Response) => void = () => undefined;
    answering({ pdf: () => new Promise<Response>((done) => (answer = done)) });
    show();
    const download = await screen.findByRole('button', { name: 'Download invoice INV-1' });
    vi.useFakeTimers();
    fireEvent.click(download);

    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByText('This invoice could not be downloaded. Try again.')).toBeTruthy();

    vi.useRealTimers();
    answer(json({ url: 'https://files.example/1.pdf' }));
    await act(async () => undefined);
    expect(assign).not.toHaveBeenCalled();
  });

  it('keeps the filter it showed when the filtered page does not load', async () => {
    answering({
      invoices: (one) =>
        new URLSearchParams(one.search).get('filter') === 'paid'
          ? problem(503, {})
          : json({ invoices: [invoice(1)], more: false, any: true }),
    });
    show();

    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Paid' }));
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(3));
    await act(async () => undefined);
    expect(screen.getByRole('button', { name: 'Paid' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('pays a due invoice through the provider checkout', async () => {
    answering({
      invoices: () =>
        json({
          invoices: [invoice(1, 'due'), invoice(2, 'failed'), invoice(3)],
          more: false,
          any: true,
        }),
    });
    show();

    expect(await screen.findByRole('button', { name: 'Pay now, invoice INV-2' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pay now, invoice INV-3' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pay now, invoice INV-1' }));

    await waitFor(() => expect(vi.mocked(openHostedCheckout).mock.calls[0]?.[0]).toBe('txn_9'));
  });

  it('keeps five columns: Number under Date, Pay now under Status (sc-118807)', async () => {
    answering({
      invoices: () => json({ invoices: [invoice(1, 'failed')], more: false, any: true }),
    });
    show();

    const pay = await screen.findByRole('button', { name: 'Pay now, invoice INV-1' });
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(5);
    const cells = within(pay.closest('tr')!).getAllByRole('cell');
    expect(cells[0]?.textContent).toContain('INV-1');
    expect(cells[3]?.contains(pay)).toBe(true);
  });

  it('says so under the row when Pay now cannot open the payment, leaving its status, and clears it on the next press', async () => {
    let refuses = true;
    answering({
      invoices: () => json({ invoices: [invoice(1, 'due')], more: false, any: true }),
      pay: () => (refuses ? problem(503, {}) : json({ checkout: { transactionId: 'txn_9' } })),
    });
    show();

    const pay = await screen.findByRole('button', { name: 'Pay now, invoice INV-1' });
    fireEvent.click(pay);
    const line = await screen.findByRole('alert');
    expect(line.textContent).toBe('This invoice could not be opened for payment. Try again.');
    expect(screen.getByText('Due')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pay now, invoice INV-1' })).toBe(pay);

    refuses = false;
    fireEvent.click(pay);
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(vi.mocked(openHostedCheckout).mock.calls[0]?.[0]).toBe('txn_9'));
  });

  it('says so too when the provider’s payment page does not load', async () => {
    vi.mocked(openHostedCheckout).mockRejectedValueOnce(new Error('Paddle.js did not load'));
    answering({
      invoices: () => json({ invoices: [invoice(1, 'failed')], more: false, any: true }),
    });
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Pay now, invoice INV-1' }));
    expect(
      await screen.findByText('This invoice could not be opened for payment. Try again.'),
    ).toBeTruthy();
    expect(screen.getByText('Failed')).toBeTruthy();
  });

  it('names what each invoice is for, and offers a contract’s no Pay now', async () => {
    answering({
      invoices: () =>
        json({
          invoices: [
            invoice(1, 'due', { kind: 'contract' }),
            invoice(2, 'paid', { kind: 'plan', plan: 'enterprise', interval: 'month' }),
            invoice(3, 'paid', { kind: 'plan', plan: 'enterprise', interval: 'year' }),
            invoice(4, 'paid', { kind: 'credits', count: 5000 }),
            invoice(5, 'due', { kind: 'item', name: 'Onboarding session' }),
          ],
          more: false,
          any: true,
        }),
    });
    show();

    const table = await screen.findByRole('table');
    expect(
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.querySelectorAll('td')[1]?.textContent),
    ).toEqual([
      'Enterprise contract',
      'Enterprise, monthly',
      'Enterprise, yearly',
      '5,000 credits',
      'Onboarding session',
    ]);
    expect(screen.queryByRole('button', { name: 'Pay now, invoice INV-1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Pay now, invoice INV-5' })).toBeTruthy();
  });

  it('keeps the download on a Cancelled renewal and Pay now on a Failed renewal', async () => {
    answering({
      invoices: () =>
        json({ invoices: [invoice(1, 'cancelled'), invoice(2, 'failed')], more: false, any: true }),
    });
    show();

    const cancelled = within(await screen.findByRole('row', { name: /INV-1/ }));
    expect(cancelled.getByText('Cancelled')).toBeTruthy();
    expect(cancelled.getByRole('button', { name: /download/i })).toBeTruthy();
    expect(cancelled.queryByRole('button', { name: /pay now/i })).toBeNull();
    const failed = within(screen.getByRole('row', { name: /INV-2/ }));
    expect(failed.getByText('Failed')).toBeTruthy();
    expect(failed.getByRole('button', { name: /pay now/i })).toBeTruthy();
  });

  it('offers Try again when the card does not load', async () => {
    let fails = true;
    answering({ 'tax-id': () => (fails ? problem(500, {}) : json(NONE)) });
    show();

    expect(await screen.findByText('Tax and invoices did not load.')).toBeTruthy();
    fails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No tax ID added.')).toBeTruthy();
  });
});
