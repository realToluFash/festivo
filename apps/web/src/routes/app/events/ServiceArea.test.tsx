import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const hub = vi.hoisted(() => ({ message: (_data: unknown) => {} }));

vi.mock('./useHubTopics.ts', () => ({
  useHubTopics: (_topics: unknown, _subscribe: unknown, onMessage: (data: unknown) => void) => {
    hub.message = onMessage;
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

  it('reads a refused fire out in the server’s words', async () => {
    signedIn();
    await onService({
      'GET /api/events/ev_1/service': () => json({ room: room() }),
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

    expect(await screen.findByText('Service has ended. Nothing more fires.')).toBeDefined();
    expect(screen.queryByText('Service could not be loaded.')).toBeNull();
  });

  it('refuses Choose tables with nothing ticked, sending nothing', async () => {
    signedIn();
    const sent = await onService({
      'GET /api/events/ev_1/service': () => json({ room: room() }),
    });

    await connected();
    fireEvent.click(await screen.findByRole('button', { name: 'Fire starter' }));
    fireEvent.click(screen.getByLabelText(/Choose tables/u));
    fireEvent.click(screen.getByRole('button', { name: 'Fire starter at 0 tables' }));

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
