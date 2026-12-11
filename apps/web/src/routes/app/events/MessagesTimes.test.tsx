import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Inês and Rui',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-15T18:00:00+00:00',
  endsAt: '2030-11-16T02:00:00+00:00',
  timeZone: 'Europe/Lisbon',
  dayCount: 1,
  currency: 'EUR',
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

const LATE = '2026-11-05T23:30:00+00:00';

const delivery = (guestId: string, name: string) => ({
  guestId,
  name,
  channel: 'email',
  state: 'delivered',
  reason: null,
  code: null,
  at: LATE,
  address: `${guestId}@example.test`,
});

const SENT = {
  id: 'm_1',
  subject: null,
  firstLine: 'Dinner starts at seven',
  message: 'Dinner starts at seven',
  audience: 'all',
  conditions: null,
  guestIds: [],
  channels: ['email'],
  sentBy: 'Folake Adeyemi',
  sentAt: LATE,
  state: 'sent',
  goes: 'now',
  goesAt: null,
  wentAt: null,
  reached: 1,
  people: 1,
  sending: false,
  follows: null as string | null,
  deliveries: [delivery('g_ines', 'Inês Costa')],
};

const FOLLOW = {
  ...SENT,
  id: 'm_2',
  firstLine: 'Parking is behind the hall',
  message: 'Parking is behind the hall',
  sentAt: '2026-11-05T23:40:00+00:00',
  follows: 'm_1',
};

const AUTOMATIC = {
  id: '2026-11-05',
  name: 'reminders',
  channels: ['email'],
  sentAt: LATE,
  reached: 1,
  sending: false,
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function onMessages(): void {
  __setSessionState({
    status: 'signedIn',
    session: {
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
    },
  });
  const row = ({ message: _body, deliveries, ...summary }: typeof SENT) => ({
    ...summary,
    deliveries: deliveries.length,
  });
  const answers: Record<string, () => Response> = {
    'GET /api/events/ev_1': () => json({ event: EVENT }),
    'GET /api/events/ev_1/messages': () =>
      json({
        messages: [FOLLOW, SENT].map(row),
        automatic: [{ ...AUTOMATIC, deliveries: 1 }],
      }),
    'GET /api/events/ev_1/messages/m_1': () => json({ message: SENT }),
    'GET /api/events/ev_1/messages/m_2': () => json({ message: FOLLOW }),
    'GET /api/events/ev_1/messages/automatic/reminders/2026-11-05': () =>
      json({ send: { ...AUTOMATIC, deliveries: [delivery('g_rui', 'Rui Alves')] } }),
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;

    return answers[line]?.() ?? json({});
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/messages'] })}
    />,
  );
}

describe('every time in Messages is in the event’s zone, read from a browser in Tokyo (sc-125897)', () => {
  const was = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = 'Asia/Tokyo';
  });

  afterAll(() => {
    if (was == null) delete process.env.TZ;
    else process.env.TZ = was;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('dates the row, the bubble, the follow-up and Who it reached by Lisbon’s clock, under Lisbon’s day line', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-07T10:00:00Z'));
    onMessages();

    const conversation = await screen.findByRole('button', { name: /Dinner starts at seven/ });
    expect(conversation.textContent).toContain('Nov 5, 23:40');

    fireEvent.click(conversation);
    expect(await screen.findByText('Parking is behind the hall')).toBeTruthy();
    const stream = screen.getByRole('log');
    expect([...stream.querySelectorAll('li.mg-day')].map((line) => line.textContent)).toEqual([
      'Thu, Nov 5',
    ]);
    expect(stream.textContent).toContain('Folake Adeyemi · Nov 5, 23:30');
    expect(stream.textContent).toContain('Folake Adeyemi · Nov 5, 23:40');
    expect(stream.textContent).not.toContain('Nov 6');

    fireEvent.click(within(stream).getAllByRole('button', { name: /Who it reached/ })[0]!);
    expect((await screen.findByText('Inês Costa')).closest('li')?.textContent).toContain(
      'Nov 5, 23:30',
    );
  });

  it('dates each guest’s line under an opened automatic send by Lisbon’s clock', async () => {
    onMessages();

    fireEvent.click(
      await screen.findByRole('button', { name: /^Automatic · Reminders to answer/ }),
    );

    expect((await screen.findByText('Rui Alves')).closest('li')?.textContent).toContain(
      'Email · Delivered · 23:30',
    );
  });
});
