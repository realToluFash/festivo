import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-14T16:00:00+00:00',
  endsAt: '2030-11-16T02:00:00+00:00',
  timeZone: 'Europe/London',
  dayCount: 3,
  currency: 'GBP',
  cover: null,
  venue: null,
  arrivalNote: null,
  hosts: [],
  madeLiveAt: '2026-10-26T15:00:00+00:00',
  pausedAt: null,
  phase: 'live',
  concludedAt: null,
  createdAt: '2026-10-21T09:00:00+00:00',
  permissions: OWNER_PERMISSIONS,
};

const HEAD = {
  total: '1502.00',
  countedMinutes: 5490,
  scheduledMinutes: 6135,
  unrated: [{ job: { id: 'bar', name: 'Bar' }, minutes: 645 }],
};

const STAFF_LINE = {
  id: 'staff',
  label: 'Staff',
  category: 'staffing',
  basis: 'per_staff_hour',
  rate: null,
  amount: null,
  currency: 'GBP',
  note: null,
  notPriced: false,
  quantity: { count: 102, source: 'staff_hours', reason: null },
  createdAt: '2026-11-01T09:00:00+00:00',
  updatedAt: '2026-11-01T09:00:00+00:00',
  cost: { confirmed: '1502.00', potential: '1502.00' },
};

function budgetWith(lines: readonly (typeof STAFF_LINE)[]) {
  const total = lines.length === 0 ? '0.00' : '1502.00';

  return {
    currency: 'GBP',
    confirmed: total,
    potential: total,
    perHead: {
      confirmed: { amount: lines.length === 0 ? '0.00' : '15.65', heads: 96 },
      potential: { amount: lines.length === 0 ? '0.00' : '11.29', heads: 133 },
    },
    notPriced: 0,
    quantities: {
      per_head: { count: 96, source: 'accepted', reason: null },
      per_table: { count: 0, source: 'seating_tables', reason: 'no_seating_plan' },
      per_staff_hour: { count: 102, source: 'staff_hours', reason: null },
      per_day: { count: 3, source: 'event_days', reason: null },
      fixed: { count: 1, source: 'fixed', reason: null },
    },
    lines,
    staff: HEAD,
  };
}

function job(fields: Record<string, unknown>) {
  return {
    changed: null,
    scheduledMinutes: 0,
    shifts: 0,
    openPlaces: 0,
    people: 0,
    cost: null,
    rateMinutes: 0,
    fees: 0,
    paidOnce: [],
    keepOwn: [],
    ...fields,
  };
}

const WAITER = job({
  id: 'waiter',
  name: 'Waiter',
  rate: { kind: 'hourly', amount: '14.00' },
  changed: { by: 'Julien Moreau', at: '2026-10-16T10:00:00+00:00' },
  scheduledMinutes: 2160,
  shifts: 2,
  openPlaces: 2,
  people: 4,
  cost: '518.00',
  rateMinutes: 1740,
  keepOwn: ['Kunle Ajayi'],
});
const BAR = job({
  id: 'bar',
  name: 'Bar',
  rate: null,
  scheduledMinutes: 645,
  shifts: 2,
  people: 2,
});
const DOOR = job({
  id: 'door',
  name: 'Door',
  rate: { kind: 'flat', amount: '120.00' },
  scheduledMinutes: 450,
  shifts: 2,
  people: 1,
  cost: '120.00',
  fees: 1,
  paidOnce: ['Tolu Bello'],
});
const SECURITY = job({
  id: 'security',
  name: 'Security',
  rate: { kind: 'hourly', amount: '15.00' },
  cost: '0.00',
});

