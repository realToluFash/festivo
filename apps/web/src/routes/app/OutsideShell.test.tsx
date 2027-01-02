import type { Membership, OutsideEvent } from '@soirely/api-client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState } from '../../session.ts';
import { __forgetTab } from '../../tabKept.ts';
import { membership } from '../../test-memberships.ts';
import { routes } from '../index.tsx';

const WEDDING: OutsideEvent = {
  id: 'ev_1',
  name: 'Adaeze and Tunde',
  organisationName: 'Ìrè Events',
  role: 'can_view',
  jobLabel: 'Cloakroom',
  startsAt: '2030-11-14T16:00:00+01:00',
  endsAt: '2030-11-15T02:00:00+01:00',
  timeZone: 'Europe/Lisbon',
};

const LAUNCH: OutsideEvent = {
  id: 'ev_2',
  name: 'Studio launch',
  organisationName: 'Ayo Events',
  role: 'can_edit',
  jobLabel: null,
  startsAt: '2030-12-05T16:00:00+01:00',
  endsAt: '2030-12-05T23:00:00+01:00',
  timeZone: 'Europe/Lisbon',
};

const READS = ['events.read', 'guests.read', 'schedule.read', 'seating.read', 'people.read'];
const EDITS = [
  ...READS,
  'events.manage',
  'guests.manage',
  'menu.read',
  'menu.manage',
  'messages.read',
  'messages.manage',
];

const PERMISSIONS: Partial<Record<OutsideEvent['role'], string[]>> = {
  can_edit: EDITS,
  can_work_floor: ['events.read', 'service.work'],
  can_work_pass: ['events.read', 'service.work'],
  can_run_floor: ['events.read', 'service.work', 'service.manage'],
};

function event(held: OutsideEvent) {
  return {
    id: held.id,
    organisationId: held.id === 'ev_1' ? 'org_ire' : 'org_ayo',
    name: held.name,
    type: 'wedding',
    status: 'live',
    startsAt: held.startsAt,
    endsAt: held.endsAt,
    timeZone: 'Africa/Lagos',
    dayCount: 1,
    currency: 'NGN',
    cover: null,
    venue: { name: 'Eko Hotel', address: null },
    arrivalNote: null,
    hosts: [],
    madeLiveAt: '2026-10-26T15:00:00+00:00',
    pausedAt: null,
    phase: 'live',
    concludedAt: null,
    createdAt: '2026-10-21T09:00:00+00:00',
    permissions: PERMISSIONS[held.role] ?? READS,
  };
}

const LIGHTS = membership({ id: 'org_lights', name: 'Lagos Lights' });
const OKAFOR = membership({
  id: 'org_okafor',
  name: 'Okafor Family',
  role: { id: 'role_2', seededAs: 'member', name: null },
});

function outside(events: OutsideEvent[], organisations: Membership[] = []): void {
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Bisi Adebayo',
      email: 'bisi@lagoslights.example',
      verified: true,
      complete: true,
      awaiting: null,
      providers: [],
      userId: 'u_bisi',
      needsOrganisation: false,
      hasPassword: true,
      organisation: organisations[0] ?? null,
      organisations,
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
      outsideEvents: events,
    },
  });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function answering(live: readonly OutsideEvent[] = [WEDDING, LAUNCH]): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === '/api/auth/me')
      return json({
        id: 'u_bisi',
        name: 'Bisi Adebayo',
        emailAddresses: [],
        phoneNumbers: [],
        outsideEvents: live,
      });
    const held = live.find((one) => path === `/api/events/${one.id}`);
    if (held != null) return json({ event: event(held) });
    if (live.some((one) => path === `/api/assistant/events/${one.id}/switch`))
      return json({ on: true });
    if (path.startsWith('/api/events/') && path.split('/').length === 4)
      return json({ type: 'not_found', status: 404 }, 404);
    if (path.endsWith('/people'))
      return json({
        people: [1, 2, 3].map((n) => ({
          id: `p_${n}`,
          membershipId: null,
          user: { id: `u_${n}`, name: `Person ${n}` },
          role: 'can_view',
          jobLabel: null,
          outside: true,
          address: null,
          addressKind: null,
          endsAt: null,
        })),
        owners: [],
        admins: [],
      });

    return json({});
  });
}

