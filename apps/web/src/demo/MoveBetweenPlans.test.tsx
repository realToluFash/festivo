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

    expect(await within(ask).findByText('$43.55', {}, FIRST_LOAD)).toBeDefined();
    expect(within(ask).getByText('$40 plus $3.55 sales tax.')).toBeDefined();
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
    expect(within(ask).getByText('Includes £6 VAT.')).toBeDefined();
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

describe('The renewal cutoff and the rechecked charge (sc-181853)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('names the last time to keep Agency in the downgrade and on the scheduled move', async () => {
    await billing('?state=move_down_ask');
    const ask = await screen.findByRole('alertdialog', { name: 'Downgrade to Solo?' });
    expect(
      within(ask).getByText(/^You can change your mind and keep Agency until .*13.*08:44 GMT\.$/u),
    ).toBeDefined();
    cleanup();

    await billing('?state=move_scheduled');
    expect(
      within(yourPlan()).getByText(/^You can keep Agency until .*08:44 GMT\.$/u),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /the renewal cutoff starts$/u }));
    expect(within(yourPlan()).queryByRole('button', { name: 'Keep Agency' })).toBeNull();
    expect(
      within(yourPlan()).getByText(
        /^Your renewal is already being processed, so the move to Solo/u,
      ),
    ).toBeDefined();
    cleanup();
  });

  it('keeps the scheduled line with no Keep Agency during the cutoff, and only the line for an Admin', async () => {
    await billing('?state=move_scheduled_renewing');
    expect(within(yourPlan()).getByText(/^Moving to Solo on /u)).toBeDefined();
    expect(within(yourPlan()).queryByRole('button', { name: 'Keep Agency' })).toBeNull();
    cleanup();

    await billing('?state=move_scheduled_renewing&as=julien');
    expect(within(yourPlan()).getByText(/^Moving to Solo on /u)).toBeDefined();
    expect(within(yourPlan()).queryByText(/already being processed/u)).toBeNull();
    cleanup();
  });

  it('refuses Keep Agency pressed on a page opened before the cutoff', async () => {
    await billing('?state=keep_late');
    fireEvent.click(within(yourPlan()).getByRole('button', { name: 'Keep Agency' }));
    expect(within(yourPlan()).getByRole('alert').textContent).toMatch(
      /^Agency can no longer be kept: your renewal is already being processed\./u,
    );
    expect(within(yourPlan()).getByText(/^Moving to Solo on /u)).toBeDefined();
    expect(within(yourPlan()).queryByRole('button', { name: 'Keep Agency' })).toBeNull();
  });

  it.each([
    ['compare_solo_renewing', 'Agency'],
    ['compare_agency_renewing', 'Solo'],
  ])('%s: Compare plans stays readable with no move to %s', async (state, other) => {
    await billing(`?state=${state}`);
    expect(within(box(other)).queryByRole('button')).toBeNull();
    expect(within(box(other)).getByText(/^Your renewal is being processed\./u)).toBeDefined();
    cleanup();
  });

  it.each([
    ['move_up_late', 'Move to Agency?', /^Your renewal is being processed.*stays on Solo\./u],
    ['move_down_late', 'Downgrade to Solo?', /^Your renewal is being processed.*renews on Agency/u],
  ])(
    '%s: a confirmation sent in the cutoff is refused, and the page then reads as renewing',
    async (state, title, says) => {
      await billing(`?state=${state}`);
      const ask = await screen.findByRole('alertdialog', { name: title });
      expect(within(ask).getByRole('alert').textContent).toMatch(says);
      fireEvent.click(within(ask).getByRole('button', { name: 'Close' }));
      expect(
        within(box(state === 'move_up_late' ? 'Agency' : 'Solo')).queryByRole('button'),
      ).toBeNull();
      cleanup();
    },
  );

  it('shows the changed terms, and moves only on a second confirmation', async () => {
    await billing('?state=move_up_changed');
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(within(ask).getByRole('alert').textContent).toMatch(
      /^The terms changed since you opened this\./u,
    );
    expect(within(ask).getByText('Due today: was $43.55, now $43.48.')).toBeDefined();
    expect(within(ask).getByText('Tax: was $3.55, now $3.54.')).toBeDefined();
    expect(within(yourPlan()).getByText('Solo')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Move to Agency' }));
    expect(await within(yourPlan()).findByText('Agency')).toBeDefined();
    cleanup();
  });

  it('says today’s charge could not be confirmed, and Try again asks the provider again', async () => {
    await billing('?state=move_up_unconfirmed');
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(within(ask).getByRole('alert').textContent).toMatch(
      /^Today’s charge could not be confirmed\. Nothing was charged, and Ire Events stays on Solo\./u,
    );
    fireEvent.click(within(ask).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('$43.55', {}, FIRST_LOAD)).toBeDefined();
    cleanup();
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
