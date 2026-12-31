import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { type Track, runAt, trackView } from './runView.ts';
import { samplePlan } from './shifts.ts';

const tested = config();
const SLOW = { timeout: 8000 };
const EVENT = '/demo/events/evt-wed-4';
const TOTAL = '81 h 10 min worked in all';
const HIDDEN = 'The hours are not shown, because they could show who worked.';

async function open(path: string) {
  render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`${EVENT}${path}`] })} />,
  );
  await screen.findByRole('heading', { level: 1 }, SLOW);
}

const main = () => screen.getByRole('main');
const words = () => main().textContent ?? '';

function namesNobody() {
  for (const person of samplePlan().people) expect(words()).not.toContain(person.name);
  expect(within(main()).queryByRole('table')).toBeNull();
  expect(words()).not.toMatch(/\d\d:\d\d|scheduled|assumed|£|0 h\b(?!\d)/);
}

describe('An event whose staffing was erased (sc-206777)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
  });

  it.each(['staffErased', 'staffErasedReadOnly'])(
    'the roster %s names nobody and opens Hours worked',
    SLOW,
    async (state) => {
      await open(`/staff/roster?state=${state}`);

      expect(screen.getByRole('heading', { name: 'Staff details were erased' })).toBeTruthy();
      namesNobody();
      expect(words()).not.toContain('Nobody on the staff yet');
      expect(within(main()).queryByRole('button', { name: /Add/ })).toBeNull();
      const card = screen.getByRole('region', { name: 'Staff details were erased' });
      fireEvent.click(within(card).getByRole('link', { name: 'Hours worked' }));
      expect(await screen.findByText(TOTAL, undefined, SLOW)).toBeTruthy();
    },
  );

  it.each(['staff_erased', 'staff_erased_read_only'])(
    'Hours worked %s keeps only the event’s total',
    SLOW,
    async (state) => {
      await open(`/staff/hours?state=${state}`);

      expect(screen.getByText(TOTAL)).toBeTruthy();
      expect(words()).not.toContain(HIDDEN);
      expect(words()).not.toContain('permission');
      namesNobody();
    },
  );

  it.each([
    '/staff/hours?state=staff_erased_no_total',
    '/staff/hours?state=staff_erased_no_total_read_only',
    '?area=budget&state=staff_rates_erased_no_total',
    '?area=budget&state=staff_rates_erased_no_total&as=ana',
  ])('says why there is no total, and gives no number, at %s', SLOW, async (path) => {
    await open(path);

    expect(words()).toContain(HIDDEN);
    expect(words()).not.toContain('worked in all');
    namesNobody();
  });

  it.each(['', '&as=ana'])('Staff rates keeps the hours and no pay%s', SLOW, async (as) => {
    await open(`?area=budget&state=staff_rates_erased${as}`);

    expect(screen.getByText(TOTAL)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Staff pay was erased' })).toBeTruthy();
    expect(words()).not.toMatch(/No rate yet|own rate|places? not filled|permission/);
    namesNobody();
  });

  it('Staff rates stays not available without the budget', SLOW, async () => {
    await open('?area=budget&state=staff_rates_erased&as=kemi');

    expect(words()).not.toContain('erased');
  });

  it('refuses a correction from a page left open across the run, then shows it erased', async () => {
    await open('/staff/hours?state=staff_erased_stale');
    fireEvent.click(screen.getByRole('button', { name: 'Save times' }));

    const refusal =
      'Not saved. This event’s staff details were erased, so its times can’t be corrected.';
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(refusal);
    expect(document.activeElement).toBe(alert);
    expect(screen.queryByRole('button', { name: 'Save times' })).toBeNull();

    const panel = screen.getByRole('complementary', { name: /^Correct/ });
    const close = within(panel).getAllByRole('button', { name: 'Close' }).at(-1) as HTMLElement;
    const stops = [...document.querySelectorAll<HTMLElement>('a[href], button, input, select')];
    const next = stops.find(
      (one) => alert.compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(next).toBe(close);

    fireEvent.click(close);
    expect(await screen.findByText(TOTAL, undefined, SLOW)).toBeTruthy();
    const heading = screen.getByRole('heading', { name: 'Staff details were erased' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    namesNobody();
  });

  it.each(['staffErased', 'staffErasedReadOnly'])(
    'Jobs and shifts %s keeps the plan and counts no place',
    SLOW,
    async (state) => {
      await open(`/staff/jobs?state=${state}`);

      expect(screen.getByText('4 people needed')).toBeTruthy();
      expect(screen.getAllByText('1 person needed').length).toBeGreaterThan(0);
      expect(words()).not.toMatch(/Short|filled|Open place|Coverage|Covered/);
      expect(screen.queryByRole('button', { name: /^Assign/ })).toBeNull();
      expect(screen.queryAllByRole('button', { name: /^Edit times/ }).length > 0).toBe(
        state === 'staffErased',
      );
      for (const person of samplePlan().people) expect(words()).not.toContain(person.name);
    },
  );

  it('editing a shift’s times says nothing of who was on it, and saves', SLOW, async () => {
    await open('/staff/jobs?state=staffErased');
    const count = screen.getAllByRole('button', { name: /^Edit times/ }).length;
    expect(count).toBeGreaterThan(0);

    for (let at = 0; at < count; at += 1) {
      fireEvent.click(screen.getAllByRole('button', { name: /^Edit times/ })[at] as HTMLElement);
      const panel = screen.getByRole('complementary', { name: /\d\d:\d\d/ });
      expect(within(panel).getByLabelText('People needed')).toBeTruthy();
      expect(panel.textContent).not.toMatch(/On this shift|Open place|people on this shift/);
    }

    fireEvent.change(screen.getByLabelText('People needed'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText('Saved.')).toBeTruthy();
    expect(words()).not.toMatch(/On this shift|Open place/);
  });

  it('removing a job says its shifts go, and nothing of who was on them', SLOW, async () => {
    await open('/staff/jobs?state=staffErased');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Floor lead' }));

    const panel = screen
      .getByRole('heading', { name: /^Remove Floor lead and its/ })
      .closest('aside');
    expect(panel?.textContent).toContain('Its shifts go with it.');
    expect(words()).not.toMatch(/nobody|people are|person is/iu);
  });

  it('renaming a place names only the trays', SLOW, async () => {
    await open('/staff/stations?state=staffErased');
    fireEvent.click(screen.getAllByRole('button', { name: /^Rename / })[0] as HTMLElement);

    expect(screen.getByText('The new name shows on every tray.')).toBeTruthy();
    expect(words()).not.toMatch(/each person’s shift|on the roster|its waiters/iu);
  });

  it.each(['staffErased', 'staffErasedReadOnly'])(
    'Stations %s keeps places and dishes and counts nobody',
    SLOW,
    async (state) => {
      await open(`/staff/stations?state=${state}`);

      expect(screen.getByRole('heading', { name: 'Walking order' })).toBeTruthy();
      expect(words()).not.toMatch(/Nobody on|No floor lead|No lead|No station|Stations tonight/);
      expect(words()).not.toMatch(/\d+ (person|people)/);
      expect(screen.queryByRole('button', { name: /People and lead|Floor lead/ })).toBeNull();
      for (const person of samplePlan().people) expect(words()).not.toContain(person.name);
    },
  );

  it('says a place was added on Stations, and nothing of who is on it', SLOW, async () => {
    await open('/staff/stations?state=staffErased');

    fireEvent.click(screen.getByRole('button', { name: 'Add a place' }));
    expect(screen.getByText('It starts with nothing to serve.')).toBeTruthy();
    expect(words()).not.toMatch(/nobody/iu);
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Cloakroom' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add place' }));
    expect(screen.getByText('Cloakroom added.')).toBeTruthy();
    expect(words()).not.toContain('Nobody is on it');
  });

  it('the Schedule keeps each role and says nobody was missing', SLOW, async () => {
    await open('/schedule?state=ownersErased');

    expect(words()).not.toMatch(/No owner|Owner|Cue links/);
    expect(screen.getAllByRole('columnheader', { name: 'Role' }).length).toBeGreaterThan(0);
  });

  it('the item form keeps Role and has no Owner', SLOW, async () => {
    await open('/schedule?state=ownersErasedEditing');

    expect(screen.getByLabelText(/^Role/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Owner/)).toBeNull();
    expect(screen.getByLabelText(/^Note/)).toBeTruthy();
  });

  it.each([
    ['staff_erased', false],
    ['staff_erased_range', true],
  ])(
    'the Budget at %s leaves erased pay out of its total and says so',
    SLOW,
    async (state, range) => {
      await open(`?area=budget&state=${state}`);

      const figure = main().querySelector('.bud-figure')?.textContent ?? '';
      expect(figure.includes(' to ')).toBe(range);
      expect(words()).toContain('Excludes staff pay.');
      expect(words()).toContain('Not compared with the costs, because staff pay was erased.');
      const row = main().querySelector<HTMLElement>('[data-line="staff"]') as HTMLElement;
      expect(row.textContent).toContain('Staff pay was erased');
      expect(row.textContent).toContain('Not counted');
      expect(row.textContent).not.toContain('£');
    },
  );

  it(
    'pricing a cost warns about no ceiling the erased staff pay counts towards',
    SLOW,
    async () => {
      await open('?area=budget&state=staff_erased');
      fireEvent.click(
        within(main().querySelector<HTMLElement>('[data-line="cars"]') as HTMLElement).getAllByRole(
          'button',
        )[0] as HTMLElement,
      );
      fireEvent.change(await screen.findByRole('textbox'), { target: { value: '20000' } });

      expect(words()).not.toContain('over its ceiling');
    },
  );

  it('the Budget with only a Staff line counts nothing, and never £0', SLOW, async () => {
    await open('?area=budget&state=staff_erased_only');

    expect(main().querySelector('.bud-figure')?.textContent).toBe('Not counted');
    const each = [...main().querySelectorAll('.bud-pair-figure')].map((one) => one.textContent);
    expect(each).toEqual(['Not counted', 'Not counted']);
    expect(words()).toContain('Excludes staff pay.');
    expect(words()).not.toContain('Replies do not change this');
  });

  const payers = async (id: string) => {
    await open(`?area=budget&state=payers_staff_erased&payer=${id}`);
    const pane = main().querySelector<HTMLElement>('.py-pane') as HTMLElement;

    return (title: string) =>
      within(pane).getByText(title, { selector: '.desk-row-name' }).closest('.desk-row')
        ?.textContent;
  };

  it('Who is paying leaves a fixed staff amount out and never shows it', SLOW, async () => {
    const row = await payers('obi');

    expect(row('Their share')).toContain('£10,620.00 to £12,285.00');
    expect(row('Their share')).toContain('Excludes staff pay.');
    expect(row('Staff')).toBe('StaffStaff pay was erasedNot counted');
    expect(words()).not.toMatch(/£400|£100\.00|Needs new amounts|a fixed amount/u);
  });

  it('a payer who covered only staff has no figure for their share', SLOW, async () => {
    const row = await payers('ifeoma');

    expect(row('Their share')).toBe('Their shareExcludes staff pay.Not counted');
    expect(row('Still to come')).toBe('Still to comeExcludes staff pay.Not counted');
  });

  it.each([
    ['staff_erased', 'Mr and Mrs Obi, Ifeoma Bakare and Aunt Bisi'],
    ['staff_erased_only', 'Ifeoma Bakare'],
  ])(
    'the opened Staff line in %s names who was to pay, and offers no change',
    SLOW,
    async (state, names) => {
      await open(`?area=budget&state=${state}`);
      const line = main().querySelector<HTMLElement>('[data-line="staff"]') as HTMLElement;
      fireEvent.click(within(line).getAllByRole('button')[0] as HTMLElement);

      expect(within(line).getByText('Who pays').closest('.desk-row')?.textContent).toBe(
        `Who pays${names}`,
      );
      expect(within(line).queryByText('Choose who pays')).toBeNull();
      expect(line.textContent).not.toContain('£');
      const buttons = within(line).getAllByRole('button');
      expect(buttons.map((button) => button.textContent)).toEqual(['Close']);

      fireEvent.click(buttons[0] as HTMLElement);
      expect(within(line).queryByText('Who pays')).toBeNull();
      expect(line.textContent).toContain('Not counted');
    },
  );

  it.each([
    ['obi', false],
    ['ifeoma', false],
    ['bisi', false],
    ['bakare', true],
    ['kayode', true],
  ])('%s can be removed: %s', SLOW, async (id, offered) => {
    await payers(id);

    expect(screen.queryByRole('button', { name: 'Remove' }) != null).toBe(offered);
  });

  const erasedStill = () => {
    expect(within(main()).getByRole('button', { name: /^Ifeoma/ }).textContent).toContain(
      'Not counted',
    );
    expect(words()).not.toMatch(/Chidi and Ngozi Obi|null/u);
  };
  const type = (label: string, value: string) =>
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText(label), {
      target: { value },
    });
  const press = (name: string) =>
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
  const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  it('Edit opens the payer that was pressed, and saves on the erased event', SLOW, async () => {
    await payers('ifeoma');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByDisplayValue('Ifeoma Bakare')).toBeTruthy();
    expect(within(dialog).getByDisplayValue('Covering the staff')).toBeTruthy();

    type('Name', 'Ifeoma Bakare-Cole');
    press('Save');
    await closed();
    expect(screen.getByRole('heading', { level: 2, name: 'Ifeoma Bakare-Cole' })).toBeTruthy();
    erasedStill();
  });

  it('closing Edit changes nothing', SLOW, async () => {
    await payers('ifeoma');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await screen.findByRole('dialog');
    press('Cancel');
    await closed();
    expect(screen.getByRole('heading', { level: 2, name: 'Ifeoma Bakare' })).toBeTruthy();
    erasedStill();
  });

  it('a payer who covers nothing goes, and Undo brings them back', SLOW, async () => {
    await payers('kayode');
    const pane = { level: 2, name: 'Uncle Kayode' };
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.queryByRole('heading', pane)).toBeNull();
    expect(screen.getByText('Uncle Kayode removed.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('heading', pane)).toBeTruthy();
    erasedStill();
  });

  it.each([
    ['payers_staff_erased', 'staff_erased'],
    ['payers_staff_erased_only', 'staff_erased_only'],
    ['choose_staff_erased', 'staff_erased'],
    ['plan_staff_erased', 'staff_erased'],
    ['plan_staff_erased_only', 'staff_erased_only'],
    ['staff_erased&vendor=v4', 'staff_erased'],
  ])('the Budget crumb on %s goes back to %s', SLOW, async (state, home) => {
    await open(`?area=budget&state=${state}`);
    const crumbs = await screen.findByRole('navigation', { name: 'Breadcrumb' });

    expect(within(crumbs).getByRole('link', { name: 'Budget' }).getAttribute('href')).toBe(
      `${EVENT}?area=budget&state=${home}`,
    );
  });

  it.each([
    ['staff_erased', 'plan_staff_erased'],
    ['staff_erased_only', 'plan_staff_erased_only'],
  ])('Against plan on %s opens %s', SLOW, async (home, state) => {
    await open(`?area=budget&state=${home}`);

    const planned = within(main()).getByRole('link', { name: /^Planned/ });
    expect(planned.getAttribute('href')).toBe(`${EVENT}?area=budget&state=${state}`);
  });

  it(
    'Against plan counts no staff pay and says the planned per head excludes it',
    SLOW,
    async () => {
      await open('?area=budget&state=plan_staff_erased');

      expect(words()).toContain('who said yes. Excludes staff pay.');
      const row = within(main()).getByText('Staffing').closest('.desk-row');
      expect(row?.textContent).toMatch(/Staff pay was erased.*Not counted$/u);
      expect(row?.textContent).not.toContain('£');
    },
  );

  it('every vendor on the erased Against plan opens on the erased event', SLOW, async () => {
    await open('?area=budget&state=plan_staff_erased');

    const vendors = within(main())
      .getAllByRole('link')
      .map((link) => link.getAttribute('href') ?? '')
      .filter((href) => href.includes('vendor='));
    expect(vendors.some((href) => href.includes('vendor=v3'))).toBe(true);
    for (const href of vendors)
      expect(new URLSearchParams(href.split('?')[1]).get('state')).toBe('staff_erased');

    fireEvent.click(within(main()).getByRole('link', { name: /Bloom & Co/ }));
    await screen.findByRole('heading', { level: 1, name: 'Bloom & Co' }, SLOW);
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Budget' }).getAttribute('href')).toBe(
      `${EVENT}?area=budget&state=staff_erased`,
    );
  });

  it('Against plan with only the Staff line plans nothing, and never £0', SLOW, async () => {
    await open('?area=budget&state=plan_staff_erased_only');

    const planned = within(main()).getByText('Planned per head').closest('.bud-pair');
    expect(planned?.textContent).toBe('Planned per headNot countedExcludes staff pay.');
  });

  it('Add a payer, then Remove and Undo, stay on the erased event', SLOW, async () => {
    await payers('ifeoma');
    fireEvent.click(screen.getByRole('button', { name: 'Add a payer' }));
    await screen.findByRole('dialog');
    type('Name', 'Uncle Dayo');
    press('Add');
    await closed();
    const added = { level: 2, name: 'Uncle Dayo' };
    expect(screen.getByRole('heading', added)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Covers' })).toBeNull();
    erasedStill();

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.queryByRole('heading', added)).toBeNull();
    expect(screen.getByText('Uncle Dayo removed.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('heading', added)).toBeTruthy();
    erasedStill();
  });

  it('Remove is refused by name for a payer who covers other costs', SLOW, async () => {
    await payers('bakare');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(screen.getByRole('alert').textContent).toBe(
      'Mr and Mrs Bakare covers 2 costs. Choose who pays for them first.',
    );
    erasedStill();
  });

  it('a payer with a cost worth nothing keeps a true £0', SLOW, async () => {
    const row = await payers('bisi');

    expect(row('Their share')).toMatch(/Excludes staff pay\.£0\.00$/u);
    expect(row('Candles, lent')).toMatch(/£0\.00$/u);
    expect(row('Still to come')).toBe('Still to comeExcludes staff pay.Nothing still to come');
  });

  it('a payer with no staff pay keeps the usual words', SLOW, async () => {
    const row = await payers('bakare');

    expect(row('Their share')).not.toContain('Excludes');
    expect(screen.queryByText('Staff', { selector: '.py-pane .desk-row-name' })).toBeNull();
  });

  it('Choose who pays leaves the Staff line out, and saves a kept cost', SLOW, async () => {
    await open('?area=budget&state=choose_staff_erased');
    await screen.findByRole('heading', { level: 1, name: 'Choose who pays' });

    expect(screen.getByRole('checkbox', { name: /^DJ/ })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /^Staff/ })).toBeNull();
    expect(main().textContent).not.toMatch(/Needs new amounts/u);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('heading', { level: 1, name: 'Who is paying' });
    fireEvent.click(screen.getByRole('button', { name: /^Adaeze and Tunde/ }));

    expect(main().querySelector('.py-pane')?.textContent).toContain('DJ');
  });

  it.each([
    ['staff_erased', false],
    ['staff_erased_range', false],
    ['staff_erased_only', false],
    ['staff_erased_no_line', true],
    ['staff_line', true],
  ])('%s offers See margin: %s', SLOW, async (state, offered) => {
    await open(`?area=budget&state=${state}`);

    expect(await screen.findByRole('button', { name: 'Add a cost' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'See margin' }) != null).toBe(offered);
  });

  it('See margin still shows both margins where there never was a Staff line', SLOW, async () => {
    await open('?area=budget&state=staff_erased_no_line');
    fireEvent.click(await screen.findByRole('button', { name: 'See margin' }));

    expect(await screen.findByRole('button', { name: 'Hide margin' })).toBeTruthy();
    expect(screen.getAllByText('Margin').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Margin after payments').length).toBeGreaterThan(0);
    expect(main().textContent).not.toContain('Excludes staff pay.');
  });

  it.each(['staff_erased', 'staff_erased_no_line'])(
    'Add a cost does not offer Per staff hour in %s',
    SLOW,
    async (state) => {
      await open(`?area=budget&state=${state}`);
      fireEvent.click(screen.getByRole('button', { name: 'Add a cost' }));

      expect(await screen.findByRole('radio', { name: /^Per head/ })).toBeTruthy();
      expect(screen.queryByRole('radio', { name: /^Per staff hour/ })).toBeNull();
      expect(screen.queryByText('The budget already has a staff-time cost.')).toBeNull();
    },
  );
});

