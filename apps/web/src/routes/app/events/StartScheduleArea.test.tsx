import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { cssRule, stylesheet } from '../../../test-styles.ts';
import { routes } from '../../index.tsx';

const TITLE = 'Start from an earlier schedule';
const UNCONFIRMED = 'Could not confirm whether the items were added. Try again.';
const START = '/app/events/ev_1/schedule/start-from';
const SCHEDULE = 'GET /api/events/ev_1/schedule';
const LIST = 'GET /api/events/ev_1/schedule/sources';
const PREVIEW = 'GET /api/events/ev_1/schedule/sources/ev_rafael';
const ADD = 'POST /api/events/ev_1/schedule/sources/ev_rafael/start';
const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-14T18:00:00+00:00',
  endsAt: '2030-11-16T15:00:00+00:00',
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

const source = (id: string, name: string, type: string, startsOn: string) => ({
  id,
  name,
  type,
  startsOn,
  city: 'Lisbon',
  items: 5,
});
const RAFAEL = source('ev_rafael', 'Rafael & Inês’s wedding', 'wedding', '2026-10-17');
const CHIDI = source('ev_chidi', 'Chidi’s 30th', 'birthday', '2026-09-26');
const SOURCES = {
  typed: true,
  groups: [
    { kind: 'same_type', sources: [RAFAEL] },
    { kind: 'other_types', sources: [CHIDI] },
  ],
};

const line = (id: string, title: string, startsAt: string, more: Record<string, unknown> = {}) => ({
  id,
  title,
  startsAt: `${startsAt}:00+00:00`,
  day: '2030-11-15',
  lengthMinutes: 30,
  place: 'Ballroom',
  ownerRole: null,
  fixedTime: false,
  ranMinutes: null,
  leftOut: null,
  ...more,
});
const ITEMS = [
  line('seated', 'Guests seated', '2030-11-15T12:30', { place: null, ranMinutes: 30 }),
  line('speeches', 'Speeches', '2030-11-15T19:15', { ownerRole: 'MC', ranMinutes: 47 }),
  line('dance', 'First dance', '2030-11-15T19:45', { fixedTime: true, lengthMinutes: 10 }),
  line('late', 'Late food', '2030-11-16T00:30', { lengthMinutes: null, ranMinutes: 20 }),
  line('sendoff', 'Send-off', '2030-11-16T15:30', {
    day: '2030-11-16',
    leftOut: 'it starts outside the event’s times',
  }),
];
const EARLIER = { source: RAFAEL, finished: true, seal: 'seal-1', items: ITEMS };

const saved = (
  id: string,
  title: string,
  startsAt: string,
  more: Record<string, unknown> = {},
) => ({
  id,
  title,
  startsAt: `${startsAt}:00+00:00`,
  startedAt: null,
  endedAt: null,
  skipped: false,
  day: '2030-11-15',
  lengthMinutes: 30,
  place: 'Ballroom',
  ownerName: null,
  ownerRole: null,
  note: null,
  fixedTime: false,
  showToGuests: false,
  version: 1,
  ...more,
});
const schedule = (items: unknown[]) => ({
  schedule: {
    timeZone: 'Europe/London',
    earliest: '2030-11-14T06:00:00+00:00',
    latest: '2030-11-16T15:00:00+00:00',
    itemsMaximum: 200,
    items,
  },
});
const COPIED = [
  saved('new_1', 'Guests seated', '2030-11-15T12:30', { place: null }),
  saved('new_2', 'Speeches', '2030-11-15T19:15', { ownerRole: 'MC' }),
  saved('new_3', 'First dance', '2030-11-15T19:45', { lengthMinutes: 10 }),
  saved('new_4', 'Late food', '2030-11-16T00:30', { lengthMinutes: null }),
];

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });

const problem = (status: number, code: string, more: Record<string, unknown> = {}): Response =>
  new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, ...more }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );

type Answer = () => Response | Promise<Response>;