function app(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

function areas(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Event' });

  return within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent ?? '');
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  __forgetTab();
});

describe('an account with no organisation, inside an event it holds (sc-71)', () => {
  it('lands on its first event at /app, with the reading areas and no Today, Events, Calendar or switcher', async () => {
    outside([WEDDING, LAUNCH]);
    answering();
    const router = app('/app');

    await screen.findByRole('heading', { level: 1, name: 'Adaeze and Tunde' });
    expect(router.state.location.pathname).toBe('/app/events/ev_1');
    expect(areas()).toEqual(['Overview', 'Guests', 'Schedule', 'Seating', 'People']);
    for (const name of ['Today', 'Events', 'Calendar', 'Settings'])
      expect(screen.queryByRole('link', { name })).toBeNull();
    expect(screen.queryByRole('button', { name: /Switch organisation/u })).toBeNull();
  });

  it('opens Overview as the demo draws it: the level line, then Guests and how many are on the event', async () => {
    outside([WEDDING]);
    answering();
    app('/app/events/ev_1');

    await screen.findByRole('heading', { level: 1, name: 'Adaeze and Tunde' });
    expect(screen.getByText('Thu, Nov 14 · 16:00 to Fri, Nov 15, 02:00')).toBeDefined();
    expect(screen.getByText('Can view · Cloakroom · until Fri, Nov 15, 02:00')).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull();
    expect(screen.getByText('Names and replies only, no contact details')).toBeDefined();
    expect(await screen.findByText('3 people on this event')).toBeDefined();
    expect(screen.queryByRole('button', { name: /Edit details/u })).toBeNull();
  });

  describe.each([
    ['can_work_floor', 'Can work the floor'],
    ['can_work_pass', 'Can work the pass'],
    ['can_run_floor', 'Can run the floor'],
  ] as const)('at %s (sc-225256)', (role, level) => {
    const shift = { ...WEDDING, role };

    it('opens Overview as its card alone, with no Guests, People or count, and never asks for the people', async () => {
      outside([shift]);
      answering([shift]);
      app('/app/events/ev_1');

      await screen.findByRole('heading', { level: 1, name: 'Adaeze and Tunde' });
      const main = within(screen.getByRole('main'));
      expect(main.getByText(new RegExp(`^${level} · Cloakroom · until `, 'u'))).toBeDefined();
      expect(await main.findByRole('button', { name: 'Assistant' })).toBeDefined();
      expect(main.queryAllByRole('link')).toEqual([]);
      expect(main.queryByRole('list')).toBeNull();
      expect(screen.queryByText(/on this event/u)).toBeNull();
      expect(areas()).toEqual(['Overview', 'Service']);
      const asked = vi.mocked(globalThis.fetch).mock.calls.map(([input]) => String(input));
      expect(asked.some((url) => url.endsWith('/people'))).toBe(false);
    });

    it.each(['guests', 'people'])('sends a link to %s to Overview', async (area) => {
      outside([shift]);
      answering([shift]);
      const router = app(`/app/events/ev_1/${area}`);

      await screen.findByRole('heading', { level: 1, name: 'Adaeze and Tunde' });
      expect(router.state.location.pathname).toBe('/app/events/ev_1');
    });
  });

  it('keeps Guests and People, each opening its area, at Can check guests in (sc-225256)', async () => {
    const door: OutsideEvent = { ...WEDDING, role: 'can_check_in' };
    outside([door]);
    answering([door]);
    app('/app/events/ev_1');

    const main = within(await screen.findByRole('main'));
    const guests = await main.findByRole('link', { name: /^Guests/u });
    expect(guests.getAttribute('href')).toBe('/app/events/ev_1/guests');
    expect(await main.findByText('3 people on this event')).toBeDefined();
    expect(main.getByRole('link', { name: /^People/u }).getAttribute('href')).toBe(
      '/app/events/ev_1/people',
    );
  });

  it('gives Can edit every area but Budget, in the member sidebar’s order, and no Duplicate or Delete', async () => {
    outside([WEDDING, LAUNCH]);
    answering();
    app('/app/events/ev_2');

    await screen.findAllByText('Studio launch');
    expect(areas()).toEqual([
      'Overview',
      'Guests',
      'Menu',
      'Seating',
      'Messages',
      'Schedule',
      'Staff',
      'People',
      'Reports',
    ]);
    expect(screen.queryByText(/Duplicate/u)).toBeNull();
    expect(screen.queryByText(/Delete/u)).toBeNull();
  });

  it.each(['can_work_floor', 'can_run_floor'] as const)(
    'gives %s its card and Service, and opens Service at its address (sc-4009)',
    async (role) => {
      const shift = { ...WEDDING, role };
      outside([shift]);
      answering([shift]);
      const router = app('/app/events/ev_1/service');

      await waitFor(() => expect(areas()).toEqual(['Overview', 'Service']));
      expect(router.state.location.pathname).toBe('/app/events/ev_1/service');
    },
  );

  it('opens Assistant beside the area after reading the switch through the held event', async () => {
    outside([WEDDING]);
    answering();
    app('/app/events/ev_1/guests');

    await waitFor(() => {
      const assistant = screen.getByRole('button', { name: 'Assistant' });
      if (assistant.getAttribute('aria-expanded') !== 'true') fireEvent.click(assistant);
      expect(assistant.getAttribute('aria-expanded')).toBe('true');
    });

    expect(await screen.findByRole('complementary', { name: 'Assistant' })).toBeDefined();
    const asked = vi.mocked(globalThis.fetch).mock.calls.map(([input]) => String(input));
    expect(asked.some((url) => url.endsWith('/api/assistant/events/ev_1/switch'))).toBe(true);
    expect(asked.some((url) => url.endsWith('/api/orgs/org_ire/assistant'))).toBe(false);
  });

  it('has Assistant on the Overview it lands on (sc-3982)', async () => {
    outside([WEDDING]);
    answering();
    app('/app/events/ev_1');

    await screen.findByRole('heading', { level: 1, name: 'Adaeze and Tunde' });
    expect(await screen.findByRole('button', { name: 'Assistant' })).toBeDefined();
  });

  it('keeps the panel open on to Overview, and Esc there returns focus to its Assistant (sc-3982)', async () => {
    outside([WEDDING]);
    answering();
    app('/app/events/ev_1/guests');

    await waitFor(() => {
      const assistant = screen.getByRole('button', { name: 'Assistant' });
      if (assistant.getAttribute('aria-expanded') !== 'true') fireEvent.click(assistant);
      expect(assistant.getAttribute('aria-expanded')).toBe('true');
    });
    fireEvent.click(screen.getByRole('link', { name: 'Overview' }));
    await screen.findByRole('heading', { level: 1, name: 'Adaeze and Tunde' });

    const panel = await screen.findByRole('complementary', { name: 'Assistant' });
    fireEvent.keyDown(panel, { key: 'Escape' });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Assistant' })),
    );
  });

  it('sends an area its level does not open to the event’s Overview', async () => {
    outside([WEDDING, LAUNCH]);
    answering();
    const router = app('/app/events/ev_1/budget');

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/events/ev_1'));
  });

  it('refuses the Roster at a level without the staff, in place of sending it to Overview', async () => {
    outside([WEDDING, LAUNCH]);
    answering();
    const router = app('/app/events/ev_1/staff/roster');

    expect(await screen.findByText('You cannot see this event’s staff.')).toBeDefined();
    expect(router.state.location.pathname).toBe('/app/events/ev_1/staff/roster');
  });

  it('refuses Staff, the Roster’s address, at a level without the staff, in place of sending it to Overview', async () => {
    outside([WEDDING, LAUNCH]);
    answering();
    const router = app('/app/events/ev_1/staff');

    expect(await screen.findByText('You cannot see this event’s staff.')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Back to the event' })).toBeDefined();
    expect(router.state.location.pathname).toBe('/app/events/ev_1/staff/roster');
  });

  it('reaches Your account and Sign out from the person at the sidebar’s foot', async () => {
    outside([WEDDING]);
    answering([WEDDING]);
    const router = app('/app/events/ev_1');

    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    const menu = screen.getByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Your account', 'Sign out']);

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Your account' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/account'));
  });
});

