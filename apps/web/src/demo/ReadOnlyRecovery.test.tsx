import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { kept, recoveryWords } from './readOnlyRecovery.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const TITLE = 'Ìrè Events is read-only until the payment is made.';
const GUIDANCE =
  'Access is restored once payment for the new plan is confirmed. The Enterprise contract invoice is still due.';

async function opened(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/${path}`] });
  render(<RouterProvider router={router} />);
  await screen.findAllByRole('heading', { level: 1 }, FIRST_LOAD);

  return router;
}

const banner = () => document.querySelector<HTMLElement>('.ro-banner')!;
const refusal = () => screen.getByRole('dialog', { name: TITLE });
const yourPlan = () => document.querySelector<HTMLElement>('.cp-plan')!;
const nameField = () => screen.getByRole<HTMLInputElement>('textbox', { name: /Event name/ });

describe('read-only after Enterprise ends (sc-222725)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    Element.prototype.scrollIntoView = () => undefined;
    kept.forget();
  });
  afterEach(() => kept.forget());

  it('offers the invoice and the plans in both prompts, never Update payment method', async () => {
    await opened('read-only?state=endedCreate');

    for (const prompt of [banner(), refusal()]) {
      const plans = within(prompt).getByRole('link', { name: 'Compare plans', hidden: true });
      expect(
        within(prompt).getByRole('link', { name: 'Invoices and payments', hidden: true }),
      ).toBeDefined();
      expect(document.getElementById(plans.getAttribute('aria-describedby')!)?.textContent).toBe(
        GUIDANCE,
      );
      expect(prompt.textContent).not.toContain('Update payment method');
    }
  });

  it.each(['ended', 'endedNotSold', 'endedRead', 'endedNone'])(
    'opens an empty New event from Events in %s',
    async (state) => {
      await opened(`read-only?state=${state}`);
      fireEvent.click(screen.getByRole('link', { name: 'New event' }));

      await waitFor(() => expect(nameField().value).toBe(''), FIRST_LOAD);
      expect(screen.queryByRole('dialog')).toBeNull();
    },
  );

  it('counts the same events and seats, under one name, on Plan and billing and in the comparison', async () => {
    await opened('settings/plan-and-billing?state=invoices-contract-ended');
    expect(screen.getByText(/1 of 2/)).toBeDefined();
    expect(screen.getByText(/2 of 3/)).toBeDefined();
    expect(screen.getByRole('button', { name: /^Organisation: Ìrè Events/ })).toBeDefined();
    fireEvent.click(within(banner()).getByRole('link', { name: 'Compare plans' }));
    const plans = await screen.findByRole('dialog', { name: 'Compare plans' });

    expect(within(plans).getByText('What changes for Ìrè Events')).toBeDefined();
    expect(plans.textContent).not.toMatch(/You have 2 live events|You use 3 team seats|Ire Events/);
  });

  it('offers the invoice alone where plans are not sold', async () => {
    await opened('read-only?state=endedCreateNotSold');

    for (const prompt of [banner(), refusal()]) {
      expect(within(prompt).getAllByRole('link', { hidden: true })).toHaveLength(1);
      expect(prompt.textContent).not.toContain(GUIDANCE);
    }
  });

  it.each(['endedCreateRead', 'endedCreateNone'])(
    'says who to ask in %s, with no link',
    async (state) => {
      await opened(`read-only?state=${state}`);

      expect(
        within(refusal()).getByText('Ask someone who manages billing to make the payment.'),
      ).toBeDefined();
      expect(within(refusal()).queryByRole('link')).toBeNull();
      expect(document.querySelectorAll('.ro-banner a')).toHaveLength(0);
      expect(document.querySelectorAll('.ro-banner')).toHaveLength(
        state === 'endedCreateRead' ? 1 : 0,
      );
    },
  );

  it('names the organisation in the currency hint as the rest of the page does', async () => {
    await opened('read-only?state=endedCreate');

    expect(screen.getByText(/Filled in from Ìrè Events/)).toBeDefined();
    expect(document.body.textContent).not.toContain('Ire Events');
  });

  it.each(['Back to the form', 'Escape'])(
    'closes on %s with the values kept and Create event focused',
    async (way) => {
      await opened('read-only?state=endedCreate');
      if (way === 'Escape') fireEvent.keyDown(refusal(), { key: 'Escape' });
      else fireEvent.click(within(refusal()).getByRole('button', { name: way }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

      expect(nameField().value).toBe('Adaeze & Tunde’s wedding');
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Create event' })),
      );
    },
  );

  it.each(['banner', 'refusal'])(
    'leaves by the %s without asking, and gives the form back on Back',
    async (from) => {
      const router = await opened('read-only?state=endedCreate');
      fireEvent.click(within(refusal()).getByRole('button', { name: 'Back to the form' }));
      fireEvent.change(nameField(), { target: { value: 'Ngozi’s 40th' } });
      if (from === 'refusal') fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
      const prompt = from === 'banner' ? banner() : refusal();
      fireEvent.click(within(prompt).getByRole('link', { name: 'Invoices and payments' }));

      const list = await screen.findByRole(
        'heading',
        { name: 'Invoices and payments' },
        FIRST_LOAD,
      );
      expect(screen.queryByText('Leave without saving?')).toBeNull();
      await waitFor(() => expect(document.activeElement).toBe(list));

      await act(() => router.navigate(-1));
      await waitFor(() => expect(nameField().value).toBe('Ngozi’s 40th'), FIRST_LOAD);
      expect(screen.getByRole('button', { name: 'Remove photo' })).toBeDefined();
      expect(screen.queryByRole('dialog')).toBeNull();
    },
  );

  it('still asks on every other way out', async () => {
    const router = await opened('read-only?state=endedRestored');
    await act(() => router.navigate('/demo/events'));

    expect(await screen.findByText('Leave without saving?')).toBeDefined();
  });

  it('gives the values back without the photo after a reload', async () => {
    await opened('read-only?state=endedReloaded');

    expect(nameField().value).toBe('Adaeze & Tunde’s wedding');
    expect(screen.getByRole('button', { name: 'Upload a photo' })).toBeDefined();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the contract’s Due invoice with Download and no Pay now', async () => {
    await opened('settings/plan-and-billing?state=invoices-contract-ended');
    const due = screen.getByText('SOI-2026-0152').closest('tr')!;

    expect(within(due).getByText('Due')).toBeDefined();
    expect(within(due).getByRole('button', { name: /Download/ })).toBeDefined();
    expect(within(due).queryByRole('button', { name: /Pay now/ })).toBeNull();
  });

  it('opens the comparison over Plan and billing each time it is pressed', async () => {
    await opened('settings/plan-and-billing?state=invoices-contract-ended');
    for (const _press of [1, 2]) {
      fireEvent.click(within(banner()).getByRole('link', { name: 'Compare plans' }));
      const plans = await screen.findByRole('dialog', { name: 'Compare plans' });
      expect(within(plans).getAllByRole('button', { name: /Buy Solo/ })).not.toHaveLength(0);
      fireEvent.click(within(plans).getAllByRole('button', { name: 'Close' })[0]!);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }
  });

  it.each(['paid', 'settle'] as const)('lets the save through after %s', async (way) => {
    if (way === 'paid') kept.paid({ plan: 'solo', period: 'month' });
    else kept.settle();
    await opened('read-only?state=endedCreate');
    expect(document.querySelector('.ro-banner')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDefined();
  });

  it('carries the invoice’s payment from Events into New event', async () => {
    await opened('read-only?state=ended');
    fireEvent.click(screen.getByRole('button', { name: 'The payment is made' }));
    fireEvent.click(screen.getByRole('link', { name: 'New event' }));
    await waitFor(() => expect(nameField().value).toBe(''), FIRST_LOAD);

    expect(document.querySelector('.ro-banner')).toBeNull();
    expect(screen.getByText('paid')).toBeDefined();
  });

  it('shows the contract’s invoice Paid, with no banner, once it is settled', async () => {
    kept.settle();
    await opened('settings/plan-and-billing?state=invoices-contract-ended');

    expect(
      within(screen.getByText('SOI-2026-0152').closest('tr')!).getByText('Paid'),
    ).toBeDefined();
    expect(document.querySelector('.ro-banner')).toBeNull();
  });

  it('leaves the contract’s invoice Due once a plan is paid', async () => {
    kept.paid({ plan: 'agency', period: 'year' });
    await opened('settings/plan-and-billing?state=invoices-contract-ended');

    expect(within(screen.getByText('SOI-2026-0152').closest('tr')!).getByText('Due')).toBeDefined();
    expect(document.querySelector('.ro-banner')).toBeNull();
    expect(yourPlan().textContent).toMatch(/Agency.*a year/);
  });

  it('remembers the plan bought when Plan and billing is opened again', async () => {
    const router = await opened(
      'settings/plan-and-billing?state=invoices-contract-ended&plans=compare',
    );
    const plans = await screen.findByRole('dialog', { name: 'Compare plans' });
    fireEvent.click(within(plans).getAllByRole('button', { name: /Buy Solo/ })[0]!);
    const pay = await screen.findByRole('button', { name: 'Pay' });
    const checkout = pay.closest<HTMLElement>('[role="dialog"]')!;
    expect(within(checkout).getByText('The organisation: Ìrè Events')).toBeDefined();
    expect(checkout.textContent).not.toContain('Ire Events');
    fireEvent.click(pay);
    expect(banner()).not.toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Webhook: the plan is paid' }));
    expect(banner()).toBeNull();

    await act(() => router.navigate('/demo/read-only?state=ended'));
    await screen.findByRole('link', { name: 'New event' }, FIRST_LOAD);
    expect(banner()).toBeNull();
    await act(() =>
      router.navigate('/demo/settings/plan-and-billing?state=invoices-contract-ended'),
    );
    await screen.findByText('SOI-2026-0152', {}, FIRST_LOAD);

    expect(banner()).toBeNull();
    expect(yourPlan().textContent).toMatch(/Solo.*a month/);
    expect(within(screen.getByText('SOI-2026-0152').closest('tr')!).getByText('Due')).toBeDefined();
  });

  it('is read-only again once the demo’s states are opened afresh', async () => {
    await opened('read-only?state=ended');
    fireEvent.click(screen.getByRole('button', { name: 'The payment is made' }));
    expect(kept.active()).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'All the states' }));

    expect(kept.active()).toBe(false);
  });

  it.each(['en', 'es', 'fr', 'pt'] as const)('has every word in %s', (lang) => {
    const { title, ...words } = recoveryWords(lang);

    for (const word of [...Object.values(words), title('Ìrè Events')])
      expect(word).not.toMatch(/^(readOnly|planAndBilling)\.|\{\{/);
    if (lang !== 'en') expect(words.compare).not.toBe(recoveryWords('en').compare);
  });
});