function open(
  answers: Record<string, Answer> = {},
  { at = START, permissions = OWNER_PERMISSIONS } = {},
) {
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
  const sent: { line: string; body: unknown }[] = [];
  const given: Record<string, Answer> = {
    'GET /api/events/ev_1': () => json({ event: { ...EVENT, permissions } }),
    [SCHEDULE]: () => json(schedule([])),
    [LIST]: () => json(SOURCES),
    [PREVIEW]: () => json(EARLIER),
    ...answers,
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line: request, body });

    return given[request]?.() ?? json({});
  });
  const router = createMemoryRouter(routes, { initialEntries: [at] });
  render(<RouterProvider router={router} />);

  return { sent, router };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const box = (name: RegExp) => screen.getByRole<HTMLInputElement>('checkbox', { name });
const adds = (sent: { line: string; body: unknown }[]) => sent.filter((one) => one.line === ADD);
const onSchedule = () => screen.findByRole('heading', { level: 1, name: /^Schedule · / });

async function chosen(answers: Record<string, Answer> = {}) {
  const opened = open(answers);
  fireEvent.click(await screen.findByRole('button', { name: /^Rafael & Inês’s wedding/ }));
  await screen.findByRole('heading', { level: 2, name: RAFAEL.name });

  return opened;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Schedule’s empty card (sc-206154 AC 1)', () => {
  const at = '/app/events/ev_1/schedule';

  it('offers it beside Add item where there is an earlier schedule', async () => {
    open({}, { at });

    const link = await screen.findByRole('link', { name: TITLE });
    expect(link.getAttribute('href')).toBe(START);
    expect(link.parentElement?.querySelector('.is-primary')?.textContent).toBe('Add item');
  });

  it('does not offer it with nothing to start from', async () => {
    const { sent } = open({ [LIST]: () => json({ typed: true, groups: [] }) }, { at });
    await waitFor(() => expect(sent.some((one) => one.line === LIST)).toBe(true));
    await onSchedule();
    expect(screen.queryByRole('link', { name: TITLE })).toBeNull();
  });

  it('neither asks nor offers on an empty day of a schedule with items, or without manage', async () => {
    const later = saved('it_1', 'Brunch', '2030-11-16T11:00', { day: '2030-11-16' });
    const filled = open({ [SCHEDULE]: () => json(schedule([later])) }, { at });
    expect(await screen.findByText('Nothing scheduled yet')).toBeTruthy();
    expect(filled.sent.some((one) => one.line === LIST)).toBe(false);
    cleanup();

    const reads = open({}, { at, permissions: ['events.read', 'run_of_show.read'] });
    expect(await screen.findByText('Nothing scheduled yet')).toBeTruthy();
    expect(reads.sent.some((one) => one.line === LIST)).toBe(false);
  });
});

describe('Start from an earlier schedule: the list (sc-206154)', () => {
  it('lists the same type first, with none chosen', async () => {
    const { sent } = open();

    expect(await screen.findByText(/^Choose an event/)).toBeTruthy();
    const names = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);
    expect(names).toEqual(['Weddings', 'Other events']);
    expect(button(/^Rafael/).textContent).toContain('Oct 17, 2026 · Lisbon · 5 items');
    expect(sent.some((one) => one.line === PREVIEW)).toBe(false);
  });

  it('says why there is one list for an event of type Other, and not for a type with no match', async () => {
    const groups = [{ kind: 'events', sources: [RAFAEL, CHIDI] }];
    open({ [LIST]: () => json({ typed: false, groups }) });
    expect(await screen.findByText(/^This event’s type is Other/)).toBeTruthy();
    cleanup();

    open({ [LIST]: () => json({ typed: true, groups }) });
    expect(await screen.findByRole('region', { name: TITLE })).toBeTruthy();
    expect(screen.queryByText(/^This event’s type is Other/)).toBeNull();
  });

  it('tries a list again that did not load', async () => {
    let tries = 0;
    open({ [LIST]: () => ((tries += 1) === 1 ? json({}, 500) : json(SOURCES)) });

    expect(await screen.findByText(/^The earlier schedules did not load/)).toBeTruthy();
    press('Try again');
    expect(await screen.findByRole('button', { name: /^Rafael/ })).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.id).toBe('sfe-list'));
  });

  it('says when none is left and goes back to Schedule', async () => {
    open({ [LIST]: () => json({ typed: true, groups: [] }) });

    expect(
      await screen.findByRole('heading', { name: 'No earlier schedule to start from' }),
    ).toBeTruthy();
    press('Back to schedule');
    expect(await onSchedule()).toBeTruthy();
  });

  it('goes to Schedule when that has an item already', async () => {
    open({ [SCHEDULE]: () => json(schedule(COPIED)) });

    expect(await onSchedule()).toBeTruthy();
    expect(screen.queryByText(/^Someone else added/)).toBeNull();
  });

  it('is not a page without run_of_show.manage', async () => {
    open({}, { permissions: ['events.read', 'run_of_show.read'] });

    expect(await screen.findByRole('heading', { name: 'This page does not exist' })).toBeTruthy();
  });
});

