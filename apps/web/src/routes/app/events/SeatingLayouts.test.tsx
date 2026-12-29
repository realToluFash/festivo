import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setConfig, config } from '../../../config.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { nameDefault } from './seatingLayouts.ts';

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
    name: 'Hotel Lumière',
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

const EMPTY = { tables: 0, rows: 0, singleSeats: 0, seats: 0 };

const PLAN = {
  id: 'plan_1',
  roomName: 'Garden room',
  widthCm: 1800,
  lengthCm: 2400,
  version: 1,
  changedBy: null,
  sections: [],
  tables: [],
  rows: [],
  singleSeats: [],
  features: [],
  withoutSection: EMPTY,
  counts: { sections: 0, tables: 0, rows: 0, singleSeats: 0, seatedGuests: 0 },
};

function room(widthCm: number, lengthCm: number) {
  return {
    roomName: null,
    widthCm,
    lengthCm,
    sections: [],
    tables: [],
    rows: [],
    singleSeats: [],
    features: [],
  };
}

const GARDEN = {
  id: 'lay_garden',
  name: 'Garden room, Hotel Lumière',
  tables: 12,
  seats: 104,
  room: room(1800, 2400),
};
/** A length never breaks between its number and its unit. */
const GARDEN_ALT = 'Room 18\u00a0m by 24\u00a0m, 12 tables, 104 seats';

const LAWN = {
  id: 'lay_lawn',
  name: 'Ceremony lawn, Ashby Manor',
  tables: 0,
  seats: 96,
  room: room(1600, 2000),
};

const LAWN_ALT = 'Room 16\u00a0m by 20\u00a0m, 0 tables, 96 seats';

const NUMBERS = {
  reason: null,
  plan: {
    tables: 12,
    tablesByShape: {},
    rows: 0,
    singleSeats: 0,
    seats: 104,
    taken: 0,
    heldForCompanion: 0,
    unusable: 0,
    free: 104,
  },
  sections: [],
  noSection: {},
  people: { coming: 3, comingAndSeated: 0, withoutSeat: 3 },
};

const ELSEWHERE = membership({ id: 'org_2', name: 'Lagos Lights' });

/** From outside, a member of another organisation who is Can edit on this event (sc-71). */
function signedIn(fromOutside = false): void {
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
    organisation: fromOutside ? ELSEWHERE : IRE,
    organisations: [fromOutside ? ELSEWHERE : IRE],
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
    outsideEvents: fromOutside
      ? [
          {
            id: EVENT.id,
            name: EVENT.name,
            organisationName: 'Ìrè Events',
            role: 'can_edit',
            jobLabel: null,
            startsAt: EVENT.startsAt,
            endsAt: EVENT.endsAt,
            timeZone: EVENT.timeZone,
          },
        ]
      : [],
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function problem(code: string, status: number, more: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, ...more }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

function nameRefused(message: string): Response {
  return problem('validation_failed', 422, {
    violations: [{ propertyPath: 'name', message, code: 'taken' }],
  });
}

type Answer = (body: unknown) => Response | Promise<Response>;

async function onSeating(
  answers: Record<string, Answer>,
  permissions: string[] = OWNER_PERMISSIONS,
): Promise<{ line: string; body: unknown }[]> {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });

    return json({});
  });
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/seating'] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: i18next.t('seating.area') });

  return sent;
}

const NO_PLAN = () => json({ seating: { measurementSystem: 'metric', plan: null } });
const WITH_PLAN = () => json({ seating: { measurementSystem: 'metric', plan: PLAN } });
const LAYOUTS =
  (layouts: unknown[] = [LAWN, GARDEN]): Answer =>
  () =>
    json({ layouts, limit: 50 });

const CONFIG = config();

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  __setConfig(CONFIG);
});

class PushedSource {
  static made: PushedSource[] = [];

  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    PushedSource.made.push(this);
  }

  close(): void {}
}

describe('the name a layout is saved under (sc-4718)', () => {
  it('fills with the room and the venue, either alone, the room alone past 80, or blank', () => {
    expect(nameDefault('Garden room', 'Hotel Lumière')).toBe('Garden room, Hotel Lumière');
    expect(nameDefault(null, 'Hotel Lumière')).toBe('Hotel Lumière');
    expect(nameDefault('Garden room', null)).toBe('Garden room');
    expect(nameDefault('G'.repeat(60), 'H'.repeat(19))).toBe('G'.repeat(60));
    expect(nameDefault('G'.repeat(60), 'H'.repeat(18))).toBe(
      `${'G'.repeat(60)}, ${'H'.repeat(18)}`,
    );
    expect(nameDefault(null, null)).toBe('');
  });
});

