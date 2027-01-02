import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { freeMoveDate } from '../routes/app/settings/planChange.ts';
import { routes } from '../routes/index.tsx';
import { houseDate } from './comparePlans.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const AT = '/demo/settings/plan-and-billing';

async function billing(query: string, title = 'Plan and billing') {
  render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] })} />,
  );
  await screen.findByRole('heading', { level: 1, name: title }, FIRST_LOAD);
}

function yourPlan(): HTMLElement {
  return screen.getByText('Your plan', { selector: '.pb-label' }).closest('section') as HTMLElement;
}

const SAME_YEAR = 'Thursday, Dec 31, 2026';
const NEXT_YEAR = 'Sunday, Dec 19, 2027';

describe('A move to Free from a paid plan shows its year (sc-193875)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(cleanup);

  it('writes the weekday, day, month and four-digit year in each locale', () => {
    expect(freeMoveDate('2027-12-19', 'en-US', 'UTC')).toBe(NEXT_YEAR);
    expect(freeMoveDate('2026-12-31', 'en-US', 'UTC')).toBe(SAME_YEAR);
    expect(freeMoveDate('2027-12-19', 'fr', 'UTC')).toBe('dimanche 19 déc. 2027');
    expect(freeMoveDate('2027-12-19', 'es', 'UTC')).toMatch(/^domingo,? 19 de dic\.? de 2027$/u);
    expect(freeMoveDate('2027-12-19', 'pt', 'UTC')).toMatch(/^domingo,? 19 de dez\. de 2027$/u);
    expect(houseDate('2026-12-02', 'en-US')).toBe('Wednesday, Dec 2');
  });

  it.each([
    ['free_cancel_solo', 'Cancel Solo?', 'Solo', SAME_YEAR],
    ['free_cancel_solo_yearly', 'Cancel Solo?', 'Solo', NEXT_YEAR],
    ['free_cancel_agency', 'Cancel Agency?', 'Agency', SAME_YEAR],
    ['free_cancel_agency_yearly', 'Cancel Agency?', 'Agency', NEXT_YEAR],
    ['free_downgrade_solo', 'Downgrade to Free?', 'Solo', SAME_YEAR],
    ['free_downgrade_solo_yearly', 'Downgrade to Free?', 'Solo', NEXT_YEAR],
    ['free_downgrade_agency', 'Downgrade to Free?', 'Agency', SAME_YEAR],
    ['free_downgrade_agency_yearly', 'Downgrade to Free?', 'Agency', NEXT_YEAR],
    ['free_cancel_enterprise', 'Cancel Enterprise?', 'Enterprise', SAME_YEAR],
    ['free_cancel_enterprise_yearly', 'Cancel Enterprise?', 'Enterprise', NEXT_YEAR],
    ['free_downgrade_enterprise', 'Downgrade to Free?', 'Enterprise', SAME_YEAR],
    ['free_downgrade_enterprise_yearly', 'Downgrade to Free?', 'Enterprise', NEXT_YEAR],
  ])(
    '%s: the confirmation and the scheduled line give the same dated year',
    async (state, title, plan, date) => {
      await billing(`?state=${state}`);
      const ask = await screen.findByRole('alertdialog', { name: title }, FIRST_LOAD);
      expect(
        within(ask).getByText(
          `Ire Events stays on ${plan} until ${date}, then moves to Free. Nothing is deleted.`,
        ),
      ).toBeDefined();

      fireEvent.click(within(ask).getByRole('button', { name: /^(Cancel plan|Downgrade)$/u }));
      expect(within(yourPlan()).getByText(`Moving to Free on ${date}.`)).toBeDefined();
    },
  );

  it.each([
    ['free_scheduled_solo', SAME_YEAR],
    ['free_scheduled_agency_yearly', NEXT_YEAR],
    ['free_scheduled_enterprise', SAME_YEAR],
    ['free_scheduled_enterprise_yearly', NEXT_YEAR],
  ])('%s: Your plan’s scheduled line carries the year', async (state, date) => {
    await billing(`?state=${state}`);
    expect(within(yourPlan()).getByText(`Moving to Free on ${date}.`)).toBeDefined();
  });

  it('counts the same live events on the page, in Compare plans and in the question (sc-190495)', async () => {
    await billing('?state=free_downgrade_solo');
    const over = /^You have 4 live events; this plan allows 2\./u;
    const ask = await screen.findByRole('alertdialog', { name: 'Downgrade to Free?' }, FIRST_LOAD);
    expect(within(ask).getByText(over)).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep Solo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.getByText('4 of 10 live events')).toBeDefined();
    expect(screen.queryByText(/1 of \d+ live event/u)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Change plan' }));
    expect(screen.getAllByText(over).length).toBeGreaterThan(0);
  });

  it('dates the scheduled move in French with its year', async () => {
    await billing('?state=free_scheduled_agency_yearly&lang=fr', 'Forfait et facturation');
    expect(screen.getByText(/^Passage à .+ le dimanche 19 déc\. 2027\.$/u)).toBeDefined();
  });

  it('dates an Enterprise move to Free in French with its year', async () => {
    await billing('?state=free_scheduled_enterprise&lang=fr', 'Forfait et facturation');
    expect(screen.getByText(/^Passage à .+ le jeudi 31 déc\. 2026\.$/u)).toBeDefined();
  });

  it('dates an Enterprise move to Free with its year, the existing fixture included', async () => {
    await billing('?state=scheduled');
    expect(within(yourPlan()).getByText('Moving to Free on Wednesday, Dec 2, 2026.')).toBeDefined();
  });
});
