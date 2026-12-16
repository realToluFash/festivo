import i18next from 'i18next';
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

  it('refuses a second refund with one already in flight, with the API’s 409, and saves nothing', async () => {
    await open('refundInFlight');

    const card = payments();
    expect(card.getByRole('button', { name: 'Refund invoice 2026-10-0291…' })).toBeDefined();
    const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
    expect(within(dialog).queryByRole('alert')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));

    const still = screen.getByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
    expect(within(still).getByRole('alert').textContent).toContain(
      'A refund of invoice 2026-10-0291 is already asked for and not yet settled, so this one was not saved.',
    );
    expect(payments().queryByText('Refund requested · $60')).toBeNull();
    expect(payments().queryByText(/^Asked Paddle for/u)).toBeNull();
    fireEvent.click(within(still).getByRole('button', { name: 'Cancel' }));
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

  it('keeps an approved refund Paddle refuses awaiting approval, with its reason and no audit line', async () => {
    await open('refundApproveRefused');

    const ask = await screen.findByRole('alertdialog', { name: 'Approve a refund of $249?' });
    const refused =
      'Paddle refused this refund: “The refund amount exceeds the amount available to refund on this transaction.” Nothing changed, and it is still awaiting approval.';
    expect(within(ask).getByRole('alert').textContent).toContain(refused);
    expect(document.activeElement).toBe(
      within(ask).getByRole('button', { name: 'Keep it waiting' }),
    );
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));

    const again = screen.getByRole('alertdialog', { name: 'Approve a refund of $249?' });
    expect(within(again).getByRole('alert').textContent).toContain(refused);
    fireEvent.click(within(again).getByRole('button', { name: 'Keep it waiting' }));

    const card = payments();
    expect(card.getByRole('heading', { level: 3, name: 'Awaiting approval' })).toBeDefined();
    expect(card.getByText('Awaiting approval · $249')).toBeDefined();
    expect(
      card.getByRole('button', { name: 'Approve: Refund · $249 · invoice 2026-10-0291…' }),
    ).toBeDefined();
    expect(
      card.getByRole('button', { name: 'Decline: Refund · $249 · invoice 2026-10-0291…' }),
    ).toBeDefined();
    expect(card.queryByText(/Soirely support/u)).toBeNull();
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

describe('A refund whose answer is lost (sc-166197)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  const NOTICE_REST =
    'The payment shows Refund requested until Soirely has checked with Paddle. Then it shows as refunded if Paddle made the refund, or as Refund not made if it did not. Do not refund this payment in Paddle’s dashboard meanwhile.';

  it('keeps a refund whose answer from Paddle is lost as Refund requested, with no Refund', async () => {
    await open('refundPaddleSilent');

    const card = payments();
    expect(card.getByText('Refund requested · $60')).toBeDefined();
    expect(card.queryByRole('button', { name: 'Refund invoice 2026-10-0291…' })).toBeNull();
    const notice = card.getByRole('alert');
    expect(notice.textContent).toBe(
      `!Paddle did not answer, so Soirely cannot yet tell whether it refunded $60 of invoice 2026-10-0291. ${NOTICE_REST}`,
    );
    expect(notice.textContent).not.toMatch(/Nothing changed|Try again/u);

    fireEvent.click(card.getByRole('button', { name: 'Paddle holds none' }));
    expect(payments().getByText('Refund not made · $60')).toBeDefined();
    expect(payments().getByRole('button', { name: 'Refund invoice 2026-10-0291…' })).toBeDefined();
    expect(payments().queryByRole('alert')).toBeNull();
  });

  it('shows the refund Paddle made once the settling run finds it', async () => {
    await open('refundPaddleSilent');

    fireEvent.click(payments().getByRole('button', { name: 'Paddle made it' }));
    expect(payments().getByText('Partly refunded · $60')).toBeDefined();
  });

  it('takes an approval whose answer is lost off Awaiting approval, with the same notice', async () => {
    await open('refundApprovePaddleSilent');

    const card = payments();
    expect(card.queryByRole('heading', { name: 'Awaiting approval' })).toBeNull();
    expect(card.getByText('Refund requested · $249')).toBeDefined();
    expect(card.getByRole('alert').textContent).toBe(
      `!Paddle did not answer, so Soirely cannot yet tell whether it refunded $249 of invoice 2026-10-0291. ${NOTICE_REST}`,
    );
  });

  it('offers Refund again on Refund not made', async () => {
    await open('refundNotMade');

    expect(payments().getByText('Refund not made · $60')).toBeDefined();
    fireEvent.click(payments().getByRole('button', { name: 'Refund invoice 2026-10-0291…' }));
    expect(
      await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' }),
    ).toBeDefined();
  });

  it('keeps the dialog open when Soirely’s answer is lost, and the same ask again asks once', async () => {
    await open('refundSoirelySilent');

    const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
    expect(
      within(dialog).getByText(
        'Soirely did not answer, so it cannot tell whether the refund was asked. Reload the page to see where it stands.',
      ),
    ).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(payments().getByText('Refund requested · $60')).toBeDefined();
  });

  it('clears the line when a field changes, and Refund then gets the 409 for the ask already kept', async () => {
    await open('refundSoirelySilent');

    const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
    fireEvent.change(within(dialog).getByLabelText('Amount, in US dollars'), {
      target: { value: '50' },
    });
    expect(within(dialog).queryByRole('alert')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));

    const still = screen.getByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
    expect(within(still).getByRole('alert').textContent).toContain(
      'A refund of invoice 2026-10-0291 is already asked for and not yet settled, so this one was not saved.',
    );
    expect(payments().queryByText(/^Refund requested/u)).toBeNull();
  });

  it('ends the lost answer once it is answered: the next Refund… opens blank and asks', async () => {
    await open('refundSoirelySilent');

    const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));
    fireEvent.click(payments().getByRole('button', { name: 'Paddle confirms it' }));
    expect(payments().getByText('Partly refunded · $60')).toBeDefined();

    fireEvent.click(payments().getByRole('button', { name: 'Refund invoice 2026-10-0291…' }));
    const again = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
    expect(within(again).queryByRole('alert')).toBeNull();
    expect(within(again).getByLabelText('Reason')).toHaveProperty('value', '');
    fireEvent.click(within(again).getByRole('radio', { name: /^Part/u }));
    fireEvent.change(within(again).getByLabelText('Amount, in US dollars'), {
      target: { value: '50' },
    });
    fireEvent.change(within(again).getByLabelText('Reason'), {
      target: { value: 'Second double charge, ticket 4290' },
    });
    fireEvent.click(within(again).getByRole('button', { name: 'Refund' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(payments().getByText('Refund requested · $50')).toBeDefined();
  });

  it.each([
    ['refundSoirelySilent', '2026-10-0291'],
    ['refundRefused', '2026-11-0377'],
  ])(
    'ends the %s sample on Cancel: Refund… then opens blank with no line',
    async (state, number) => {
      await open(state);

      const dialog = await screen.findByRole('dialog', { name: `Refund invoice ${number}` });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      fireEvent.click(payments().getByRole('button', { name: `Refund invoice ${number}…` }));
      const again = await screen.findByRole('dialog', { name: `Refund invoice ${number}` });
      expect(within(again).queryByRole('alert')).toBeNull();
      expect(within(again).getByLabelText('Reason')).toHaveProperty('value', '');
    },
  );

  it.each(['refundSoirelySilent', 'refundInFlight'])(
    'keeps the 409 on %s after Cancel: a new ask is not saved, whatever its amount',
    async (state) => {
      await open(state);

      const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      fireEvent.click(payments().getByRole('button', { name: 'Refund invoice 2026-10-0291…' }));
      const again = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
      fireEvent.click(within(again).getByRole('radio', { name: /^Part/u }));
      fireEvent.change(within(again).getByLabelText('Amount, in US dollars'), {
        target: { value: '50' },
      });
      fireEvent.change(within(again).getByLabelText('Reason'), {
        target: { value: 'Second double charge, ticket 4290' },
      });
      fireEvent.click(within(again).getByRole('button', { name: 'Refund' }));

      const still = screen.getByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
      expect(within(still).getByRole('alert').textContent).toContain(
        'A refund of invoice 2026-10-0291 is already asked for and not yet settled, so this one was not saved.',
      );
      expect(payments().queryByText(/^Refund requested/u)).toBeNull();
    },
  );

  it('keeps Approve’s confirm open when Soirely’s answer is lost', async () => {
    await open('refundApproveSoirelySilent');

    const ask = await screen.findByRole('alertdialog', { name: 'Approve a refund of $249?' });
    expect(
      within(ask).getByText(
        'Soirely did not answer, so it cannot tell whether the refund was approved and asked of Paddle. Reload the page to see where it stands.',
      ),
    ).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    expect(payments().getByText('Refund requested · $249')).toBeDefined();
  });

  it.each(['refundSoirelySilent', 'refundInFlight'])(
    'keeps the 409 on %s after a refund of another payment is asked',
    async (state) => {
      await open(state);

      const dialog = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

      fireEvent.click(payments().getByRole('button', { name: 'Refund invoice 2026-11-0377…' }));
      const pack = await screen.findByRole('dialog', { name: 'Refund invoice 2026-11-0377' });
      fireEvent.click(within(pack).getByRole('radio', { name: /^Part/u }));
      fireEvent.change(within(pack).getByLabelText('Amount, in US dollars'), {
        target: { value: '5' },
      });
      fireEvent.change(within(pack).getByLabelText('Reason'), {
        target: { value: 'Pack bought twice, ticket 4291' },
      });
      fireEvent.click(within(pack).getByRole('button', { name: 'Refund' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(payments().getByText('Refund requested · $5')).toBeDefined();

      fireEvent.click(payments().getByRole('button', { name: 'Refund invoice 2026-10-0291…' }));
      const october = await screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
      fireEvent.click(within(october).getByRole('radio', { name: /^Part/u }));
      fireEvent.change(within(october).getByLabelText('Amount, in US dollars'), {
        target: { value: '50' },
      });
      fireEvent.change(within(october).getByLabelText('Reason'), {
        target: { value: 'Second double charge, ticket 4290' },
      });
      fireEvent.click(within(october).getByRole('button', { name: 'Refund' }));

      const still = screen.getByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
      expect(within(still).getByRole('alert').textContent).toContain(
        'A refund of invoice 2026-10-0291 is already asked for and not yet settled, so this one was not saved.',
      );
      expect(payments().queryByText('Refund requested · $50')).toBeNull();
    },
  );

  it('refuses Decline once Soirely kept the approval it lost the answer to', async () => {
    await open('refundApproveSoirelySilent');

    const ask = await screen.findByRole('alertdialog', { name: 'Approve a refund of $249?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it waiting' }));
    fireEvent.click(
      payments().getByRole('button', { name: 'Decline: Refund · $249 · invoice 2026-10-0291…' }),
    );
    const decline = await screen.findByRole('alertdialog', { name: 'Decline a refund of $249?' });
    fireEvent.change(within(decline).getByLabelText('Reason'), {
      target: { value: 'Pause was never asked for, ticket 4255' },
    });
    fireEvent.click(within(decline).getByRole('button', { name: 'Decline it' }));

    const still = screen.getByRole('alertdialog', { name: 'Decline a refund of $249?' });
    expect(within(still).getByRole('alert').textContent).toContain(
      'This refund was already approved, so it was not declined. Reload the page to see where it stands.',
    );
    expect(payments().queryByText('Declined. Nothing was asked of Paddle.')).toBeNull();
    expect(payments().queryByRole('button', { name: 'Refund invoice 2026-10-0291…' })).toBeNull();
  });
});

describe('A payment cancelled for a contract, on Billing in the support console (sc-174735)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  function row(number: string) {
    const found = payments().getByText(number).closest('li');
    if (found == null) throw new Error(`no row for ${number}`);

    return within(found);
  }

  it('reads the renewal of the term’s first day Cancelled, with Download and no Refund', async () => {
    await open('contractCancelled');

    const cancelled = row('2026-11-0152');
    expect(cancelled.getByText('Cancelled')).toBeDefined();
    expect(cancelled.getByText('Cancelled').className).toContain('is-cancelled');
    expect(cancelled.getAllByRole('button').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Download invoice 2026-11-0152',
    ]);
  });

  it('reads the cancelled status from the active invoice catalogue', async () => {
    await i18next.changeLanguage('cimode');
    try {
      await open('contractCancelled');

      expect(
        row('2026-11-0152').getByText('planAndBilling.taxInvoices.statuses.cancelled'),
      ).toBeDefined();
    } finally {
      await i18next.changeLanguage('en');
    }
  });

  it('keeps the renewal before the term Payment failed, and the paid one refundable', async () => {
    await open('contractCancelled');

    expect(row('2026-10-0145').getByText('Payment failed')).toBeDefined();
    expect(row('2026-11-0153').getByText('Due')).toBeDefined();
    expect(
      row('2026-09-0140').getByRole('button', { name: 'Refund invoice 2026-09-0140…' }),
    ).toBeDefined();
  });

  it('reads in its history the card period moved onto the contract on 2 Nov, by the staff who set it up', async () => {
    await open('contractCancelled');

    const history = screen.getByRole('heading', { level: 3, name: 'History' }).nextElementSibling;
    if (!(history instanceof HTMLElement)) throw new Error('no History list');
    const rows = within(history)
      .getAllByRole('listitem')
      .map((one) => one.textContent);

    expect(rows).toHaveLength(6);
    expect(rows[0]).toContain('Billing interval');
    expect(rows[0]).toContain('Monthly →  to None');
    expect(rows[2]).toContain('2 Nov 2026 →  to 1 Nov 2027');
    expect(rows[0]).toContain('By Ada Okafor');
    expect(rows.join(' ')).not.toContain('14 Dec 2026');
  });
});
