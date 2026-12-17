import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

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
  startsAt: '2030-11-14T16:00:00+01:00',
  endsAt: '2030-11-15T02:00:00+01:00',
  timeZone: 'Africa/Lagos',
  dayCount: 2,
  currency: 'NGN',
  cover: null,
  venue: {
    name: 'The Landmark',
    address: {
      formatted: 'Water Corporation Drive, Lagos',
      line1: null,
      line2: null,
      city: 'Lagos',
      region: null,
      postalCode: null,
      countryCode: null,
      latitude: null,
      longitude: null,
      placeId: null,
    },
  },
  arrivalNote: null,
  hosts: [],
  madeLiveAt: '2026-10-26T15:00:00+00:00',
  pausedAt: null,
  phase: 'live',
  concludedAt: null,
  createdAt: '2026-10-21T09:00:00+00:00',
  permissions: OWNER_PERMISSIONS,
};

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

type Answer = (body: unknown) => Response | Promise<Response>;

const hub = vi.hoisted(() => {
  const heard = new Map<string, (data: unknown) => void>();

  return {
    heard,
    message: (data: unknown) => heard.forEach((onMessage) => onMessage(data)),
  };
});

vi.mock('./useHubTopics.ts', () => ({
  useHubTopics: (_topics: unknown, _subscribe: unknown, onMessage: (data: unknown) => void) => {
    hub.heard.set(onMessage.toString(), onMessage);
  },
}));

async function connected(): Promise<void> {
  await screen.findByText(/^Service · /u);
  act(() => hub.message({ type: 'heartbeat' }));
}

const SERVICE = ['service.work', 'service.manage'];

const STARTER = { id: 'c-starter', name: 'Starter', number: 1, suggestAt: 80 };

function room(fields: Record<string, unknown> = {}) {
  return {
    phase: 'on',
    startedAt: '2030-11-14T19:00:00.000+00:00',
    endedAt: null,
    course: { ...STARTER, since: '2030-11-14T19:00:00.000+00:00' },
    courses: [
      { ...STARTER, firedAt: '2030-11-14T19:00:00.000+00:00' },
      { id: 'c-main', name: 'Main', number: 2, suggestAt: 80, firedAt: null },
    ],
    tables: [
      {
        key: 'table:t1',
        kind: 'table',
        name: 'Table 1',
        seats: [],
        section: { id: 's-a', name: 'Garden' },
        seated: 4,
        fired: { 'c-starter': '2030-11-14T19:00:00.000+00:00' },
      },
      {
        key: 'table:t2',
        kind: 'table',
        name: 'Table 2',
        seats: [],
        section: null,
        seated: 2,
        fired: {},
      },
    ],
    sections: [{ id: 's-a', name: 'Garden' }],
    suggestion: null,
    prompt: null,
    ...fields,
  };
}

async function onService(
  answers: Record<string, Answer>,
  { permissions = [...OWNER_PERMISSIONS, ...SERVICE], phase = 'happening_now' } = {},
): Promise<{ line: string; body: unknown }[]> {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions, phase } });
    if (line === 'GET /api/events/ev_1/service/floor')
      return json({ event: EVENT.name, courses: [], yours: [], floorLead: null, manage: true });

    return json({});
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/service'] })}
    />,
  );

  return sent;
}

afterEach(() => {
  vi.restoreAllMocks();
  hub.heard.clear();
});

