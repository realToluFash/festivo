import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const SOLO = 'Solo (billed monthly)';

async function opened(query: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/settings/plan-and-billing?state=purchase-${query}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, hidden: true }, FIRST_LOAD);
}

const compare = () => screen.getByRole('dialog', { name: 'Compare plans' });
const notice = () => screen.getByRole('region', { name: 'Outstanding purchase' });
const noNotice = () =>
  expect(screen.queryByRole('region', { name: 'Outstanding purchase' })).toBeNull();
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const pressIn = (where: HTMLElement, name: string | RegExp) =>
  fireEvent.click(within(where).getByRole('button', { name }));
const focused = (words: string) =>
  waitFor(() => expect(document.activeElement?.textContent).toBe(words), { timeout: 3000 });

describe('an outstanding purchase (sc-223490)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    Element.prototype.scrollIntoView = () => undefined;
  });

  it('shows the same purchase beside the read-only banner and in Compare plans', async () => {
    await opened('read-only-solo-due');
    expect(document.querySelector('.ro-banner')).not.toBeNull();
    expect(screen.getByText('Read-only')).toBeDefined();
    const onPage = notice().textContent;
    press('Change plan');

    expect(
      within(compare()).getByRole('region', { name: 'Outstanding purchase' }).textContent,
    ).toBe(onPage);
  });

  it('describes Pay now by the organisation, and keeps the plan in its name', async () => {
    await opened('solo-due&org=london');
    const pay = screen.getByRole('button', { name: `Pay now for ${SOLO}` });

    expect(document.getElementById(pay.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Adunni & Daughters Weddings and Celebrations, London',
    );
  });

  it('keeps the purchase once the Enterprise invoice is paid, and lifts read-only', async () => {
    await opened('read-only-agency-due');
    press('The Enterprise invoice is paid');
    expect(document.querySelector('.ro-banner')).not.toBeNull();
    press('Reload the page');

    expect(document.querySelector('.ro-banner')).toBeNull();
    expect(notice().textContent).toContain('The first payment for Agency (billed yearly) is due.');
  });

  it('puts the organisation on the plan once its payment is confirmed, the invoice still Due', async () => {
    await opened('read-only-solo-due');
    press(`Pay now for ${SOLO}`);
    press('Pay, and it is confirmed');

    noNotice();
    expect(document.querySelector('.ro-banner')).toBeNull();
    expect(document.querySelector('.pb-plan-name')?.textContent).toBe('Solo');
    expect(document.querySelector('.ti')?.textContent).toMatch(/Due/);
  });

  it('returns to Pay now when the provider’s page is closed unpaid', async () => {
    await opened('solo-due&plans=compare');
    pressIn(compare(), `Pay now for ${SOLO}`);
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);

    await focused('Pay now');
    expect(compare().contains(document.activeElement)).toBe(true);
  });

  it('says in the notice that the page did not open, and retries the same payment', async () => {
    await opened('solo-not-opened');
    expect(within(notice()).getByRole('alert').textContent).toBe(
      'The payment page did not open. Select Pay now to try again.',
    );
    press(`Pay now for ${SOLO}`);

    expect(screen.getByText(/The original transaction/)).toBeDefined();
  });

  it.each([
    ['solo-check-confirmed', 'Payment confirmed. Ìrè Events is now on Solo.'],
    ['check-ended', 'This purchase has ended. Ìrè Events is still on Free.'],
  ])('answers Check again on the page and moves to Your plan: %s', async (state, line) => {
    await opened(state);
    press('Check again');
    await focused('Your plan');

    expect(document.activeElement?.tagName).toBe('H2');
    expect(document.querySelector('.desk-card .op-outcome')?.textContent).toBe(line);
    noNotice();
  });

  it('answers Check again in the dialog, which stays open and forgets it on closing', async () => {
    await opened('solo-check-confirmed&plans=compare');
    pressIn(compare(), 'Check again');
    await focused('Compare plans');
    const line = 'Payment confirmed. Ìrè Events is now on Solo.';

    expect(compare().contains(document.activeElement)).toBe(true);
    expect(screen.getAllByText(line)).toHaveLength(1);
    pressIn(compare(), 'Close');
    press('Change plan');
    expect(screen.queryByText(line)).toBeNull();
  });

  it('moves to the title when Check again finds the purchase still held', async () => {
    await opened('solo-processing&plans=compare');
    pressIn(compare(), 'Check again');

    await focused(`The first payment for ${SOLO} is being confirmed.`);
  });

  it('gives the page the answer, and leaves the focus alone, when the dialog closed first', async () => {
    await opened('solo-check-confirmed&plans=compare');
    pressIn(compare(), 'Check again');
    pressIn(compare(), 'Close');
    await waitFor(noNotice, { timeout: 3000 });
    await act(() => new Promise((done) => setTimeout(done, 50)));

    expect(document.activeElement?.textContent).not.toBe('Your plan');
    expect(document.querySelector('.desk-card .op-outcome-line')?.textContent).toBe(
      'Payment confirmed. Ìrè Events is now on Solo.',
    );
  });

  it('answers in the dialog when it opened after Check again was pressed on the page', async () => {
    await opened('solo-check-confirmed');
    press('Check again');
    press('Change plan');
    expect(
      within(compare()).getByRole('button', { name: 'Check again' }).getAttribute('aria-busy'),
    ).toBe('true');
    await focused('Compare plans');

    expect(compare().querySelector('.op-outcome-line')?.textContent).toBe(
      'Payment confirmed. Ìrè Events is now on Solo.',
    );
    expect(document.querySelectorAll('.op-outcome-line')).toHaveLength(1);
  });

  it('offers no Buy while a purchase is held, and links its box to the notice', async () => {
    await opened('agency-due&plans=compare');
    expect(within(compare()).queryByRole('button', { name: /^Buy/ })).toBeNull();
    expect(
      within(compare()).getByText('You cannot buy Solo while your purchase of Agency is pending.'),
    ).toBeDefined();
    expect(within(compare()).getByRole<HTMLInputElement>('radio', { name: 'Yearly' }).checked).toBe(
      true,
    );
    fireEvent.click(
      within(compare()).getByRole('link', { name: 'Check the payment status above.' }),
    );

    await focused('The first payment for Agency (billed yearly) is due.');
  });

  it('starts nothing when Buy is pressed in a second tab', async () => {
    await opened('second-tab&plans=compare');
    pressIn(compare(), /^Buy Agency/);

    await focused(`The first payment for ${SOLO} is due.`);
    expect(
      within(compare()).getByText(
        'You already have a purchase to finish. No new purchase was started.',
      ),
    ).toBeDefined();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(within(compare()).queryByRole('button', { name: /^Buy/ })).toBeNull();
  });

  it('refuses Buy in a second tab once the first purchase is confirmed', async () => {
    await opened('second-tab');
    press('It is confirmed');
    press('Change plan');
    const body = compare().querySelector('.desk-dialog-body')!;
    body.scrollTop = 900;
    pressIn(compare(), /^Buy Agency/);
    await focused('Compare plans');
    expect(body.scrollTop).toBe(0);

    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(compare().querySelector('.op-outcome-line')?.textContent).toBe(
      'This plan change is not available for this subscription.',
    );
    expect(document.querySelector('.pb-plan-name')?.textContent).toBe('Solo');
    expect(within(compare()).queryByRole('button', { name: /^Buy/ })).toBeNull();
  });

  it('names the organisation in a fresh checkout', async () => {
    await opened('ended&org=london&plans=compare');
    pressIn(compare(), /^Buy Solo/);

    expect(
      screen.getByText('The organisation: Adunni & Daughters Weddings and Celebrations, London'),
    ).toBeDefined();
    expect(screen.queryByText(/Ire Events/)).toBeNull();
  });

  it('opens a fresh checkout for either plan once the purchase has ended', async () => {
    await opened('ended&plans=compare');
    expect(within(compare()).getByRole('button', { name: /^Buy Solo/ })).toBeDefined();
    pressIn(compare(), /^Buy Agency/);

    expect(screen.getByText(/The catalogue item: Agency/)).toBeDefined();
  });

  it('shows billing.read alone the status with no action', async () => {
    await opened('solo-unavailable&as=julien');

    expect(notice().textContent).toContain('We could not check the first payment');
    expect(notice().querySelector('button, a')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change plan' })).toBeNull();
  });

  it('replaces Confirming your payment… once a read reports the purchase', async () => {
    await opened('just-paid');
    expect(document.querySelector('.desk-card .cp-plan-inset')).not.toBeNull();
    press('Reload the page');

    expect(document.querySelector('.desk-card .cp-plan-inset')).toBeNull();
    expect(notice().textContent).toContain(`The first payment for ${SOLO} failed.`);
    expect(screen.getByRole('button', { name: 'Change plan' })).toBeDefined();
  });

  it('puts the tab that just paid back on Free once a read finds the purchase ended', async () => {
    await opened('just-paid');
    press('The purchase ends');
    expect(document.querySelector('.desk-card .cp-plan-inset')).not.toBeNull();
    press('Reload the page');

    expect(document.querySelector('.desk-card .cp-plan-inset')).toBeNull();
    expect(document.querySelector('.pb-plan-name')?.textContent).toBe('Free');
    press('Change plan');
    expect(within(compare()).getByRole('button', { name: /^Buy Solo/ })).toBeDefined();
    expect(within(compare()).getByRole('button', { name: /^Buy Agency/ })).toBeDefined();
  });

  it.each([
    ['solo-due', '&org=lagos', 'Lagos', 'Free'],
    ['solo-due', '&org=london', 'London', 'Free'],
    ['solo-confirmed', '&org=london', 'London', 'Solo'],
    ['agency-confirmed', '&org=lagos', 'Lagos', 'Agency'],
  ])(
    'names the same organisation and plan on this account: %s%s',
    async (state, org, city, plan) => {
      await opened(state + org);
      const row = screen.getByText('This organisation').closest('li');

      expect(row?.textContent).toContain(`Adunni & Daughters Weddings and Celebrations, ${city}`);
      expect(row?.textContent).toContain(plan);
      expect(row?.textContent).not.toContain('Enterprise');
    },
  );

  it('moves this organisation to the plan on this account only once its payment is confirmed', async () => {
    await opened('read-only-solo-due&org=london');
    const row = () => screen.getByText('This organisation').closest('li')?.textContent;
    press('The Enterprise invoice is paid');
    press('Reload the page');
    expect(row()).toContain('Free');
    press(`Pay now for ${SOLO}`);
    press('Pay, and it is confirmed');

    expect(row()).toContain('Solo');
  });

  it.each(['solo-due', 'solo-unavailable', 'read-only-solo-due'])(
    'opens no comparison for billing.read alone from its link: %s',
    async (state) => {
      await opened(`${state}&as=julien&plans=compare`);

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(notice().querySelector('button, a')).toBeNull();
      expect(
        screen.queryByRole('button', { name: /^(Pay now|Check again|Change plan)/u }),
      ).toBeNull();
    },
  );

  it.each([
    ['es', 'Personas por evento', '10.000'],
    ['pt', 'Pessoas por evento', '10\u00a0000'],
  ])('writes the comparison in the chosen language: %s', async (lang, label, most) => {
    await opened(`solo-due&plans=compare&lang=${lang}`);
    const row = within(screen.getByRole('dialog')).getAllByText(label)[0]?.closest('tr');

    expect(row?.textContent?.replace(/\s/gu, '\u00a0')).toContain(most);
    expect(screen.getByRole('dialog').textContent).not.toContain('People per event');
  });

  it('says the result once, after the page has settled', async () => {
    await opened('solo-check-confirmed&plans=compare');
    const spoken = within(compare()).getByRole('status');
    pressIn(compare(), 'Check again');
    await focused('Compare plans');
    expect(spoken.textContent).toBe('');
    expect(spoken.getAttribute('aria-atomic')).toBe('false');

    await waitFor(
      () => expect(spoken.textContent).toBe('Payment confirmed. Ìrè Events is now on Solo.'),
      { timeout: 3000 },
    );
    expect(compare().querySelector('.op-outcome-line')?.getAttribute('aria-hidden')).toBe('true');
  });

  const AGENCY = 'Agency (billed yearly)';
  const stale = ['page', 'compare'].flatMap((view) =>
    (
      [
        ['solo-pay-processing', SOLO, `The first payment for ${SOLO} is being confirmed.`, null],
        [
          'solo-pay-confirmed',
          SOLO,
          'Compare plans',
          'Payment confirmed. Ìrè Events is now on Solo.',
        ],
        [
          'agency-pay-confirmed',
          AGENCY,
          'Compare plans',
          'Payment confirmed. Ìrè Events is now on Agency.',
        ],
        [
          'agency-pay-ended',
          AGENCY,
          'Compare plans',
          'This purchase has ended. Ìrè Events is still on Free.',
        ],
        [
          'agency-retry-ended',
          AGENCY,
          'Compare plans',
          'This purchase has ended. Ìrè Events is still on Free.',
        ],
      ] as const
    ).map(([state, name, title, line]) => ({ view, state, name, title, line })),
  );

  it.each(stale)(
    'offers no payment from a stale Pay now: $view, $state',
    async ({ view, state, name, title, line }) => {
      const inDialog = view === 'compare';
      await opened(inDialog ? `${state}&plans=compare` : state);
      pressIn(inDialog ? compare() : document.body, `Pay now for ${name}`);
      await focused(line != null && !inDialog ? 'Your plan' : title);

      expect(screen.queryByText(/The original transaction/)).toBeNull();
      expect(screen.queryByRole('button', { name: /^Pay( now for|,)/ })).toBeNull();
      expect(document.querySelector('.op-outcome-line')?.textContent ?? null).toBe(line);
      expect(screen.queryAllByRole('dialog')).toHaveLength(inDialog ? 1 : 0);
    },
  );

  it('opens the original yearly transaction when a stale Pay now finds it failed', async () => {
    await opened('agency-due&org=lagos');
    press('It fails');
    press(`Pay now for ${AGENCY}`);
    const page = screen.getByText(/The original transaction/).closest('ul')?.textContent;

    expect(page).toContain('txn_sample_first_payment');
    expect(page).toContain('Celebrations, Lagos');
    expect(page).toContain('Agency, yearly');
    expect(page).toContain('Its payment now: Failed');
  });

  it.each(['es', 'fr', 'pt'])(
    'puts the whole comparison dialog in its language, before and after Check again: %s',
    async (lang) => {
      await opened(`solo-check-confirmed&plans=compare&lang=${lang}`);
      const dialog = screen.getByRole('dialog');
      const langs = () =>
        [dialog, ...dialog.querySelectorAll('.desk-nav-title, .desk-nav-cancel')].map((one) =>
          one.closest('[lang]')?.getAttribute('lang'),
        );
      expect(langs()).toEqual([lang, lang, lang]);
      fireEvent.click(dialog.querySelector('.op-go')!);
      await waitFor(() => expect(dialog.querySelector('.op-outcome-line')).not.toBeNull(), {
        timeout: 3000,
      });

      expect(langs()).toEqual([lang, lang, lang]);
    },
  );
});
