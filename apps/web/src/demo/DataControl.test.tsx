import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const HUB = '/demo/settings/data-and-control';

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

async function hub(path = HUB) {
  const router = open(path);
  await screen.findByRole('heading', { level: 1, name: 'Data and control' }, FIRST_LOAD);

  return router;
}

function group(name: string): HTMLElement {
  return screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement;
}

describe('Settings › Data and control at a desk (sc-560)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it.each([
    ['an owner', ''],
    ['an admin', '?as=julien'],
  ])(
    'lists Data and control for %s after Vendors, before Plan and billing, lit on its page',
    async (_who, as) => {
      open(`${HUB}${as}`);
      const list = await screen.findByRole('navigation', { name: 'Settings' }, FIRST_LOAD);
      const names = within(list)
        .getAllByRole('link')
        .map((link) => link.textContent);

      expect(names.slice(-3)).toEqual(['Vendors', 'Data and control', 'Plan and billing']);
      expect(
        within(list).getByRole('link', { name: 'Data and control' }).getAttribute('aria-current'),
      ).toBe('page');
    },
  );

  it('lists none for a member, and shows the address an empty page', async () => {
    open(`${HUB}?as=ana`);
    const list = await screen.findByRole('navigation', { name: 'Settings' }, FIRST_LOAD);

    expect(within(list).queryByRole('link', { name: 'Data and control' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 1, name: 'Data and control' })).toBeNull();
    expect(within(list).getByRole('link', { name: 'General' })).toBeDefined();
  });

  it('gives an owner the export to download, then the next thing that asks', async () => {
    await hub();

    expect(screen.getByText('Your export is ready')).toBeDefined();
    expect(
      within(group('Data')).getByRole('link', { name: /^Export all data Ready Ready until/u }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));

    expect(screen.getByText('ireevents.com is waiting for its record')).toBeDefined();
    expect(
      within(group('Data')).getByRole('link', { name: /^Export all data/u }).textContent,
    ).toContain('Downloaded');
  });

  it('gives an admin the record to see, and the export as the owner’s', async () => {
    const router = await hub(`${HUB}?as=julien`);

    expect(within(group('Data')).getByText('Ready · asked by Folake Adeyemi')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'See the record' }));

    expect(
      await screen.findByRole('dialog', { name: 'Prove ireevents.com' }, FIRST_LOAD),
    ).toBeDefined();
    expect(router.state.location.pathname).toBe(`${HUB}/email-domains`);
    expect(router.state.location.search).toBe('?as=julien&state=ed_record');
  });

  it('lists Control and Data, each row saying where it stands and opening its page', async () => {
    const router = await hub();

    expect(
      within(group('Control'))
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([
      'Email domainsire.events proved · ireevents.com waiting for the record',
      'Audit logWho did what, for 365 days',
    ]);
    expect(within(group('Data')).getByText('A guest’s request')).toBeDefined();
    fireEvent.click(within(group('Data')).getByRole('link', { name: /^Delete guest data/u }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Delete guest data after an event' }),
    ).toBeDefined();
    expect(router.state.location.search).toBe('?state=rt_held');
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe('Delete guest data after an event'),
    );
  });

  it('says nothing needs you once everything is quiet', async () => {
    await hub(`${HUB}?state=quiet`);

    expect(screen.getByText('Nothing needs your attention')).toBeDefined();
    expect(screen.getByText('ire.events is proved. Deleting guest data is off.')).toBeDefined();
    expect(screen.getByText('ire.events proved')).toBeDefined();
    expect(screen.getByText('Off')).toBeDefined();
  });

  it('starts a new organisation on its domain', async () => {
    await hub(`${HUB}?state=new`);

    expect(screen.getByText('No domains yet')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Prove a domain' }));

    expect(await screen.findByRole('dialog', { name: 'Prove a domain' })).toBeDefined();
  });

  it('locks the Enterprise jobs on the free plan, and still opens them', async () => {
    await hub(`${HUB}?state=locked`);

    expect(screen.getByText('These come with Enterprise')).toBeDefined();
    expect(screen.getAllByText('Enterprise')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Contact Soirely about Enterprise' }));
    expect(await screen.findByRole('dialog', { name: 'Compare plans' })).toBeDefined();
  });

  it('keeps the Enterprise jobs after Enterprise, with no date and no step', async () => {
    await hub(`${HUB}?state=downgraded`);

    expect(screen.getByText('Ire Events left Enterprise')).toBeDefined();
    expect(screen.getAllByText('Enterprise')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Contact Soirely about Enterprise' })).toBeNull();
  });

  it('loads, and fails with Try again back to the hub', async () => {
    open(`${HUB}?state=loading`);

    expect(
      (await screen.findByText('Loading Data and control…', {}, FIRST_LOAD)).getAttribute('role'),
    ).toBe('status');
  });

  it('tries again from a failed load', async () => {
    await hub(`${HUB}?state=failed`);
    expect(screen.getByText('We could not load Data and control.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(screen.getByText('Your export is ready')).toBeDefined(), {
      timeout: 3000,
    });
  });
});

describe('Data and control › Control › Assistant (sc-3991)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  const control = () => within(group('Control'));
  const assistant = () => control().getByRole('switch', { name: 'Assistant' });

  it('gives an owner the third Control row, on by default, with its words, opening no page', async () => {
    await hub(`${HUB}?state=assistant_on`);

    expect(
      control()
        .getAllByRole('listitem')
        .map((item) => item.querySelector('.desk-row-name')?.textContent),
    ).toEqual(['Email domains', 'Audit log', 'Assistant']);
    expect(assistant().getAttribute('aria-checked')).toBe('true');
    expect(assistant().textContent).toBe('On');
    expect(assistant().closest('a')).toBeNull();
    expect(control().queryByRole('link', { name: /^Assistant/u })).toBeNull();
    expect(
      control().getByText(
        'Your team’s questions, and the parts of an event they’re looking at, go to an AI model. Guests’ names and contact details are never sent.',
      ),
    ).toBeDefined();
  });

  it('turns it off and on, the latest flip saved', async () => {
    await hub(`${HUB}?state=assistant_off`);

    expect(assistant().getAttribute('aria-checked')).toBe('false');
    expect(assistant().textContent).toBe('Off');
    fireEvent.click(assistant());
    expect(assistant().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(assistant());
    fireEvent.click(assistant());
    await waitFor(() => expect(assistant().textContent).toBe('On'), { timeout: 2000 });
    expect(control().queryByText(/Check your connection/u)).toBeNull();
  });

  it.each([
    ['assistant_admin_on', 'On'],
    ['assistant_admin_off', 'Off'],
  ])('shows an admin %s in words, with no switch', async (state, word) => {
    await hub(`${HUB}?state=${state}`);

    expect(control().queryByRole('switch')).toBeNull();
    expect(control().getByText('Only an owner can change this.')).toBeDefined();
    expect(control().getByText(word)).toBeDefined();
  });

  it('keeps it a switch on the free plan, with no Enterprise tag of its own', async () => {
    await hub(`${HUB}?state=assistant_free`);

    expect(assistant()).toBeDefined();
    expect(screen.getAllByText('Enterprise')).toHaveLength(3);
    expect(
      screen.getByText(
        'Email domains, the audit log and deleting guest data after an event. Export all data, a guest’s request and the assistant are on every plan.',
      ),
    ).toBeDefined();
  });

  it('puts the switch back where it was when the save fails, and says which way it still is', async () => {
    await hub(`${HUB}?state=assistant_save_failed`);
    const said = 'Not saved, so the assistant is still on. Check your connection and try again.';

    expect(control().getByText(said).closest('[aria-live="polite"]')).not.toBeNull();
    fireEvent.click(assistant());
    expect(assistant().getAttribute('aria-checked')).toBe('false');
    expect(control().queryByText(said)).toBeNull();
    await waitFor(() => expect(assistant().getAttribute('aria-checked')).toBe('true'), {
      timeout: 2000,
    });
    expect(control().getByText(said)).toBeDefined();
    expect(control().queryByText('Check your connection and try again.')).toBeNull();
    expect(assistant().getAttribute('aria-describedby')).toContain(
      control().getByText(said).closest('p')?.id,
    );
  });

  it('turns the row into an admin’s when the save is refused, with no connection line', async () => {
    await hub(`${HUB}?state=assistant_save_refused`);

    fireEvent.click(assistant());
    expect(assistant().getAttribute('aria-checked')).toBe('false');
    await waitFor(() => expect(control().queryByRole('switch')).toBeNull(), { timeout: 2000 });
    expect(control().getByText('On')).toBeDefined();
    const told = control().getAllByText('Only an owner can change this.');
    expect(told).toHaveLength(2);
    expect(told.some((line) => line.closest('[aria-live="polite"]') != null)).toBe(true);
    expect(control().queryByText(/Check your connection/u)).toBeNull();
  });
});

describe('Data and control › Control › Assistant, the country not served (sc-159250)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  const control = () => within(group('Control'));
  const row = () => control().getByText('Assistant').closest('li') as HTMLElement;

  it.each(['assistant_not_offered', 'assistant_admin_not_offered'])(
    'shows %s Off in words with no switch, and says why',
    async (state) => {
      await hub(`${HUB}?state=${state}`);

      expect(control().queryByRole('switch')).toBeNull();
      expect(within(row()).getByText('Off')).toBeDefined();
      expect(
        within(row()).getByText(
          'The assistant isn’t offered to organisations in China, because Anthropic, the AI provider it runs on, doesn’t serve it there.',
        ),
      ).toBeDefined();
      expect(control().queryByText('Only an owner can change this.')).toBeNull();
      expect(control().queryByText(/go to an AI model/u)).toBeNull();
    },
  );

  it('names Hong Kong as Settings › General does', async () => {
    await hub(`${HUB}?state=assistant_not_offered_hk`);

    expect(within(row()).getByText(/organisations in Hong Kong SAR China, because/u)).toBeDefined();
  });

  it('names the country in the reader’s language, the line marked with it', async () => {
    await hub(`${HUB}?state=assistant_not_offered_fr`);
    const line = within(row()).getByText(/^L’assistant n’est pas proposé/u);

    expect(line.textContent).toContain('(Chine)');
    expect(line.getAttribute('lang')).toBe('fr');
  });
});

describe('Data and control, never on Enterprise at 365 days (sc-150569)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('opens the next run’s page from its card, with the row unlocked', async () => {
    const router = await hub(`${HUB}?state=fixed_run`);

    expect(screen.getAllByText('Enterprise')).toHaveLength(2);
    expect(
      within(group('Data')).getByRole('link', {
        name: /^Delete guest data after an event.*After 365 days · next run .*, 2 events$/u,
      }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Check the 2 events' }));

    await waitFor(() => expect(router.state.location.search).toBe('?state=rt_fixed'));
  });

  it('says what Enterprise adds when the run has no events', async () => {
    await hub(`${HUB}?state=fixed`);

    expect(screen.getByText('Email domains and the audit log come with Enterprise')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Check the/u })).toBeNull();
    expect(screen.getByRole('button', { name: 'Contact Soirely about Enterprise' })).toBeDefined();
  });
});
