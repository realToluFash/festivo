import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const ANSWERED = { timeout: 3000 };

async function open(state: string, heading = 'Billing') {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/support/billing?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: heading }, FIRST_LOAD);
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
    expect(within(dialog).getByRole('button', { name: 'Granting…' })).toBeDefined();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), ANSWERED);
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
    expect(
      await card.findByText('400 credits added. The balance is 496 credits.', {}, ANSWERED),
    ).toBeDefined();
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
      await credits().findByText(
        'Approved. 15,000 credits added; the balance is 15,096 credits.',
        {},
        ANSWERED,
      ),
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
    expect(await credits().findByText('Declined. Nothing changed.', {}, ANSWERED)).toBeDefined();
    expect(credits().getByText('96 credits')).toBeDefined();
  });

  it('opens on an approval refused for what is left now, and keeps the request waiting', async () => {
    await open('approveRefused');

    const ask = await screen.findByRole('alertdialog', { name: 'Approve 400 credits?' });
    expect(within(ask).getByText('Only 124 credits are left on this line.')).toBeDefined();
    expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Approve it' }));
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    await within(ask).findByRole('button', { name: 'Approve it' }, ANSWERED);
    expect(screen.getByRole('alertdialog', { name: 'Approve 400 credits?' })).toBeDefined();
    expect(within(ask).getByText('Only 124 credits are left on this line.')).toBeDefined();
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
    expect(
      await credits().findByText('400 credits added. The balance is 496 credits.', {}, ANSWERED),
    ).toBeDefined();

    fireEvent.click(credits().getByRole('button', { name: 'Approve: Credit back · 400 credits…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Approve 400 credits?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    expect(
      await within(ask).findByText('Only 124 credits are left on this line.', {}, ANSWERED),
    ).toBeDefined();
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
      await credits().findByText(
        'Withdrew a grant of 12,000 credits · Soirely support · Balance 96, unchanged · Reason: Credits promised with their Enterprise renewal, ticket 4251',
        {},
        ANSWERED,
      ),
    ).toBeDefined();

    fireEvent.click(credits().getByRole('button', { name: 'Decline: Grant · 15,000 credits…' }));
    const decline = await screen.findByRole('alertdialog', { name: 'Decline 15,000 credits?' });
    fireEvent.change(within(decline).getByRole('textbox', { name: 'Reason' }), {
      target: { value: 'Not agreed with the account manager' },
    });
    fireEvent.click(within(decline).getByRole('button', { name: 'Decline it' }));
    expect(
      await credits().findByText(
        'Declined a grant of 15,000 credits · Soirely support · Balance 96, unchanged · Reason: Goodwill after the 3 Dec outage held their invitations for a day, ticket 4248 · Declined because: Not agreed with the account manager',
        {},
        ANSWERED,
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
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), ANSWERED);
    };
    await ask('20000');
    fireEvent.click(credits().getByRole('button', { name: 'Decline: Grant · 15,000 credits…' }));
    const decline = await screen.findByRole('alertdialog', { name: 'Decline 15,000 credits?' });
    fireEvent.change(within(decline).getByRole('textbox', { name: 'Reason' }), {
      target: { value: 'Not agreed' },
    });
    fireEvent.click(within(decline).getByRole('button', { name: 'Decline it' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull(), ANSWERED);
    await ask('30000');
    fireEvent.click(credits().getByRole('button', { name: 'Withdraw: Grant · 20,000 credits…' }));
    const withdraw = await screen.findByRole('alertdialog', {
      name: 'Withdraw your request for 20,000 credits?',
    });
    fireEvent.click(within(withdraw).getByRole('button', { name: 'Withdraw it' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull(), ANSWERED);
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

  it('holds Grant on Granting… while it is out: Cancel and Escape wait, the fields keep what was typed', async () => {
    await open('grantSending');

    const dialog = await screen.findByRole('dialog', { name: 'Grant credits' });
    const verb = within(dialog).getByRole('button', { name: 'Granting…' });
    expect(verb.getAttribute('aria-busy')).toBe('true');
    expect(within(dialog).getByRole('textbox', { name: 'Amount, in credits' })).toHaveProperty(
      'value',
      '500',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Grant credits' })).toBeDefined();
    expect(credits().getByText('96 credits')).toBeDefined();
  });

  it('says a grant that did not go through changed nothing, and Grant tries again', async () => {
    await open('grantFailed');

    const dialog = await screen.findByRole('dialog', { name: 'Grant credits' });
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'That did not go through. Nothing changed. Try again in a moment.',
    );
    expect(credits().getByText('96 credits')).toBeDefined();
    expect(credits().queryByText('Granted 500 credits', { exact: false })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Grant' }));
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(
      await credits().findByText('500 credits added. The balance is 596 credits.', {}, ANSWERED),
    ).toBeDefined();
  });

  it('keeps the line and the amount on a credit back that did not go through', async () => {
    await open('creditBackFailed');

    const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'That did not go through. Nothing changed. Try again in a moment.',
    );
    expect(within(dialog).getByText('WhatsApp · 312 messages, 9 Dec 2026')).toBeDefined();
    expect(within(dialog).getByRole('textbox', { name: 'Amount, in credits' })).toHaveProperty(
      'value',
      '400',
    );
  });

  it('holds Approve it on Approving…, with Keep it waiting waiting too', async () => {
    await open('approveSending');

    const ask = await screen.findByRole('alertdialog', { name: 'Approve 15,000 credits?' });
    const verb = within(ask).getByRole('button', { name: 'Approving…' });
    expect(verb.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it waiting' }));
    expect(screen.getByRole('alertdialog', { name: 'Approve 15,000 credits?' })).toBeDefined();
  });

  it('keeps the request waiting when an approval did not go through, and approves on the next press', async () => {
    await open('approveFailed');

    const ask = await screen.findByRole('alertdialog', { name: 'Approve 15,000 credits?' });
    expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Approve it' }));
    expect(
      within(ask).getByText('That did not go through. Nothing changed. Try again in a moment.'),
    ).toBeDefined();
    expect(credits().getByText('96 credits')).toBeDefined();
    expect(
      credits().getByRole('button', { name: 'Approve: Grant · 15,000 credits…' }),
    ).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    expect(
      await credits().findByText(
        'Approved. 15,000 credits added; the balance is 15,096 credits.',
        {},
        ANSWERED,
      ),
    ).toBeDefined();
  });

  it('keeps the decline’s reason when it did not go through', async () => {
    await open('declineFailed');

    const ask = await screen.findByRole('alertdialog', { name: 'Decline 15,000 credits?' });
    expect(
      within(ask).getByText('That did not go through. Nothing changed. Try again in a moment.'),
    ).toBeDefined();
    expect(within(ask).getByRole('textbox', { name: 'Reason' })).toHaveProperty(
      'value',
      'Not agreed with the account manager',
    );
    fireEvent.click(within(ask).getByRole('button', { name: 'Decline it' }));
    expect(within(ask).getByRole('button', { name: 'Declining…' })).toBeDefined();
    expect(await credits().findByText('Declined. Nothing changed.', {}, ANSWERED)).toBeDefined();
  });

  it('leaves your request under Awaiting approval when a withdrawal did not go through', async () => {
    await open('withdrawFailed');

    const ask = await screen.findByRole('alertdialog', {
      name: 'Withdraw your request for 12,000 credits?',
    });
    expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Withdraw it' }));
    expect(
      within(ask).getByText('That did not go through. Nothing changed. Try again in a moment.'),
    ).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it waiting' }));
    expect(
      credits().getByRole('button', { name: 'Withdraw: Grant · 12,000 credits…' }),
    ).toBeDefined();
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

describe('a line with nothing left reads Credited back in full (sc-169426)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  const WHATSAPP = 'Credit back: WhatsApp · 312 messages, 9 Dec 2026…';

  function row(words: string) {
    const found = credits()
      .getAllByRole('listitem')
      .find((item) => item.querySelector('.sc-words')?.firstChild?.textContent === words);
    if (found == null) throw new Error(`no row ${words}`);

    return within(found);
  }

  it('says Credited back in full on a line with nothing left, beside SMS with Credit back and Assistant with none', async () => {
    await open('nothingLeft');

    const card = credits();
    expect(card.getByText('Credited back in full')).toBeDefined();
    expect(card.queryByRole('button', { name: WHATSAPP })).toBeNull();
    expect(row('WhatsApp · 312 messages').getByText('Credited back in full')).toBeDefined();
    expect(
      card.getByRole('button', { name: 'Credit back: SMS · 3 parts, 10 Dec 2026…' }),
    ).toBeDefined();
    expect(row('Assistant · 6 drafts').queryByRole('button')).toBeNull();
    expect(row('Assistant · 6 drafts').queryByText('Credited back in full')).toBeNull();
  });

  it('reads the same line in full on the other organisation the billing account pays for', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/support/billing?state=nothingLeft&org=org-ire-weddings'],
    });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1, name: 'Billing' }, FIRST_LOAD);

    expect(screen.getByText('Ìrè Weddings')).toBeDefined();
    expect(row('WhatsApp · 312 messages').getByText('Credited back in full')).toBeDefined();
    expect(credits().queryByRole('button', { name: WHATSAPP })).toBeNull();
  });

  it('keeps Credit back on a line with 1 left and gives 1 as the maximum', async () => {
    await open('oneLeft');

    const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
    expect(within(dialog).getByText('SMS · 3 parts, 10 Dec 2026')).toBeDefined();
    expect(within(dialog).getByText('1 credit')).toBeDefined();
    expect(
      within(dialog).getByText(
        'Enter a positive whole number, up to 1. A second agent must approve amounts above 10,000.',
      ),
    ).toBeDefined();
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Amount, in credits' }), {
      target: { value: '1' },
    });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Reason' }), {
      target: { value: 'The last part failed, ticket 4265' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Credit back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), ANSWERED);
    expect(row('SMS · 3 parts').getByText('Credited back in full')).toBeDefined();
  });

  it('refuses a credit back on a page left open, saves nothing, and reads the card again after Cancel', async () => {
    await open('leftOpen');

    const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
    expect(within(dialog).getByText('No credits are left on this line.')).toBeDefined();
    const verb = within(dialog).getByRole('button', { name: 'Credit back' });
    verb.focus();
    fireEvent.click(verb);
    expect(within(dialog).getByRole('button', { name: 'Crediting back…' })).toBeDefined();
    await within(dialog).findByRole('button', { name: 'Credit back' }, ANSWERED);
    const amount = within(dialog).getByRole('textbox', { name: 'Amount, in credits' });
    expect(within(dialog).getByText('No credits are left on this line.')).toBeDefined();
    expect(amount.getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(amount));
    expect(credits().getByText('96 credits')).toBeDefined();
    expect(credits().getByRole('button', { name: WHATSAPP })).toBeDefined();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), ANSWERED);
    expect(credits().queryByRole('button', { name: WHATSAPP })).toBeNull();
    expect(row('WhatsApp · 312 messages').getByText('Credited back in full')).toBeDefined();
    expect(credits().getByText('220 credits')).toBeDefined();
    expect(credits().queryByText('96 credits')).toBeNull();
  });

  it('keeps Credit back while the only credit back waits, and turns the line at once when Approve takes it to 0', async () => {
    await open('approveToNone');

    const big = 'Credit back: WhatsApp · 6,200 messages, 8 Dec 2026…';
    expect(credits().getByRole('button', { name: big })).toBeDefined();
    fireEvent.click(
      credits().getByRole('button', { name: 'Approve: Credit back · 12,400 credits…' }),
    );
    const ask = await screen.findByRole('alertdialog', { name: 'Approve 12,400 credits?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull(), ANSWERED);
    expect(credits().queryByRole('button', { name: big })).toBeNull();
    expect(row('WhatsApp · 6,200 messages').getByText('Credited back in full')).toBeDefined();
    expect(
      credits().getByText('Approved. 12,400 credits added; the balance is 12,496 credits.'),
    ).toBeDefined();
  });
});

describe('the Credit back… column grows with its label (sc-170007)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('reads Credit back… in the ?lang= locale, every Entries row one subgrid, and opens its own line', async () => {
    await open('approveToNone&lang=fr', 'Facturation');

    const big = 'Restituer des crédits\u00a0: WhatsApp · 6,200 messages, 8 Dec 2026…';
    const button = credits().getByRole('button', { name: big });
    expect(button.textContent).toBe('Restituer des crédits…');
    const entries = button.closest('ul');
    expect(entries?.classList.contains('sc-entries')).toBe(true);
    for (const one of Array.from(entries?.children ?? [])) {
      expect(one.classList.contains('sc-ledger')).toBe(true);
    }
    const line = button.closest('li');
    if (line == null) throw new Error('no WhatsApp row');
    expect(within(line).getByText('−12,400')).toBeDefined();

    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
    expect(within(dialog).getByText(/6,200 messages/)).toBeDefined();
  });
});