describe('Service on the web (sc-4009)', () => {
  it('fires the room’s course at every table still to have it, and says what it did', async () => {
    signedIn();
    const fired = room({
      tables: room().tables.map((table) => ({
        ...table,
        fired: { ...table.fired, 'c-starter': '2030-11-14T19:00:00.000+00:00' },
      })),
    });
    const sent = await onService({
      'GET /api/events/ev_1/service': () => json({ room: room() }),
      'POST /api/events/ev_1/service/fires': () =>
        json({
          result: { fired: ['table:t2'], already: ['table:t1'], refused: [], movedTo: null },
          room: fired,
        }),
    });

    await connected();
    fireEvent.click(await screen.findByRole('button', { name: 'Fire starter' }));
    expect(screen.getByText('Now · 1 table still to fire')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Fire starter at 1 table' }));

    expect((await screen.findAllByText('Starter fired at 1 table.')).length).toBeGreaterThan(0);
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/service/fires')?.body).toEqual({
      course: 'c-starter',
    });
  });

  it('shows a refused fire under the bar, in the server’s words, and reads the room again', async () => {
    signedIn();
    let reads = 0;
    await onService({
      'GET /api/events/ev_1/service': () => {
        reads += 1;
        return json({
          room: reads === 1 ? room() : room({ phase: 'ended', endedAt: '2030-11-14T20:00:00Z' }),
        });
      },
      'POST /api/events/ev_1/service/fires': () =>
        json(
          {
            type: 'https://soirely.com/errors/service_ended',
            title: 'Conflict',
            status: 409,
            detail: 'Service has ended. Nothing more fires.',
          },
          409,
        ),
    });

    await connected();
    fireEvent.click(await screen.findByRole('button', { name: 'Fire starter' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fire starter at 1 table' }));

    const card = await screen.findByRole('group', { name: 'Nothing was fired.' });
    expect(card.textContent).toContain('Service has ended. Nothing more fires.');
    await waitFor(() => expect(document.activeElement).toBe(card));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Service could not be loaded.')).toBeNull();
    expect(await screen.findByText('Service has ended')).toBeDefined();
  });

  it('shows a refused Start service under the bar, and starts nothing', async () => {
    signedIn();
    await onService({
      'GET /api/events/ev_1/service': () =>
        json({ room: room({ phase: 'notStarted', course: null, startedAt: null }) }),
      'POST /api/events/ev_1/service/start': () =>
        json(
          {
            type: 'https://soirely.com/errors/event_not_happening',
            title: 'Conflict',
            status: 409,
            detail: 'Service can start only while the event is happening now or paused.',
          },
          409,
        ),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Start service' }));

    const card = await screen.findByRole('group', { name: 'Service was not started.' });
    expect(card.textContent).toContain(
      'Service can start only while the event is happening now or paused.',
    );
    await waitFor(() => expect(document.activeElement).toBe(card));
    expect(screen.getByText('Service hasn’t started')).toBeDefined();
  });

  it('shows a refused threshold inside the thresholds', async () => {
    signedIn();
    await onService({
      'GET /api/events/ev_1/service': () => json({ room: room() }),
      'PUT /api/events/ev_1/service/courses/c-main/suggest-at': () =>
        json(
          {
            type: 'https://soirely.com/errors/course_fired',
            title: 'Conflict',
            status: 409,
            detail: 'This course has been fired, so it can no longer be changed.',
          },
          409,
        ),
    });

    await connected();
    fireEvent.click(await screen.findByRole('button', { name: /When to suggest/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Raise the threshold for main' }));

    const card = await screen.findByRole('group', {
      name: 'The threshold for main was not changed.',
    });
    expect(card.closest('.sf-thresholds')).not.toBeNull();
  });

  it('refuses Choose tables with nothing ticked, sending nothing', async () => {
    signedIn();
    const sent = await onService({
      'GET /api/events/ev_1/service': () => json({ room: room() }),
    });

    await connected();
    fireEvent.click(await screen.findByRole('button', { name: 'Fire starter' }));
    fireEvent.click(screen.getByLabelText(/Choose tables/u));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Fire starter' }),
    );

    expect(
      screen.getAllByText('Choose at least one table. Nothing was fired.').length,
    ).toBeGreaterThan(0);
    expect(sent.some((one) => one.line.startsWith('POST'))).toBe(false);
  });

  it('asks before moving the room on, and moves it on the answer', async () => {
    signedIn();
    const sent = await onService({
      'GET /api/events/ev_1/service': () => json({ room: room() }),
      'POST /api/events/ev_1/service/next-course': () =>
        json({
          room: room({
            course: {
              id: 'c-main',
              name: 'Main',
              number: 2,
              since: '2030-11-14T19:40:00.000+00:00',
            },
          }),
        }),
    });

    await connected();
    fireEvent.click(await screen.findByRole('button', { name: 'Next course' }));
    expect(screen.getByRole('dialog', { name: 'Move the room to main?' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Move to main' }));

    expect(await screen.findByRole('button', { name: 'End service…' })).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/service/next-course')).toBe(true);
  });

  it('shows a refused Next course under the bar, with the dialog closed', async () => {
    signedIn();
    await onService({
      'GET /api/events/ev_1/service': () => json({ room: room() }),
      'POST /api/events/ev_1/service/next-course': () =>
        json(
          {
            type: 'https://soirely.com/errors/service_ended',
            title: 'Conflict',
            status: 409,
            detail: 'Service has ended. Nothing more fires.',
          },
          409,
        ),
    });

    await connected();
    fireEvent.click(await screen.findByRole('button', { name: 'Next course' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move to main' }));

    const card = await screen.findByRole('group', {
      name: 'The room was not moved to the next course.',
    });
    expect(card.textContent).toContain('Service has ended. Nothing more fires.');
    await waitFor(() => expect(document.activeElement).toBe(card));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers Start service before service while the event is happening', async () => {
    signedIn();
    const sent = await onService({
      'GET /api/events/ev_1/service': () =>
        json({ room: room({ phase: 'notStarted', course: null, startedAt: null }) }),
      'POST /api/events/ev_1/service/start': () => json({ room: room() }),
    });

    expect(await screen.findByText('Service hasn’t started')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Start service' }));

    await waitFor(() =>
      expect(sent.some((one) => one.line === 'POST /api/events/ev_1/service/start')).toBe(true),
    );
    expect(await screen.findByRole('button', { name: 'Fire starter' })).toBeDefined();
  });

  it('redraws the room the service topic sends', async () => {
    signedIn();
    await onService({ 'GET /api/events/ev_1/service': () => json({ room: room() }) });
    await connected();

    act(() =>
      hub.message({
        type: 'room',
        room: room({
          course: { id: 'c-main', name: 'Main', number: 2, since: '2030-11-14T19:40:00.000+00:00' },
        }),
      }),
    );

    expect(await screen.findByRole('button', { name: 'Fire main' })).toBeDefined();
  });

  it('turns its strip to No connection when the floor’s read fails, heartbeats still arriving', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signedIn();
    let down = false;
    const floor = () =>
      down
        ? json({ title: 'down' }, 503)
        : json({ event: EVENT.name, courses: [], yours: [], floorLead: null, manage: true });
    await onService({
      'GET /api/events/ev_1/service': () =>
        down ? json({ title: 'down' }, 503) : json({ room: room() }),
      'GET /api/events/ev_1/service/floor': floor,
    });
    await connected();
    expect(await screen.findByText(/^Connected · up to date at/u)).toBeDefined();

    down = true;
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    act(() => hub.message({ type: 'heartbeat' }));

    expect(await screen.findByText(/^No connection · as of/u)).toBeDefined();
    expect(screen.queryByText(/^Connected/u)).toBeNull();
    vi.useRealTimers();
  });

  it('keeps Not started yet on an event with no menu, its floor silent with no course', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signedIn();
    await onService({
      'GET /api/events/ev_1/service': () =>
        json({
          room: room({ phase: 'notStarted', course: null, startedAt: null, courses: [] }),
        }),
      'GET /api/events/ev_1/service/floor': () =>
        json({ event: EVENT.name, courses: [], yours: [], floorLead: null, manage: true }),
    });
    expect(await screen.findByText('Not started yet')).toBeDefined();

    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(screen.getByText('Not started yet')).toBeDefined();
    expect(screen.queryByText(/^No connection/u)).toBeNull();
    vi.useRealTimers();
  });

  it('turns its strip to No connection when its own read again fails on the server', async () => {
    signedIn();
    let down = false;
    await onService({
      'GET /api/events/ev_1/service': () =>
        down ? json({ title: 'down' }, 503) : json({ room: room() }),
      'POST /api/events/ev_1/service/fires': () => json({ title: 'down' }, 503),
    });
    await connected();
    down = true;

    fireEvent.click(await screen.findByRole('button', { name: 'Fire starter' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fire starter at 1 table' }));
    act(() => hub.message({ type: 'heartbeat' }));

    expect(await screen.findByText(/^No connection · as of/u)).toBeDefined();
  });

  it('shows the service line only without service.manage', async () => {
    signedIn();
    await onService(
      { 'GET /api/events/ev_1/service': () => json({ room: room() }) },
      { permissions: [...OWNER_PERMISSIONS, 'service.work'] },
    );

    expect(await screen.findByText(/^Service · Starter · course 1 of 2 since/u)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Fire starter' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next course' })).toBeNull();
  });
});
