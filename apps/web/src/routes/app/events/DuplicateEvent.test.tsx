import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const MANAGER = membership({
  ...IRE,
  role: { id: 'role_4', seededAs: 'event_manager', name: null },
  permissions: OWNER_PERMISSIONS.filter((permission) => permission !== 'events.create'),
});

const AHEAD = { startsAt: '2030-11-14T16:00:00+01:00', endsAt: '2030-11-15T02:00:00+01:00' };

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ev_1',
    organisationId: 'org_1',
    name: 'Adaeze and Tunde',
    type: 'wedding',
    status: 'draft',
    ...AHEAD,
    timeZone: 'Africa/Lagos',
    dayCount: 2,
    currency: 'NGN',
    cover: null,
    venue: null,
    arrivalNote: null,
    hosts: ['Funmi Adeyemi'],
    madeLiveAt: null,
    pausedAt: null,
    phase: 'draft',
    concludedAt: null,
    createdAt: '2026-10-21T09:00:00+00:00',
    permissions: OWNER_PERMISSIONS,
    ...overrides,
  };
}

function live(overrides: Record<string, unknown> = {}) {
  return event({
    status: 'live',
    phase: 'live',
    madeLiveAt: '2026-10-26T15:00:00+00:00',
    ...overrides,
  });
}

function signedIn(organisation = IRE): void {
  const session: Session = {
    userId: 'u1',
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    providers: [],
    needsOrganisation: false,
    hasPassword: true,
    organisation,
    organisations: [organisation],
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

type Answer = (body: unknown) => Response | Promise<Response>;

/** Tagged as the API tags an event, which the event's page reads with its version. */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ETag: '"1"' } });
}

function answering(answers: Record<string, Answer>) {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    return (await answers[line]?.(body)) ?? json({});
  });

  return sent;
}

async function onTheEvent(shown: ReturnType<typeof event>, answers: Record<string, Answer> = {}) {
  const sent = answering({
    'GET /api/events/ev_1': () => json({ event: shown }),
    'GET /api/orgs/org_1/events': () => json({ events: [] }),
    ...answers,
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1'] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: shown.name });

  return sent;
}

async function opened(shown: ReturnType<typeof event>, answers: Record<string, Answer> = {}) {
  const sent = await onTheEvent(shown, answers);
  fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));

  return { sent, dialog: await screen.findByRole('dialog', { name: 'Duplicate' }) };
}

function date(dialog: HTMLElement): HTMLInputElement {
  return within(dialog).getByLabelText<HTMLInputElement>('Starts, Date');
}

function time(dialog: HTMLElement): HTMLInputElement {
  return within(dialog).getByLabelText<HTMLInputElement>('Starts, Time');
}

function start(dialog: HTMLElement, day: string, clock: string): void {
  fireEvent.change(date(dialog), { target: { value: day } });
  fireEvent.change(time(dialog), { target: { value: clock } });
}