describe('A skipped item in the run view (sc-206777)', () => {
  it('reads Skipped on an ordinary event, with its owner and no start time', () => {
    const run = runAt('skipped');
    const hall = run.tracks.find((one) => one.id === 'hall') as Track;
    const row = trackView(hall, run.clock).rows.find((one) => one.item.id === 'speeches');

    expect(row?.item).toMatchObject({ phase: 'skipped', owner: 'Ifeoma Nduka' });
    expect(row?.second).toBeNull();
  });
});

describe('The next run on Delete guest data after an event, with staffing (sc-206777)', () => {
  const PAGE = '/demo/settings/data-and-control/delete-guest-data';

  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
  });

  const at = async (query: string) => {
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: [`${PAGE}?${query}`] })}
      />,
    );
    await screen.findByText(/are erased 365 days after an event ends/, undefined, SLOW);
  };
  const EXPORT = 'To keep a guest list first, use Export on the event’s Guests page.';

  it('names what is due for each event, and sends an owner to Export all data', SLOW, async () => {
    await at('state=rt_staff_mixed');

    for (const due of ['Guest and staff data', 'Guest data', 'Staff data'])
      expect(screen.getByText(due)).toBeTruthy();
    expect(screen.getByText(EXPORT)).toBeTruthy();
    expect(within(main()).getByRole('link', { name: 'Export all data' })).toBeTruthy();
  });

  it('tells an admin to ask an owner, with no link', SLOW, async () => {
    await at('state=rt_staff_only&as=julien');

    expect(screen.getByText(/ask an owner to export all data/)).toBeTruthy();
    expect(within(main()).queryByRole('link', { name: 'Export all data' })).toBeNull();
    expect(screen.queryByText(EXPORT)).toBeNull();
  });

  const KEEP =
    'To keep the staff names shown in the service report, open the event on the web. Go to Overview › How service went and select Download CSV before the run.';
  const NO_REPORT =
    'There is no service report to download. We will still erase the staff names recorded for this event.';
  const reports = () => within(main()).queryAllByRole('link', { name: /^How service went, / });
  const archive = () => within(main()).queryByRole('link', { name: 'Export all data' });

  it.each(['folake', 'julien'])(
    'sends %s to the report of each event with service names due (sc-207713)',
    SLOW,
    async (as) => {
      await at(`state=rt_staff_service_mixed&as=${as}`);

      expect(reports().map((one) => one.getAttribute('aria-label'))).toEqual([
        'How service went, Ada & Kunle’s engagement',
        'How service went, Kemi & Dayo’s wedding',
      ]);
      expect(screen.getAllByText(KEEP)).toHaveLength(2);
      expect(screen.getByText(NO_REPORT)).toBeTruthy();
      expect(screen.getByText(/records of who did what during service/)).toBeTruthy();
      expect(screen.getByText(/^To keep staff records first/)).toBeTruthy();
      expect(archive() != null).toBe(as === 'folake');
    },
  );

  it.each(['folake', 'julien'])(
    'never points %s to Export all data for service names alone',
    SLOW,
    async (as) => {
      await at(`state=rt_staff_service_only&as=${as}`);

      expect(reports()).toHaveLength(1);
      expect(screen.getByText(KEEP)).toBeTruthy();
      expect(words()).not.toMatch(/export all data|staff records first|Guests page/i);
    },
  );

  it.each(['folake', 'julien'])(
    'tells %s there is no report where nobody started service, with no link',
    SLOW,
    async (as) => {
      await at(`state=rt_staff_service_no_report&as=${as}`);

      expect(screen.getByText(NO_REPORT)).toBeTruthy();
      expect(screen.getByText(/records of who did what during service/)).toBeTruthy();
      expect(reports()).toHaveLength(0);
      expect(words()).not.toMatch(/Download CSV|available|export all data/i);
    },
  );

  const DOOR =
    'We will erase the details that identify who recorded arrivals for guests and their companions or added guests at the door. Arrival records and times will stay.';
  const saidOf = (event: string) =>
    within(main()).getByText(event).closest('li')?.textContent ?? '';

  it.each(['folake', 'julien'])(
    'tells %s about door check-in on the events it is due for, and no other (sc-210692)',
    SLOW,
    async (as) => {
      await at(`state=rt_staff_door_mixed&as=${as}`);

      for (const due of ['Kemi & Dayo’s wedding', 'Marina House open day'])
        expect(saidOf(due)).toContain(DOOR);
      for (const other of ['Ada & Kunle’s engagement', 'Harbour Gallery opening'])
        expect(saidOf(other)).not.toContain(DOOR);
      expect(reports().map((one) => one.getAttribute('aria-label'))).toEqual([
        'How service went, Ada & Kunle’s engagement',
        'How service went, Kemi & Dayo’s wedding',
      ]);
      expect(screen.getByText(EXPORT)).toBeTruthy();
      expect(screen.getByText(/records of who did what during service/)).toBeTruthy();
      expect(screen.getByText(/^To keep staff records first/)).toBeTruthy();
      expect(archive() != null).toBe(as === 'folake');
    },
  );

  it.each(['folake', 'julien'])(
    'tells %s a run of door check-in alone erases that and no other staff data',
    SLOW,
    async (as) => {
      await at(`state=rt_staff_door_only&as=${as}`);

      expect(saidOf('Marina House open day')).toContain('Staff data');
      expect(screen.getAllByText(DOOR)).toHaveLength(1);
      expect(reports()).toHaveLength(0);
      expect(words()).not.toMatch(
        /hours|pay|during service|Download CSV|export all data|staff records first|Guests page/i,
      );
    },
  );

  it.each(['folake', 'julien'])(
    'tells %s about door and service names event by event, and never of Export all data',
    SLOW,
    async (as) => {
      await at(`state=rt_staff_door_service&as=${as}`);

      const both = saidOf('Ada & Kunle’s engagement');
      expect(both).toContain(DOOR);
      expect(both.indexOf(KEEP)).toBeGreaterThan(both.indexOf(DOOR));
      expect(saidOf('Lagoon supper club')).toContain(NO_REPORT);
      expect(saidOf('Lagoon supper club')).not.toContain(DOOR);
      expect(saidOf('Marina House open day')).toContain(DOOR);
      expect(saidOf('Marina House open day')).not.toMatch(/service report/);
      expect(reports().map((one) => one.getAttribute('aria-label'))).toEqual([
        'How service went, Ada & Kunle’s engagement',
      ]);
      expect(words()).not.toMatch(/export all data|staff records first|Guests page/i);
    },
  );

  it.each(['folake', 'julien'])(
    'tells %s to export the guest list, and nothing else, for guests and door names alone',
    SLOW,
    async (as) => {
      await at(`state=rt_staff_door_guests&as=${as}`);

      expect(saidOf('Kemi & Dayo’s wedding')).toContain('Guest and staff data');
      expect(saidOf('Kemi & Dayo’s wedding')).toContain(DOOR);
      expect(saidOf('Harbour Gallery opening')).toContain('Guest data');
      expect(saidOf('Harbour Gallery opening')).not.toContain(DOOR);
      expect(screen.getByText(EXPORT)).toBeTruthy();
      expect(reports()).toHaveLength(0);
      expect(archive()).toBeNull();
      expect(words()).not.toMatch(
        /hours|pay|during service|Download CSV|export all data|staff records first/i,
      );
    },
  );

  it('gives no export guidance for an empty run', SLOW, async () => {
    await at('state=rt_staff_empty');

    expect(screen.getByText('No event is in this run.')).toBeTruthy();
    expect(words()).not.toMatch(/export|Export/);
  });
});

