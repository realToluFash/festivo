import type { RunEvent } from '@soirely/api-client';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const OWNER = membership();
const ADMIN = membership({ role: { id: 'role_2', seededAs: 'administrator', name: null } });

const GUESTS = 'To keep a guest list first, use Export on the event’s Guests page.';
const STAFF = /^Staff data is names, hours for each person/u;
const SERVED = /^Staff data includes staff names, .* records of who did what during service\./u;
const REPORT = /^To keep the staff names shown in the service report, open the event on the web\./u;
const DOOR =
  'We will erase the details that identify who recorded arrivals for guests and their companions or added guests at the door. Arrival records and times will stay.';
const NO_REPORT = /^There is no service report to download\./u;
const TO_OWNER = /^To keep staff records first, export all data before the run/u;
const TO_ADMIN = 'To keep staff records first, ask an owner to export all data before the run.';

function due(
  name: string,
  guests: boolean,
  staffing: boolean,
  report: 'ready' | 'none' | null = null,
  door = false,
): RunEvent {
  return {
    id: name,
    name,
    endedAt: '2025-10-24T13:20:00+00:00',
    ended: 'Friday 24 Oct 2025',
    guests,
    staffing,
    service: report != null,
    serviceReport: report === 'ready',
    door,
  };
}

async function onPage(organisation: typeof OWNER, events: RunEvent[]): Promise<void> {
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    userId: 'u1',
    needsOrganisation: false,
    organisation,
    organisations: [organisation],
    organisationCountry: null,
    timezone: 'Africa/Lagos',
    waitingFor: null,
    hasPassword: true,
    providers: [],
  };
  const page = {
    plan: 'free',
    leftEnterpriseAt: null,
    leftEnterprise: null,
    ownerChanges: organisation === OWNER,
    periodDays: 365,
    nextRun: {
      at: '2026-10-24T13:20:00+00:00',
      written: 'Saturday 24 Oct at 14:20 WAT',
      followingAt: '2026-10-31T13:20:00+00:00',
      following: 'Saturday 31 Oct at 14:20 WAT',
      events,
    },
    firstRun: null,
    held: [],
  };

  __setSessionState({ status: 'signedIn', session });
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    async (input) =>
      new Response(
        JSON.stringify(
          new URL(String(input)).pathname === '/api/orgs/org_1/guest-data-retention' ? page : {},
        ),
        { headers: { 'Content-Type': 'application/json' } },
      ),
  );
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: ['/app/settings/data-and-control/delete-guest-data'],
      })}
    />,
  );
  await screen.findByRole('heading', { name: 'Next run · Saturday 24 Oct at 14:20 WAT' });
}