function duplicates(sent: { line: string }[]): boolean {
  return sent.some(({ line }) => line === 'POST /api/events/ev_1/duplicate');
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Duplicate an event (sc-3593)', () => {
  it('is offered to somebody with events.create, a Finished event included', async () => {
    signedIn();
    await onTheEvent(live({ phase: 'finished', concludedAt: '2026-10-20T01:00:00+01:00' }));

    expect(screen.getAllByRole('button', { name: 'Duplicate' })).toHaveLength(2);
  });

  it('is not offered without events.create, even to somebody who manages events', async () => {
    signedIn(MANAGER);
    await onTheEvent(event({ permissions: MANAGER.permissions }));

    expect(screen.getByRole('button', { name: 'Make live' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Duplicate' })).toBeNull();
  });

  it('opens as the desk dialog, its start filled in 52 weeks on, and works out the end as the start is chosen', async () => {
    signedIn();
    const { dialog } = await opened(event());

    expect(document.activeElement).toBe(dialog);
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDefined();
    expect(
      within(dialog).getByRole('heading', { name: 'Duplicate Adaeze and Tunde' }),
    ).toBeDefined();
    expect(within(dialog).getByText('Cover and its description')).toBeDefined();
    expect(within(dialog).getByText('Anything that happened at the event')).toBeDefined();
    expect(within(dialog).getByText('Hosts')).toBeDefined();
    expect(date(dialog).value).toBe('2031-11-13');
    expect(time(dialog).value).toBe('16:00');
    expect(
      within(dialog).getByText(
        'It ends Fri, Nov 14, 2031, 02:00, 10 hours later, like the original. Times in Africa/Lagos.',
      ),
    ).toBeDefined();

    start(dialog, '2027-05-15', '16:00');

    expect(
      within(dialog).getByText(
        'It ends Sun, May 16, 2027, 02:00, 10 hours later, like the original. Times in Africa/Lagos.',
      ),
    ).toBeDefined();
  });

  it('gives a length that is not whole hours in hours and minutes', async () => {
    signedIn();
    const { dialog } = await opened(event({ endsAt: '2030-11-14T18:20:00+01:00' }));

    fireEvent.change(time(dialog), { target: { value: '' } });

    expect(
      within(dialog).getByText(
        'It ends 2 hours 20 minutes after it starts, like the original. Times in Africa/Lagos.',
      ),
    ).toBeDefined();
  });

  it('reads the length on the clock when the original crosses a change of clocks', async () => {
    signedIn();
    const { dialog } = await opened(
      event({
        startsAt: '2027-03-27T20:00:00+01:00',
        endsAt: '2027-03-28T08:00:00+02:00',
        timeZone: 'Europe/Madrid',
      }),
    );

    start(dialog, '2027-07-17', '20:00');

    expect(
      within(dialog).getByText(
        'It ends Sun, Jul 18, 2027, 08:00, 12 hours later, like the original. Times in Europe/Madrid.',
      ),
    ).toBeDefined();
  });

  it('names the year of an end that falls in the next year', async () => {
    signedIn();
    const { dialog } = await opened(
      event({
        startsAt: '2027-07-17T20:00:00+02:00',
        endsAt: '2027-07-18T08:00:00+02:00',
        timeZone: 'Europe/Madrid',
      }),
    );

    start(dialog, '2027-12-31', '20:00');

    expect(
      within(dialog).getByText(
        'It ends Sat, Jan 1, 2028, 08:00, 12 hours later, like the original. Times in Europe/Madrid.',
      ),
    ).toBeDefined();
  });

  it('sends nothing with no start, says so beside it and moves focus to the first empty field', async () => {
    signedIn();
    const { sent, dialog } = await opened(event());

    start(dialog, '', '');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }));

    expect(within(dialog).getByText('Choose when the copy starts.')).toBeDefined();
    expect(document.activeElement).toBe(date(dialog));

    fireEvent.change(date(dialog), { target: { value: '2027-05-15' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }));

    expect(within(dialog).getByText('Choose the time the copy starts.')).toBeDefined();
    expect(document.activeElement).toBe(time(dialog));
    expect(duplicates(sent)).toBe(false);
  });

  it('creates the draft from the start typed and lands on its page, which says so in a toast', async () => {
    signedIn();
    const copy = event({
      id: 'ev_2',
      startsAt: '2027-05-15T16:00:00+01:00',
      endsAt: '2027-05-16T02:00:00+01:00',
    });
    const { sent, dialog } = await opened(live(), {
      'POST /api/events/ev_1/duplicate': () => json({ event: copy }, 201),
      'GET /api/events/ev_2': () => json({ event: copy }),
    });

    start(dialog, '2027-05-15', '16:00');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }));

    await waitFor(() =>
      expect(sent.some(({ line }) => line === 'GET /api/events/ev_2')).toBe(true),
    );
    expect(
      (await screen.findByText('Draft created. Opening it.')).closest('.toast'),
    ).not.toBeNull();
    expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/duplicate')?.body).toEqual({
      startsAt: '2027-05-15T16:00',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('says a failure saved nothing and keeps the start that was typed', async () => {
    signedIn();
    const { dialog } = await opened(event(), {
      'POST /api/events/ev_1/duplicate': () => json({ title: 'Server error', status: 500 }, 500),
    });

    start(dialog, '2027-05-15', '16:00');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }));

    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'Not created. Nothing was saved. Try again.',
    );
    expect(date(dialog).value).toBe('2027-05-15');
    expect(time(dialog).value).toBe('16:00');
  });

  it('closes on Escape and gives focus back to Duplicate', async () => {
    signedIn();
    const { dialog } = await opened(event());

    fireEvent.keyDown(dialog, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Duplicate' })),
    );
  });
});

