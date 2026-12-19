import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { routes } from '../routes/index.tsx';
import { buyerOf, moveClockOf, moveDate, moveTerms, termText } from './comparePlans.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const AT = '/demo/settings/plan-and-billing';

async function billing(query: string, title = 'Plan and billing') {
  render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] })} />,
  );
  await screen.findByRole('heading', { level: 1, name: title }, FIRST_LOAD);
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
    expect(within(ask).getByText('$40 + $3.55 (sales tax).')).toBeDefined();
    expect(
      within(ask).getByText(
        /^Price difference for the remaining 15 days of this billing period\. Agency starts immediately/u,
      ),
    ).toBeDefined();
    expect(
      within(ask).getByText(/^Next payment .*13.*2026: \$129 plus sales tax a month\.$/u),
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
    expect(within(ask).getByText('Includes £6 (VAT).')).toBeDefined();
    cleanup();
  });

  it('keeps Solo on a refused charge and offers Update payment method', async () => {
    await billing('?state=move_up_refused');
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(within(ask).getByRole('alert').textContent).toMatch(
      /^The payment provider refused the charge\. Nothing was charged and Ire Events stays on Solo\./u,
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
    expect(within(yourPlan()).getByText(/^Moving to Solo on .*13.*2026\.$/u)).toBeDefined();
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
      within(yourPlan()).getByText(
        /^Nothing was deleted\. You can still view anything that exceeds the limits of Solo/u,
      ),
    ).toBeDefined();
    cleanup();
  });

  it('keeps the product’s Free wording on a downgrade to Free, apart from the paid one (#7772)', async () => {
    await billing('?state=downgraded');
    expect(within(yourPlan()).getByText(en.planAndBilling.compare.downgraded)).toBeDefined();
    cleanup();

    await billing('?state=downgraded&lang=fr', 'Forfait et facturation');
    expect(screen.getByText(fr.planAndBilling.compare.downgraded)).toBeDefined();
    cleanup();

    await billing('?state=moved_down');
    expect(
      within(yourPlan()).getByText(
        en.planAndBilling.compare.downgradedPaid.replace('{{plan}}', 'Solo'),
      ),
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

  it.each([
    ['move_down_ask', 'Si vous changez d’avis, vous pouvez demander à garder le forfait Agency'],
    ['move_scheduled', 'Pour garder le forfait Agency, faites-en la demande'],
  ])('uses “avant le” before the French cutoff date in %s', async (state, sentenceStart) => {
    await billing(`?state=${state}&lang=fr`, 'Forfait et facturation');

    expect(
      await screen.findByText((text) =>
        text.startsWith(`${sentenceStart} avant le 13 décembre 2026`),
      ),
    ).toBeDefined();
    cleanup();
  });

  it('names the last time to keep Agency in the downgrade and on the scheduled move', async () => {
    await billing('?state=move_down_ask&zone=Europe/London');
    const ask = await screen.findByRole('alertdialog', { name: 'Downgrade to Solo?' });
    expect(
      within(ask).getByText(
        /^If you change your mind, you can keep Agency by acting before .*13.*2026.*08:44 GMT\.$/u,
      ),
    ).toBeDefined();
    cleanup();

    await billing('?state=move_scheduled&zone=Europe/London');
    expect(
      within(yourPlan()).getByText(/^To keep Agency, act before .*08:44 GMT\.$/u),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /the renewal cutoff starts$/u }));
    expect(within(yourPlan()).queryByRole('button', { name: 'Keep Agency' })).toBeNull();
    expect(
      within(yourPlan()).getByText(
        /^Your renewal is being processed\. The move to Solo will go ahead on .*13.*2026\.$/u,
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
    expect(within(yourPlan()).queryByText(/will go ahead/u)).toBeNull();
    cleanup();
  });

  it('refuses Keep Agency pressed on a page opened before the cutoff', async () => {
    await billing('?state=keep_late');
    fireEvent.click(within(yourPlan()).getByRole('button', { name: 'Keep Agency' }));
    expect(within(yourPlan()).getByRole('alert').textContent).toMatch(
      /^It is too late to keep Agency\. Your renewal is being processed.* on .*13.*2026\.$/u,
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
    ['compare_solo_renewing'],
    ['compare_agency_renewing'],
    ['compare_agency_renewing_yearly'],
  ])('%s: Free has no Downgrade… during the cutoff, only why', async (state) => {
    await billing(`?state=${state}`);
    expect(within(box('Free')).queryByRole('button')).toBeNull();
    expect(
      within(box('Free')).getByText(
        'Your renewal is being processed and will go ahead as scheduled. You can request cancellation once it finishes.',
      ),
    ).toBeDefined();
    cleanup();
  });

  it.each(['plan_renewing', 'plan_renewing_yearly'])(
    '%s: Your plan says why in place of Cancel plan…',
    async (state) => {
      await billing(`?state=${state}`);
      expect(within(yourPlan()).queryByRole('button', { name: 'Cancel plan…' })).toBeNull();
      expect(
        within(yourPlan()).getByText(/^Your renewal is being processed and will go ahead/u),
      ).toBeDefined();
      cleanup();
    },
  );

  it.each([
    ['cancel_late', 'Cancel Agency?'],
    ['free_downgrade_late', 'Downgrade to Free?'],
  ])(
    '%s: a cancellation sent in the cutoff is not scheduled, Close only, and the view refreshes',
    async (state, title) => {
      await billing(`?state=${state}`);
      const ask = await screen.findByRole('alertdialog', { name: title });
      expect(within(ask).getByRole('alert').textContent).toBe(
        'Cancellation was not scheduled. Your renewal will go ahead as scheduled. You can request cancellation once renewal finishes.',
      );
      expect(
        within(ask)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['Close']);
      fireEvent.click(within(ask).getByRole('button', { name: 'Close' }));
      if (state === 'cancel_late') {
        expect(within(yourPlan()).queryByRole('button', { name: 'Cancel plan…' })).toBeNull();
        expect(within(yourPlan()).queryByText(/^Moving to Free/u)).toBeNull();
      } else {
        expect(within(box('Free')).queryByRole('button')).toBeNull();
        await waitFor(() => expect(document.activeElement?.closest('section')).toBe(box('Free')));
      }
      cleanup();
    },
  );

  it.each([
    ['move_up_late', 'Move to Agency?', /^Your renewal is being processed.*stays on Solo\./u],
    [
      'move_down_late',
      'Downgrade to Solo?',
      /^Your renewal is being processed\. No change was scheduled\..*will renew on Agency/u,
    ],
  ])(
    '%s: a confirmation sent in the cutoff is refused, and the page then reads as renewing',
    async (state, title, says) => {
      await billing(`?state=${state}`);
      const ask = await screen.findByRole('alertdialog', { name: title });
      expect(within(ask).getByRole('alert').textContent).toMatch(says);
      fireEvent.click(within(ask).getByRole('button', { name: 'Close' }));
      const target = box(state === 'move_up_late' ? 'Agency' : 'Solo');
      expect(within(target).queryByRole('button')).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(
          within(target)
            .getByText(/renewal/u)
            .closest('p'),
        ),
      );
      cleanup();
    },
  );

  it('shows the changed terms, and moves only on a second confirmation', async () => {
    await billing('?state=move_up_changed');
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(within(ask).getByRole('alert').textContent).toMatch(
      /^The payment terms have changed\./u,
    );
    expect(within(ask).getByText('Due today went from $43.55 to $43.48.')).toBeDefined();
    expect(within(ask).getByText('Tax went from $3.55 to $3.54.')).toBeDefined();
    expect(within(yourPlan()).getByText('Solo')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Move to Agency' }));
    expect(await within(yourPlan()).findByText('Agency')).toBeDefined();
    cleanup();
  });

  it('says today’s charge could not be confirmed, and Try again asks the provider again', async () => {
    await billing('?state=move_up_unconfirmed');
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(within(ask).getByRole('alert').textContent).toMatch(
      /^We could not confirm the exact amount due today\. Nothing was charged and Ire Events stays on Solo\./u,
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

describe('What changed names the next payment date with its year (sc-181853)', () => {
  it('writes both dates of a moved next payment in full', () => {
    const buyer = buyerOf('USD', false);
    const seen = moveTerms(80, buyer, 'USD', '2026-12-13', 129);
    const fresh = moveTerms(80, buyer, 'USD', '2027-01-13', 129);

    const london = moveClockOf('Europe/London', null);

    expect(termText('next_date', seen, 'en-GB', london)).toBe('13 December 2026');
    expect(termText('next_date', fresh, 'en-GB', london)).toBe('13 January 2027');

    const auckland = moveClockOf('Pacific/Auckland', '11:15');

    expect(termText('next_date', seen, 'en-GB', auckland)).toBe('14 December 2026');
    expect(termText('next_date', fresh, 'en-GB', auckland)).toBe('14 January 2027');
  });
});

describe('Solo and Agency move dates read in the viewer’s zone (sc-191451)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  const AUCKLAND = '&zone=Pacific/Auckland&renewal=11:15';

  it('dates the move and its cutoff each on its own local day in Auckland', async () => {
    await billing(`?state=move_down_ask${AUCKLAND}`);
    const ask = await screen.findByRole('alertdialog', { name: 'Downgrade to Solo?' });
    expect(within(ask).getByText(/until \D*14\D*2026, then moves to Solo\./u)).toBeDefined();
    expect(within(ask).getByText(/acting before \D*13\D*2026, 23:45 GMT\+13\.$/u)).toBeDefined();
    cleanup();

    await billing(`?state=move_scheduled${AUCKLAND}`);
    expect(within(yourPlan()).getByText(/^Moving to Solo on \D*14\D*2026\.$/u)).toBeDefined();
    expect(
      within(yourPlan()).getByText(/^To keep Agency, act before \D*13\D*2026, 23:45 GMT\+13\.$/u),
    ).toBeDefined();
    cleanup();

    await billing(`?state=move_scheduled${AUCKLAND}&as=julien`);
    expect(within(yourPlan()).getByText(/^Moving to Solo on \D*14\D*2026\.$/u)).toBeDefined();
    expect(within(yourPlan()).queryByText(/act before/u)).toBeNull();
    cleanup();
  });

  it('dates Move to Agency?’s next payment in the viewer’s zone', async () => {
    await billing(`?state=move_up_ask${AUCKLAND}`);
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(
      await within(ask).findByText(/^Next payment \D*14\D*2026: /u, {}, FIRST_LOAD),
    ).toBeDefined();
    cleanup();
  });

  it('dates the changed terms’ next payment in the viewer’s zone', async () => {
    await billing(`?state=move_up_changed${AUCKLAND}`);
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(within(ask).getByText('Due today went from $43.55 to $43.48.')).toBeDefined();
    expect(within(ask).getByText(/^Next payment \D*14\D*2026: /u)).toBeDefined();
    cleanup();
  });

  it('keeps the late lines on the viewer’s day', async () => {
    await billing(`?state=keep_late${AUCKLAND}`);
    fireEvent.click(within(yourPlan()).getByRole('button', { name: 'Keep Agency' }));
    expect(within(yourPlan()).getByRole('alert').textContent).toMatch(
      /will go ahead on \D*14\D*2026\.$/u,
    );
    cleanup();
  });

  it('writes the cutoff with the zone’s short name, and UTC when the browser gives none', async () => {
    await billing('?state=move_scheduled&zone=America/New_York&renewal=02:00');
    expect(within(yourPlan()).getByText(/^Moving to Solo on \D*12\D*2026\.$/u)).toBeDefined();
    expect(
      within(yourPlan()).getByText(/^To keep Agency, act before \D*12\D*2026, 20:30 GMT-5\.$/u),
    ).toBeDefined();
    cleanup();

    await billing('?state=move_scheduled&zone=none');
    expect(
      within(yourPlan()).getByText(/^To keep Agency, act before \D*13\D*2026, 08:44 UTC\.$/u),
    ).toBeDefined();
    cleanup();
  });

  it.each([
    ['en-GB', '14 December 2026'],
    ['es', '14 de diciembre de 2026'],
    ['fr', '14 décembre 2026'],
    ['pt', '14 de dezembro de 2026'],
  ])('writes the Auckland move date in %s’s long form', (locale, date) => {
    expect(moveDate('2026-12-13', locale, moveClockOf('Pacific/Auckland', '11:15'))).toBe(date);
  });

  it('falls back to the sample time and the browser’s zone for what it cannot read', () => {
    const clock = moveClockOf('Not/AZone', '25:00');
    expect(clock.renewsAt).toBe('09:14');
    expect(clock.zone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  });
});
