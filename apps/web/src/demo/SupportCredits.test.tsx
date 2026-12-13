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

function credits() {
  const card = screen.getByRole('heading', { level: 2, name: 'Credits' }).closest('section');
  if (card == null) throw new Error('no Credits card');

  return within(card);
}

describe('Credits on Billing in the support console (sc-147455)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('grants 500 at once: the balance rises and the line reads as the customer sees it', async () => {
    await open('grant');

    const dialog = await screen.findByRole('dialog', { name: 'Grant credits' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Grant' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const card = credits();
    expect(card.getByText('500 credits added. The balance is 596 credits.')).toBeDefined();
    expect(card.getAllByText('Added by Soirely support').length).toBeGreaterThan(0);
    expect(
      card.getByText(
        'Granted 500 credits · Soirely support · Balance 96 → 596 · Reason: Goodwill for the 3 Dec delivery delay, ticket 4244',
      ),
    ).toBeDefined();
  });

  it('refuses a fraction and a missing reason under each field, and sends nothing', async () => {
    await open('grantInvalid');

    const dialog = await screen.findByRole('dialog', { name: 'Grant credits' });
    expect(within(dialog).getByText('Enter a whole number from 1.')).toBeDefined();
    expect(within(dialog).getByText('Enter the reason.')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Grant' }));
    expect(screen.getByRole('dialog', { name: 'Grant credits' })).toBeDefined();
  });

  it('refuses a credit back above what is left on the line, saying how much is left', async () => {
    await open('creditInvalid');

    const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
    expect(within(dialog).getByText('WhatsApp · 312 messages, 9 Dec 2026')).toBeDefined();
    expect(within(dialog).getByText('524 credits')).toBeDefined();
    expect(
      within(dialog).getByText('Enter 524 or less: that is what is left on this line.'),
    ).toBeDefined();
  });

  it('credits back 400 against the line it names', async () => {
    await open('creditBack');

    const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Credit back' }));
    const card = credits();
    expect(card.getByText('400 credits added. The balance is 496 credits.')).toBeDefined();
    expect(card.getAllByText('For WhatsApp · 312 messages, 9 Dec 2026').length).toBe(2);
  });

  it('keeps a request above 10,000 out of the balance until another agent approves it', async () => {
    await open('awaiting');

    const card = credits();
    expect(card.getByRole('heading', { level: 3, name: 'Awaiting approval' })).toBeDefined();
    expect(card.getByText('96 credits')).toBeDefined();
    expect(
      card.getByText('27,000 credits awaiting approval are not in the balance.'),
    ).toBeDefined();
    expect(card.queryByRole('button', { name: 'Approve: Grant · 12,000 credits…' })).toBeNull();
    expect(card.getByRole('button', { name: 'Withdraw: Grant · 12,000 credits…' })).toBeDefined();

    fireEvent.click(card.getByRole('button', { name: 'Approve: Grant · 15,000 credits…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Approve 15,000 credits?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    expect(
      credits().getByText('Approved. 15,000 credits added; the balance is 15,096 credits.'),
    ).toBeDefined();
  });

  it('asks a reason to decline, and changes nothing', async () => {
    await open('approve');

    fireEvent.click(credits().getByRole('button', { name: 'Decline: Grant · 15,000 credits…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Decline 15,000 credits?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Decline it' }));
    expect(within(ask).getByText('Enter the reason.')).toBeDefined();
    fireEvent.change(within(ask).getByRole('textbox', { name: 'Reason' }), {
      target: { value: 'Not agreed with the account manager' },
    });
    fireEvent.click(within(ask).getByRole('button', { name: 'Decline it' }));
    expect(credits().getByText('Declined. Nothing changed.')).toBeDefined();
    expect(credits().getByText('96 credits')).toBeDefined();
  });

  it('opens on an approval refused for what is left now, and keeps the request waiting', async () => {
    await open('approveRefused');

    const ask = await screen.findByRole('alertdialog', { name: 'Approve 400 credits?' });
    expect(within(ask).getByText('Only 124 credits are left on this line.')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    expect(screen.getByRole('alertdialog', { name: 'Approve 400 credits?' })).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it waiting' }));
    const card = credits();
    expect(card.getByRole('button', { name: 'Approve: Credit back · 400 credits…' })).toBeDefined();
    expect(card.getByText('96 credits')).toBeDefined();
  });

  it('checks what is left again on Approve, after a credit back made since the request', async () => {
    await open('approve');

    const line = credits().getAllByRole('button', {
      name: 'Credit back: WhatsApp · 312 messages, 9 Dec 2026…',
    })[0];
    if (line == null) throw new Error('no WhatsApp line');
    fireEvent.click(line);
    const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Amount, in credits' }), {
      target: { value: '400' },
    });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Reason' }), {
      target: { value: 'Failed sends, ticket 4262' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Credit back' }));
    expect(credits().getByText('400 credits added. The balance is 496 credits.')).toBeDefined();

    fireEvent.click(credits().getByRole('button', { name: 'Approve: Credit back · 400 credits…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Approve 400 credits?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    expect(within(ask).getByText('Only 124 credits are left on this line.')).toBeDefined();
    expect(credits().getByText('496 credits')).toBeDefined();
  });

  it('keeps the asker’s reason on a withdrawal and both reasons on a decline in the Audit log', async () => {
    await open('awaiting');

    fireEvent.click(credits().getByRole('button', { name: 'Withdraw: Grant · 12,000 credits…' }));
    const withdraw = await screen.findByRole('alertdialog', {
      name: 'Withdraw your request for 12,000 credits?',
    });
    fireEvent.click(within(withdraw).getByRole('button', { name: 'Withdraw it' }));
    expect(
      credits().getByText(
        'Withdrew a grant of 12,000 credits · Soirely support · Balance 96, unchanged · Reason: Credits promised with their Enterprise renewal, ticket 4251',
      ),
    ).toBeDefined();

    fireEvent.click(credits().getByRole('button', { name: 'Decline: Grant · 15,000 credits…' }));
    const decline = await screen.findByRole('alertdialog', { name: 'Decline 15,000 credits?' });
    fireEvent.change(within(decline).getByRole('textbox', { name: 'Reason' }), {
      target: { value: 'Not agreed with the account manager' },
    });
    fireEvent.click(within(decline).getByRole('button', { name: 'Decline it' }));
    expect(
      credits().getByText(
        'Declined a grant of 15,000 credits · Soirely support · Balance 96, unchanged · Reason: Goodwill after the 3 Dec outage held their invitations for a day, ticket 4248 · Declined because: Not agreed with the account manager',
      ),
    ).toBeDefined();
  });

  it('gives each new request its own row, after one is withdrawn', async () => {
    await open('awaiting');

    const ask = async (amount: string) => {
      fireEvent.click(credits().getByRole('button', { name: 'Grant credits…' }));
      const dialog = await screen.findByRole('dialog', { name: 'Grant credits' });
      fireEvent.change(within(dialog).getByRole('textbox', { name: 'Amount, in credits' }), {
        target: { value: amount },
      });
      fireEvent.change(within(dialog).getByRole('textbox', { name: 'Reason' }), {
        target: { value: 'Renewal, ticket 4270' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Grant' }));
    };
    await ask('20000');
    fireEvent.click(credits().getByRole('button', { name: 'Decline: Grant · 15,000 credits…' }));
    const decline = await screen.findByRole('alertdialog', { name: 'Decline 15,000 credits?' });
    fireEvent.change(within(decline).getByRole('textbox', { name: 'Reason' }), {
      target: { value: 'Not agreed' },
    });
    fireEvent.click(within(decline).getByRole('button', { name: 'Decline it' }));
    await ask('30000');
    fireEvent.click(credits().getByRole('button', { name: 'Withdraw: Grant · 20,000 credits…' }));
    const withdraw = await screen.findByRole('alertdialog', {
      name: 'Withdraw your request for 20,000 credits?',
    });
    fireEvent.click(within(withdraw).getByRole('button', { name: 'Withdraw it' }));
    expect(
      credits().getByRole('button', { name: 'Withdraw: Grant · 30,000 credits…' }),
    ).toBeDefined();
  });

  it('shows the asker no Approve on their own request', async () => {
    await open('ownRequest');

    const card = credits();
    expect(card.queryByRole('button', { name: /^Approve/u })).toBeNull();
    expect(card.getByRole('button', { name: 'Withdraw: Grant · 12,000 credits…' })).toBeDefined();
  });

  it('shows staff without the billing permission the not-found page', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/support/billing?state=creditsNoBilling'],
    });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1 }, FIRST_LOAD);

    expect(screen.queryByText('Soirely Support')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Credits' })).toBeNull();
  });
});