const exportLink = () => screen.queryByRole('link', { name: 'Export all data' });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Delete guest data after an event on the fixed run (sc-206777)', () => {
  it.each([
    ['an Owner', OWNER],
    ['an Admin', ADMIN],
  ])('keeps a guest-only run to the guest list’s own export, for %s', async (_, organisation) => {
    await onPage(organisation, [due('Guests alone', true, false)]);

    expect(screen.getByText('Guest data')).toBeDefined();
    expect(screen.getByText(GUESTS)).toBeDefined();
    expect(screen.queryByText(STAFF)).toBeNull();
    expect(screen.queryByText(TO_OWNER)).toBeNull();
    expect(screen.queryByText(TO_ADMIN)).toBeNull();
    expect(exportLink()).toBeNull();
  });

  it('sends an Owner of a staffing-only run to Export all data', async () => {
    await onPage(OWNER, [due('Staff alone', false, true)]);

    expect(screen.getByText('Staff data')).toBeDefined();
    expect(screen.getByText(STAFF)).toBeDefined();
    expect(screen.getByText(TO_OWNER)).toBeDefined();
    expect(exportLink()?.getAttribute('href')).toBe('/app/settings/data-and-control/export');
    expect(screen.queryByText(TO_ADMIN)).toBeNull();
    expect(screen.queryByText(GUESTS)).toBeNull();
  });

  it('sends an Admin of a staffing-only run to an owner, with no link they are refused', async () => {
    await onPage(ADMIN, [due('Staff alone', false, true)]);

    expect(screen.getByText(STAFF)).toBeDefined();
    expect(screen.getByText(TO_ADMIN)).toBeDefined();
    expect(exportLink()).toBeNull();
    expect(screen.queryByText(TO_OWNER)).toBeNull();
    expect(screen.queryByText(GUESTS)).toBeNull();
  });

  it.each([
    ['an Owner', OWNER],
    ['an Admin', ADMIN],
  ])(
    'sends %s to the service report of a service-only event, never to Export all data (sc-207713)',
    async (_, organisation) => {
      await onPage(organisation, [due('Terrace lunch', false, false, 'ready')]);

      expect(screen.getByText('Staff data')).toBeDefined();
      expect(screen.getByText(REPORT)).toBeDefined();
      expect(
        screen.getByRole('link', { name: 'How service went, Terrace lunch' }).getAttribute('href'),
      ).toBe('/app/events/Terrace%20lunch/how-service-went');
      expect(screen.getByText(SERVED)).toBeDefined();
      for (const absent of [STAFF, NO_REPORT, GUESTS, TO_OWNER, TO_ADMIN])
        expect(screen.queryByText(absent)).toBeNull();
      expect(exportLink()).toBeNull();
    },
  );

  it('says there is no report to download, with no way to one, where service never started', async () => {
    await onPage(OWNER, [due('Lagoon supper', false, false, 'none')]);

    expect(screen.getByText(NO_REPORT)).toBeDefined();
    expect(screen.getByText(SERVED)).toBeDefined();
    expect(screen.queryByText(REPORT)).toBeNull();
    expect(screen.queryByRole('link', { name: /How service went/u })).toBeNull();
    expect(exportLink()).toBeNull();
  });

  it('gives each event of a mixed run its own guidance, and Export all data once', async () => {
    await onPage(OWNER, [
      due('Guests alone', true, false),
      due('Everything', true, true, 'ready'),
      due('Hours alone', false, true),
    ]);

    expect(screen.getAllByText(REPORT)).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: /^How service went, / })).toHaveLength(1);
    expect(screen.getByText(GUESTS)).toBeDefined();
    expect(screen.getByText(SERVED)).toBeDefined();
    expect(screen.queryByText(STAFF)).toBeNull();
    expect(screen.getByText(TO_OWNER)).toBeDefined();
    expect(exportLink()).not.toBeNull();
  });

  const saidOf = (event: string) => screen.getByText(event).closest('li')?.textContent ?? '';

  it.each([
    ['an Owner', OWNER],
    ['an Admin', ADMIN],
  ])(
    'tells %s a run of door check-in alone erases that and no other staff data (sc-210692)',
    async (_, organisation) => {
      await onPage(organisation, [due('Open day', false, false, null, true)]);

      expect(saidOf('Open day')).toContain('Staff data');
      expect(screen.getAllByText(DOOR)).toHaveLength(1);
      for (const absent of [STAFF, SERVED, REPORT, NO_REPORT, GUESTS, TO_OWNER, TO_ADMIN])
        expect(screen.queryByText(absent)).toBeNull();
      expect(exportLink()).toBeNull();
    },
  );

  it.each([
    ['an Owner', OWNER],
    ['an Admin', ADMIN],
  ])(
    'tells %s of door check-in on the events it is due for, before their service report',
    async (_, organisation) => {
      await onPage(organisation, [
        due('Service alone', false, false, 'none'),
        due('Both', false, false, 'ready', true),
      ]);

      expect(saidOf('Service alone')).not.toContain(DOOR);
      expect(saidOf('Both').indexOf(DOOR)).toBeGreaterThan(0);
      expect(saidOf('Both').indexOf('Download CSV')).toBeGreaterThan(saidOf('Both').indexOf(DOOR));
      expect(screen.getByText(SERVED)).toBeDefined();
      for (const absent of [GUESTS, TO_OWNER, TO_ADMIN])
        expect(screen.queryByText(absent)).toBeNull();
      expect(exportLink()).toBeNull();
    },
  );

  it('keeps each role’s archive guidance for the other staff data of a mixed run', async () => {
    await onPage(ADMIN, [
      due('Hours', false, true),
      due('Open day', false, false, null, true),
      due('Wedding', true, false, null, true),
    ]);

    expect(screen.getAllByText(DOOR)).toHaveLength(2);
    expect(saidOf('Wedding')).toContain('Guest and staff data');
    for (const said of [STAFF, GUESTS, TO_ADMIN]) expect(screen.getByText(said)).toBeDefined();
    expect(exportLink()).toBeNull();
  });

  it.each([
    ['an Owner', OWNER],
    ['an Admin', ADMIN],
  ])(
    'says an empty run erases nothing, with nothing to export, for %s',
    async (_, organisation) => {
      await onPage(organisation, []);

      expect(screen.getByText('No event is in this run.')).toBeDefined();
      expect(screen.queryByText(GUESTS)).toBeNull();
      expect(screen.queryByText(STAFF)).toBeNull();
      expect(exportLink()).toBeNull();
    },
  );
});
