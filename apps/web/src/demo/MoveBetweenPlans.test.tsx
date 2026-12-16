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

describe('Moving between Solo and Agency (sc-181853)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('shows today’s prorated amount and the next payment before Move to Agency charges', async () => {
    await billing('?state=compare_solo');
    fireEvent.click(within(box('Agency')).getByRole('button', { name: 'Move to Agency…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' }, FIRST_LOAD);

    expect(await within(ask).findByText('$40 plus sales tax', {}, FIRST_LOAD)).toBeDefined();
    expect(
      within(ask).getByText(
        /^The difference for the 15 days left of this period\. Agency starts at once/u,
      ),
    ).toBeDefined();
    expect(
      within(ask).getByText(/^Next payment .+: \$129 plus sales tax a month\.$/u),
    ).toBeDefined();

    fireEvent.click(within(ask).getByRole('button', { name: 'Move to Agency' }));
    expect(await within(yourPlan()).findByText('Agency')).toBeDefined();
    expect(within(yourPlan()).getByText(/^\$129 a month, renews .*13/u)).toBeDefined();
    cleanup();
  });

  it('charges the amount with VAT in a VAT country', async () => {
    await billing('?state=move_up_ask&currency=GBP');
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(within(ask).getByText('£36')).toBeDefined();
    cleanup();
  });

  it('keeps Solo on a refused charge and offers Update payment method', async () => {
    await billing('?state=move_up_refused');
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(within(ask).getByRole('alert').textContent).toMatch(
      /^The payment provider refused the charge\. Nothing was charged, and Ire Events stays on Solo\./u,
    );
    expect(within(ask).queryByRole('button', { name: 'Move to Agency' })).toBeNull();
    fireEvent.click(within(ask).getByRole('button', { name: 'Update payment method' }));
    expect(
      await screen.findByRole('dialog', { name: 'Paddle’s hosted page, not ours' }),
    ).toBeDefined();
    expect(within(yourPlan()).getByText('Solo')).toBeDefined();
    cleanup();
  });

  it('offers the other plan only in the interval the organisation is billed in', async () => {
    await billing('?state=compare_solo');
    const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Yearly' }));
    expect(within(box('Agency')).queryByRole('button')).toBeNull();
    expect(within(box('Agency')).getByText(/^Your plan is billed monthly/u)).toBeDefined();
    cleanup();
  });

  it('schedules the move down to Solo at the period’s end, and Keep Agency undoes it', async () => {
    await billing('?state=compare_agency');
    fireEvent.click(within(box('Solo')).getByRole('button', { name: 'Downgrade…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Downgrade to Solo?' });
    expect(within(ask).getByText(/^You have 12 live events; this plan allows 10\./u)).toBeDefined();
    expect(within(ask).getByText(/^You have 5 team seats; this plan allows 3\./u)).toBeDefined();
    expect(within(ask).getByText(/Branding\.$/u)).toBeDefined();

    fireEvent.click(within(ask).getByRole('button', { name: 'Downgrade' }));
    expect(within(yourPlan()).getByText(/^Moving to Solo on .*13\.$/u)).toBeDefined();
    expect(within(yourPlan()).queryByRole('button', { name: 'Change plan' })).toBeNull();
    expect(within(yourPlan()).queryByRole('button', { name: 'Cancel plan…' })).toBeNull();

    fireEvent.click(within(yourPlan()).getByRole('button', { name: 'Keep Agency' }));
    expect(within(yourPlan()).queryByText(/^Moving to Solo/u)).toBeNull();
    cleanup();
  });

  it('lands on Solo on that date with nothing deleted', async () => {
    await billing('?state=move_scheduled');
    fireEvent.click(screen.getByRole('button', { name: /comes$/u }));
    expect(within(yourPlan()).getByText('Solo')).toBeDefined();
    expect(within(yourPlan()).getByText(/^\$49 a month, renews /u)).toBeDefined();
    expect(
      within(yourPlan()).getByText(/^Nothing was deleted\. Everything over Solo’s limits/u),
    ).toBeDefined();
    cleanup();
  });

  it('shows the scheduled move with no Keep Agency to an Admin, who has no billing.manage', async () => {
    await billing('?state=move_scheduled&as=julien');
    expect(within(yourPlan()).getByText(/^Moving to Solo on /u)).toBeDefined();
    expect(within(yourPlan()).queryByRole('button', { name: 'Keep Agency' })).toBeNull();
  });
});

describe('Compare plans on Solo or Agency before the move between them (sc-181851)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it.each([
    ['compare_solo_before_move', 'Agency'],
    ['compare_agency_before_move', 'Solo'],
  ])(
    '%s: the other paid plan says not yet, with no step; Free keeps Downgrade',
    async (state, other) => {
      await billing(`?state=${state}`);
      const theirs = box(other);
      expect(
        within(theirs).getByText('Moving between paid plans is not offered here yet.'),
      ).toBeDefined();
      expect(within(theirs).queryByRole('button')).toBeNull();
      expect(within(box('Free')).getByRole('button', { name: 'Downgrade…' })).toBeDefined();
      cleanup();
    },
  );
});