describe('A budget link opened after staff pay was erased (sc-206777)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
  });

  const share = async (path: string) => {
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: [`/demo/share/${path}`] })}
      />,
    );
    await screen.findByRole('heading', { level: 1 }, SLOW);
  };
  const figure = () => main().querySelector('.sh-figure')?.textContent;
  const sentence = () => main().querySelector('.sh-sentence')?.textContent;

  it.each([
    ['whole?state=whole_erased', 'whole?state=whole'],
    ['whole?state=marked_up_erased', 'whole?state=marked_up'],
    ['payer?state=payer_erased', 'payer?state=payer'],
  ])('%s keeps every other cost and says staff pay is left out', SLOW, async (path, before) => {
    await share(before);
    const kept = figure();
    cleanup();
    await share(path);

    expect(figure()).toBe(kept);
    expect(sentence()).toContain('Excludes staff pay.');
    expect(within(main()).getByText('Staff').closest('.sh-row')?.textContent).toMatch(
      /Not counted$/u,
    );
    expect(words()).not.toMatch(/£0\b|per hour|erased/u);
  });

  it('a link that holds only the Staff line shows Not counted, never £0', SLOW, async () => {
    await share('category?state=category_erased_alone');

    expect(figure()).toBe('Not counted');
    expect(sentence()).toBe('Excludes staff pay.');
    expect(words()).not.toContain('£');
  });

  it.each(['whole?state=whole_erased_alone', 'payer?state=payer_erased_alone'])(
    '%s has nothing left to count, so it shows no amount',
    SLOW,
    async (path) => {
      await share(path);

      expect(figure()).toBe('Not counted');
      expect(sentence()).toBe('Excludes staff pay.');
      expect(words()).not.toContain('£');
    },
  );

  it('a payer link with a cost worth nothing shows a true £0', SLOW, async () => {
    await share('payer?state=payer_erased_zero');

    expect(figure()).toBe('£0');
    expect(sentence()).toContain('Excludes staff pay.');
    expect(within(main()).getByText('Still to come').closest('.sh-row')?.textContent).toBe(
      'Still to comeExcludes staff pay.Nothing still to come',
    );
  });

  it('a link with no staff pay in it keeps its words', SLOW, async () => {
    await share('category?state=category');

    expect(words()).not.toMatch(/staff pay|Not counted/iu);
  });
});
