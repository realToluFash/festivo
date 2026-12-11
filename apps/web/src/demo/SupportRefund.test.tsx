import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/support/billing?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Billing' }, FIRST_LOAD);
}

function payments() {
  const card = screen
    .getByRole('heading', { level: 2, name: 'Payments and invoices' })
    .closest('section');
  if (card == null) throw new Error('no Payments and invoices card');

  return within(card);
}

describe('Refunds on Billing in the support console (sc-147456)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('asks Paddle for $60 and shows Refund requested, with no Refund, until the webhook', async () => {
    await open('refund');

    const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const card = payments();
    expect(card.getByText('Refund requested · $60')).toBeDefined();
    expect(card.queryByRole('button', { name: 'Refund invoice 2026-10-0291…' })).toBeNull();
    expect(
      card.getByText(
        'Asked Paddle for a refund of $60 of invoice 2026-10-0291 · Soirely support · Reason: Charged twice when the card was updated on 14 Oct, ticket 4262',
      ),
    ).toBeDefined();

    fireEvent.click(card.getByRole('button', { name: 'Paddle confirms it' }));
    expect(payments().getByText('Partly refunded · $60')).toBeDefined();
    expect(payments().getByRole('button', { name: 'Refund invoice 2026-10-0291…' })).toBeDefined();
  });

  it('refuses an amount above what is left and a missing reason, and asks nothing', async () => {
    await open('refundInvalid');

    const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
    expect(
      within(dialog).getByText('Enter $249 or less: that is what is left unrefunded.'),
    ).toBeDefined();
    expect(within(dialog).getByText('Enter the reason.')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));
    expect(screen.getByRole('dialog', { name: 'Refund invoice 2026-10-0291' })).toBeDefined();
  });

  it('shows Paddle’s reason when it refuses on asking, and changes nothing', async () => {
    await open('refundRefused');

    const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-11-0377' });
    expect(within(dialog).getByRole('alert').textContent).toContain(
      'This transaction has a chargeback in progress and cannot be refunded.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(payments().getAllByText('Paid').length).toBe(2);
  });

  it('offers Refund again after Paddle declines one by webhook', async () => {
    await open('refundDeclined');

    const card = payments();
    expect(card.getByText('Refund declined · $60')).toBeDefined();
    expect(card.getByRole('button', { name: 'Refund invoice 2026-10-0291…' })).toBeDefined();
  });

  it('holds a refund above USD 100 for another agent, who approves it into a request', async () => {
    await open('refundAwaiting');

    const card = payments();
    expect(card.getByRole('heading', { level: 3, name: 'Awaiting approval' })).toBeDefined();
    expect(card.getByText('Awaiting approval · $249')).toBeDefined();
    fireEvent.click(
      card.getByRole('button', { name: 'Approve: Refund · $249 · invoice 2026-10-0291…' }),
    );
    const ask = await screen.findByRole('alertdialog', { name: 'Approve a refund of $249?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    expect(payments().getByText('Refund requested · $249')).toBeDefined();
    expect(
      payments().getByText('Approved. Paddle was asked to refund $249 of invoice 2026-10-0291.'),
    ).toBeDefined();
  });

  it('gives the asker Withdraw and no Approve on their own request', async () => {
    await open('refundOwn');

    const card = payments();
    expect(card.queryByRole('button', { name: /^Approve/u })).toBeNull();
    expect(
      card.getByRole('button', { name: 'Withdraw: Refund · $249 · invoice 2026-10-0291…' }),
    ).toBeDefined();
  });

  it('waits above €92.23 on a euro payment, $100 at the day’s ECB rate', async () => {
    await open('refundEur');

    const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-11-0352' });
    expect(
      within(dialog).getByText(
        'Above €92.23 (USD 100 at the ECB rate of 11 Dec 2026), another agent approves it before Paddle is asked.',
      ),
    ).toBeDefined();
  });

  it('shows staff without the billing permission the not-found page', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/support/billing?state=refundNoBilling'],
    });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1 }, FIRST_LOAD)).toBeDefined();
    expect(screen.queryByRole('heading', { level: 1, name: 'Billing' })).toBeNull();
  });
});