describe('an account with no organisation on two or more events (sc-68438)', () => {
  function rows(group: string): string[] {
    return within(screen.getByRole('group', { name: group }))
      .getAllByRole('menuitem')
      .map((row) => row.getAttribute('aria-label') ?? '');
  }

  it('lists Your events above Your account and Sign out, the event it is in marked You’re here in its place', async () => {
    outside([WEDDING, LAUNCH]);
    answering();
    app('/app/events/ev_1');

    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    expect(rows('Your events')).toEqual([
      'Adaeze and Tunde. Ìrè Events · Thu, Nov 14 · 16:00. You’re here',
      'Studio launch. Ayo Events · Thu, Dec 5 · 16:00',
    ]);
    expect(
      within(screen.getByRole('menu'))
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
        .slice(-2),
    ).toEqual(['Your account', 'Sign out']);
  });

  it('shows nothing new with a single event', async () => {
    outside([WEDDING]);
    answering([WEDDING]);
    app('/app/events/ev_1');

    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    expect(screen.queryByRole('group', { name: 'Your events' })).toBeNull();
  });

  it('opens another at its level, and choosing the one it is in only closes the list', async () => {
    outside([WEDDING, LAUNCH]);
    answering();
    const router = app('/app/events/ev_1');

    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^Adaeze and Tunde\./u }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(router.state.location.pathname).toBe('/app/events/ev_1');

    fireEvent.click(screen.getByRole('button', { name: 'Bisi Adebayo, Can view' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^Studio launch\./u }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/events/ev_2'));
    await waitFor(() => expect(areas()).toContain('Menu'));
  });

  it('answers an event revoked while the list was open as one that does not exist, and goes back to the event it came from', async () => {
    const live = [WEDDING, LAUNCH];
    outside([...live]);
    answering(live);
    const router = app('/app/events/ev_1');

    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    live.pop();
    fireEvent.click(screen.getByRole('menuitem', { name: /^Studio launch\./u }));

    await screen.findByRole('heading', { level: 1, name: 'This event is not available' });
    fireEvent.click(await screen.findByRole('button', { name: 'Back to Adaeze and Tunde' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/events/ev_1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    expect(screen.queryByRole('group', { name: 'Your events' })).toBeNull();
  });

  it('opened from its address with no event before it, goes back to the one it lands on', async () => {
    outside([WEDDING, LAUNCH]);
    answering();
    const router = app('/app/events/ev_9');

    fireEvent.click(await screen.findByRole('button', { name: 'Back to Adaeze and Tunde' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/events/ev_1'));
  });

  it('keeps the card of the event it stands in at the head of the sidebar, the page in the desk column', async () => {
    outside([WEDDING, LAUNCH]);
    answering();
    app('/app/events/ev_9');

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'This event is not available',
    });
    const nav = screen.getByRole('navigation', { name: 'Event' });
    expect(within(nav).getByText('Adaeze and Tunde')).toBeDefined();
    expect(within(nav).getByText(/^\S+ \S+ \S+ · 16:00$/u)).toBeDefined();
    expect(heading.closest('.desk .desk-column')).not.toBeNull();
  });

  it('keeps the card of an event under way as Under way until its end', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
    const underWay = {
      ...WEDDING,
      startsAt: '2020-01-01T16:00:00+00:00',
      endsAt: '2099-01-01T23:30:00+00:00',
    };
    outside([underWay, LAUNCH]);
    answering([underWay, LAUNCH]);
    app('/app/events/ev_9');

    await screen.findByRole('heading', { level: 1, name: 'This event is not available' });
    const nav = screen.getByRole('navigation', { name: 'Event' });
    expect(within(nav).getByText('Adaeze and Tunde')).toBeDefined();
    expect(within(nav).getByText('Under way · until 23:30')).toBeDefined();
  });

  it('with no live grant left, reads Continue', async () => {
    outside([WEDDING]);
    answering([]);
    app('/app/events/ev_9');

    await screen.findByRole('heading', { level: 1, name: 'This event is not available' });
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeDefined();
  });

  it('chosen from a list open while every grant went, answers not found and reads Continue, on to the no-organisation home', async () => {
    const live = [WEDDING, LAUNCH];
    outside([...live]);
    answering(live);
    const router = app('/app/events/ev_1');

    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    live.splice(0);
    fireEvent.click(screen.getByRole('menuitem', { name: /^Studio launch\./u }));

    await screen.findByRole('heading', { level: 1, name: 'This event is not available' });
    expect(router.state.location.pathname).toBe('/app/events/ev_2');
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    await screen.findByRole('heading', { level: 1, name: 'You are not in an organisation' });
    expect(
      screen.queryByRole('heading', { level: 1, name: 'This event is not available' }),
    ).toBeNull();
  });
});

describe('a member inside another organisation’s event it holds from outside (sc-68438)', () => {
  function rows(group: string): string[] {
    return within(screen.getByRole('group', { name: group }))
      .getAllByRole('menuitem')
      .map((row) => row.getAttribute('aria-label') ?? '');
  }

  it('shows the event’s level areas and none of its own organisation’s places, nor the switcher', async () => {
    outside([WEDDING, LAUNCH], [LIGHTS, OKAFOR]);
    answering();
    app('/app/events/ev_1');

    await screen.findByRole('heading', { level: 1, name: 'Adaeze and Tunde' });
    expect(areas()).toEqual(['Overview', 'Guests', 'Schedule', 'Seating', 'People']);
    for (const name of ['Today', 'Events', 'Calendar', 'Settings'])
      expect(screen.queryByRole('link', { name })).toBeNull();
    expect(screen.queryByRole('button', { name: /Organisation: /u })).toBeNull();
  });

  it('reads the held event’s switch even when the person belongs to other organisations', async () => {
    outside([WEDDING, LAUNCH], [LIGHTS, OKAFOR]);
    answering();
    app('/app/events/ev_1/guests');

    expect(await screen.findByRole('button', { name: 'Assistant' })).toBeDefined();
    const asked = vi.mocked(globalThis.fetch).mock.calls.map(([input]) => String(input));
    expect(asked.some((url) => url.endsWith('/api/assistant/events/ev_1/switch'))).toBe(true);
    expect(asked.some((url) => url.endsWith('/api/orgs/org_ire/assistant'))).toBe(false);
  });

  it('keeps no Assistant over an event its fetch no longer finds (sc-3982)', async () => {
    outside([WEDDING, LAUNCH], [LIGHTS, OKAFOR]);
    answering();
    const answer = vi.mocked(globalThis.fetch).getMockImplementation();
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) =>
      new URL(String(input)).pathname === '/api/events/ev_1'
        ? json({ type: 'not_found', status: 404 }, 404)
        : answer!(input, init),
    );
    app('/app/events/ev_1');

    await waitFor(() => {
      screen.getByRole('heading', { level: 1, name: 'This event is not available' });
      expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
      expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
    });
  });

  it('lists Your organisations and, with two or more grants, Your events above Your account and Sign out', async () => {
    outside([WEDDING, LAUNCH], [LIGHTS, OKAFOR]);
    answering();
    app('/app/events/ev_1');

    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    expect(rows('Your organisations')).toEqual(['Lagos Lights. Owner', 'Okafor Family. Member']);
    expect(rows('Your events')).toEqual([
      'Adaeze and Tunde. Ìrè Events · Thu, Nov 14 · 16:00. You’re here',
      'Studio launch. Ayo Events · Thu, Dec 5 · 16:00',
    ]);
    expect(
      within(screen.getByRole('menu'))
        .getAllByRole('menuitem')
        .map((item) => item.textContent)
        .slice(-2),
    ).toEqual(['Your account', 'Sign out']);
  });

  it('lists no Your events with a single grant', async () => {
    outside([WEDDING], [LIGHTS, OKAFOR]);
    answering([WEDDING]);
    app('/app/events/ev_1');

    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    expect(rows('Your organisations')).toEqual(['Lagos Lights. Owner', 'Okafor Family. Member']);
    expect(screen.queryByRole('group', { name: 'Your events' })).toBeNull();
  });

  it('works in the organisation chosen and lands on its Today', async () => {
    outside([WEDDING, LAUNCH], [LIGHTS, OKAFOR]);
    answering();
    const router = app('/app/events/ev_1');

    fireEvent.click(await screen.findByRole('button', { name: 'Bisi Adebayo, Can view' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Okafor Family. Member' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(
      await screen.findByRole('button', { name: /Organisation: Okafor Family/u }),
    ).toBeDefined();
  });
});
