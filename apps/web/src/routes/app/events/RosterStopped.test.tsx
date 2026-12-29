import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const STOPPED_AT = '2030-11-05T08:20:00+00:00';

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

const AMAKA = {
  id: 'st_1',
  fullName: 'Amaka Eze',
  mobile: '+2348031234567',
  email: null,
  job: null,
  station: null,
  stations: [],
  stationRemoved: null,
  leads: false,
  floorLead: false,
  shifts: [
    {
      id: 'sh_1',
      startsAt: '2030-11-14T16:30:00+01:00',
      endsAt: '2030-11-14T21:00:00+01:00',
      cantMakeIt: false,
    },
  ],
  link: 'none',
  linkBy: null,
  linkAt: null,
  linkText: null,
  linkVia: null,
  linkTextNotDeliveredAt: null,
  linkTextNotDeliveredReason: null,
  textsStopped: false,
  briefing: 'none',
  briefingCopy: null,
  contactsErased: false,
  notice: null,
  inApp: false,
};

const CHECK = {
  people: 1,
  noMobile: 0,
  stopped: 0,
  messages: 1,
  credits: { used: 62, after: 1438 },
  waitForCredits: 0,
  quiet: null,
};

const REFUSAL =
  'Not sent. Soirely stopped messages from Ìrè Events, so nothing was queued and no credits were used. Copy link still works.';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

async function onRoster(
  answers: Record<string, () => Response>,
  stopped: boolean,
): Promise<string[]> {
  const organisation = membership({ messagesStoppedAt: stopped ? STOPPED_AT : null });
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
      organisation,
      organisations: [organisation],
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
    },
  });
  const sent: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push(line);
    const answer = answers[line];
    if (answer != null) return answer();
    if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
    if (line === 'GET /api/events/ev_1/staff')
      return json({
        staff: [AMAKA],
        jobs: [],
        shifts: [],
        stations: { places: [], sections: [], floorLead: null, courses: [], walk: [] },
        rules: null,
      });

    return json({});
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/staff/roster'] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Staff' });

  return sent;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('The Roster while Soirely has stopped the organisation’s messages (sc-156159)', () => {
  it('shows the notice, and refuses Text the link under its row with no check', async () => {
    const sent = await onRoster({}, true);

    const text = await screen.findByRole('button', { name: 'Text the link: Amaka Eze' });
    expect(screen.getByRole('note').textContent).toContain('Messages are stopped');
    fireEvent.click(text);

    const refusal = await screen.findByText(REFUSAL);
    await waitFor(() => expect(document.activeElement).toBe(refusal.closest('p')));
    expect(refusal.closest('tr')?.previousElementSibling).toBe(text.closest('tr'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent.some((line) => line.includes('/link/text'))).toBe(false);
    expect(
      screen.getByRole('button', { name: 'Copy link: Amaka Eze' }).getAttribute('aria-disabled'),
    ).not.toBe('true');
  });

  it('refuses Send the briefing on its card with no check, Copy link still there', async () => {
    const sent = await onRoster({}, true);

    fireEvent.click(await screen.findByRole('button', { name: 'Send the briefing to 1' }));

    const refusal = await screen.findByText(REFUSAL);
    expect(refusal.closest('section')?.getAttribute('aria-labelledby')).toBe('bf-title');
    await waitFor(() => expect(document.activeElement).toBe(refusal.closest('p')));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent.some((line) => line.includes('/briefing/texts'))).toBe(false);
    expect(document.getElementById('bf-copy')).not.toBeNull();
  });

  it('closes the check when Soirely refuses its Text the link, and shows the notice from then on', async () => {
    await onRoster(
      {
        'POST /api/events/ev_1/staff/st_1/link/text/check': () => json(CHECK),
        'POST /api/events/ev_1/staff/st_1/link/text': () =>
          new Response(
            JSON.stringify({
              type: 'https://soirely.com/errors/messages_stopped',
              title: 'Not sent.',
              status: 409,
              stoppedAt: STOPPED_AT,
            }),
            { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
          ),
      },
      false,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Text the link: Amaka Eze' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Text the link' }));

    expect(await screen.findByText(REFUSAL)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('note').textContent).toContain('Messages are stopped');
  });
});
