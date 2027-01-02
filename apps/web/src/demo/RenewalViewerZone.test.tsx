import { cleanup, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { moveClockOf, renewsOn } from './comparePlans.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const AT = '/demo/settings/plan-and-billing';
const AUCKLAND = '&zone=Pacific/Auckland&renewal=11:15';
const LONDON = '&zone=Europe/London&renewal=11:15';
const NO_ZONE = '&zone=none&renewal=11:15';

async function billing(query: string) {
  render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] })} />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Plan and billing' }, FIRST_LOAD);
}

function yourPlan(): HTMLElement {
  return screen.getByText('Your plan', { selector: '.pb-label' }).closest('section') as HTMLElement;
}

describe('Your plan’s renewal date in the viewer’s zone (sc-191502)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it.each([
    ['Pacific/Auckland', '14 Dec 2026'],
    ['Europe/London', '13 Dec 2026'],
    ['none', '13 Dec 2026'],
  ])('dates the Agency renewal at 11:15 UTC on 13 December 2026 read in %s', (zone, date) => {
    expect(renewsOn('2026-12-13', 'en-GB', moveClockOf(zone, '11:15'))).toBe(date);
  });

  it.each([
    ['es', '14 dic 2026'],
    ['fr', '14 déc. 2026'],
    ['pt', '14 de dez. de 2026'],
  ])('keeps the short date pattern in %s', (locale, date) => {
    expect(renewsOn('2026-12-13', locale, moveClockOf('Pacific/Auckland', '11:15'))).toBe(date);
  });

  it('shows the renewal and the move on the same local day, with and without the move', async () => {
    for (const [zone, day] of [
      [AUCKLAND, '14'],
      [LONDON, '13'],
      [NO_ZONE, '13'],
    ] as const) {
      const renews = new RegExp(`a month, renews \\D*${day}\\D*2026$`, 'u');

      await billing(`?state=on_agency${zone}`);
      expect(within(yourPlan()).getByText(renews)).toBeDefined();
      cleanup();

      await billing(`?state=move_scheduled${zone}`);
      expect(within(yourPlan()).getByText(renews)).toBeDefined();
      expect(
        within(yourPlan()).getByText(new RegExp(`^Moving to Solo on \\D*${day}\\D*2026\\.$`, 'u')),
      ).toBeDefined();
      cleanup();
    }
  });

  it('gives an Admin the Owner’s date and no billing actions', async () => {
    await billing(`?state=on_agency${AUCKLAND}&as=julien`);
    expect(within(yourPlan()).getByText(/renews \D*14\D*2026$/u)).toBeDefined();
    expect(
      within(yourPlan()).queryByRole('button', { name: /Change plan|Cancel plan/u }),
    ).toBeNull();
    cleanup();
  });

  it.each([
    ['on_solo', /a month, renews \D*29\D*2026$/u],
    ['on_solo_yearly', /a year, renews \D*29\D*2027$/u],
    ['on_agency_yearly', /a year, renews \D*29\D*2027$/u],
    ['a', /a month, renews \D*3\D*2026$/u],
    ['a-yearly', /a year, renews \D*3\D*2027$/u],
    ['a-contract', /^Your contract runs until \D*1\D*2027$/u],
  ])('dates %s in Auckland', async (state, line) => {
    await billing(`?state=${state}${AUCKLAND}`);
    expect(within(yourPlan()).getByText(line)).toBeDefined();
    cleanup();
  });

  it.each([
    ['a-contract-13-dec', 'Your contract runs until'],
    ['trial-13-dec', 'Your Enterprise trial ends on'],
  ])('dates %s on the local day either side of 11:15 UTC', async (state, words) => {
    for (const [zone, day] of [
      [AUCKLAND, '14'],
      [LONDON, '13'],
      [NO_ZONE, '13'],
    ] as const) {
      await billing(`?state=${state}${zone}`);
      expect(
        within(yourPlan()).getByText(new RegExp(`^${words} \\D*${day}\\D*2026$`, 'u')),
      ).toBeDefined();
      cleanup();
    }
  });

  it('adds no date where the summary has none', async () => {
    await billing(`?state=a-free${AUCKLAND}`);
    expect(within(yourPlan()).queryByText(/renews|runs until|ends on/u)).toBeNull();
    cleanup();
  });
});
