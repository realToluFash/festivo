import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import {
  __setSessionState,
  type Session,
  switchOrganisation,
  useSession,
} from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });
const CASA = membership({ id: 'org_2', name: 'Casa Lumen Eventos' });

function event(organisationId: string) {
  return {
    id: 'ev_1',
    organisationId,
    name: 'Adaeze and Tunde',
    type: 'wedding',
    status: 'draft',
    startsAt: '2030-11-14T16:00:00+01:00',
    endsAt: '2030-11-15T02:00:00+01:00',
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
  };
}

function signedIn(organisations = [IRE, CASA]): void {
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    providers: [],
    userId: 'u1',
    needsOrganisation: false,
    hasPassword: true,
    organisation: IRE,
    organisations,
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ETag: '"1"' } });
}

function answering(event: () => Response | Promise<Response>) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;

    return line === 'GET /api/events/ev_1' ? event() : json({ events: [], total: 0 });
  });
}

function WorkingIn() {
  return <output data-testid="working-in">{useSession().organisation?.id}</output>;
}

function workingIn(): string | null {
  return screen.getByTestId('working-in').textContent;
}

function openLink(at = '/app/events/ev_1'): void {
  const router = createMemoryRouter(routes, { initialEntries: [at] });

  render(
    <>
      <WorkingIn />
      <RouterProvider router={router} />
    </>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("an event's link from another of the account's organisations (sc-80863)", () => {
  it('moves the account into it and says so under the crumb', async () => {
    signedIn();
    answering(() => json({ event: event('org_2') }));
    openLink();

    expect(await screen.findByText('Now working in Casa Lumen Eventos.')).toBeTruthy();
    expect(workingIn()).toBe('org_2');
    expect(screen.queryByText('This event is not available')).toBeNull();
  });

  it('opens an event of the organisation worked in as before, with no notice', async () => {
    signedIn();
    answering(() => json({ event: event('org_1') }));
    openLink();

    expect((await screen.findAllByText('Adaeze and Tunde')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Now working in/)).toBeNull();
    expect(workingIn()).toBe('org_1');
  });

  it('is not available, and moves nothing, for an organisation the account is not in', async () => {
    signedIn([IRE]);
    answering(() => json({ event: event('org_2') }));
    openLink();

    expect(await screen.findByText('This event is not available')).toBeTruthy();
    expect(workingIn()).toBe('org_1');
  });

  it('is not available, and moves nothing, when the API has nothing for the account', async () => {
    signedIn();
    answering(() => json({ status: 404 }, 404));
    openLink();

    expect(await screen.findByText('This event is not available')).toBeTruthy();
    expect(workingIn()).toBe('org_1');
  });

  it('stays put while the event fails to load, and moves once Try again loads it', async () => {
    signedIn();
    let reads = 0;
    answering(() => {
      reads += 1;

      return reads === 1 ? json({}, 500) : json({ event: event('org_2') });
    });
    openLink();

    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(workingIn()).toBe('org_1');
    fireEvent.click(retry);

    await waitFor(() => expect(workingIn()).toBe('org_2'));
    expect(await screen.findByText('Now working in Casa Lumen Eventos.')).toBeTruthy();
  });

  it('stays where the switcher puts it after the move, and reads not available there', async () => {
    signedIn();
    answering(() => json({ event: event('org_2') }));
    openLink();
    expect(await screen.findByText('Now working in Casa Lumen Eventos.')).toBeTruthy();

    act(() => switchOrganisation('org_1'));

    expect(await screen.findByText('This event is not available')).toBeTruthy();
    expect(workingIn()).toBe('org_1');
  });

  it("stands under the organisation's sidebar until the event has loaded", async () => {
    signedIn();
    let settle: (answer: Response) => void = () => {};
    answering(() => new Promise<Response>((resolve) => (settle = resolve)));
    openLink();

    expect(await screen.findByRole('link', { name: 'Settings' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Guests/u })).toBeNull();

    await act(async () => settle(json({ event: event('org_1') })));

    expect(await screen.findByRole('link', { name: /Guests/u })).toBeTruthy();
  });
});

describe("a link to an area of an event in another of the account's organisations (sc-133431)", () => {
  it.each([
    ['guests', 'Guests'],
    ['people', 'People'],
    ['budget', 'Budget'],
    ['staff/roster', 'Staff'],
  ])(
    'moves the account into it from /%s and opens %s, saying so under its crumb',
    async (area, name) => {
      signedIn();
      answering(() => json({ event: event('org_2') }));
      openLink(`/app/events/ev_1/${area}`);

      const notice = await screen.findByText('Now working in Casa Lumen Eventos.');
      expect(notice.closest('[role="status"]')).toBeTruthy();
      const here = document.querySelector('.ev-crumb [aria-current="page"]');
      expect(here?.textContent).toBe(name);
      expect(here?.compareDocumentPosition(notice)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(workingIn()).toBe('org_2');
      expect(screen.queryByText('This event is not available')).toBeNull();
    },
  );

  it.each(['messages', 'messages/automatic'])(
    'moves the account into it from /%s and opens Messages, saying so',
    async (area) => {
      signedIn();
      answering(() => json({ event: event('org_2') }));
      openLink(`/app/events/ev_1/${area}`);

      const notice = await screen.findByText('Now working in Casa Lumen Eventos.');
      expect(notice.closest('[role="status"]')).toBeTruthy();
      expect(notice.closest('.ev-msgs > .mg-moved')).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeTruthy();
      expect(workingIn()).toBe('org_2');
      expect(screen.queryByText('This event is not available')).toBeNull();
    },
  );

  it("moves a role that may not open Messages, and shows Messages' own refusal", async () => {
    signedIn();
    answering(() =>
      json({
        event: {
          ...event('org_2'),
          permissions: OWNER_PERMISSIONS.filter((one) => !one.startsWith('messages.')),
        },
      }),
    );
    openLink('/app/events/ev_1/messages');

    expect(await screen.findByText('You do not have access to this')).toBeTruthy();
    expect(
      screen.getByText('Now working in Casa Lumen Eventos.').closest('.ev-msgs > .mg-moved'),
    ).toBeTruthy();
    expect(workingIn()).toBe('org_2');
  });

  it("shows Messages' own refusal as before when nothing moved", async () => {
    signedIn();
    answering(() =>
      json({
        event: {
          ...event('org_1'),
          permissions: OWNER_PERMISSIONS.filter((one) => !one.startsWith('messages.')),
        },
      }),
    );
    openLink('/app/events/ev_1/messages');

    const refused = await screen.findByText('You do not have access to this');
    expect(refused.closest('.ev-msgs')).toBeNull();
    expect(workingIn()).toBe('org_1');
  });

  it('is not available, and moves nothing, for an organisation the account is not in', async () => {
    signedIn([IRE]);
    answering(() => json({ event: event('org_2') }));
    openLink('/app/events/ev_1/messages');

    expect(await screen.findByText('This event is not available')).toBeTruthy();
    expect(workingIn()).toBe('org_1');
  });

  it('opens an area of the organisation worked in as before, with no notice', async () => {
    signedIn();
    answering(() => json({ event: event('org_1') }));
    openLink('/app/events/ev_1/people');

    expect((await screen.findAllByText('Adaeze and Tunde')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Now working in/)).toBeNull();
    expect(workingIn()).toBe('org_1');
  });

  it('stays put while the event fails to load, and moves once Try again loads it', async () => {
    signedIn();
    let reads = 0;
    answering(() => {
      reads += 1;

      return reads === 1 ? json({}, 500) : json({ event: event('org_2') });
    });
    openLink('/app/events/ev_1/budget');

    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(workingIn()).toBe('org_1');
    fireEvent.click(retry);

    await waitFor(() => expect(workingIn()).toBe('org_2'));
    expect(await screen.findByText('Now working in Casa Lumen Eventos.')).toBeTruthy();
  });
  it.each(['messages', 'people'])(
    "stands under the organisation's sidebar at /%s until the event has loaded",
    async (area) => {
      signedIn();
      let settle: (answer: Response) => void = () => {};
      answering(() => new Promise<Response>((resolve) => (settle = resolve)));
      openLink(`/app/events/ev_1/${area}`);

      expect(await screen.findByRole('link', { name: 'Settings' })).toBeTruthy();
      expect(screen.queryByRole('link', { name: /Guests/u })).toBeNull();

      await act(async () => settle(json({ event: event('org_1') })));

      expect(await screen.findByRole('link', { name: /Guests/u })).toBeTruthy();
    },
  );

  it.each([
    ['fails to load', () => json({}, 500)],
    ['is not available', () => json({}, 404)],
  ])(
    "stands under the organisation's sidebar at /messages when the event %s",
    async (_, answer) => {
      signedIn();
      answering(answer);
      openLink('/app/events/ev_1/messages');

      expect(await screen.findByRole('link', { name: 'Settings' })).toBeTruthy();
      expect(screen.queryByRole('link', { name: /Guests/u })).toBeNull();
    },
  );

  it("keeps the event's sidebar, and the link pressed, on a move between its areas", async () => {
    signedIn();
    let reads = 0;
    answering(() => {
      reads += 1;

      return reads === 1 ? json({ event: event('org_1') }) : new Promise<Response>(() => {});
    });
    openLink('/app/events/ev_1');

    const messages = await screen.findByRole('link', { name: /Messages/u });
    messages.focus();
    fireEvent.click(messages);

    await waitFor(() => expect(reads).toBe(2));
    expect(screen.getByRole('link', { name: /Guests/u })).toBeTruthy();
    expect(document.activeElement?.textContent).toMatch(/Messages/u);
  });
});
