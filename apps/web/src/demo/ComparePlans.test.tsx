import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const AT = '/demo/settings/plan-and-billing';

async function billing(query: string, title = 'Plan and billing') {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: title }, FIRST_LOAD);
}

/** Your plan on sc-3934's card, which names it in a label rather than a heading. */
function yourPlan(): HTMLElement {
  return screen.getByText('Your plan', { selector: '.pb-label' }).closest('section') as HTMLElement;
}

function box(plan: string): HTMLElement {
  return screen.getByRole('region', { name: `${plan}: What changes for Ire Events` });
}

describe('Plan and billing › Compare plans (sc-3935)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('opens Compare plans from Change plan, and not the checkout', async () => {
    await billing('');
    fireEvent.click(screen.getByRole('button', { name: 'Change plan' }));

    const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    expect(within(dialog).getByText('From $249 plus sales tax a month')).toBeDefined();
    expect(within(dialog).getByText('$0 a month')).toBeDefined();
    expect(within(dialog).queryByText(/^Prices include/u)).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Upgrade' })).toBeNull();
    expect(
      within(box('Enterprise')).getByText(
        'Talk to us sends Soirely Ire Events, your name and email, and this summary.',
      ),
    ).toBeDefined();
    expect(
      within(box('Free')).getByText('Nothing. This is the plan Ire Events is on.'),
    ).toBeDefined();
  });

  it('names the tax under the table only where the prices include it (sc-3940, 2 Dec)', async () => {
    await billing('?state=compare&currency=GBP');
    let dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    expect(within(dialog).getByText('From £238.80 a month')).toBeDefined();
    expect(within(dialog).getByText('£0 a month')).toBeDefined();
    expect(within(dialog).getByText('Prices include VAT.')).toBeDefined();
    expect(within(dialog).queryByText(/business buyers/u)).toBeNull();
    cleanup();

    await billing('?state=compare&currency=GBP&taxid=1');
    dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    expect(within(dialog).getByText('From £199 plus VAT a month')).toBeDefined();
    expect(within(dialog).getByText('£0 a month')).toBeDefined();
    expect(within(dialog).queryByText(/^Prices include/u)).toBeNull();
  });

  it('asks the same buyer the same prices the table showed (sc-3940, 2 Dec)', async () => {
    await billing('?state=self_serve&currency=GBP');
    fireEvent.click(within(box('Enterprise')).getByRole('button', { name: 'Upgrade' }));
    let ask = await screen.findByRole('alertdialog', { name: 'Upgrade to Enterprise?' });
    await waitFor(() => expect(within(ask).getByText('£238.80')).toBeDefined());
    cleanup();

    await billing('?state=self_serve&currency=GBP&taxid=1');
    fireEvent.click(within(box('Enterprise')).getByRole('button', { name: 'Upgrade' }));
    ask = await screen.findByRole('alertdialog', { name: 'Upgrade to Enterprise?' });
    await waitFor(() => expect(within(ask).getByText('£199 plus VAT')).toBeDefined());
    cleanup();

    await billing('?state=yearly_ask&currency=GBP');
    ask = await screen.findByRole('alertdialog', { name: 'Switch to yearly?' });
    expect(
      within(ask).getByText(/^£2,388 a year, billed from today: £[\d,.]+ due today/u),
    ).toBeDefined();
  });

  it.each([
    ['compare_event_full', '1 of your events has'],
    ['compare_events_mixed', '2 of your events have'],
  ])('gives the ceiling on every paid plan at %s (sc-223959)', async (state, events) => {
    await billing(`?state=${state}`);
    await screen.findByRole('dialog', { name: 'Compare plans' });
    for (const plan of ['Solo', 'Agency', 'Enterprise']) {
      expect(
        within(box(plan)).getByText(
          `${events} more than 100 people. Each event on this plan can have up to 10,000 people, including companion places.`,
        ),
      ).toBeDefined();
    }
  });

  it('marks what a plan lacks as Not included, and its unlimited amounts as a word', async () => {
    await billing('?state=compare');
    const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    const audit = within(dialog).getByRole('row', { name: /Audit log/u });
    expect(within(audit).getAllByText('Not included')).toHaveLength(3);
    expect(within(audit).getByText('Included')).toBeDefined();
    const events = within(dialog).getByRole('row', { name: /Live events/u });
    expect(within(events).getByText('Unlimited')).toBeDefined();
  });

  it('thanks the owner once Talk to us is sent', async () => {
    await billing('?state=compare');
    fireEvent.click(within(box('Enterprise')).getByRole('button', { name: 'Talk to us' }));

    await waitFor(() =>
      expect(
        within(box('Enterprise')).getByText('Thanks. We’ll reply within one working day.'),
      ).toBeDefined(),
    );
    expect(within(box('Enterprise')).queryByRole('button', { name: 'Talk to us' })).toBeNull();
  });

  it('sends nothing more within 24 hours, and gives the first request’s time', async () => {
    await billing('?state=talk_repeat');
    fireEvent.click(within(box('Enterprise')).getByRole('button', { name: 'Talk to us' }));

    await waitFor(() =>
      expect(within(box('Enterprise')).getByText(/^Already sent .+ at \d{2}:\d{2}/u)).toBeDefined(),
    );
  });

  it('still reads Enterprise as Talk to us with the price line off', async () => {
    await billing('?state=price_off');
    const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    expect(within(dialog).queryByText(/From .* a month/u)).toBeNull();
    expect(within(box('Enterprise')).getByRole('button', { name: 'Talk to us' })).toBeDefined();
  });

  it('keeps its title in French', async () => {
    await billing('?state=compare&lang=fr', 'Forfait et facturation');
    expect(await screen.findByRole('dialog', { name: 'Comparer les forfaits' })).toBeDefined();
  });

  it('gives a Member no Change plan', async () => {
    await billing('?as=ana');
    expect(screen.queryByRole('button', { name: 'Change plan' })).toBeNull();
  });

  it('upgrades a self-serve plan through the amount due today, then the hosted checkout', async () => {
    await billing('?state=self_serve');
    fireEvent.click(within(box('Enterprise')).getByRole('button', { name: 'Upgrade' }));

    const ask = await screen.findByRole('alertdialog', { name: 'Upgrade to Enterprise?' });
    await waitFor(() => expect(within(ask).getByText('$249 plus sales tax')).toBeDefined());
    fireEvent.click(within(ask).getByRole('button', { name: 'Continue to payment' }));

    const hosted = await screen.findByRole('dialog', {
      name: 'Paddle’s hosted checkout, not ours',
    });
    fireEvent.click(within(hosted).getByRole('button', { name: 'Pay' }));
    expect(within(yourPlan()).getByText('Confirming your payment…')).toBeDefined();
  });

  it('asks a downgrade once, with what changes and the day it takes effect', async () => {
    await billing('?state=compare_enterprise');
    fireEvent.click(within(box('Free')).getByRole('button', { name: 'Downgrade…' }));

    const ask = await screen.findByRole('alertdialog', { name: 'Downgrade to Free?' });
    expect(
      within(ask).getByText(
        'Ire Events stays on Enterprise until Wednesday, Dec 2, 2026, then moves to Free. Nothing is deleted.',
      ),
    ).toBeDefined();
    expect(within(ask).getByText(/^3 of your events have more than 100 people/u)).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Downgrade' }));

    const plan = yourPlan();
    expect(within(plan).getByText('Moving to Free on Wednesday, Dec 2, 2026.')).toBeDefined();
    fireEvent.click(within(plan).getByRole('button', { name: 'Keep Enterprise' }));
    expect(within(plan).queryByText('Moving to Free on Wednesday, Dec 2, 2026.')).toBeNull();
  });

  it('cancels a plan as a downgrade to Free at the period’s end', async () => {
    await billing('?state=on_enterprise');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel plan…' }));

    const ask = await screen.findByRole('alertdialog', { name: 'Cancel Enterprise?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel plan' }));
    fireEvent.click(screen.getByRole('button', { name: /2026 comes$/u }));

    const plan = yourPlan();
    expect(within(plan).getByText('Free')).toBeDefined();
    expect(within(plan).getByText(/^Nothing was deleted\./u)).toBeDefined();
  });

  it('switches to yearly from today', async () => {
    await billing('?state=yearly_ask');
    const ask = await screen.findByRole('alertdialog', { name: 'Switch to yearly?' });
    expect(
      within(ask).getByText(
        /^\$2,490 plus sales tax a year, .*\$2,456\.80 plus sales tax due today/u,
      ),
    ).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Switch to yearly' }));

    const plan = yourPlan();
    expect(within(plan).getByText('Confirming your payment…')).toBeDefined();
    expect(within(plan).queryByRole('button', { name: 'Cancel plan…' })).toBeNull();
    fireEvent.click(within(plan).getByRole('button', { name: 'Webhook: the year is paid' }));

    expect(within(plan).getByText(/^\$2,490 a year, renews .*2027$/u)).toBeDefined();
  });

  it('keeps the plan monthly when the provider refuses the yearly charge', async () => {
    await billing('?state=yearly_refused');
    const ask = await screen.findByRole('alertdialog', { name: 'Switch to yearly?' });
    expect(within(ask).getByRole('alert').textContent).toMatch(/^The payment provider refused/u);
    expect(within(ask).queryByRole('button', { name: 'Switch to yearly' })).toBeNull();
    fireEvent.click(within(ask).getByRole('button', { name: 'Update payment method' }));

    expect(
      await screen.findByRole('dialog', { name: 'Paddle’s hosted page, not ours' }),
    ).toBeDefined();
    expect(within(yourPlan()).getByText(/^\$249 a month, renews /u)).toBeDefined();
  });

  it('draws every state on sc-3934’s Plan and billing, Your plan as its card (qa2, #122771)', async () => {
    for (const state of [
      'confirming_plan',
      'plan_slow',
      'scheduled',
      'downgraded',
      'on_enterprise',
    ]) {
      await billing(`?state=${state}`);
      expect(yourPlan().classList.contains('desk-summary')).toBe(true);
      expect(screen.queryByRole('heading', { level: 2, name: 'Your plan' })).toBeNull();
      expect(screen.getByRole('heading', { level: 2, name: 'Usage this period' })).toBeDefined();
      cleanup();
    }
  });

  it('marks the refused charge so its two actions stack at 320, Update payment method on top', async () => {
    await billing('?state=yearly_refused');
    await screen.findByRole('alertdialog', { name: 'Switch to yearly?' });
    expect(document.querySelector('.cp-plan.is-refused')).not.toBeNull();
    cleanup();

    await billing('?state=yearly_ask');
    await screen.findByRole('alertdialog', { name: 'Switch to yearly?' });
    expect(document.querySelector('.cp-plan.is-refused')).toBeNull();
  });
});
