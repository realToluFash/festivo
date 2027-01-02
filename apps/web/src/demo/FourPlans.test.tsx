import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const AT = '/demo/settings/plan-and-billing';

async function billing(query: string) {
  render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] })} />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Plan and billing' }, FIRST_LOAD);
}

function box(plan: string): HTMLElement {
  return screen.getByRole('region', { name: `${plan}: What changes for Ire Events` });
}

function yourPlan(): HTMLElement {
  return screen.getByText('Your plan', { selector: '.pb-label' }).closest('section') as HTMLElement;
}

describe('Compare plans with Solo and Agency (sc-181851)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('lists the four plans lowest first, Buy on Solo and Agency, Talk to us on Enterprise', async () => {
    await billing('?state=compare');
    const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });

    const heads = within(dialog)
      .getAllByRole('columnheader')
      .map((one) => one.querySelector('.cp-head-name')?.textContent);
    expect(heads).toEqual(['Free', 'Solo', 'Agency', 'Enterprise']);
    expect(within(dialog).getByText('$49 plus sales tax a month')).toBeDefined();
    expect(within(dialog).getByText('$129 plus sales tax a month')).toBeDefined();
    expect(within(box('Solo')).getByRole('button', { name: 'Buy Solo' })).toBeDefined();
    expect(within(box('Agency')).getByRole('button', { name: 'Buy Agency' })).toBeDefined();
    expect(within(box('Enterprise')).getByRole('button', { name: 'Talk to us' })).toBeDefined();
    expect(
      within(box('Solo')).getByText(
        'You have 2 live events. Free allows up to 2. This plan allows up to 10.',
      ),
    ).toBeDefined();
    expect(
      within(box('Solo')).getByText(
        /^Pay .+ at the payment provider’s checkout\. Your plan starts when payment is confirmed\.$/u,
      ),
    ).toBeDefined();
    const deletion = within(dialog).getByRole('row', { name: /Guest data deletion/u });
    expect(within(deletion).getAllByText('Included')).toHaveLength(4);
  });

  it.each(['compare', 'compare_solo', 'compare_agency', 'compare_enterprise'])(
    'has no Branding or API row or line on %s (sc-215001)',
    async (state) => {
      await billing(`?state=${state}`);
      const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
      const rows = within(dialog)
        .getAllByRole('rowheader')
        .map((one) => one.textContent);
      expect(rows.slice(-4)).toEqual(['Margin', 'Enquiries', 'Email domains', 'Audit log']);
      expect(dialog.textContent).not.toMatch(/Branding|\bAPI\b/u);
    },
  );

  it('prices every plan for the interval chosen, and Buy charges that one', async () => {
    await billing('?state=compare&currency=GBP');
    const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    expect(within(dialog).getByText('£46.80 a month')).toBeDefined();

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Yearly' }));
    expect(within(dialog).getByText('£468 a year')).toBeDefined();
    expect(within(dialog).getByText('£1,188 a year')).toBeDefined();
    expect(within(dialog).getByText('From £238.80 a month')).toBeDefined();

    fireEvent.click(within(box('Agency')).getByRole('button', { name: 'Buy Agency' }));
    const checkout = await screen.findByRole('dialog', {
      name: 'Paddle’s hosted checkout, not ours',
    });
    expect(
      within(checkout).getByText(/^The catalogue item: Agency, £990(\.00)? a year$/u),
    ).toBeDefined();
  });

  it('names Solo, its price and its next renewal once the payment is confirmed', async () => {
    await billing('?state=buy_checkout');
    const checkout = await screen.findByRole('dialog', {
      name: 'Paddle’s hosted checkout, not ours',
    });
    fireEvent.click(within(checkout).getByRole('button', { name: 'Pay' }));
    expect(await within(yourPlan()).findByText('Confirming your payment…')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Webhook: the plan is paid' }));
    expect(await within(yourPlan()).findByText('Solo')).toBeDefined();
    expect(within(yourPlan()).getByText(/^\$49 a month, renews /u)).toBeDefined();

    const method = screen.getByRole('region', { name: 'Payment method' });
    expect(within(method).getByText(/5556/u)).toBeDefined();
    expect(screen.queryByText(/^No payment method\./u)).toBeNull();
    expect(screen.queryByText(/^Add a payment method to pay for other/u)).toBeNull();
  });

  it('on Solo, offers Downgrade on Free and Move to Agency (sc-181853)', async () => {
    await billing('?state=compare_solo');
    await screen.findByRole('dialog', { name: 'Compare plans' });
    expect(within(box('Solo')).getByText('Your plan')).toBeDefined();
    expect(within(box('Free')).getByRole('button', { name: 'Downgrade…' })).toBeDefined();
    expect(within(box('Agency')).getByRole('button', { name: 'Move to Agency…' })).toBeDefined();
    expect(within(box('Agency')).queryByText(/more than 100 people/)).toBeNull();
    expect(within(box('Enterprise')).queryByText(/more than 100 people/)).toBeNull();
    expect(within(box('Enterprise')).getByRole('button', { name: 'Talk to us' })).toBeDefined();
    cleanup();
  });

  it('on Enterprise, compares Solo and Agency with no step and no “yet” line, and keeps Downgrade on Free', async () => {
    await billing('?state=compare_enterprise');
    await screen.findByRole('dialog', { name: 'Compare plans' });
    expect(within(box('Free')).getByRole('button', { name: 'Downgrade…' })).toBeDefined();
    for (const plan of ['Solo', 'Agency']) {
      expect(within(box(plan)).queryByRole('button')).toBeNull();
      expect(within(box(plan)).queryByText(/not offered here/u)).toBeNull();
    }
    cleanup();
  });
});