describe('Start from a layout (sc-4718)', () => {
  it('lists the layouts by name with their size and counts, and starts the plan from the chosen one', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': NO_PLAN,
      'GET /api/orgs/org_1/seating-layouts': LAYOUTS(),
      'POST /api/events/ev_1/seating-plan/from-layout': () => WITH_PLAN(),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Start from a layout' }));
    const choices = await screen.findAllByRole('radio');

    expect(choices.map((one) => one.getAttribute('value'))).toEqual(['lay_lawn', 'lay_garden']);
    expect(screen.getByRole('radio', { name: 'Ceremony lawn, Ashby Manor' })).toBeDefined();
    expect(screen.getByText('0 tables · 96 seats')).toBeDefined();
    expect(screen.getByRole('img', { name: GARDEN_ALT })).toBeDefined();
    expect(screen.getByText('Choose a layout to see its room.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Use this layout' }));
    expect(screen.getByText('Choose a layout.')).toBeDefined();
    expect(sent.some((one) => one.line.endsWith('/from-layout'))).toBe(false);

    fireEvent.click(screen.getByRole('radio', { name: 'Garden room, Hotel Lumière' }));
    expect(screen.queryByText('Choose a layout.')).toBeNull();
    expect(screen.getAllByRole('img', { name: GARDEN_ALT })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Use this layout' }));

    expect(
      await screen.findByText(
        'The plan is ready, copied from Garden room, Hotel Lumière. Nobody is seated yet.',
      ),
    ).toBeDefined();
    expect(sent.find((one) => one.line.endsWith('/from-layout'))?.body).toEqual({
      layoutId: 'lay_garden',
    });
  });

  it('says none is saved yet, with only Close', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': NO_PLAN,
      'GET /api/orgs/org_1/seating-layouts': LAYOUTS([]),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Start from a layout' }));
    expect(await screen.findByText('No layout is saved yet.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Use this layout' })).toBeNull();
    fireEvent.click(screen.getByText('Close', { selector: 'button' }));
    expect(await screen.findByText('No seating plan yet')).toBeDefined();
  });

  it('says the 409 with the choices off, keeps the chosen layout drawn though the colleague’s plan is pushed, and Show the plan shows it', async () => {
    __setConfig({ ...CONFIG, mercureUrl: 'http://hub.test/.well-known/mercure' });
    PushedSource.made = [];
    vi.stubGlobal('EventSource', PushedSource);
    signedIn();
    let started = false;
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => (started ? WITH_PLAN() : NO_PLAN()),
      'GET /api/events/ev_1/seating-numbers': () => json(NUMBERS),
      'GET /api/orgs/org_1/seating-layouts': LAYOUTS(),
      'POST /api/events/ev_1/seating-plan/subscriptions': () =>
        json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
      'POST /api/events/ev_1/seating-plan/from-layout': () => {
        started = true;
        return problem('seating_plan_exists', 409);
      },
    });
    await waitFor(() => expect(PushedSource.made).not.toHaveLength(0));

    fireEvent.click(await screen.findByRole('button', { name: 'Start from a layout' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Ceremony lawn, Ashby Manor' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this layout' }));

    expect(
      await screen.findByText(
        'This event has a plan now, so a layout can only start an empty one. To start again, delete the plan in Room settings.',
      ),
    ).toBeDefined();
    expect(screen.getAllByRole('radio').every((one) => (one as HTMLInputElement).disabled)).toBe(
      true,
    );
    for (const source of PushedSource.made)
      act(() =>
        source.onmessage?.({
          data: JSON.stringify({ measurementSystem: 'metric', plan: PLAN }),
        }),
      );
    expect(screen.getAllByRole('img', { name: LAWN_ALT })).toHaveLength(2);
    expect(screen.getAllByRole('img', { name: GARDEN_ALT })).toHaveLength(1);
    expect(screen.queryByText(/seats free/)).toBeNull();
    expect(screen.queryByText('Add your first table, row or seat from the bar below.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show the plan' }));
    expect(await screen.findAllByText('Garden room · 18 m × 24 m')).not.toHaveLength(0);
    expect(screen.getByText(/104 seats free/)).toBeDefined();
  });

  it('opens on Arrange once a layout starts the plan, even when the page came to seat a guest (sc-163038)', async () => {
    signedIn();
    window.history.replaceState(null, '', '?guest=g_ada');
    try {
      await onSeating({
        'GET /api/events/ev_1/seating-plan': NO_PLAN,
        'GET /api/orgs/org_1/seating-layouts': LAYOUTS(),
        'POST /api/events/ev_1/seating-plan/from-layout': () => WITH_PLAN(),
      });
    } finally {
      window.history.replaceState(null, '', window.location.pathname);
    }

    fireEvent.click(await screen.findByRole('button', { name: 'Start from a layout' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Garden room, Hotel Lumière' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this layout' }));

    expect(
      (await screen.findByRole('tab', { name: 'Arrange' })).getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('offers neither start without seating.manage', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': NO_PLAN }, [
      'events.read',
      'seating.read',
    ]);

    expect(await screen.findByText('No seating plan yet')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Start the plan' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start from a layout' })).toBeNull();
  });

  it('offers only Start the plan from outside the organisation, even to its editor', async () => {
    signedIn(true);
    const sent = await onSeating({ 'GET /api/events/ev_1/seating-plan': NO_PLAN });

    expect(await screen.findByRole('button', { name: 'Start the plan' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Start from a layout' })).toBeNull();
    expect(sent.some((one) => one.line.includes('seating-layouts'))).toBe(false);
  });
});

describe('Layouts beside Room settings (sc-4718)', () => {
  it('saves the room under the name it fills, and refuses a blank name before sending', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': WITH_PLAN,
      'GET /api/orgs/org_1/seating-layouts': LAYOUTS([LAWN]),
      'POST /api/events/ev_1/seating-layouts': () => json({ layout: GARDEN }, 201),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Layouts' }));
    expect(
      await screen.findByText(
        '1 of 50 · shared with everyone in your organisation who manages seating',
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Save as a layout' }));
    const name = screen.getByLabelText('Name');

    expect((name as HTMLInputElement).value).toBe('Garden room, Hotel Lumière');
    expect(screen.getByText('26 of 80 characters')).toBeDefined();

    fireEvent.change(name, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter a name for the layout.')).toBeDefined();
    fireEvent.change(name, { target: { value: 'x'.repeat(81) } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Use 80 characters or fewer.')).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/seating-layouts')).toBe(false);

    fireEvent.change(name, { target: { value: ' Garden room, Hotel Lumière ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Saved as a layout. Use it from any event’s Seating page.'),
    ).toBeDefined();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/seating-layouts')?.body).toEqual({
      name: 'Garden room, Hotel Lumière',
    });
    expect(
      screen.getByText('2 of 50 · shared with everyone in your organisation who manages seating'),
    ).toBeDefined();
  });

  it('says a taken name beside the field and the 51st layout above the buttons', async () => {
    signedIn();
    let tries = 0;
    await onSeating({
      'GET /api/events/ev_1/seating-plan': WITH_PLAN,
      'GET /api/orgs/org_1/seating-layouts': LAYOUTS([GARDEN]),
      'POST /api/events/ev_1/seating-layouts': () => {
        tries += 1;
        return tries === 1
          ? nameRefused('Your organisation already has a layout called Garden room, Hotel Lumière.')
          : problem('seating_layout_limit', 409);
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Layouts' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save as a layout' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(
        'Your organisation already has a layout called Garden room, Hotel Lumière.',
      ),
    ).toBeDefined();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Terrace' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Your organisation has 50 layouts. Delete one to save another.'),
    ).toBeDefined();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Terrace');
  });

  it('renames a layout in its row and deletes it after asking', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': WITH_PLAN,
      'GET /api/orgs/org_1/seating-layouts': LAYOUTS([GARDEN]),
      'PATCH /api/orgs/org_1/seating-layouts/lay_garden': () =>
        json({ layout: { ...GARDEN, name: 'Garden room' } }),
      'DELETE /api/orgs/org_1/seating-layouts/lay_garden': () =>
        new Response(null, { status: 204 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Layouts' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Rename Garden room, Hotel Lumière' }),
    );
    fireEvent.change(screen.getByLabelText('Rename Garden room, Hotel Lumière'), {
      target: { value: 'Garden room' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('button', { name: 'Delete Garden room' })).toBeDefined();
    expect(sent.find((one) => one.line.startsWith('PATCH'))?.body).toEqual({ name: 'Garden room' });

    fireEvent.click(screen.getByRole('button', { name: 'Delete Garden room' }));
    const ask = await screen.findByRole('alertdialog');

    expect(within(ask).getByText('Plans made from it are unaffected.')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete layout' }));
    expect(
      await screen.findByText('Garden room deleted. Plans made from it are unaffected.'),
    ).toBeDefined();
    await waitFor(() => expect(screen.getByText('No layouts saved yet.')).toBeDefined());
  });

  it('is not shown without seating.manage', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': WITH_PLAN }, [
      'events.read',
      'seating.read',
    ]);

    expect(await screen.findAllByText('Garden room · 18 m × 24 m')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Layouts' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Room settings' })).toBeNull();
  });

  it('is not shown from outside the organisation, beside Room settings as it was', async () => {
    signedIn(true);
    await onSeating({ 'GET /api/events/ev_1/seating-plan': WITH_PLAN });

    expect(await screen.findByRole('button', { name: 'Room settings' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Layouts' })).toBeNull();
  });
});
