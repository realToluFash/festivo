import {
  cleanup,
  fireEvent,
  getDefaultNormalizer,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { NOW_WORDS } from './cancelNow.ts';
import { CancelNow } from './CancelNow.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const { heading, datedLink, undatedLink, undated, cutoff, late } = NOW_WORDS.en;

async function billing(query: string, title = 'Plan and billing') {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/settings/plan-and-billing${query}&renewal=23:30`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: title }, FIRST_LOAD);

  return router;
}

const asks = (name: string) => screen.findByRole('alertdialog', { name }, FIRST_LOAD);

function yourPlan(): HTMLElement {
  return screen.getByText('Your plan', { selector: '.pb-label' }).closest('section') as HTMLElement;
}

describe('Cancelling now, within the cooling-off period (sc-201662)', () => {
  beforeEach(() => {
    cleanup();
    __setConfig({ ...tested, environment: 'development' });
  });

  it.each([
    ['now_cancel_solo', 'Cancel Solo?', 'Keep Solo', 'Cancel plan'],
    ['now_cancel_agency_yearly', 'Cancel Agency?', 'Keep Agency', 'Cancel plan'],
    ['now_downgrade_solo_yearly', 'Downgrade to Free?', 'Keep Solo', 'Downgrade'],
    ['now_downgrade_agency', 'Downgrade to Free?', 'Keep Agency', 'Downgrade'],
  ])('%s: the dated route, read before the choice', async (state, title, keep, go) => {
    await billing(`?state=${state}`);
    const ask = await asks(title);
    expect(within(ask).getByText(heading)).toBeDefined();
    expect(within(ask).getByText(/24.*2026 \(London time\)/u)).toBeDefined();
    const link = within(ask).getByRole('link', { name: datedLink });
    expect(link.getAttribute('href')).toBe('/demo/refund-policy');
    const keepButton = within(ask).getByRole('button', { name: keep });
    expect(link.compareDocumentPosition(keepButton)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(ask).getByRole('button', { name: go })).toBeDefined();
    await waitFor(() => expect(document.activeElement?.textContent).toBe(title));
  });

  it('opens the Refund policy and schedules nothing', async () => {
    const router = await billing('?state=now_cancel_agency');
    fireEvent.click(within(await asks('Cancel Agency?')).getByRole('link', { name: datedLink }));
    await screen.findByRole('heading', { level: 1, name: 'Refund policy' }, FIRST_LOAD);
    expect(router.state.location.pathname).toBe('/demo/refund-policy');
  });

  it.each([
    'eu',
    'eu_holiday',
    'eu_late',
    'eu_limit',
    'eu_unresolved',
    'gb_late',
    'gb_limit',
    'gb_unresolved',
    'unknown',
    'notice',
  ])('%s: no date and no refund promised, in the dialog and then in Your plan', async (window) => {
    await billing(`?state=now_cancel_agency&window=${window}`);
    const ask = await asks('Cancel Agency?');
    expect(within(ask).getByText(undated)).toBeDefined();
    expect(within(ask).queryByText(/get a refund/u)).toBeNull();
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel plan' }));
    expect(await within(yourPlan()).findByText(/^Moving to Free/u)).toBeDefined();
    expect(within(yourPlan()).getByRole('link', { name: undatedLink })).toBeDefined();
  });

  it.each([
    'expired',
    'eu_holiday_after',
    'eu_late_after',
    'eu_limit_after',
    'gb_late_after',
    'gb_limit_after',
  ])('%s: nothing once the last day has passed, and the focus starts on Keep', async (window) => {
    await billing(`?state=now_cancel_agency&window=${window}`);
    const ask = await asks('Cancel Agency?');
    expect(within(ask).queryByText(heading)).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Keep Agency' })),
    );
  });

  it.each([
    ['eu_unresolved', true],
    ['eu_limit_after', false],
    ['gb_limit', true],
    ['gb_limit_after', false],
  ])(
    '%s: a move to Solo keeps the route in Your plan only while it may be open',
    async (window, open) => {
      await billing(`?state=now_scheduled_solo&window=${window}`);
      expect(within(yourPlan()).getByText(/^Moving to Solo/u)).toBeDefined();
      expect(within(yourPlan()).queryByText(undated) != null).toBe(open);
    },
  );

  it('leaves the route out of the Agency to Solo dialog, and shows it once that move is scheduled', async () => {
    await billing('?state=now_downgrade_agency_solo');
    const ask = await asks('Downgrade to Solo?');
    expect(within(ask).queryByText(heading)).toBeNull();
    fireEvent.click(within(ask).getByRole('button', { name: 'Downgrade' }));
    expect(await within(yourPlan()).findByText(/^Moving to Solo/u)).toBeDefined();
    expect(within(yourPlan()).getByText(heading)).toBeDefined();
  });

  it.each([
    ['en', 'Europe/London', /24 June 2026 \(London time\)/u],
    ['pt', 'Europe/London', /24 de junho de 2026 \(hora de Londres\)/u],
    ['fr', 'Africa/Lagos', /24 juin 2026 \(heure de Lagos\)/u],
  ] as const)('%s, %s: the same zone words in summer, on a pt-BR browser', (copy, zone, words) => {
    const language = vi.spyOn(navigator, 'language', 'get').mockReturnValue('pt-BR');
    render(
      <MemoryRouter>
        <CancelNow route={{ kind: 'dated', day: '2026-06-24', zone }} copy={copy} />
      </MemoryRouter>,
    );
    expect(screen.getByText(words)).toBeDefined();
    language.mockRestore();
  });

  it.each(['switch', 'switch_canada'])(
    '%s: no date once a monthly plan has moved to yearly',
    async (window) => {
      await billing(`?state=now_cancel_agency_yearly&window=${window}`);
      expect(within(await asks('Cancel Agency?')).getByText(undated)).toBeDefined();
    },
  );

  it.each([
    ['gb', /Next payment .*Dec 18\./u, /renews Dec 1[89], 2027/u],
    ['gb_limit', /Next payment .*Mar 1\./u, /renews Mar [12], 2029/u],
  ])(
    '%s: drops the date once Switch to yearly is paid, and renews a year on',
    async (window, promised, renews) => {
      await billing(`?state=now_cancel_agency&window=${window}`);
      fireEvent.click(
        within(await asks('Cancel Agency?')).getByRole('button', { name: 'Keep Agency' }),
      );
      fireEvent.click(await within(yourPlan()).findByRole('button', { name: 'Switch to yearly' }));
      const ask = await asks('Switch to yearly?');
      const line = (await within(ask).findByText(/due today/u)).textContent;
      expect(line).toMatch(promised);
      expect(line).not.toContain('-$');
      fireEvent.click(within(ask).getByRole('button', { name: 'Switch to yearly' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Webhook: the year is paid' }));
      expect(yourPlan().textContent).toMatch(renews);
      fireEvent.click(await within(yourPlan()).findByRole('button', { name: 'Cancel plan…' }));
      expect(within(await asks('Cancel Agency?')).getByText(undated)).toBeDefined();
    },
  );

  it('switch_renewed: the renewal’s own last day', async () => {
    await billing('?state=now_cancel_agency_yearly&window=switch_renewed');
    expect(
      within(await asks('Cancel Agency?')).getByText(/24.*2026 \(London time\)/u),
    ).toBeDefined();
  });

  it('dates the plan from its own purchase', async () => {
    await billing('?state=now_scheduled&window=eu_late');
    expect(within(yourPlan()).getByText(/^Moving to Free on .*\b2[89]\b.*2027/u)).toBeDefined();
  });

  it('gives way to Cancel plan… once Keep Agency ends the move', async () => {
    await billing('?state=now_scheduled_solo');
    expect(within(yourPlan()).getByRole('link', { name: datedLink })).toBeDefined();
    fireEvent.click(within(yourPlan()).getByRole('button', { name: 'Keep Agency' }));
    expect(await within(yourPlan()).findByRole('button', { name: 'Cancel plan…' })).toBeDefined();
    expect(within(yourPlan()).queryByRole('link', { name: datedLink })).toBeNull();
  });

  it('is not offered to an Admin, who cannot cancel', async () => {
    await billing('?state=now_scheduled&as=julien');
    expect(within(yourPlan()).getByText(/^Moving to Free/u)).toBeDefined();
    expect(within(yourPlan()).queryByText(heading)).toBeNull();
  });

  it.each(['now_cutoff', 'now_cutoff_yearly'])(
    '%s: the cutoff line alone, unless a window may be longer',
    async (state) => {
      await billing(`?state=${state}`);
      expect(within(yourPlan()).getByText(cutoff)).toBeDefined();
      expect(within(yourPlan()).queryByText(heading)).toBeNull();
      cleanup();

      await billing(`?state=${state}&window=notice`);
      expect(within(yourPlan()).getByText(cutoff)).toBeDefined();
      expect(within(yourPlan()).getByRole('link', { name: undatedLink })).toBeDefined();
    },
  );

  it('reads Your plan at the cutoff once it starts, when only a longer window is still open', async () => {
    const startCutoff = () =>
      fireEvent.click(screen.getByRole('button', { name: /the renewal cutoff starts$/u }));

    await billing('?state=now_scheduled_solo');
    expect(within(yourPlan()).getByRole('link', { name: datedLink })).toBeDefined();
    startCutoff();
    expect(screen.getByText(/Read 2027-01-10 23:15 UTC\.$/u)).toBeDefined();
    expect(within(yourPlan()).queryByText(heading)).toBeNull();
    cleanup();

    await billing('?state=now_scheduled_solo&window=notice');
    startCutoff();
    expect(within(yourPlan()).getByText(undated)).toBeDefined();
    expect(within(yourPlan()).getByRole('link', { name: undatedLink })).toBeDefined();
  });

  it.each([
    ['now_cancel_late', 'Cancel Agency?'],
    ['now_downgrade_late', 'Downgrade to Free?'],
  ])('%s: refused, with the route only where a window may be longer', async (state, title) => {
    await billing(`?state=${state}`);
    let ask = await asks(title);
    expect(within(ask).getByRole('alert').textContent).toBe(late);
    expect(within(ask).queryByText(heading)).toBeNull();
    cleanup();

    await billing(`?state=${state}&window=notice`);
    ask = await asks(title);
    expect(within(ask).getByRole('link', { name: undatedLink })).toBeDefined();
    cleanup();

    await billing(`?state=${state}&window=confirmed`);
    ask = await asks(title);
    expect(within(ask).getByText(/24.*2027/u)).toBeDefined();
  });

  it('refuses Cancel plan pressed after the cutoff, and puts the focus on the answer', async () => {
    await billing('?state=now_cancel_closing&window=notice');
    fireEvent.click(
      within(await asks('Cancel Agency?')).getByRole('button', { name: 'Cancel plan' }),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(late);
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Cancel Agency?'));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(within(yourPlan()).getByText(cutoff)).toBeDefined();
    expect(within(yourPlan()).getByRole('link', { name: undatedLink })).toBeDefined();
  });

  it('dates the period’s end in the viewer’s zone and the last day in its own', async () => {
    await billing('?state=now_cancel_agency&zone=Pacific/Auckland');
    const ask = await asks('Cancel Agency?');
    expect(within(ask).getByText(/stays on Agency until .*\b11\b.*2027/u)).toBeDefined();
    expect(within(ask).getByText(/24.*2026 \(London time\)/u)).toBeDefined();
  });

  it.each(['es', 'fr', 'pt'] as const)('%s: the settled words', async (lang) => {
    const words = NOW_WORDS[lang];
    await billing(
      `?state=now_cancel_agency_yearly&lang=${lang}`,
      lang === 'fr' ? 'Forfait et facturation' : 'Plan and billing',
    );
    const ask = await screen.findByRole('alertdialog', {}, FIRST_LOAD);
    expect(
      within(ask).getByText(words.heading, {
        normalizer: getDefaultNormalizer({ collapseWhitespace: false }),
      }),
    ).toBeDefined();
    expect(within(ask).getByRole('link', { name: words.datedLink })).toBeDefined();
  });
});