function rates(fields: Record<string, unknown> = {}) {
  return {
    currency: 'GBP',
    headline: HEAD,
    jobs: [WAITER, BAR, DOOR, SECURITY],
    own: [
      {
        member: { id: 'kunle', name: 'Kunle Ajayi' },
        job: { id: 'waiter', name: 'Waiter' },
        rate: { kind: 'hourly', amount: '16.00' },
        changed: null,
        minutes: 360,
        cost: '96.00',
      },
    ],
    candidates: [
      {
        member: { id: 'amina', name: 'Amina Yusuf' },
        job: { id: 'waiter', name: 'Waiter' },
        minutes: 420,
      },
    ],
    ...fields,
  };
}

function signedIn(): void {
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    providers: [],
    userId: 'u_folake',
    needsOrganisation: false,
    hasPassword: true,
    organisation: IRE,
    organisations: [IRE],
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

const problem = (status: number, type: string) =>
  new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${type}`, title: type, status }),
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );

type Answer = (body: unknown) => Response | Promise<Response>;

function serve(
  answers: Record<string, Answer>,
  { permissions = OWNER_PERMISSIONS, at = '/app/events/ev_1/budget/staff-rates' } = {},
): { line: string; body: unknown }[] {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });
    if (line === 'GET /api/events/ev_1/budget/staff-rates') return json(rates());
    if (line === 'GET /api/events/ev_1/budget/margin') return problem(403, 'plan_required');

    return json({});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);

  return sent;
}

const main = () => screen.getByRole('main');
const row = (name: string) => within(main()).getByRole('button', { name: new RegExp(`^${name},`) });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Budget / Staff rates (sc-101)', () => {
  it('heads the page with the total and the hours not counted', async () => {
    signedIn();
    serve({});

    expect(await screen.findByRole('heading', { level: 1, name: 'Staff rates' })).toBeTruthy();
    await screen.findByText('£1,502');
    expect(main().textContent).toContain(
      'From 91 h 30 min of 102 h 15 min scheduled. Bar’s 10 h 45 min not counted until it has a rate.',
    );
    expect(row('Bar').textContent).toContain('No rate yet');
    expect(row('Bar').textContent).toContain('Not counted');
    expect(row('Security').textContent).toContain('0 h · No shifts yet');
    expect(row('Door').textContent).toContain('£120 for the event, each person');
    expect(row('Door').textContent).toContain('7 h 30 min from 2 shifts · 1 person');
    expect(
      screen.getByText('Bar has no rate yet, so its 10 h 45 min are not in the budget.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set Bar’s rate' })).toBeTruthy();
  });

  it('changes a rate in place, sends it, and says who changed it from what', async () => {
    signedIn();
    const sent = serve({
      'PUT /api/events/ev_1/budget/staff-rates/jobs/waiter': () =>
        json(
          rates({
            headline: { ...HEAD, total: '1531.00' },
            jobs: [
              { ...WAITER, rate: { kind: 'hourly', amount: '15.00' }, cost: '531.00' },
              BAR,
              DOOR,
              SECURITY,
            ],
          }),
        ),
    });

    fireEvent.click(await screen.findByRole('button', { name: /^Waiter,/u }));
    expect(screen.getByRole('group', { name: 'Waiter' })).toBeTruthy();
    expect(screen.getByText('How is each Waiter paid?')).toBeTruthy();
    expect(screen.getByText(/^Set by Julien Moreau on Friday/u)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Rate an hour'), { target: { value: '15' } });
    expect(screen.getByText('29 h × £15 = £435. Kunle Ajayi keeps their own rate.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save rate' }));

    await waitFor(() =>
      expect(row('Waiter').textContent).toContain('Changed by you just now. Was £14 an hour.'),
    );
    expect(main().textContent).toContain('£1,531');
    expect(screen.getByText('Waiter’s rate saved.')).toBeTruthy();
    expect(sent.find((one) => one.line.startsWith('PUT'))?.body).toEqual({
      kind: 'hourly',
      amount: '15.00',
      currency: 'GBP',
    });
  });

  it('checks the rate before sending, the words following the choice', async () => {
    signedIn();
    const sent = serve({});

    fireEvent.click(await screen.findByRole('button', { name: /^Door,/u }));
    fireEvent.change(screen.getByLabelText('Fee for each person'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save rate' }));
    expect(screen.getByText('Enter the fee for each person.')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /By the hour/u }));
    expect(screen.getByText('Enter the rate an hour.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Rate an hour'), { target: { value: '-14' } });
    expect(screen.getByText('The rate cannot be below 0. Enter 0 or more.')).toBeTruthy();
    expect(sent.some((one) => one.line.startsWith('PUT'))).toBe(false);
  });

  it('says a rate was not saved under the field when Manage the budget was taken away', async () => {
    signedIn();
    serve({
      'PUT /api/events/ev_1/budget/staff-rates/jobs/waiter': () =>
        problem(403, 'permission_required'),
    });

    fireEvent.click(await screen.findByRole('button', { name: /^Waiter,/u }));
    fireEvent.change(screen.getByLabelText('Rate an hour'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save rate' }));

    expect(
      await screen.findByText(
        'Not saved. Changing a rate needs the Manage the budget permission, and you no longer have it on this event. The rate is still £14 an hour.',
      ),
    ).toBeTruthy();
  });

  it('gives focus back to the row an editor opened from', async () => {
    signedIn();
    serve({
      'PUT /api/events/ev_1/budget/staff-rates/jobs/waiter': () => json(rates()),
    });

    fireEvent.click(await screen.findByRole('button', { name: /^Waiter,/u }));
    fireEvent.change(screen.getByLabelText('Rate an hour'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save rate' }));
    await waitFor(() => expect(document.activeElement).toBe(row('Waiter')));

    fireEvent.click(screen.getByRole('button', { name: 'Set Bar’s rate' }));
    fireEvent.keyDown(screen.getByLabelText('Rate an hour'), { key: 'Escape' });
    expect(document.activeElement).toBe(row('Bar'));

    fireEvent.click(row('Door'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(row('Door'));

    const kunle = () =>
      within(screen.getByRole('region', { name: 'People on their own rate' })).getByRole('button', {
        name: /^Kunle Ajayi/u,
      });
    fireEvent.click(kunle());
    fireEvent.keyDown(screen.getByLabelText('Rate an hour'), { key: 'Escape' });
    expect(document.activeElement).toBe(kunle());

    fireEvent.click(screen.getByRole('button', { name: 'Add one' }));
    fireEvent.keyDown(screen.getByLabelText('Who'), { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add one' }));
  });

  it('keeps focus in the field when the server refuses the rate', async () => {
    signedIn();
    serve({
      'PUT /api/events/ev_1/budget/staff-rates/jobs/waiter': () =>
        problem(403, 'permission_required'),
    });

    fireEvent.click(await screen.findByRole('button', { name: /^Waiter,/u }));
    fireEvent.change(screen.getByLabelText('Rate an hour'), { target: { value: '15' } });
    screen.getByRole('button', { name: 'Save rate' }).focus();
    fireEvent.click(screen.getByRole('button', { name: 'Save rate' }));

    await screen.findByText(/^Not saved\./u);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Rate an hour')));
  });

  it('removes a job’s rate', async () => {
    signedIn();
    const sent = serve({
      'DELETE /api/events/ev_1/budget/staff-rates/jobs/door': () =>
        json(rates({ jobs: [WAITER, BAR, { ...DOOR, rate: null, cost: null }, SECURITY] })),
    });

    fireEvent.click(await screen.findByRole('button', { name: /^Door,/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove the rate' }));

    await waitFor(() => expect(row('Door').textContent).toContain('No rate yet'));
    await waitFor(() => expect(document.activeElement).toBe(row('Door')));
    expect(
      screen.getByText('Door’s rate removed. Its hours are not counted until it has one.'),
    ).toBeTruthy();
    expect(
      sent.some((one) => one.line === 'DELETE /api/events/ev_1/budget/staff-rates/jobs/door'),
    ).toBe(true);
  });

  it('gives a person their own rate, and puts them back on their job’s', async () => {
    signedIn();
    const amina = {
      member: { id: 'amina', name: 'Amina Yusuf' },
      job: { id: 'waiter', name: 'Waiter' },
      rate: { kind: 'hourly', amount: '16.00' },
      changed: null,
      minutes: 420,
      cost: '112.00',
    };
    const sent = serve({
      'PUT /api/events/ev_1/budget/staff-rates/people/amina': () =>
        json(rates({ own: [...rates().own, amina], candidates: [] })),
      'DELETE /api/events/ev_1/budget/staff-rates/people/amina': () => json(rates()),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add one' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add rate' }));
    expect(screen.getByText('Choose who this rate is for.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Who'), { target: { value: 'amina' } });
    fireEvent.change(screen.getByLabelText('Rate an hour'), { target: { value: '16' } });
    expect(screen.getByText('7 h × £16 = £112.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add rate' }));

    const own = within(screen.getByRole('region', { name: 'People on their own rate' }));
    const row = await own.findByRole('button', { name: /^Amina Yusuf/u });
    expect(row.textContent).toContain('£16 an hour · Instead of Waiter’s £14 an hour');
    expect(row.textContent).toContain('7 h as Waiter');
    await waitFor(() => expect(document.activeElement).toBe(row));
    fireEvent.click(row);
    fireEvent.click(screen.getByRole('button', { name: 'Use Waiter’s rate' }));

    expect(await screen.findByText('Amina Yusuf is back on Waiter’s rate.')).toBeTruthy();
    expect(own.queryByRole('button', { name: /^Amina Yusuf/u })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(main()).getByRole('button', { name: /^Waiter,/u }),
      ),
    );
    expect(
      sent.some((one) => one.line === 'DELETE /api/events/ev_1/budget/staff-rates/people/amina'),
    ).toBe(true);
  });

  it('shows the rates as text, with no buttons, without Manage the budget', async () => {
    signedIn();
    serve({}, { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'budget.manage') });

    expect(
      await screen.findByText(
        'You can see staff rates but not change them. Changing a rate needs the Manage the budget permission.',
      ),
    ).toBeTruthy();
    expect(within(main()).queryByRole('button', { name: /^Waiter,/u })).toBeNull();
    expect(within(main()).queryByRole('button', { name: 'Add one' })).toBeNull();
    expect(within(main()).queryByRole('button', { name: 'Set Bar’s rate' })).toBeNull();
  });

  it('is not there at all without budget.read', async () => {
    signedIn();
    serve({}, { permissions: OWNER_PERMISSIONS.filter((one) => !one.startsWith('budget.')) });

    await waitFor(() => expect(screen.queryByText('Adaeze and Tunde')).toBeNull());
    expect(screen.queryByRole('heading', { name: 'Staff rates' })).toBeNull();
  });

  it('points an event with no jobs to Jobs and shifts', async () => {
    signedIn();
    serve({
      'GET /api/events/ev_1/budget/staff-rates': () =>
        json(
          rates({
            jobs: [],
            own: [],
            candidates: [],
            headline: { ...HEAD, total: '0', unrated: [] },
          }),
        ),
    });

    expect(await screen.findByRole('heading', { name: 'No jobs on this event yet' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Jobs and shifts' }).getAttribute('href')).toBe(
      '/app/events/ev_1/staff/jobs',
    );
  });

  it('after the event sets Worked under Scheduled on each row, the headline still scheduled (sc-234)', async () => {
    signedIn();
    const worked = (minutes: number, cost: string | null, more: Record<string, unknown> = {}) => ({
      minutes,
      assumedMinutes: 0,
      noAttendance: 0,
      people: 0,
      cost,
      ...more,
    });
    serve({
      'GET /api/events/ev_1/budget/staff-rates': () =>
        json(
          rates({
            worked: {
              total: '1410.50',
              minutes: 5210,
              scheduledMinutes: 5490,
              assumedMinutes: 548,
              noAttendance: 1,
            },
            jobs: [
              {
                ...WAITER,
                worked: worked(2042, '476.47', { assumedMinutes: 548, noAttendance: 1 }),
              },
              { ...BAR, worked: worked(640, null) },
              { ...DOOR, worked: worked(450, '120.00', { people: 1 }) },
              { ...SECURITY, worked: worked(0, '0.00') },
            ],
            own: [
              {
                ...rates().own[0],
                worked: { minutes: 342, cost: '91.20' },
              },
            ],
          }),
        ),
    });

    await screen.findByText('£1,502');
    expect(
      screen.getByText('Worked 86 h 50 min of 91 h 30 min scheduled: £1,410.50.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Of the hours worked, 9 h 8 min are assumed: a missing clock-out counts to the scheduled end.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Bar’s 10 h 45 min not counted until it has a rate.')).toBeTruthy();
    expect(
      screen.getByText(
        '34 h 2 min · of which 9 h 8 min assumed (not clocked out) · 1 shift with no attendance recorded',
      ),
    ).toBeTruthy();
    expect(screen.getByText('7 h 30 min · 1 person worked')).toBeTruthy();
    expect(screen.getByText('Worked 5 h 42 min as Waiter · £91.20')).toBeTruthy();
    expect(
      screen.getByText('Worked hours are the clock-ins and clock-outs on Staff, Hours worked.'),
    ).toBeTruthy();
    expect(screen.getAllByText('Worked')).toHaveLength(4);
  });

  it('puts the same figure on the Budget’s Staff line, which opens Staff rates', async () => {
    signedIn();
    serve(
      { 'GET /api/events/ev_1/budget': () => json(budgetWith([STAFF_LINE])) },
      { at: '/app/events/ev_1/budget' },
    );

    const name = await screen.findByRole('button', { name: 'Staff' });
    const row = name.closest('li');
    expect(row?.textContent).toContain('£1,502.00');
    expect(row?.textContent).toContain('91 h 30 min of 102 h 15 min scheduled · from Staff rates');
    expect(row?.textContent).toContain('Bar’s 10 h 45 min not counted until it has a rate.');
    expect(name.getAttribute('aria-expanded')).toBe('false');
    expect(
      within(row as HTMLElement)
        .getByRole('link', { name: 'Staff rates' })
        .getAttribute('href'),
    ).toBe('/app/events/ev_1/budget/staff-rates');

    fireEvent.click(screen.getByRole('button', { name: 'Add a cost' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a cost' });
    expect(
      within(dialog).getByText(
        'No rate on this line. It adds up each job’s rate, or flat fee, from Staff rates, so there is one place to change a rate.',
      ),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole('link', { name: 'Open Staff rates' }).getAttribute('href'),
    ).toBe('/app/events/ev_1/budget/staff-rates');
  });

  it('opens the Staff line by its name, and Remove takes it off with Undo (sc-164881)', async () => {
    signedIn();
    let lines = [STAFF_LINE];
    const sent: string[] = [];
    serve(
      {
        'GET /api/events/ev_1/budget': () => json(budgetWith(lines)),
        'DELETE /api/events/ev_1/budget/lines/staff': () => {
          sent.push('remove');
          lines = [];
          return new Response(null, { status: 204 });
        },
        'DELETE /api/events/ev_1/budget/lines/staff/removal': () => {
          sent.push('undo');
          lines = [STAFF_LINE];
          return json(STAFF_LINE);
        },
      },
      { at: '/app/events/ev_1/budget' },
    );

    const name = await screen.findByRole('button', { name: 'Staff' });
    fireEvent.click(name);
    const opened = await screen.findByRole('group', { name: 'Staff' });
    expect(
      within(opened).getByText('Its cost comes from Staff rates, so it takes no rate here.'),
    ).toBeTruthy();
    expect(within(opened).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(opened).queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(within(opened).getByRole('button', { name: 'Cancel' }));

    fireEvent.keyDown(within(opened).getByRole('button', { name: 'Cancel' }), { key: 'Escape' });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Staff' })),
    );
    expect(screen.queryByRole('group', { name: 'Staff' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Staff' }));
    fireEvent.click(
      within(await screen.findByRole('group', { name: 'Staff' })).getByRole('button', {
        name: 'Remove',
      }),
    );
    expect(
      await screen.findByText('Staff removed. The settled total fell by £1,502.'),
    ).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Undo' })),
    );
    expect(screen.queryByRole('button', { name: 'Staff' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Staff' })),
    );
    expect(screen.getByRole('button', { name: 'Staff' }).closest('li')?.textContent).toContain(
      '£1,502.00',
    );
    expect(sent).toEqual(['remove', 'undo']);
  });

  it('offers Undo no more once a staff-time cost was added since the Staff line went (sc-164881)', async () => {
    signedIn();
    let lines = [STAFF_LINE];
    serve(
      {
        'GET /api/events/ev_1/budget': () => json(budgetWith(lines)),
        'DELETE /api/events/ev_1/budget/lines/staff': () => {
          lines = [];
          return new Response(null, { status: 204 });
        },
        'DELETE /api/events/ev_1/budget/lines/staff/removal': () =>
          new Response(
            JSON.stringify({
              type: 'https://soirely.com/errors/validation_failed',
              title: 'validation_failed',
              status: 422,
              violations: [
                { propertyPath: 'basis', message: 'The budget already has a staff-time cost.' },
              ],
            }),
            { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
          ),
      },
      { at: '/app/events/ev_1/budget' },
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Staff' }));
    fireEvent.click(
      within(await screen.findByRole('group', { name: 'Staff' })).getByRole('button', {
        name: 'Remove',
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));

    const words = await screen.findByText(
      'Not put back. The budget already has a staff-time cost.',
      { selector: '.bt-undo-words' },
    );
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(words.parentElement));
  });

  it('offers Per staff hour again in Add a cost once the Staff line is removed (sc-164881)', async () => {
    signedIn();
    serve(
      {
        'GET /api/events/ev_1/budget': () => json(budgetWith([])),
      },
      { at: '/app/events/ev_1/budget' },
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Add a cost' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a cost' });
    const staff = within(dialog).getByRole('radio', { name: /^Per staff hour/u });
    expect((staff as HTMLInputElement).disabled).toBe(false);
    expect(within(dialog).queryByText('The budget already has a staff-time cost.')).toBeNull();
  });
});

describe('Staff rates once the event’s staffing is erased (sc-206777)', () => {
  const ERASED = {
    erased: true,
    keptMinutes: 420,
    headline: null,
    jobs: [],
    own: [],
    candidates: [],
  };

  it('keeps the hours worked in all and shows no pay, nor a rate to set', async () => {
    signedIn();
    serve({ 'GET /api/events/ev_1/budget/staff-rates': () => json(rates(ERASED)) });

    expect(await screen.findByRole('heading', { name: 'Staff pay was erased' })).toBeTruthy();
    expect(screen.getByText('7 h worked in all')).toBeTruthy();
    expect(main().textContent).not.toContain('£');
    expect(screen.queryByRole('heading', { name: 'No jobs on this event yet' })).toBeNull();
    expect(within(main()).queryByRole('button', { name: /rate/iu })).toBeNull();
  });

  it('says why there is no total when it could show who worked', async () => {
    signedIn();
    serve({
      'GET /api/events/ev_1/budget/staff-rates': () =>
        json(rates({ ...ERASED, keptMinutes: null })),
    });

    expect(
      await screen.findByText('The hours are not shown, because they could show who worked.'),
    ).toBeTruthy();
    expect(screen.queryByText(/worked in all/u)).toBeNull();
  });

  const REFUSED = 'Not saved. This event’s staff details were erased.';

  function stale(): { line: string }[] {
    signedIn();
    let gone = false;
    const refuse = () => {
      gone = true;

      return problem(409, 'staffing_erased');
    };
    const at = '/api/events/ev_1/budget/staff-rates';

    return serve({
      [`GET ${at}`]: () => json(rates(gone ? ERASED : {})),
      [`PUT ${at}/jobs/waiter`]: refuse,
      [`DELETE ${at}/jobs/waiter`]: refuse,
      [`PUT ${at}/people/kunle`]: refuse,
      [`DELETE ${at}/people/kunle`]: refuse,
      [`PUT ${at}/people/amina`]: refuse,
    });
  }

  async function refusedIn(key: string | null): Promise<HTMLElement> {
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(REFUSED);
    await waitFor(() => expect(document.activeElement).toBe(alert));
    const form = alert.closest<HTMLElement>('.srt-editor') as HTMLElement;
    if (key != null) expect(form.closest(`[data-srt="${key}"]`)).not.toBeNull();
    expect(form.querySelectorAll('input, select')).toHaveLength(0);
    expect(form.textContent).not.toMatch(/£|Kunle|Amina|Julien/u);
    const live = [...document.querySelectorAll('main .ev-columns button, main .srt-strip button')];
    expect(live.map((one) => one.textContent)).toEqual(['Close']);

    return form;
  }

  it.each(['Save rate', 'Remove the rate'])(
    'refuses %s from a stale page, then shows the pay erased (sc-210538)',
    async (action) => {
      const sent = stale();
      fireEvent.click(await screen.findByRole('button', { name: /^Waiter,/u }));
      fireEvent.change(screen.getByLabelText('Rate an hour'), { target: { value: '15' } });
      fireEvent.click(screen.getByRole('button', { name: action }));

      const form = await refusedIn('job:waiter');
      expect(form.textContent).toContain('Waiter');
      fireEvent.click(within(form).getByRole('button', { name: 'Close' }));

      const heading = await screen.findByRole('heading', { name: 'Staff pay was erased' });
      await waitFor(() => expect(document.activeElement).toBe(heading));
      expect(main().textContent).not.toMatch(/£|Kunle/u);
      expect(sent.filter((one) => /^(PUT|DELETE)/u.test(one.line))).toHaveLength(1);
    },
  );

  it.each(['Save rate', /^Use the Waiter rate|Waiter.*rate/u])(
    'names nobody once a person’s own rate is refused: %s (sc-210538)',
    async (action) => {
      stale();
      fireEvent.click(await screen.findByRole('button', { name: /^Kunle Ajayi/u }));
      const editor = screen.getByRole('group', { name: 'Kunle Ajayi' });
      fireEvent.click(within(editor).getByRole('button', { name: action }));

      await refusedIn('own:kunle');
    },
  );

  it('refuses a rate added for a person (sc-210538)', async () => {
    stale();
    fireEvent.click(await screen.findByRole('button', { name: 'Add one' }));
    fireEvent.change(screen.getByLabelText('Who'), { target: { value: 'amina' } });
    fireEvent.change(screen.getByLabelText('Rate an hour'), { target: { value: '17' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add rate' }));

    await refusedIn(null);
  });

  it('offers to read the page again when Close cannot (sc-210538)', async () => {
    signedIn();
    let reads = 0;
    serve({
      'GET /api/events/ev_1/budget/staff-rates': () => {
        reads += 1;

        return reads === 1
          ? json(rates())
          : reads === 2
            ? problem(503, 'unavailable')
            : json(rates(ERASED));
      },
      'PUT /api/events/ev_1/budget/staff-rates/jobs/waiter': () => problem(409, 'staffing_erased'),
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Waiter,/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Save rate' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));

    const again = await screen.findByRole('button', { name: 'Try again' });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
    );
    expect(main().textContent).not.toMatch(/£|Kunle/u);
    fireEvent.click(again);
    expect(await screen.findByRole('heading', { name: 'Staff pay was erased' })).toBeTruthy();
  });
});