describe('Duplicate can also copy the guest list (sc-3656)', () => {
  const listed = (guests: number) => () =>
    json({ guests: [], counts: { people: guests + 24, guests, companions: 24 } });

  function list(dialog: HTMLElement, heading: string): string[] {
    let around: HTMLElement | null = within(dialog).getByRole('heading', {
      level: 3,
      name: heading,
    });
    while (around != null && around.querySelector('ul') == null) around = around.parentElement;

    return [...(around?.querySelector('ul')?.querySelectorAll('li') ?? [])].map(
      (item) => item.textContent ?? '',
    );
  }

  it('offers the tick off, with its hint, and leaves the lists as they were', async () => {
    signedIn();
    const { dialog } = await opened(event(), { 'GET /api/events/ev_1/guests': listed(1180) });

    const box = await within(dialog).findByRole('checkbox', {
      name: 'Also copy the guest list (1,180 guests)',
    });

    expect((box as HTMLInputElement).checked).toBe(false);
    expect(document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Replies are not copied, and nobody is invited or contacted.',
    );
    expect(list(dialog, 'Not copied')).toEqual(expect.arrayContaining(['Guests', 'Replies']));
  });

  it('moves the guests to Copied and replies to what is never copied once ticked', async () => {
    signedIn();
    const { dialog } = await opened(event(), { 'GET /api/events/ev_1/guests': listed(1) });

    fireEvent.click(
      await within(dialog).findByRole('checkbox', { name: 'Also copy the guest list (1 guest)' }),
    );

    expect(list(dialog, 'Copied')).toContain('1 guest: name, contact details and companions');
    expect(list(dialog, 'Not copied')).not.toContain('Guests');
    expect(list(dialog, 'Not copied')).not.toContain('Replies');
    expect(list(dialog, 'Not copied')).toContain(
      'Replies, invitations, invitation links, check-ins, meal choices, seating, messages and history',
    );
  });

  it('shows no tick on an event with no guests', async () => {
    signedIn();
    const { sent, dialog } = await opened(event(), { 'GET /api/events/ev_1/guests': listed(0) });

    await waitFor(() =>
      expect(sent.some(({ line }) => line === 'GET /api/events/ev_1/guests')).toBe(true),
    );
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
  });

  it('shows no tick, and asks for no list, without guests.manage', async () => {
    signedIn();
    const { sent, dialog } = await opened(
      event({
        permissions: OWNER_PERMISSIONS.filter((permission) => permission !== 'guests.manage'),
      }),
      { 'GET /api/events/ev_1/guests': listed(3) },
    );

    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    expect(sent.some(({ line }) => line === 'GET /api/events/ev_1/guests')).toBe(false);
  });

  it('refuses a copy over the plan’s people per event in the dialog’s place, and goes back with the tick kept (sc-3930)', async () => {
    signedIn();
    const { dialog } = await opened(live(), {
      'GET /api/events/ev_1/guests': listed(118),
      'POST /api/events/ev_1/duplicate': () =>
        json(
          {
            type: 'https://soirely.com/errors/plan_limit_reached',
            title: 'No.',
            status: 403,
            limit: 'guests_per_event',
            plan: 'free',
            used: 0,
            allowed: 100,
            adding: 142,
          },
          403,
        ),
    });

    start(dialog, '2027-05-15', '16:00');
    fireEvent.click(await within(dialog).findByRole('checkbox'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }));

    const refused = within(
      await screen.findByRole('dialog', { name: 'Your plan allows 100 people per event' }),
    );
    expect(
      refused.getByText(
        'Not created. The guest list would bring 142 people, and your plan has room for 100 in a new event.',
      ),
    ).toBeDefined();
    expect(refused.getByText('142 people · companions count as people · Free plan')).toBeDefined();
    expect(refused.getByText('The form is kept as you left it.')).toBeDefined();
    expect(
      refused.getByText('To duplicate without guests, untick Also copy the guest list.'),
    ).toBeDefined();
    expect(refused.queryByText('Remove a guest')).toBeNull();
    expect(refused.queryByRole('button', { name: 'Change plan' })).toBeNull();
    fireEvent.click(refused.getByRole('button', { name: 'Back to the form' }));

    const back = await screen.findByRole('dialog', { name: 'Duplicate' });
    expect(within(back).getByRole<HTMLInputElement>('checkbox').checked).toBe(true);
  });

  it('refuses a copy over the ceiling with no plan named (sc-3930)', async () => {
    signedIn();
    const { dialog } = await opened(live(), {
      'GET /api/events/ev_1/guests': listed(118),
      'POST /api/events/ev_1/duplicate': () =>
        json(
          {
            type: 'https://soirely.com/errors/event_capacity_reached',
            title: 'No.',
            status: 403,
            ceiling: 10000,
            onEvent: 0,
            adding: 10040,
          },
          403,
        ),
    });

    start(dialog, '2027-05-15', '16:00');
    fireEvent.click(await within(dialog).findByRole('checkbox'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }));

    const refused = within(
      await screen.findByRole('dialog', { name: 'An event can have up to 10,000 people' }),
    );
    expect(
      refused.getByText(
        'Not created. The guest list would bring 10,040 people, more than the 10,000 an event can hold.',
      ),
    ).toBeDefined();
    expect(refused.getByText('10,040 people · companions count as people')).toBeDefined();
  });

  it('sends the tick and says on the copy how many guests came and that nobody was contacted', async () => {
    signedIn();
    const copy = event({ id: 'ev_2', startsAt: '2027-05-15T16:00:00+01:00' });
    const { sent, dialog } = await opened(live(), {
      'GET /api/events/ev_1/guests': listed(118),
      'POST /api/events/ev_1/duplicate': () => json({ event: copy, guestsCopied: 118 }, 201),
      'GET /api/events/ev_2': () => json({ event: copy }),
    });

    start(dialog, '2027-05-15', '16:00');
    fireEvent.click(await within(dialog).findByRole('checkbox'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create draft' }));

    expect(
      (
        await screen.findByText(
          'Draft created. Opening it. 118 guests copied. Nobody was invited or contacted.',
        )
      ).closest('.toast'),
    ).not.toBeNull();
    expect(sent.find(({ line }) => line === 'POST /api/events/ev_1/duplicate')?.body).toEqual({
      startsAt: '2027-05-15T16:00',
      copyGuests: true,
    });
  });
});