describe('Start from an earlier schedule: the preview (sc-206154)', () => {
  it('keeps the right margin the demo’s preview column has', () => {
    const budget = stylesheet(import.meta.dirname, 'budget.css');
    const page = stylesheet(import.meta.dirname, 'startSchedule.css');

    expect(cssRule('.bt .ev-right', budget)).toContain('margin-inline-end: var(--spaceMd);');
    expect(page).not.toContain('.ev-right');
  });

  it('groups by day and place, all ticked, with focus on the event’s name', async () => {
    await chosen();

    await waitFor(() => expect(document.activeElement?.textContent).toBe(RAFAEL.name));
    const day = screen.getByRole('region', { name: 'Fri, Nov 15' });
    const places = within(day).getAllByRole('heading', { level: 4 });
    expect(places.map((one) => one.textContent)).toEqual(['Main', 'Ballroom']);
    expect(box(/^19:15\s*Speeches$/).checked).toBe(true);
    expect(box(/^Sat 00:30\s*Late food$/).checked).toBe(true);
    expect(screen.getByText(/^Owner names, notes, links and press history stay/)).toBeTruthy();
    expect(button('Add 4 items')).toBeTruthy();
  });

  it('lists what is left out after the days, with its reason and no tick', async () => {
    await chosen();

    const left = screen.getByRole('region', { name: 'Left out' });
    expect(left.textContent).toContain('Send-off');
    expect(left.textContent).toContain('Left out: it starts outside the event’s times');
    expect(within(left).queryByRole('checkbox')).toBeNull();
  });

  it('takes the length an item ran, warns where it now overlaps, and puts it back', async () => {
    await chosen();

    expect(screen.getByText('Planned 30 min · ran 30 min')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use 30 min for Guests seated' })).toBeNull();
    press('Use 47 min for Speeches');
    expect(screen.getByText('Lasts 47 min, as it ran · planned 30 min')).toBeTruthy();
    expect(screen.getByText('Now ends 17 min after First dance starts')).toBeTruthy();
    expect(screen.getByText('Speeches: Now ends 17 min after First dance starts.')).toBeTruthy();
    fireEvent.click(box(/First dance$/));
    expect(screen.queryByText('Now ends 17 min after First dance starts')).toBeNull();
    press('Go back to 30 min for Speeches');
    expect(screen.getByText('Planned 30 min · ran 47 min')).toBeTruthy();
    press('Use 20 min for Late food');
    press('Go back to no length for Late food');
    expect(screen.getByText('No length planned · ran 20 min')).toBeTruthy();
  });

  it('does not warn when it ends exactly as the next starts', async () => {
    const items = [
      line('speeches', 'Speeches', '2030-11-15T19:15', { ranMinutes: 45 }),
      line('dance', 'First dance', '2030-11-15T20:00'),
    ];
    await chosen({ [PREVIEW]: () => json({ ...EARLIER, items }) });
    press('Use 45 min for Speeches');

    expect(screen.queryByText(/^Now ends/)).toBeNull();
  });

  it('scrolls a checkbox the keyboard reaches out from behind the Add area (AC 12)', async () => {
    await chosen();
    const target = box(/Speeches$/);
    const foot = document.querySelector<HTMLElement>('.sfe-foot')!;
    foot.style.position = 'sticky';
    vi.spyOn(foot, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 480, 320, 160));
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 500, 24, 24));
    vi.spyOn(target, 'matches').mockImplementation((selector) => selector === ':focus-visible');
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    target.focus();

    expect(scroll).toHaveBeenCalledOnce();
  });

  it('counts the ticks and says why Add is unavailable at none', async () => {
    const { sent } = await chosen();
    for (const name of [/seated$/, /Speeches$/, /First dance$/]) fireEvent.click(box(name));
    expect(button('Add 1 item')).toBeTruthy();
    fireEvent.click(box(/Late food$/));

    const add = button('Add items');
    expect(add.getAttribute('aria-disabled')).toBe('true');
    expect(add.getAttribute('aria-describedby')).toBe(
      screen.getByText('Tick at least one item to add.').id,
    );
    fireEvent.click(add);
    expect(adds(sent)).toHaveLength(0);
  });

  it('offers only the way back when every item is left out', async () => {
    await chosen({ [PREVIEW]: () => json({ ...EARLIER, items: [ITEMS[4]] }) });

    expect(screen.getByRole('heading', { name: 'Nothing to add' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
    expect(button('Back to schedule')).toBeTruthy();
  });

  it('says why an event that is not finished has only planned lengths', async () => {
    await chosen({ [PREVIEW]: () => json({ ...EARLIER, finished: false }) });

    expect(screen.getByText(/^This event is not finished/)).toBeTruthy();
  });

  it('tries a preview again that did not load', async () => {
    let tries = 0;
    await chosen({ [PREVIEW]: () => ((tries += 1) === 1 ? json({}, 500) : json(EARLIER)) });
    expect(await screen.findByText(/^This schedule did not load/)).toBeTruthy();
    press('Try again');

    expect(await screen.findByRole('button', { name: 'Add 4 items' })).toBeTruthy();
  });
});

describe('Start from an earlier schedule: Add (sc-206154)', () => {
  it('sends the choice once and opens Schedule on the first day with one, saying how many', async () => {
    let rows: unknown[] = [];
    const { sent, router } = await chosen({
      [SCHEDULE]: () => json(schedule(rows)),
      [ADD]: () => {
        rows = COPIED;

        return json({ ...schedule(COPIED), added: 3 }, 201);
      },
    });
    press('Use 47 min for Speeches');
    fireEvent.click(box(/First dance$/));
    press('Add 3 items');
    press('Adding…');

    const title = await screen.findByRole('heading', { level: 1, name: 'Schedule · Fri, Nov 15' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(await screen.findByText('3 items added.')).toBeTruthy();
    expect(adds(sent).map((one) => one.body)).toEqual([
      {
        seal: 'seal-1',
        items: [
          { id: 'seated', asItRan: false },
          { id: 'speeches', asItRan: true },
          { id: 'late', asItRan: false },
        ],
      },
    ]);
    expect(router.state.location.state).toBeNull();
    const owner = screen.getByText('MC', { selector: '.ro-owner .ro-quiet' });
    expect(owner.previousElementSibling?.textContent).toBe('No owner');
  });

  it.each([
    ['refused', 429, 'Not added. Nothing was changed. Try again.'],
    ['unknown', 500, UNCONFIRMED],
  ])('keeps the choice when the outcome is %s, with focus on why', async (_, status, words) => {
    await chosen({ [ADD]: () => problem(status, 'failed') });
    press('Use 47 min for Speeches');
    fireEvent.click(box(/First dance$/));
    press('Add 3 items');

    const why = await screen.findByText(words);
    await waitFor(() => expect(document.activeElement).toBe(why.closest('[role=alert]')));
    expect(box(/First dance$/).checked).toBe(false);
    expect(button('Go back to 30 min for Speeches')).toBeTruthy();
    expect(button('Add 3 items').getAttribute('aria-disabled')).toBeNull();
  });

  it('shows the new preview when it changed, keeps the choice, and sends the new seal', async () => {
    const items = [...ITEMS, line('photo', 'Group photo', '2030-11-15T14:00')];
    const answers = [
      () =>
        problem(409, 'schedule_source_changed', { preview: { ...EARLIER, seal: 'seal-2', items } }),
      () => json({ ...schedule(COPIED), added: 4 }, 201),
    ];
    const { sent } = await chosen({ [ADD]: () => answers.shift()!() });
    fireEvent.click(box(/First dance$/));
    press('Add 3 items');

    const why = await screen.findByText(/This is the new preview\.$/);
    await waitFor(() => expect(document.activeElement).toBe(why.closest('[role=alert]')));
    expect(box(/First dance$/).checked).toBe(false);
    expect(box(/Group photo$/).checked).toBe(true);
    press('Add 4 items');
    await onSchedule();
    expect(adds(sent).map((one) => (one.body as { seal: string }).seal)).toEqual([
      'seal-1',
      'seal-2',
    ]);
  });

  it('goes back to a list without the event that can no longer be opened, not naming it', async () => {
    await chosen({ [ADD]: () => problem(404, 'not_found') });
    press('Add 4 items');

    const why = await screen.findByText(/^That schedule can no longer be opened/);
    await waitFor(() => expect(document.activeElement).toBe(why.closest('[role=alert]')));
    expect(screen.queryByText(RAFAEL.name)).toBeNull();
    expect(button(/^Chidi’s 30th/)).toBeTruthy();
  });

  it('opens Schedule with why when someone else added to it first', async () => {
    let rows: unknown[] = [];
    await chosen({
      [SCHEDULE]: () => json(schedule(rows)),
      [ADD]: () => {
        rows = [saved('theirs', 'Doors', '2030-11-15T18:00')];

        return problem(409, 'schedule_has_items');
      },
    });
    press('Add 4 items');

    await onSchedule();
    const why = screen.getByText(/^Someone else added to this schedule/);
    await waitFor(() => expect(document.activeElement).toBe(why.closest('[role=alert]')));
    expect(screen.queryByText(/items added\.$/)).toBeNull();
  });

  it('opens Schedule on the day that holds what someone else added, not on an empty first day', async () => {
    let rows: unknown[] = [];
    await chosen({
      [SCHEDULE]: () => json(schedule(rows)),
      [ADD]: () => {
        rows = [saved('theirs', 'Brunch', '2030-11-16T11:00', { day: '2030-11-16' })];

        return problem(409, 'schedule_has_items');
      },
    });
    press('Add 4 items');

    await onSchedule();
    expect(screen.getByText(/^Someone else added to this schedule/)).toBeTruthy();
    expect(screen.getByRole('tab', { selected: true }).id).toBe('ro-day-2030-11-16');
    expect(screen.getByText('Brunch')).toBeTruthy();
    expect(screen.queryByText('Nothing scheduled yet')).toBeNull();
  });

  it.each<[string, Answer]>([
    [
      'was lost',
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
    ['was a gateway’s 504', () => new Response('Gateway Timeout', { status: 504 })],
  ])('knows its own items when the answer to the first Add %s', async (_, first) => {
    let rows: unknown[] = [];
    let tries = 0;
    await chosen({
      [SCHEDULE]: () => json(schedule(rows)),
      [ADD]: () => {
        rows = COPIED;
        if ((tries += 1) === 1) return first();

        return problem(409, 'schedule_has_items');
      },
    });
    press('Add 4 items');
    await screen.findByText(UNCONFIRMED);
    expect(screen.queryByText(/^Not added\./)).toBeNull();
    press('Add 4 items');

    expect(await screen.findByText('4 items added.')).toBeTruthy();
    expect(screen.queryByText(/^Someone else added/)).toBeNull();
  });

  it('still cannot say whether the items were added when the retry is turned away unread', async () => {
    const answers = [() => json({}, 500), () => problem(429, 'rate_limited')];
    await chosen({ [ADD]: () => answers.shift()!() });
    press('Add 4 items');
    await screen.findByText(UNCONFIRMED);
    press('Add 4 items');

    await waitFor(() => expect(answers).toHaveLength(0));
    expect(await screen.findByText(UNCONFIRMED)).toBeTruthy();
    expect(screen.queryByText(/^Not added\./)).toBeNull();
  });

  it('does not blame someone else when the filled schedule cannot be read', async () => {
    let tries = 0;
    await chosen({
      [SCHEDULE]: () => (tries === 0 ? json(schedule([])) : json({}, 500)),
      [ADD]: () => ((tries += 1) === 1 ? json({}, 500) : problem(409, 'schedule_has_items')),
    });
    press('Add 4 items');
    await screen.findByText(UNCONFIRMED);
    press('Add 4 items');

    await waitFor(() => expect(tries).toBe(2));
    const why = await screen.findByText(UNCONFIRMED);
    await waitFor(() => expect(document.activeElement).toBe(why.closest('[role=alert]')));
    expect(screen.queryByText(/^Someone else added/)).toBeNull();
  });
});
