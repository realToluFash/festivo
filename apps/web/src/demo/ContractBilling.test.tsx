import { fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function open(path: string, heading: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/${path}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { name: heading }, FIRST_LOAD);
}

describe('Plan and billing on a contract (sc-613)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('shows the contract, the invoices and no banner when paid', async () => {
    await open('settings/plan-and-billing/contract?state=paid', 'Plan and billing');

    expect(screen.getByText('Net 30')).toBeDefined();
    expect(screen.getByText('PO-2026-0412')).toBeDefined();
    expect(screen.getAllByText('Paid')).toHaveLength(2);
    expect(screen.queryByText(/overdue/u)).toBeNull();
  });

  it('shows the banner overdue, and takes it away when Paddle reports it paid', async () => {
    await open('settings/plan-and-billing/contract?state=overdue', 'Plan and billing');

    expect(screen.getByText(/is 2 days overdue/u).closest('.ro-banner')).not.toBeNull();
    expect(screen.getByText('Past due · 2 days')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Webhook: Paddle reports it paid' }));
    expect(screen.queryByText(/is 2 days overdue/u)).toBeNull();
  });

  it('marks the plan Payment overdue, then Read-only, as the product does', async () => {
    await open('settings/plan-and-billing/contract?state=overdue', 'Plan and billing');

    expect(screen.getByText('Payment overdue').closest('.pb-status')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Day 31 begins: read-only' }));
    expect(screen.queryByText('Payment overdue')).toBeNull();
    expect(screen.getByText('Read-only').closest('.pb-status')).not.toBeNull();
  });

  it('marks nothing on a paid contract', async () => {
    await open('settings/plan-and-billing/contract?state=paid', 'Plan and billing');

    expect(document.querySelector('.pb-status')).toBeNull();
  });

  it('turns to sc-3937’s words on day 31', async () => {
    await open('settings/plan-and-billing/contract?state=overdue', 'Plan and billing');
    fireEvent.click(screen.getByRole('button', { name: 'Day 31 begins: read-only' }));

    expect(
      screen
        .getByText('Read-only until the payment is made. Live events are running normally.')
        .closest('.ro-banner'),
    ).not.toBeNull();
  });

  it('says the term is ending only in the ending state', async () => {
    await open('settings/plan-and-billing/contract?state=ending', 'Plan and billing');

    expect(screen.getByText('Ends in 30 days')).toBeDefined();
  });

  it('says nothing of the term’s end when read-only', async () => {
    await open('settings/plan-and-billing/contract?state=read_only', 'Plan and billing');

    expect(screen.queryByText(/^Ends /u)).toBeNull();
  });

  it('says on the row when a download failed, Download still there', async () => {
    await open('settings/plan-and-billing/contract?state=download_failed', 'Plan and billing');

    const line = screen.getByRole('alert');
    expect(line.textContent).toBe('This invoice could not be downloaded. Try again.');
    const again = screen.getByRole('button', { name: /^Download the invoice of 30 Sept? 2026$/u });
    fireEvent.click(again);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('prices the contract for the term', async () => {
    await open('settings/plan-and-billing/contract?state=paid', 'Plan and billing');

    expect(screen.getByText(/ for the term$/u)).toBeDefined();
  });

  it('shows no banner to a Member', async () => {
    await open('settings/plan-and-billing/contract?state=overdue&as=ana', 'Events');

    expect(screen.queryByText(/overdue/u)).toBeNull();
  });
});

describe('the staff contract form (sc-613)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('preselects Net 30 and sends nothing while a check fails', async () => {
    await open('support/contract?state=blank', 'Put Ire Events on Enterprise');

    expect((screen.getByRole('radio', { name: /Net 30/u }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    expect(screen.getByText('Enter the date the term starts.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Term starts'));
    expect(screen.queryByRole('button', { name: 'Paddle refuses it' })).toBeNull();
  });

  it('draws its fields, choices and buttons in the desk’s styles, which reach only inside .desk (sc-197107)', async () => {
    await open('support/contract?state=filled', 'Put Ire Events on Enterprise');

    for (const part of [
      screen.getByLabelText('Term starts'),
      screen.getByRole('radio', { name: /Net 30/u }),
      screen.getByRole('button', { name: 'Add another contact' }),
    ]) {
      expect(part.closest('.desk')).not.toBeNull();
    }
  });

  it('refuses a founding discount the offer does not cover, and accepts another reason (sc-197107)', async () => {
    await open('support/contract?state=founding_refused', 'Put Ire Events on Enterprise');
    const reason = screen.getByLabelText('Reason for the discount');

    expect(reason.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText(/Founding customer cannot be the reason/u)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    expect(screen.queryByRole('button', { name: 'Paddle accepts the invoice' })).toBeNull();
    fireEvent.change(reason, { target: { value: 'Agreed by Folake Adeyemi on 2 April' } });
    expect(screen.queryByText(/Founding customer cannot be the reason/u)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    expect(screen.getByRole('button', { name: 'Paddle accepts the invoice' })).toBeDefined();
  });

  it('refuses Founding customer at 30% on a contract the offer covers, and saves it at 40% (sc-197107)', async () => {
    await open('support/contract?state=founding_not_forty', 'Put Ire Events on Enterprise');

    expect(screen.getByLabelText('Reason for the discount').getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(screen.getByText(/The founding offer is 40% off/u)).toBeDefined();
    fireEvent.change(screen.getByLabelText('Discount, %'), { target: { value: '40' } });
    expect(screen.queryByText(/The founding offer is 40% off/u)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    expect(screen.getByRole('button', { name: 'Paddle accepts the invoice' })).toBeDefined();
  });

  it('shows Paddle’s refusal with nothing saved', async () => {
    await open('support/contract?state=filled', 'Put Ire Events on Enterprise');
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    fireEvent.click(screen.getByRole('button', { name: 'Paddle refuses it' }));

    expect(screen.getByRole('alert').textContent).toContain('Nothing was saved.');
  });

  it('says a failure in Soirely is not Paddle’s, and keeps what was typed', async () => {
    await open('support/contract?state=filled', 'Put Ire Events on Enterprise');
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    fireEvent.click(screen.getByRole('button', { name: 'Soirely fails: a 500, or no answer' }));
    const line = screen.getByRole('alert').textContent;

    expect(line).toContain('Saving did not finish');
    expect(line).toContain('Save again without changing anything');
    expect(line).toContain('If Paddle issued Ire Events an invoice');
    expect(line).not.toContain('look in Paddle');
    expect(line).not.toContain('Paddle refused');
    expect(line).not.toContain('Nothing was saved');
    expect((screen.getByLabelText('Reason for this change') as HTMLInputElement).value).toContain(
      'Renewal signed',
    );
    fireEvent.change(screen.getByLabelText('Price for the term, in USD'), {
      target: { value: '2400' },
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opens on the failed line in French, with its no-break space', async () => {
    await open('support/contract?state=failed&lang=fr', 'Put Ire Events on Enterprise');
    const line = screen.getByRole('alert').querySelector('p');

    expect(line?.getAttribute('lang')).toBe('fr');
    expect(line?.textContent).toContain('jusqu’au bout\u00a0: un problème');
    expect(line?.textContent).toContain('modifier\u00a0: le contrat');
    expect(line?.textContent).toContain('une facture à l’organisation Ire Events lors');
  });

  it('says the invoice was cancelled when Soirely fails after Paddle issued it, and keeps what was typed', async () => {
    await open('support/contract?state=filled', 'Put Ire Events on Enterprise');
    fireEvent.click(screen.getByRole('button', { name: 'Save the contract' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Soirely fails after Paddle issued the invoice, and cancels it',
      }),
    );
    const line = screen.getByRole('alert').textContent;

    expect(line).toContain('the contract was not saved');
    expect(line).toContain('Paddle had already sent Ire Events the invoice');
    expect(line).toContain('nothing is due on it');
    expect(line).not.toContain('Paddle refused');
    expect((screen.getByLabelText('Reason for this change') as HTMLInputElement).value).toContain(
      'Renewal signed',
    );
    fireEvent.change(screen.getByLabelText('Price for the term, in USD'), {
      target: { value: '2400' },
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opens on the cancelled line in Spanish, in its own voice', async () => {
    await open('support/contract?state=cancelled&lang=es', 'Put Ire Events on Enterprise');
    const line = screen.getByRole('alert').querySelector('p');

    expect(line?.getAttribute('lang')).toBe('es');
    expect(line?.textContent).toContain(
      'la factura a Ire Events, así que la factura se ha anulado',
    );
  });

  it('keeps the no-break space before the colon in the French cancelled line', async () => {
    await open('support/contract?state=cancelled&lang=fr', 'Put Ire Events on Enterprise');
    const line = screen.getByRole('alert').querySelector('p');

    expect(line?.textContent).toContain(
      'l’organisation Ire Events\u00a0: cette facture a donc été annulée',
    );
  });

  it('shows both refusals and the counter in the invalid state', async () => {
    await open('support/contract?state=invalid', 'Put Ire Events on Enterprise');

    expect(
      screen.getByText('Enter a discount above 0 and below 100, or leave it empty.'),
    ).toBeDefined();
    const counter = screen.getByText('104 of 100 characters · 4 too many');
    const po = screen.getByLabelText('Purchase order number');

    expect(po.getAttribute('aria-describedby')?.split(' ')).toContain(counter.id);
  });
});

describe('the contract emails (sc-613)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('carries the amount, the PO number and the due date as plain lines', async () => {
    await open('contract-email?state=overdue', 'Your invoice for $2,490.00 is 7 days overdue');

    expect(screen.getByText('Amount: $2,490.00')).toBeDefined();
    expect(screen.getByText('Purchase order: PO-2026-0412')).toBeDefined();
    expect(screen.getByText('Due: 30 Oct 2026')).toBeDefined();
    expect(screen.getByText(/Live events keep running/u)).toBeDefined();
  });
});
