import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { type SeatingPlan, TABLE_DEFAULTS, asSeating, realtimeTopic } from '@soirely/api-client';
import { floorCardOf } from '@soirely/domain';

import { __setConfig, config } from '../../../config.ts';
import fr from '../../../i18n/locales/fr.json';
import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';
import { routes } from '../../index.tsx';
import { deletePlanWords, sectionDeleteWords } from './SeatingArea.tsx';
import { KeysStrip, Overlaps } from './SeatingArrange.tsx';
import { pressedHandle } from './seatingItems.ts';
import { keepStep, keptSteps } from './floorKept.ts';
import { shareFloor, sharedNow } from './assistantShared.ts';

/** The status line's Undo, not the history's Undo button beside the save line (sc-5029). */
function lineUndoOrNull(): HTMLElement | null {
  return (
    screen
      .queryAllByRole('button', { name: 'Undo' })
      .find((button) => button.closest('.st-bar') != null) ?? null
  );
}

function lineUndo(): HTMLElement {
  const undo = lineUndoOrNull();

  if (undo == null) throw new Error('No Undo on the status line');
  return undo;
}

function findLineUndo(): Promise<HTMLElement> {
  return waitFor(lineUndo);
}

afterEach(() => localStorage.removeItem('soirely:floorKept:ev_1:u_folake'));

const PROPOSED_FLOOR = floorCardOf(
  { interactionId: 'int_1', callId: 'call_1', file: 'main-hall-plan.jpg' },
  {
    parts: [
      {
        key: 'p1',
        item: 'table',
        kind: 'round',
        name: 'Table 1',
        planLabel: '',
        seats: 10,
        xCm: 300,
        yCm: 300,
        widthCm: 180,
        lengthCm: 180,
        rotation: 0,
      },
    ],
    leftOut: [],
    charged: { credits: 13, creditsLeft: 200, includedDraft: false },
  },
);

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

const NONE = { sections: 0, tables: 0, rows: 0, singleSeats: 0, seatedGuests: 0 };
const EMPTY = { tables: 0, rows: 0, singleSeats: 0, seats: 0 };

function plan(sections: { id: string; name: string; colour: string; version?: number }[] = []) {
  return {
    id: 'plan_1',
    roomName: 'Main hall',
    widthCm: 2400,
    lengthCm: 1800,
    version: 1,
    changedBy: null,
    sections: sections.map((one) => ({ version: 1, ...EMPTY, ...one })),
    tables: [],
    rows: [],
    singleSeats: [],
    withoutSection: EMPTY,
    counts: { ...NONE, sections: sections.length },
  };
}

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

function problem(code: string, status: number, more: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, ...more }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

type Answer = (body: unknown, headers: Headers) => Response | Promise<Response>;

async function onSeating(
  answers: Record<string, Answer>,
  permissions: string[] = OWNER_PERMISSIONS,
): Promise<{ line: string; body: unknown; ifMatch: string | null }[]> {
  return (await onSeatingMounted(answers, permissions)).sent;
}

async function onSeatingMounted(
  answers: Record<string, Answer>,
  permissions: string[] = OWNER_PERMISSIONS,
): Promise<{
  sent: { line: string; body: unknown; ifMatch: string | null }[];
  unmount: () => void;
}> {
  const sent: { line: string; body: unknown; ifMatch: string | null }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    const headers = new Headers(init?.headers);
    sent.push({ line, body, ifMatch: headers.get('If-Match') });

    const answer = answers[line];
    if (answer != null) return answer(body, headers);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });

    return json({});
  });
  const { unmount } = render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/seating'] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: i18next.t('seating.area') });

  return { sent, unmount };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Seating at a desk (sc-3998)', () => {
  it('starts a plan in metres, refusing a blank or too small side beside its field', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: null } }),
      'POST /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: plan() } }, 201),
    });

    expect(await screen.findByText('No seating plan yet')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Start the plan' }));
    expect(
      screen.getByText(
        'At The Landmark, Lagos. Sizes are in metres, the units used where Ìrè Events is based.',
      ),
    ).toBeDefined();

    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '1,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start the plan' }));
    expect(screen.getByText('Enter the room’s width.')).toBeDefined();
    expect(screen.getByText('The room must be between 2 m and 500 m.')).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/seating-plan')).toBe(false);

    fireEvent.change(screen.getByLabelText(/^Room name/), {
      target: { value: 'Main hall' },
    });
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '24' } });
    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '18,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start the plan' }));

    expect(await screen.findAllByText('Main hall · 24 m × 18 m')).toHaveLength(2);
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/seating-plan')?.body).toEqual({
      roomName: 'Main hall',
      widthCm: 2400,
      lengthCm: 1850,
    });
    expect(
      screen
        .getByText('Add your first table, row or seat from the bar below.')
        .closest('.st-bar')
        ?.classList.contains('is-floor'),
    ).toBe(true);
  });

  it('shows no plan as the house card in the event’s confetti, with no Arrange | Seat (sc-163038)', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: null } }),
    });

    const card = (await screen.findByText('No seating plan yet')).closest('.desk-card');
    expect(card?.classList.contains('st-plan-card')).toBe(true);
    expect(card?.classList.contains('is-column')).toBe(false);
    expect(card?.querySelector('.st-card-mesh.today-cover')).not.toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Start the plan' }));
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('opens on Arrange once the plan starts, even when the page came to seat a guest (sc-163038)', async () => {
    signedIn();
    window.history.replaceState(null, '', '?guest=g_ada');
    try {
      await onSeating({
        'GET /api/events/ev_1/seating-plan': () =>
          json({ seating: { measurementSystem: 'metric', plan: null } }),
        'POST /api/events/ev_1/seating-plan': () =>
          json({ seating: { measurementSystem: 'metric', plan: plan() } }, 201),
      });
    } finally {
      window.history.replaceState(null, '', window.location.pathname);
    }

    fireEvent.click(await screen.findByRole('button', { name: 'Start the plan' }));
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '24' } });
    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '18' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start the plan' }));

    expect(
      (await screen.findByRole('tab', { name: 'Arrange' })).getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('shows no plan without seating.manage as the same card with neither start (sc-163038)', async () => {
    signedIn();
    await onSeating(
      {
        'GET /api/events/ev_1/seating-plan': () =>
          json({ seating: { measurementSystem: 'metric', plan: null } }),
      },
      ['events.read', 'seating.read'],
    );

    const card = (await screen.findByText('No seating plan yet')).closest('.desk-card');
    expect(card?.classList.contains('st-plan-card')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Start the plan' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start from a layout' })).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it("puts the first-table banner in the frame's middle, 12 px in from each side when it is narrow", () => {
    const SHEET = stylesheet(import.meta.dirname, 'seating.css');
    const floor = cssRule('.st-bar.is-floor', SHEET);

    expect(floor).toContain('top: 50%;');
    expect(floor).toContain('left: 50%;');
    expect(floor).toContain('width: min(470px, calc(100% - 2 * var(--spaceLg)));');
    expect(floor).toContain('transform: translate(-50%, -50%);');
  });

  it('asks for feet and inches where the organisation is US customary', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'us', plan: null } }),
      'POST /api/events/ev_1/seating-plan': () =>
        json(
          {
            seating: { measurementSystem: 'us', plan: { ...plan(), widthCm: 381, lengthCm: 610 } },
          },
          201,
        ),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Start the plan' }));
    expect(screen.getByText('Type 12′ 4″, 12 ft 4 in, 12.5 ft or 148 in.')).toBeDefined();
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '6 ft 6 in' } });
    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start the plan' }));
    expect(screen.getByText('The room must be between 6 ft 7 in and 1640 ft 5 in.')).toBeDefined();

    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '12\' 6"' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start the plan' }));

    expect(await screen.findAllByText('Main hall · 12 ft 6 in × 20 ft')).toHaveLength(2);
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/seating-plan')?.body).toEqual({
      roomName: null,
      widthCm: 381,
      lengthCm: 610,
    });
  });

  it('says it could not load, and Try again loads it again', async () => {
    signedIn();
    let tries = 0;
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => {
        tries += 1;
        return tries === 1
          ? problem('internal_error', 500)
          : json({ seating: { measurementSystem: 'metric', plan: plan() } });
      },
    });

    expect(await screen.findByText('Could not load the seating plan.')).toBeDefined();
    expect(
      screen.getByText('Check your connection and try again. Nothing on the plan has changed.'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByText('Main hall · 24 m × 18 m')).toHaveLength(2);
  });

  it('shows the plan but no way to change it without seating.manage', async () => {
    signedIn();
    await onSeating(
      {
        'GET /api/events/ev_1/seating-plan': () =>
          json({
            seating: {
              measurementSystem: 'metric',
              plan: plan([{ id: 's1', name: 'Terrace', colour: 'teal' }]),
            },
          }),
      },
      ['events.read', 'seating.read'],
    );

    expect(
      await screen.findByText('You can view and print this plan, but not change it.'),
    ).toBeDefined();
    expect(screen.getByText('Teal · 0 tables')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Room settings' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a section' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Terrace' })).toBeNull();
    expect(screen.queryByText('Add your first table, row or seat from the bar below.')).toBeNull();
  });

  it('adds a section on the least-used colour, refusing a name the plan has in another case', async () => {
    signedIn();
    const sections = [
      { id: 's1', name: 'Terrace', colour: 'blue' },
      { id: 's2', name: 'Balcony', colour: 'purple' },
    ];
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: plan(sections) } }),
      'POST /api/events/ev_1/seating-plan/sections': () =>
        json({
          seating: {
            measurementSystem: 'metric',
            plan: plan([...sections, { id: 's3', name: 'Main floor', colour: 'plum' }]),
          },
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add a section' }));
    expect(screen.getByRole('radio', { name: 'Plum' })).toHaveProperty('checked', true);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'TÉRRACE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add section' }));
    expect(screen.getByText('This plan already has a section called Terrace.')).toBeDefined();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Main floor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add section' }));

    expect(await screen.findByText('Main floor')).toBeDefined();
    expect(
      sent.find((one) => one.line === 'POST /api/events/ev_1/seating-plan/sections')?.body,
    ).toEqual({ name: 'Main floor', colour: 'plum' });
  });

  it('counts a section name’s letters as a reader sees them (sc-54292)', async () => {
    signedIn();
    const forty = 'e\u0323\u0300'.repeat(40);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: plan([]) } }),
      'POST /api/events/ev_1/seating-plan/sections': () =>
        json({
          seating: {
            measurementSystem: 'metric',
            plan: plan([{ id: 's1', name: forty, colour: 'blue' }]),
          },
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add a section' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: `${forty}e\u0323\u0300` } });
    fireEvent.click(screen.getByRole('button', { name: 'Add section' }));
    expect(screen.getByText('Use 40 characters or fewer.')).toBeDefined();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: forty } });
    fireEvent.click(screen.getByRole('button', { name: 'Add section' }));
    await waitFor(() =>
      expect(
        sent.find((one) => one.line === 'POST /api/events/ev_1/seating-plan/sections')?.body,
      ).toMatchObject({ name: forty }),
    );
  });

  it('refuses a 31st section when Add a section is pressed', async () => {
    signedIn();
    const full = Array.from({ length: 30 }, (_, index) => ({
      id: `s${index}`,
      name: `Section ${index}`,
      colour: 'blue',
    }));
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: plan(full) } }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add a section' }));
    expect(
      screen.getByText('A plan can have up to 30 sections. Delete one to add another.'),
    ).toBeDefined();
    expect(screen.queryByLabelText('Name')).toBeNull();
  });

  it('says who changed the room first when a save comes back 412, and reloads it', async () => {
    signedIn();
    let reads = 0;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => {
        reads += 1;
        return json({
          seating: {
            measurementSystem: 'metric',
            plan: reads === 1 ? plan() : { ...plan(), widthCm: 3000, version: 2 },
          },
        });
      },
      'PATCH /api/events/ev_1/seating-plan': () =>
        problem('precondition_failed', 412, { changedBy: 'Ana Souza' }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Room settings' }));
    const width = screen.getByLabelText('Width');
    fireEvent.change(width, { target: { value: '26' } });
    fireEvent.blur(width);

    expect(
      await screen.findByText('Ana Souza just changed this. Your change was not saved.'),
    ).toBeDefined();
    await waitFor(() => expect(screen.getByLabelText('Width')).toHaveProperty('value', '30'));
    expect(sent.find((one) => one.line === 'PATCH /api/events/ev_1/seating-plan')?.ifMatch).toBe(
      '"1"',
    );
  });

  it('sends a room field entered before the one before it answers with the version that one saved', async () => {
    signedIn();
    let answered = 1;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: plan() } }),
      'PATCH /api/events/ev_1/seating-plan': async (body) => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        answered += 1;
        return json({
          seating: {
            measurementSystem: 'metric',
            plan: { ...plan(), ...(body as object), version: answered },
          },
        });
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Room settings' }));
    const name = screen.getByLabelText(/^Room name/u);
    fireEvent.change(name, { target: { value: 'Great Hall' } });
    fireEvent.blur(name);
    leave('Width', '26');

    await waitFor(() => expect(sent.filter((one) => one.line.startsWith('PATCH'))).toHaveLength(2));
    expect(
      sent.filter((one) => one.line.startsWith('PATCH')).map((one) => [one.body, one.ifMatch]),
    ).toEqual([
      [{ roomName: 'Great Hall' }, '"1"'],
      [{ widthCm: 2600 }, '"2"'],
    ]);
    expect(screen.queryByText(/just changed this/u)).toBeNull();
  });

  it('counts the rows, single seats and seats in each section and in none', async () => {
    signedIn();
    const ceremony = plan([{ id: 's1', name: 'Ceremony', colour: 'teal' }]);
    ceremony.sections = ceremony.sections.map((one) => ({
      ...one,
      rows: 3,
      singleSeats: 1,
      seats: 31,
    }));
    ceremony.withoutSection = { ...EMPTY, rows: 1, seats: 10 };
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: ceremony } }),
    });

    expect(
      await screen.findByText('Teal · 0 tables · 3 rows · 1 single seat · 31 seats'),
    ).toBeDefined();
    expect(screen.getByText('No section')).toBeDefined();
    expect(screen.getByText('1 row · 10 seats')).toBeDefined();
  });

  it('asks before deleting a section, naming its tables', async () => {
    signedIn();
    const terrace = { ...plan([{ id: 's1', name: 'Terrace', colour: 'teal' }]) };
    terrace.sections = terrace.sections.map((one) => ({ ...one, tables: 3, seats: 24 }));
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: terrace } }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Terrace' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete section…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Delete Terrace?' });
    expect(
      within(ask).getByText('Its 3 tables stay where they are, with no section.'),
    ).toBeDefined();
  });

  it('asks before deleting a section, naming its rows and single seats too', async () => {
    signedIn();
    const terrace = { ...plan([{ id: 's1', name: 'Terrace', colour: 'teal' }]) };
    terrace.sections = terrace.sections.map((one) => ({
      ...one,
      tables: 3,
      rows: 2,
      singleSeats: 1,
      seats: 45,
    }));
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: terrace } }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Terrace' }));
    expect(
      screen.getByText('Its tables, rows and single seats stay where they are, with no section.'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Delete section…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Delete Terrace?' });
    expect(
      within(ask).getByText(
        'Its 3 tables, 2 rows and 1 single seat stay where they are, with no section.',
      ),
    ).toBeDefined();
  });

  it('asks only "Delete {name}?" for a section with no tables, and deletes it', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({
          seating: {
            measurementSystem: 'metric',
            plan: plan([{ id: 's1', name: 'Terrace', colour: 'teal' }]),
          },
        }),
      'DELETE /api/events/ev_1/seating-plan/sections/s1': () =>
        json({ seating: { measurementSystem: 'metric', plan: plan() } }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Terrace' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete section…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Delete Terrace?' });
    expect(within(ask).queryByText(/with no section/u)).toBeNull();
    expect(ask.getAttribute('aria-describedby')).toBeNull();
    expect(ask.closest('.desk')).not.toBeNull();
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete section' }));

    await waitFor(() => expect(screen.queryByText('Terrace')).toBeNull());
    expect(
      sent.some((one) => one.line === 'DELETE /api/events/ev_1/seating-plan/sections/s1'),
    ).toBe(true);
  });

  it('keeps the section and says so when its delete is not saved', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({
          seating: {
            measurementSystem: 'metric',
            plan: plan([{ id: 's1', name: 'Terrace', colour: 'teal' }]),
          },
        }),
      'DELETE /api/events/ev_1/seating-plan/sections/s1': () => problem('internal_error', 500),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Terrace' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete section…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Delete Terrace?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete section' }));

    expect(await screen.findByText('This change was not saved.')).toBeDefined();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByLabelText('Name')).toHaveProperty('value', 'Terrace');
  });

  it('takes focus to a panel form’s title as it opens, and back to its opener as it closes', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: plan() } }),
    });

    const settings = await screen.findByRole('button', { name: 'Room settings' });
    settings.focus();
    fireEvent.click(settings);
    await waitFor(() => expect(document.activeElement?.getAttribute('data-focus')).toBe('title'));

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Room settings' })),
    );
  });

  it('is not shown without seating.read', async () => {
    signedIn();
    const fetched = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => json({ event: { ...EVENT, permissions: ['events.read'] } }));
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/seating'] })}
      />,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page does not exist' }),
    ).toBeDefined();
    expect(screen.queryByRole('heading', { level: 1, name: 'Seating' })).toBeNull();
    expect(fetched.mock.calls.some(([url]) => String(url).includes('/seating-plan'))).toBe(false);
  });
});

describe.each([
  {
    locale: 'en',
    least: '6 ft 7 in',
    largest: '1640 ft 5 in',
    shown: '1148 ft 4 in',
    header: '1,148 ft 4 in',
    typed: '1148 ft 6 in',
  },
  {
    locale: 'fr',
    least: '6 pi 7 po',
    largest: '1640 pi 5 po',
    shown: '1148 pi 4 po',
    header: '1 148 pi 4 po',
    typed: '1148 pi 6 po',
  },
  {
    locale: 'es',
    least: '6 ft 7 in',
    largest: '1640 ft 5 in',
    shown: '1148 ft 4 in',
    header: '1148 ft 4 in',
    typed: '1148 ft 6 in',
  },
])(
  'A room over 1,000 ft, in $locale (sc-3998)',
  ({ locale, least, largest, shown, header, typed }) => {
    const spaced = (text: string) => text.replace(/\s+/gu, ' ');
    const t = (key: string, values: Record<string, string> = {}) => i18next.t(key, values);
    const refusalOpening = () =>
      t('seating.roomRange', { min: '\u0000', max: '' }).split('\u0000')[0] ?? '';
    const refusalShown = () =>
      screen.queryByText((text) => text.startsWith(refusalOpening()), { selector: '*' });

    afterEach(async () => {
      await i18next.changeLanguage('en');
    });

    it('starts at the largest size its refusal names', async () => {
      await i18next.changeLanguage(locale);
      signedIn();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': () =>
          json({ seating: { measurementSystem: 'us', plan: null } }),
        'POST /api/events/ev_1/seating-plan': () =>
          json({ seating: { measurementSystem: 'us', plan: { ...plan(), widthCm: 50_000 } } }, 201),
      });

      fireEvent.click(await screen.findByRole('button', { name: t('seating.startPlan') }));
      fireEvent.change(screen.getByLabelText(t('seating.width')), { target: { value: '2000 ft' } });
      fireEvent.change(screen.getByLabelText(t('seating.length')), { target: { value: '20' } });
      fireEvent.click(screen.getByRole('button', { name: t('seating.startPlan') }));
      const refusal = refusalShown()?.textContent ?? '';
      expect(spaced(refusal)).toBe(spaced(t('seating.roomRange', { min: least, max: largest })));

      fireEvent.change(screen.getByLabelText(t('seating.width')), { target: { value: largest } });
      fireEvent.click(screen.getByRole('button', { name: t('seating.startPlan') }));

      await waitFor(() =>
        expect(
          sent.find((one) => one.line === 'POST /api/events/ev_1/seating-plan')?.body,
        ).toMatchObject({ widthCm: 50_000 }),
      );
    });

    it('groups the header and takes back the size Room settings shows', async () => {
      await i18next.changeLanguage(locale);
      signedIn();
      const hall = { ...plan(), widthCm: 35_000 };
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': () =>
          json({ seating: { measurementSystem: 'us', plan: hall } }),
        'PATCH /api/events/ev_1/seating-plan': () =>
          json({ seating: { measurementSystem: 'us', plan: { ...hall, widthCm: 35_006 } } }),
      });

      expect(
        await screen.findAllByText((text) => spaced(text).includes(`Main hall · ${header} ×`)),
      ).toHaveLength(2);

      fireEvent.click(screen.getByRole('button', { name: t('seating.roomSettings') }));
      const width = screen.getByLabelText<HTMLInputElement>(t('seating.width'));
      expect(spaced(width.value)).toBe(shown);
      fireEvent.change(width, { target: { value: typed } });
      fireEvent.blur(width);

      await waitFor(() =>
        expect(
          sent.find((one) => one.line === 'PATCH /api/events/ev_1/seating-plan')?.body,
        ).toEqual({
          widthCm: 35_006,
        }),
      );
      expect(refusalShown()).toBeNull();
    });
  },
);

describe('Delete the plan’s words (sc-3998)', () => {
  const t = i18next.t.bind(i18next);

  it('lists what goes with zero counts left out, then who loses a seat', () => {
    expect(deletePlanWords(t, 'en', { ...NONE, sections: 3, tables: 24, seatedGuests: 1 })).toBe(
      'This also deletes 3 sections and 24 tables. 1 seated guest moves to Without a seat; the guest list does not change.',
    );
    expect(
      deletePlanWords(t, 'en', {
        sections: 1,
        tables: 2,
        rows: 1,
        singleSeats: 4,
        seatedGuests: 0,
      }),
    ).toBe(
      'This also deletes 1 section, 2 tables, 1 row and 4 single seats. The guest list does not change.',
    );
  });

  it('leaves the first sentence out when the plan holds nothing', () => {
    expect(deletePlanWords(t, 'en', NONE)).toBe('The guest list does not change.');
  });
});

describe('Delete a section’s words (sc-54060)', () => {
  const t = i18next.t.bind(i18next);
  const NOTHING = { tables: 0, rows: 0, singleSeats: 0, seats: 0 };

  it('names each kind alone, the verb following its total', () => {
    expect(sectionDeleteWords(t, 'en', { ...NOTHING, tables: 1 })).toBe(
      'Its 1 table stays where it is, with no section.',
    );
    expect(sectionDeleteWords(t, 'en', { ...NOTHING, tables: 3 })).toBe(
      'Its 3 tables stay where they are, with no section.',
    );
    expect(sectionDeleteWords(t, 'en', { ...NOTHING, rows: 1, seats: 12 })).toBe(
      'Its 1 row stays where it is, with no section.',
    );
    expect(sectionDeleteWords(t, 'en', { ...NOTHING, singleSeats: 1, seats: 1 })).toBe(
      'Its 1 single seat stays where it is, with no section.',
    );
    expect(sectionDeleteWords(t, 'en', { ...NOTHING, singleSeats: 4, seats: 4 })).toBe(
      'Its 4 single seats stay where they are, with no section.',
    );
  });

  it('lists all three in order, zeros left out, a row counted once however many seats', () => {
    expect(sectionDeleteWords(t, 'en', { tables: 3, rows: 2, singleSeats: 1, seats: 50 })).toBe(
      'Its 3 tables, 2 rows and 1 single seat stay where they are, with no section.',
    );
    expect(sectionDeleteWords(t, 'en', { ...NOTHING, tables: 1, rows: 1, seats: 20 })).toBe(
      'Its 1 table and 1 row stay where they are, with no section.',
    );
  });

  it('says nothing for an empty section', () => {
    expect(sectionDeleteWords(t, 'en', NOTHING)).toBeUndefined();
    expect(sectionDeleteWords(t, 'fr', NOTHING)).toBeUndefined();
  });

  it('counts and joins in French', () => {
    const fr = i18next.getFixedT('fr');

    expect(
      sectionDeleteWords(fr, 'fr', { tables: 3, rows: 2, singleSeats: 1, seats: 50 }),
    ).toContain('3 tables, 2 rangées et 1 place isolée');
    expect(sectionDeleteWords(fr, 'fr', { ...NOTHING, rows: 1, seats: 10 })).toBe(
      fr('seating.sectionDeleteBody', { count: 1, counts: '1 rangée' }),
    );
  });
});

function table(more: Record<string, unknown> = {}) {
  return {
    id: 't1',
    name: 'Table 1',
    sectionId: null,
    shape: 'round',
    seats: 10,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: 1200,
    yCm: 900,
    unusableSeats: [],
    version: 1,
    changedBy: null,
    ...more,
  };
}

function withTables(...tables: ReturnType<typeof table>[]) {
  return {
    ...plan(),
    tables,
    withoutSection: { ...EMPTY, tables: tables.length },
    counts: { ...NONE, tables: tables.length },
  };
}

function seating(planned: unknown, tableId?: string) {
  return json({ seating: { measurementSystem: 'metric', plan: planned }, tableId });
}

async function chooseTable(name: string): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name }));
  await screen.findByRole('heading', { level: 2, name: name.split(',')[0] ?? name });
}

function leave(label: string, value: string): void {
  const field = screen.getByLabelText(label);

  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

describe('Tables at a desk (sc-4000)', () => {
  it('offers the four shapes as whole phrases and places one at the centre, opening its panel', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(plan()),
      'POST /api/events/ev_1/seating-plan/tables': () => seating(withTables(table()), 't1'),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withTables(table({ version: 2 }))),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add table' }));
    const menu = screen.getByRole('menu', { name: 'Add table' });

    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((one) => one.textContent),
    ).toEqual([
      'Round table · 180\u00a0cm · 10 seats',
      'Rectangular table · 180 × 76\u00a0cm · 6 seats',
      'Head table · 240 × 76\u00a0cm · 4 seats',
      'Cocktail table · 60\u00a0cm · 4 places',
    ]);
    fireEvent.click(within(menu).getAllByRole('menuitem')[0]!);
    expect(
      screen.getByText('Click the floor to place a round table. It snaps to the grid. Esc stops.'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Place another' }));
    fireEvent.click(screen.getByRole('button', { name: 'Place at the centre' }));

    await screen.findByRole('heading', { level: 2, name: 'Table 1' });
    expect(sent.find((one) => one.line.startsWith('POST'))?.body).toEqual({ shape: 'round' });
    expect(screen.getByLabelText('Diameter')).toHaveProperty('value', '180');
    expect(screen.getByLabelText('Seats')).toHaveProperty('value', '10');
    expect(screen.queryByLabelText('Seats on the ends')).toBeNull();
    expect(screen.queryByLabelText('Rotation')).toBeNull();
  });

  it('refuses a field beside it and sends nothing, and sends a good one with its version', async () => {
    signedIn();
    const long = table({ shape: 'rectangular', seats: 6, widthCm: 180, lengthCm: 76 });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(long)),
      'PATCH /api/events/ev_1/seating-plan/tables/t1': () =>
        seating(withTables({ ...long, endSeats: 2, version: 2 }), 't1'),
    });

    await chooseTable('Table 1, rectangular, 0 of 6 seats taken');
    expect(
      screen.getByText('0 on the left end, 0 on the right, 3 and 3 down the sides.'),
    ).toBeDefined();

    leave('Seats', '31');
    expect(await screen.findByText('Enter a number of seats from 1 to 30.')).toBeDefined();
    leave('Width', '30');
    expect(await screen.findByText('Enter a size from 40 cm to 10 m.')).toBeDefined();
    leave('Seats on the ends', '7');
    expect(
      await screen.findByText('Enter 0 to 6, no more than the table has seats.'),
    ).toBeDefined();
    leave('Name', '');
    expect(await screen.findByText('Enter a name for the table.')).toBeDefined();
    expect(sent.some((one) => one.line.startsWith('PATCH'))).toBe(false);

    leave('Seats on the ends', '2');
    await waitFor(() =>
      expect(
        screen.getByText('1 on the left end, 1 on the right, 2 and 2 down the sides.'),
      ).toBeDefined(),
    );
    const patch = sent.find((one) => one.line.startsWith('PATCH'));
    expect(patch?.body).toEqual({ endSeats: 2 });
    expect(patch?.ifMatch).toBe('"1"');
  });

  it('refuses a table size in feet, naming the largest it can take, rounded down', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'us', plan: withTables(table()) } }),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    leave('Diameter', '33 ft');

    expect(await screen.findByText('Enter a size from 1 ft 4 in to 32 ft 9 in.')).toBeDefined();
    expect(sent.some((one) => one.line.startsWith('PATCH'))).toBe(false);
  });

  it('says a new shape’s size was reset, and warns of a squeeze without refusing it', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(table({ widthCm: 150, lengthCm: 150 }))),
      'PATCH /api/events/ev_1/seating-plan/tables/t1': () =>
        seating(
          withTables(table({ shape: 'rectangular', widthCm: 180, lengthCm: 76, version: 2 })),
          't1',
        ),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(screen.getByText('10 seats will be tight at a 150 cm table.')).toBeDefined();
    fireEvent.change(screen.getByLabelText('Shape'), { target: { value: 'rectangular' } });

    expect(
      await screen.findByText(
        'Size reset to the rectangular default, 180 × 76 cm. Seats kept at 10.',
      ),
    ).toBeDefined();
    expect(sent.find((one) => one.line.startsWith('PATCH'))?.body).toEqual({
      shape: 'rectangular',
    });
  });

  it('clears the reset line on the next saved change, and keeps it through a refused one', async () => {
    signedIn();
    let answered = 1;
    let shape = 'round';
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/tables/t1': (body) => {
        answered += 1;
        const changes = body as Record<string, unknown>;

        if (typeof changes.shape === 'string') shape = changes.shape;
        return seating(
          withTables(
            table({
              ...changes,
              shape,
              widthCm: shape === 'round' ? 150 : 180,
              lengthCm: shape === 'round' ? 150 : 76,
              version: answered,
            }),
          ),
          't1',
        );
      },
    });
    const reset = 'Size reset to the rectangular default, 180 × 76 cm. Seats kept at 10.';

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.change(screen.getByLabelText('Shape'), { target: { value: 'rectangular' } });
    expect(await screen.findByText(reset)).toBeDefined();

    leave('Seats', '31');
    expect(await screen.findByText('Enter a number of seats from 1 to 30.')).toBeDefined();
    expect(screen.getByText(reset)).toBeDefined();

    leave('Seats', '10');
    expect(screen.getByText(reset)).toBeDefined();

    fireEvent.change(screen.getByLabelText('Shape'), { target: { value: 'round' } });
    expect(await screen.findByText(/^Size reset to the round default, /u)).toBeDefined();
    expect(screen.queryByText(reset)).toBeNull();

    leave('Name', 'Top table');
    await waitFor(() => expect(screen.queryByText(/^Size reset to/u)).toBeNull());
  });

  it('clears the reset line once a turn or a move of that table saves, and not another table’s', async () => {
    signedIn();
    let version = 1;
    let shape = 'round';
    let placedAs: Record<string, unknown> = {};
    let other = table({ id: 't2', name: 'Table 2', xCm: 600 });
    let fails = 3;
    const now = () =>
      table({
        shape,
        widthCm: shape === 'round' ? 150 : 180,
        lengthCm: shape === 'round' ? 150 : 76,
        ...placedAs,
        version,
      });
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(now(), other)),
      'PATCH /api/events/ev_1/seating-plan/tables/t1': (body) => {
        const changes = body as Record<string, unknown>;

        if (typeof changes.shape === 'string') shape = changes.shape;
        version += 1;
        return seating(withTables(now(), other), 't1');
      },
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        type Step = { id: string; xCm: number; yCm: number; rotation?: number };
        const [item] = (body as { items: Step[] }).items;
        const placed = { xCm: item!.xCm, yCm: item!.yCm, rotation: item!.rotation ?? 0 };

        if (item!.id === 't2') {
          if (fails > 0) {
            fails -= 1;
            return problem('internal', 500);
          }
          other = { ...other, ...placed, version: other.version + 1 };
        } else {
          version += 1;
          placedAs = placed;
        }
        return seating(withTables(now(), other));
      },
    });
    const reset = 'Size reset to the rectangular default, 180 × 76 cm. Seats kept at 10.';

    await chooseTable('Table 2, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t2"]')!, { key: 'ArrowRight' });
    expect(await screen.findByText('Saving…')).toBeDefined();
    expect(
      await screen.findByText('This change was not saved.', {}, { timeout: 6000 }),
    ).toBeDefined();

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.change(screen.getByLabelText('Shape'), { target: { value: 'rectangular' } });
    expect(await screen.findByText(reset)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Saved')).toBeDefined();
    expect(screen.getByText(reset)).toBeDefined();

    fireEvent.change(screen.getByLabelText('Rotation'), { target: { value: '45' } });
    await waitFor(() => expect(screen.queryByText(reset)).toBeNull());

    fireEvent.change(screen.getByLabelText('Shape'), { target: { value: 'round' } });
    expect(await screen.findByText(/^Size reset to the round default, /u)).toBeDefined();
    leave('Across', '6 m');
    await waitFor(() => expect(screen.queryByText(/^Size reset to/u)).toBeNull());
  }, 15_000);

  it('counts only usable chairs in a table’s name, and follows a chair marked unusable', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withTables(
            table({ seats: 8, unusableSeats: [2] }),
            table({ id: 't2', name: 'Table 2', seats: 2, unusableSeats: [1], xCm: 400 }),
            table({ id: 't3', name: 'Table 3', seats: 2, unusableSeats: [1, 2], xCm: 700 }),
          ),
        ),
      'PATCH /api/events/ev_1/seating-plan/tables/t1': () =>
        seating(
          withTables(
            table({ seats: 8, unusableSeats: [2, 3], version: 2 }),
            table({ id: 't2', name: 'Table 2', seats: 2, unusableSeats: [1], xCm: 400 }),
            table({ id: 't3', name: 'Table 3', seats: 2, unusableSeats: [1, 2], xCm: 700 }),
          ),
          't1',
        ),
    });

    await chooseTable('Table 1, round, 0 of 7 seats taken');
    expect(screen.getByRole('button', { name: 'Table 2, round, 0 of 1 seat taken' })).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Table 3, round, 0 of 0 seats taken' }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Table 1, Seat 3, Empty' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark unusable' }));

    expect(
      await screen.findByRole('button', { name: 'Table 1, round, 0 of 6 seats taken' }),
    ).toBeDefined();
  });

  it('counts a name’s letters as a reader sees them, marks and all', async () => {
    signedIn();
    const thirty = 'e\u0323\u0300'.repeat(30);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/tables/t1': () =>
        seating(withTables(table({ name: thirty, version: 2 })), 't1'),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(screen.getByLabelText<HTMLInputElement>('Name').maxLength).toBe(-1);
    leave('Name', `${thirty}e\u0323\u0300`);
    expect(await screen.findByText('Use 30 characters or fewer.')).toBeDefined();
    expect(sent.some((one) => one.line.startsWith('PATCH'))).toBe(false);

    leave('Name', thirty);
    await waitFor(() =>
      expect(sent.find((one) => one.line.startsWith('PATCH'))?.body).toEqual({ name: thirty }),
    );
  });

  it('refuses a name another table has, in any case', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(table(), table({ id: 't2', name: 'Top table', xCm: 400 }))),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    leave('Name', 'top TABLE');

    expect(
      await screen.findByText('This plan already has a table called Top table.'),
    ).toBeDefined();
  });

  it('marks a chosen chair unusable, and draws a cocktail table’s places square', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withTables(
            table(),
            table({
              id: 't2',
              name: 'Table 2',
              shape: 'cocktail',
              seats: 4,
              widthCm: 60,
              lengthCm: 60,
              xCm: 400,
            }),
          ),
        ),
      'PATCH /api/events/ev_1/seating-plan/tables/t1': () =>
        seating(withTables(table({ unusableSeats: [3], version: 2 })), 't1'),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(document.querySelectorAll('[data-table="t2"] rect.st-chair')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Table 1, Seat 3, Empty' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark unusable' }));

    await screen.findByRole('button', { name: 'Mark usable' });
    expect(sent.find((one) => one.line.startsWith('PATCH'))?.body).toEqual({ unusableSeats: [3] });
    expect(document.querySelectorAll('[data-table="t1"] .st-chair.is-unusable')).toHaveLength(1);
  });

  it('duplicates a table and opens the copy', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'POST /api/events/ev_1/seating-plan/tables/t1/duplicate': () =>
        seating(withTables(table(), table({ id: 't2', name: 'Table 2', yCm: 1320 })), 't2'),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));

    expect(
      await screen.findByText('Table 2 added, a copy of Table 1 with nobody seated.'),
    ).toBeDefined();
    expect(sent.find((one) => one.line.endsWith('/duplicate'))?.ifMatch).toBe('"1"');
  });

  it('asks before deleting a table, saying nobody is seated, and deletes it', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'DELETE /api/events/ev_1/seating-plan/tables/t1': () => seating(plan()),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Delete table' }));
    const ask = await screen.findByRole('alertdialog');

    expect(within(ask).getByText('Delete Table 1?')).toBeDefined();
    expect(within(ask).getByText('Nobody is seated here.')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete Table 1' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' }),
      ).toBeNull(),
    );
    expect(sent.find((one) => one.line.startsWith('DELETE'))?.ifMatch).toBe('"1"');
  });

  it('says who changed a table first when a save comes back 412', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/tables/t1': () =>
        problem('precondition_failed', 412, { changedBy: 'Ngozi Eze' }),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    leave('Seats', '8');

    expect(
      await screen.findByText('Ngozi Eze just changed this table. Your change was not saved.'),
    ).toBeDefined();
  });

  it('keeps Room settings open on a size that leaves a table outside, outlining it', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table({ xCm: 2200 }))),
      'PATCH /api/events/ev_1/seating-plan': () =>
        problem('seating_items_outside', 409, { outside: ['t1'] }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Room settings' }));
    leave('Width', '13');

    expect(
      await screen.findByText('1 item sits outside 13 m × 18 m. Move it first.'),
    ).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: 'Room settings' })).toBeDefined();
    expect(document.querySelector('[data-table="t1"] .st-overlap')).not.toBeNull();
    expect(document.querySelector('.st-new-wall')).not.toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Width').value).toBe('13');
  });

  it('keeps focus on the room’s table it chooses, and one Esc lets it go', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    const item = await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });
    fireEvent.click(item);
    await screen.findByRole('heading', { level: 2, name: 'Table 1' });
    await waitFor(() => expect(document.activeElement).toBe(item));

    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.keyDown(item, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 2, name: 'Table 1' })).toBeNull(),
    );
    expect(document.activeElement).toBe(item);

    fireEvent.keyDown(item, { key: 'Enter' });
    await screen.findByRole('heading', { level: 2, name: 'Table 1' });
    await waitFor(() => expect(document.activeElement).toBe(item));
    fireEvent.keyDown(item, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 2, name: 'Table 1' })).toBeNull(),
    );

    fireEvent.click(item);
    await screen.findByRole('heading', { level: 2, name: 'Table 1' });
    fireEvent.click(document.querySelector('.st-floor') as Element);
    await waitFor(() => expect(document.activeElement).toBe(item));
  });

  it('leaves a chair’s panel by Esc, with no Close, giving focus to its table', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Table 1, Seat 3, Empty' }));
    await screen.findByRole('button', { name: 'Mark unusable' });

    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement?.getAttribute('data-table')).toBe('t1'));
    expect(screen.queryByRole('button', { name: 'Mark unusable' })).toBeNull();
  });

  it('names the shape in the panel’s select by its short word, as the demo does', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    fireEvent.click(
      await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' }),
    );

    const shape = await screen.findByLabelText<HTMLSelectElement>('Shape');
    expect([...shape.options].map((option) => option.text)).toEqual([
      'Round',
      'Rectangular',
      'Head',
      'Cocktail',
    ]);
  });

  it('shows a table as facts, with nothing to change, without seating.manage', async () => {
    signedIn();
    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(screen.queryByRole('button', { name: 'Add table' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Duplicate' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete table' })).toBeNull();
    expect(screen.queryByLabelText('Seats')).toBeNull();
    const facts = [...document.querySelectorAll('.st-facts div')].map((row) => row.textContent);

    expect(facts).toEqual([
      'SectionNo section',
      'ShapeRound table',
      'Seats10',
      'Diameter180\u00a0cm',
    ]);
    expect(screen.getByText('You can view and print this plan, but not change it.')).toBeDefined();
  });

  it("reads a long table's length, ends and rotation without seating.manage", async () => {
    signedIn();
    await onSeating(
      {
        'GET /api/events/ev_1/seating-plan': () =>
          seating(
            withTables(
              table({ shape: 'rectangular', seats: 6, lengthCm: 76, endSeats: 0, rotation: 15 }),
            ),
          ),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await chooseTable('Table 1, rectangular, 0 of 6 seats taken');
    const facts = [...document.querySelectorAll('.st-facts div')].map((row) => row.textContent);

    expect(facts).toEqual([
      'SectionNo section',
      'ShapeRectangular table',
      'Seats6',
      'Width180\u00a0cm',
      'Length76\u00a0cm',
      'Seats on the ends0',
      'Rotation15°',
    ]);
  });

  it("reads a head table's sizes in feet and inches without seating.manage", async () => {
    signedIn();
    await onSeating(
      {
        'GET /api/events/ev_1/seating-plan': () =>
          json({
            seating: {
              measurementSystem: 'us',
              plan: withTables(table({ shape: 'head', seats: 6, lengthCm: 76, rotation: 90 })),
            },
          }),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await chooseTable('Table 1, head table, 0 of 6 seats taken');
    const facts = [...document.querySelectorAll('.st-facts div')].map((row) => row.textContent);

    expect(facts).toEqual([
      'SectionNo section',
      'ShapeHead table',
      'Seats6',
      'Width5\u00a0ft 11\u00a0in',
      'Length2\u00a0ft 6\u00a0in',
      'Seats on the ends0',
      'Rotation90°',
    ]);
  });

  it("reads a cocktail table's places and diameter, and no long-table rows", async () => {
    signedIn();
    await onSeating(
      {
        'GET /api/events/ev_1/seating-plan': () =>
          seating(withTables(table({ shape: 'cocktail', seats: 4, widthCm: 80, lengthCm: 80 }))),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await chooseTable('Table 1, cocktail, 0 of 4 seats taken');
    const facts = [...document.querySelectorAll('.st-facts div')].map((row) => row.textContent);

    expect(facts).toEqual([
      'SectionNo section',
      'ShapeCocktail table',
      'Places4',
      'Diameter80\u00a0cm',
    ]);
  });
});

function row(more: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    label: 'A',
    sectionId: null,
    seats: 10,
    spacingCm: 50,
    rotation: 0,
    xCm: 1200,
    yCm: 400,
    unusableSeats: [],
    version: 1,
    changedBy: null,
    ...more,
  };
}

function single(more: Record<string, unknown> = {}) {
  return {
    id: 's1',
    name: 'Seat 1',
    sectionId: null,
    xCm: 300,
    yCm: 300,
    unusable: false,
    version: 1,
    changedBy: null,
    ...more,
  };
}

function withRowsAndSeats(
  rows: ReturnType<typeof row>[],
  singleSeats: ReturnType<typeof single>[],
) {
  return {
    ...plan(),
    rows,
    singleSeats,
    counts: { ...NONE, rows: rows.length, singleSeats: singleSeats.length },
  };
}

function placed(planned: unknown, ids: { rowId?: string; seatId?: string }) {
  return json({ seating: { measurementSystem: 'metric', plan: planned }, ...ids });
}

describe('Rows and single seats at a desk (sc-4003)', () => {
  it('places a row of ten, opening it with five seats shown', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(plan()),
      'POST /api/events/ev_1/seating-plan/rows': () =>
        placed(withRowsAndSeats([row()], []), { rowId: 'r1' }),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withRowsAndSeats([row({ version: 2 })], [])),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add row' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Place another' }));
    fireEvent.click(screen.getByRole('button', { name: 'Place at the centre' }));

    await screen.findByRole('heading', { level: 2, name: 'Row A' });
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/seating-plan/rows')).toBe(true);
    expect(screen.getByText('Faces the front · seat 1 on the left')).toBeDefined();
    expect(document.querySelectorAll('.st-strip-seat')).toHaveLength(5);
    expect(screen.getByText('+5 to the right')).toBeDefined();
    expect(screen.getByLabelText('Label')).toHaveProperty('value', 'A');
    expect(screen.getByLabelText('Spacing')).toHaveProperty('value', '50');
    expect(document.querySelector('[data-row="r1"] .st-tab-text')?.textContent).toBe('A');
  });

  it('refuses a taken label, too many seats and a spacing out of range, then sends a good one', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withRowsAndSeats([row(), row({ id: 'r2', label: 'B', yCm: 800 })], [])),
      'PATCH /api/events/ev_1/seating-plan/rows/r1': () =>
        placed(
          withRowsAndSeats(
            [row({ spacingCm: 60, version: 2 }), row({ id: 'r2', label: 'B', yCm: 800 })],
            [],
          ),
          { rowId: 'r1' },
        ),
    });

    await chooseTable('Row A, row of 10, 0 of 10 seats taken');
    leave('Label', 'b');
    expect(await screen.findByText('This plan already has a row labelled B.')).toBeDefined();
    leave('Seats', '61');
    expect(await screen.findByText('Enter a number of seats from 1 to 60.')).toBeDefined();
    leave('Spacing', '30');
    expect(await screen.findByText(/^Enter a spacing from 40 cm to /u)).toBeDefined();
    expect(sent.some((one) => one.line.startsWith('PATCH'))).toBe(false);

    leave('Spacing', '60');
    await waitFor(() => expect(sent.some((one) => one.line.startsWith('PATCH'))).toBe(true));
    const patch = sent.find((one) => one.line.startsWith('PATCH'));
    expect(patch?.body).toEqual({ spacingCm: 60 });
    expect(patch?.ifMatch).toBe('"1"');
  });

  it('marks a row’s chosen seat unusable from the strip', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withRowsAndSeats([row()], [])),
      'PATCH /api/events/ev_1/seating-plan/rows/r1': () =>
        placed(withRowsAndSeats([row({ unusableSeats: [3], version: 2 })], []), { rowId: 'r1' }),
    });

    await chooseTable('Row A, row of 10, 0 of 10 seats taken');
    const strip = document.querySelector<HTMLElement>('.st-strip')!;
    fireEvent.click(within(strip).getByRole('button', { name: 'Row A, seat 3, Empty' }));
    expect(await screen.findByText('Row A, seat 3 · Empty')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Mark unusable' }));

    await screen.findByRole('button', { name: 'Mark usable' });
    expect(sent.find((one) => one.line.startsWith('PATCH'))?.body).toEqual({ unusableSeats: [3] });
    expect(document.querySelectorAll('[data-row="r1"] .st-chair.is-unusable')).toHaveLength(1);
  });

  it('duplicates a row and asks before deleting one', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withRowsAndSeats([row()], [])),
      'POST /api/events/ev_1/seating-plan/rows/r1/duplicate': () =>
        placed(withRowsAndSeats([row(), row({ id: 'r2', label: 'B', yCm: 460 })], []), {
          rowId: 'r2',
        }),
      'DELETE /api/events/ev_1/seating-plan/rows/r2': () => seating(withRowsAndSeats([row()], [])),
    });

    await chooseTable('Row A, row of 10, 0 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(
      await screen.findByText('Row B added, a copy of Row A with nobody seated.'),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Delete row' }));
    const ask = await screen.findByRole('alertdialog');

    expect(within(ask).getByText('Delete Row B?')).toBeDefined();
    expect(within(ask).getByText('Nobody is seated here.')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete Row B' }));
    await waitFor(() => expect(document.querySelector('[data-row="r2"]')).toBeNull());
    expect(sent.find((one) => one.line.startsWith('DELETE'))?.ifMatch).toBe('"1"');
  });

  it('counts only usable chairs in a row’s name, while “row of” counts every chair', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withRowsAndSeats([row({ unusableSeats: [4, 7] })], [])),
    });

    expect(
      await screen.findByRole('button', { name: 'Row A, row of 10, 0 of 8 seats taken' }),
    ).toBeDefined();
  });

  it('sends a second field entered before the first answers with the version the first saved', async () => {
    signedIn();
    let answered = 1;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withRowsAndSeats([row()], [])),
      'PATCH /api/events/ev_1/seating-plan/rows/r1': async (body) => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        answered += 1;
        return placed(withRowsAndSeats([row({ ...(body as object), version: answered })], []), {
          rowId: 'r1',
        });
      },
    });

    await chooseTable('Row A, row of 10, 0 of 10 seats taken');
    leave('Seats', '11');
    leave('Spacing', '60');

    await waitFor(() => expect(sent.filter((one) => one.line.startsWith('PATCH'))).toHaveLength(2));
    const patches = sent.filter((one) => one.line.startsWith('PATCH'));
    expect(patches.map((one) => [one.body, one.ifMatch])).toEqual([
      [{ seats: 11 }, '"1"'],
      [{ spacingCm: 60 }, '"2"'],
    ]);
    await waitFor(() => expect(screen.getByLabelText('Spacing')).toHaveProperty('value', '60'));
    expect(screen.queryByText(/just changed this row/u)).toBeNull();
  });

  it('leaves a row’s and a single seat’s panel by Esc or the floor, with no Close, giving focus back', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withRowsAndSeats([row()], [single({ xCm: 600, yCm: 900 })])),
    });

    const rowItem = await screen.findByRole('button', {
      name: 'Row A, row of 10, 0 of 10 seats taken',
    });
    fireEvent.click(rowItem);
    await waitFor(() => expect(document.activeElement).toBe(rowItem));
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.keyDown(rowItem, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 2, name: 'Row A' })).toBeNull(),
    );
    expect(document.activeElement).toBe(rowItem);

    const seatItem = screen.getByRole('button', { name: 'Seat 1, single seat, Empty' });
    fireEvent.click(seatItem);
    await waitFor(() => expect(document.activeElement).toBe(seatItem));
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.click(document.querySelector('.st-floor') as Element);
    await waitFor(() => expect(document.activeElement).toBe(seatItem));
  });

  it('says who changed a row first when a save comes back 412', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withRowsAndSeats([row()], [])),
      'PATCH /api/events/ev_1/seating-plan/rows/r1': () =>
        problem('precondition_failed', 412, { changedBy: 'Ngozi Eze' }),
    });

    await chooseTable('Row A, row of 10, 0 of 10 seats taken');
    leave('Seats', '8');

    expect(
      await screen.findByText('Ngozi Eze just changed this row. Your change was not saved.'),
    ).toBeDefined();
  });

  it('counts a row label’s and a seat name’s letters as a reader sees them (sc-54292)', async () => {
    signedIn();
    const ten = 'E\u0323\u0300'.repeat(10);
    const thirty = 'e\u0323\u0300'.repeat(30);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withRowsAndSeats([row()], [single()])),
      'PATCH /api/events/ev_1/seating-plan/rows/r1': () =>
        placed(withRowsAndSeats([row({ label: ten, version: 2 })], [single()]), { rowId: 'r1' }),
      'PATCH /api/events/ev_1/seating-plan/seats/s1': () =>
        placed(
          withRowsAndSeats(
            [row({ label: ten, version: 2 })],
            [single({ name: thirty, version: 2 })],
          ),
          {
            seatId: 's1',
          },
        ),
    });

    await chooseTable('Row A, row of 10, 0 of 10 seats taken');
    expect(screen.getByLabelText<HTMLInputElement>('Label').maxLength).toBe(-1);
    leave('Label', `${ten}E\u0323\u0300`);
    expect(await screen.findByText('Use 10 characters or fewer.')).toBeDefined();
    expect(sent.some((one) => one.line.startsWith('PATCH'))).toBe(false);
    leave('Label', ten);
    await waitFor(() =>
      expect(sent.find((one) => one.line.endsWith('/rows/r1'))?.body).toEqual({ label: ten }),
    );

    await chooseTable('Seat 1, single seat, Empty');
    expect(screen.getByLabelText<HTMLInputElement>('Name').maxLength).toBe(-1);
    leave('Name', `${thirty}e\u0323\u0300`);
    expect(await screen.findByText('Use 30 characters or fewer.')).toBeDefined();
    leave('Name', thirty);
    await waitFor(() =>
      expect(sent.find((one) => one.line.endsWith('/seats/s1'))?.body).toEqual({ name: thirty }),
    );
  });

  it('says who changed a single seat first when a save comes back 412', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withRowsAndSeats([], [single()])),
      'PATCH /api/events/ev_1/seating-plan/seats/s1': () =>
        problem('precondition_failed', 412, { changedBy: 'Ngozi Eze' }),
    });

    await chooseTable('Seat 1, single seat, Empty');
    leave('Name', 'Usher');

    expect(
      await screen.findByText('Ngozi Eze just changed this seat. Your change was not saved.'),
    ).toBeDefined();
  });

  it('adds a single seat, refuses a name another seat has, marks it unusable and deletes it', async () => {
    signedIn();
    const other = single({ id: 's2', name: 'Usher', xCm: 600 });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withRowsAndSeats([], [other])),
      'POST /api/events/ev_1/seating-plan/seats': () =>
        placed(withRowsAndSeats([], [other, single()]), { seatId: 's1' }),
      'PATCH /api/events/ev_1/seating-plan/seats/s1': () =>
        placed(withRowsAndSeats([], [other, single({ unusable: true, version: 2 })]), {
          seatId: 's1',
        }),
      'DELETE /api/events/ev_1/seating-plan/seats/s1': () => seating(withRowsAndSeats([], [other])),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withRowsAndSeats([], [other, single()])),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add seat' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Place another' }));
    fireEvent.click(screen.getByRole('button', { name: 'Place at the centre' }));
    await screen.findByRole('heading', { level: 2, name: 'Seat 1' });
    expect(screen.getByText('Single seat · No section')).toBeDefined();

    leave('Name', 'usher');
    expect(await screen.findByText('This plan already has a seat called Usher.')).toBeDefined();
    expect(
      sent.some((one) => one.line.startsWith('PATCH /api/events/ev_1/seating-plan/seats')),
    ).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Mark unusable' }));
    await screen.findByRole('button', { name: 'Mark usable' });
    expect(
      sent.find((one) => one.line.startsWith('PATCH /api/events/ev_1/seating-plan/seats'))?.body,
    ).toEqual({ unusable: true });

    fireEvent.click(screen.getByRole('button', { name: 'Delete seat' }));
    const ask = await screen.findByRole('alertdialog');
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete Seat 1' }));
    await waitFor(() => expect(document.querySelector('[data-seat="s1"]')).toBeNull());
    expect(sent.find((one) => one.line.startsWith('DELETE'))?.ifMatch).toBe('"2"');
  });

  it('shows a row as facts, with nothing to change, without seating.manage', async () => {
    signedIn();
    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withRowsAndSeats([row()], [])) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await chooseTable('Row A, row of 10, 0 of 10 seats taken');
    expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete row' })).toBeNull();
    expect(screen.queryByLabelText('Label')).toBeNull();
    const facts = [...document.querySelectorAll('.st-facts div')].map((one) => one.textContent);

    expect(facts).toEqual(['SectionNo section', 'Seats10', 'Spacing50\u00a0cm']);
  });
});

function barMeetsZoom() {
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const width = this.classList.contains('st-add')
      ? this.childElementCount > 1
        ? 520
        : 200
      : this.classList.contains('st-zoom')
        ? 240
        : 0;

    return { width, height: 0, top: 0, left: 0, right: width, bottom: 0, x: 0, y: 0 } as DOMRect;
  });
}

describe('At a narrow desk (sc-55937)', () => {
  beforeAll(standInPointerEvents);
  beforeEach(() => localStorage.clear());

  it('folds Add row and Add seat into one Add menu when the bar meets the zoom', async () => {
    signedIn();
    const measured = barMeetsZoom();

    try {
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(plan()),
        'POST /api/events/ev_1/seating-plan/rows': () =>
          placed(withRowsAndSeats([row()], []), { rowId: 'r1' }),
        'PATCH /api/events/ev_1/seating-plan/furniture': () =>
          seating(withRowsAndSeats([row({ version: 2 })], [])),
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Add' }));
      expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Add seat' })).toBeNull();
      const menu = screen.getByRole('menu', { name: 'Add' });

      expect(
        within(menu)
          .getAllByRole('menuitem')
          .map((one) => one.textContent),
      ).toEqual([
        'Round table · 180\u00a0cm · 10 seats',
        'Rectangular table · 180 × 76\u00a0cm · 6 seats',
        'Head table · 240 × 76\u00a0cm · 4 seats',
        'Cocktail table · 60\u00a0cm · 4 places',
        'Row of chairs',
        'Single seat',
      ]);
      await waitFor(() =>
        expect(document.activeElement).toBe(within(menu).getAllByRole('menuitem')[0]),
      );
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Row of chairs' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Place at the centre' }));

      await waitFor(() => expect(furniture(sent)).toHaveLength(1));
      expect(sent.some((one) => one.line === 'POST /api/events/ev_1/seating-plan/rows')).toBe(true);
      expect(screen.queryByRole('menu')).toBeNull();
    } finally {
      measured.mockRestore();
    }
  });

  it('keeps Add on from a folded menu choice until placing stops', async () => {
    signedIn();
    const measured = barMeetsZoom();

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });

      const add = await screen.findByRole('button', { name: 'Add' });

      for (const choice of [
        'Row of chairs',
        'Single seat',
        'Round table · 180\u00a0cm · 10 seats',
      ]) {
        fireEvent.click(add);
        fireEvent.click(
          within(screen.getByRole('menu', { name: 'Add' })).getByRole('menuitem', { name: choice }),
        );
        expect(screen.queryByRole('menu')).toBeNull();
        expect(add.classList.contains('is-on')).toBe(true);
        expect(add.hasAttribute('aria-pressed')).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: 'Stop placing' }));
        expect(add.classList.contains('is-on')).toBe(false);
      }
    } finally {
      measured.mockRestore();
    }
  });

  it('turns Add off when Esc ends placing that its menu began', async () => {
    signedIn();
    const measured = barMeetsZoom();

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });

      const add = await screen.findByRole('button', { name: 'Add' });

      fireEvent.click(add);
      fireEvent.click(
        within(screen.getByRole('menu', { name: 'Add' })).getByRole('menuitem', {
          name: 'Single seat',
        }),
      );
      expect(add.classList.contains('is-on')).toBe(true);

      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() =>
        expect(screen.queryByRole('checkbox', { name: 'Place another' })).toBeNull(),
      );
      expect(add.classList.contains('is-on')).toBe(false);
    } finally {
      measured.mockRestore();
    }
  });

  it('keeps Add on through each click with Place another, and off once the last is placed', async () => {
    signedIn();
    const measured = barMeetsZoom();

    try {
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(plan()),
        'POST /api/events/ev_1/seating-plan/seats': () =>
          placed(withRowsAndSeats([], [single({ xCm: 1200, yCm: 900 })]), { seatId: 's1' }),
        'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
          const [item] = (body as { items: { xCm: number; yCm: number }[] }).items;

          return seating(withRowsAndSeats([], [single({ ...item, version: 2 })]));
        },
      });

      const add = await screen.findByRole('button', { name: 'Add' });

      fireEvent.click(add);
      fireEvent.click(
        within(screen.getByRole('menu', { name: 'Add' })).getByRole('menuitem', {
          name: 'Single seat',
        }),
      );
      const floor = document.querySelector('.st-floor')!;

      fireEvent.pointerDown(floor, { pointerId: 1, button: 0, clientX: 203, clientY: 147 });
      await waitFor(() => expect(furniture(sent)).toHaveLength(1));
      expect(screen.getByRole('checkbox', { name: 'Place another' })).toBeDefined();
      expect(add.classList.contains('is-on')).toBe(true);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Place another' }));
      fireEvent.pointerDown(floor, { pointerId: 2, button: 0, clientX: 303, clientY: 147 });
      await waitFor(() =>
        expect(screen.queryByRole('checkbox', { name: 'Place another' })).toBeNull(),
      );
      expect(add.classList.contains('is-on')).toBe(false);
    } finally {
      measured.mockRestore();
    }
  });

  it('turns Add table off when the bar unfolds while a row from the folded Add is placed', async () => {
    signedIn();
    const measured = barMeetsZoom();
    const resized: ResizeObserverCallback[] = [];

    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resized.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });

      fireEvent.click(await screen.findByRole('button', { name: 'Add' }));
      fireEvent.click(
        within(screen.getByRole('menu', { name: 'Add' })).getByRole('menuitem', {
          name: 'Row of chairs',
        }),
      );
      expect(screen.getByRole('button', { name: 'Add' }).classList.contains('is-on')).toBe(true);

      act(() => {
        for (const callback of resized)
          callback(
            [{ contentRect: { width: 1200, height: 719 } } as ResizeObserverEntry],
            {} as ResizeObserver,
          );
      });

      const addTable = await screen.findByRole('button', { name: 'Add table' });

      expect(screen.getByRole('button', { name: 'Stop placing' })).toBeDefined();
      expect(addTable.classList.contains('is-on')).toBe(false);
    } finally {
      measured.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('keeps Add table on while a table is placed unfolded, and leaves Add row as it is', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });

    const addTable = await screen.findByRole('button', { name: 'Add table' });

    fireEvent.click(addTable);
    fireEvent.click(
      within(screen.getByRole('menu', { name: 'Add table' })).getByRole('menuitem', {
        name: 'Round table · 180\u00a0cm · 10 seats',
      }),
    );
    expect(addTable.classList.contains('is-on')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Add row' }));
    expect(addTable.classList.contains('is-on')).toBe(false);
    expect(screen.getByRole('button', { name: 'Add row' }).classList.contains('is-on')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Stop placing' }));
    expect(addTable.classList.contains('is-on')).toBe(false);
  });

  it('unfolds Add row and Add seat again once the floor is wide enough', async () => {
    signedIn();
    const measured = barMeetsZoom();
    const resized: ResizeObserverCallback[] = [];

    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resized.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });

      expect(await screen.findByRole('button', { name: 'Add' })).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();

      const widen = (width: number) =>
        act(() => {
          for (const callback of resized)
            callback(
              [{ contentRect: { width, height: 719 } } as ResizeObserverEntry],
              {} as ResizeObserver,
            );
        });

      widen(780);
      expect(screen.getByRole('button', { name: 'Add' })).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();

      widen(1200);
      expect(await screen.findByRole('button', { name: 'Add row' })).toBeDefined();
      expect(screen.getByRole('button', { name: 'Add seat' })).toBeDefined();
      expect(screen.getByRole('button', { name: 'Add table' })).toBeDefined();
    } finally {
      measured.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('steps the zoom up a line while even the folded bar meets it, and back once they fit', async () => {
    signedIn();
    const measured = barMeetsZoom();
    const resized: ResizeObserverCallback[] = [];

    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resized.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });
      const bar = (await screen.findByRole('group', { name: 'Add to the room' })) as HTMLElement;
      const widen = (width: number) =>
        act(() => {
          for (const callback of resized)
            callback(
              [{ contentRect: { width, height: 719 } } as ResizeObserverEntry],
              {} as ResizeObserver,
            );
        });

      widen(460);
      await waitFor(() => expect(bar.classList.contains('is-crowded')).toBe(true));
      expect(screen.getByRole('button', { name: 'Add' })).toBeDefined();

      widen(780);
      await waitFor(() => expect(bar.classList.contains('is-crowded')).toBe(false));
      expect(screen.getByRole('button', { name: 'Add' })).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();
    } finally {
      measured.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('keeps Add row and Add seat on the bar, and the menu to the four tables, when they fit', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });

    fireEvent.click(await screen.findByRole('button', { name: 'Add table' }));
    expect(screen.getByRole('button', { name: 'Add row' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Add seat' })).toBeDefined();
    expect(
      within(screen.getByRole('menu', { name: 'Add table' })).getAllByRole('menuitem'),
    ).toHaveLength(4);
  });

  it('undoes the typing with the first Esc in a table’s field and leaves the table with the second', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    const field = screen.getByLabelText('Seats');

    field.focus();
    fireEvent.change(field, { target: { value: '3' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field).toHaveProperty('value', '10');
    expect(screen.getByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();
    expect(document.activeElement).toBe(field);

    fireEvent.keyDown(field, { key: 'Escape' });
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' }),
      ),
    );
    expect(screen.queryByRole('heading', { level: 2, name: 'Table 1' })).toBeNull();
    expect(
      sent.filter((one) => !one.line.startsWith('GET') && !one.line.endsWith('/chosen')),
    ).toEqual([]);
  });

  it('clears a refusal with the first Esc and leaves with the second', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    const field = screen.getByLabelText('Seats');

    fireEvent.change(field, { target: { value: '31' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(await screen.findByText('Enter a number of seats from 1 to 30.')).toBeDefined();

    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field).toHaveProperty('value', '10');
    expect(screen.queryByText('Enter a number of seats from 1 to 30.')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();

    fireEvent.keyDown(field, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 2, name: 'Table 1' })).toBeNull(),
    );
    expect(
      sent.filter((one) => !one.line.startsWith('GET') && !one.line.endsWith('/chosen')),
    ).toEqual([]);
  });

  it('leaves a row and a single seat by Esc in a field with nothing to undo', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withRowsAndSeats([row()], [single({ xCm: 600, yCm: 900 })])),
    });

    const rowItem = await screen.findByRole('button', {
      name: 'Row A, row of 10, 0 of 10 seats taken',
    });
    fireEvent.click(rowItem);
    fireEvent.keyDown(await screen.findByLabelText('Label'), { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(rowItem));

    const seatItem = screen.getByRole('button', { name: 'Seat 1, single seat, Empty' });
    fireEvent.click(seatItem);
    fireEvent.keyDown(await screen.findByLabelText('Name'), { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(seatItem));
  });

  it('keeps Room settings open on Esc in its field', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });

    fireEvent.click(await screen.findByRole('button', { name: 'Room settings' }));
    const field = await screen.findByLabelText('Room name', { exact: false });

    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.getByRole('heading', { level: 2, name: 'Room settings' })).toBeDefined();
  });
});

class StubSource {
  static readonly CLOSED = 2;
  static made: StubSource[] = [];

  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  readonly url: string;

  constructor(url: string | URL) {
    this.url = String(url);
    StubSource.made.push(this);
  }

  close(): void {
    this.readyState = StubSource.CLOSED;
  }

  static told = 0;

  publish(data: unknown): void {
    act(() => this.onmessage?.({ data: JSON.stringify(stamped(data)) }));
  }
}

/** The API tells every choice with its since; one a test sends without is stamped a second after the last, so it keeps the order it was sent in. */
function stamped(data: unknown): unknown {
  if (typeof data !== 'object' || data === null || !('chosen' in data) || 'since' in data)
    return data;
  StubSource.told += 1;

  return {
    ...data,
    since: new Date(Date.UTC(2026, 11, 8, 17) + StubSource.told * 1_000).toISOString(),
  };
}

const TABLE_1 = 'Table 1, round, 0 of 10 seats taken';

function percent(): string {
  return document.querySelector('.st-pct')?.textContent ?? '';
}

function press(name: 'Zoom in' | 'Zoom out' | 'Fit the room', times = 1): void {
  for (let n = 0; n < times; n += 1) fireEvent.click(screen.getByRole('button', { name }));
}

function chairTargets(id: string): Element[] {
  return [...document.querySelectorAll(`[data-table="${id}"] .st-chair-hit`)];
}

function centreOf(id: string): number {
  return Number(document.querySelector(`[data-table="${id}"] .st-body`)?.getAttribute('cx'));
}

function standInPointerEvents(): void {
  if ('PointerEvent' in window) return;
  class StandIn extends MouseEvent {
    pointerId: number;
    pointerType: string;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? 'mouse';
    }
  }
  Object.defineProperty(window, 'PointerEvent', { value: StandIn, configurable: true });
}

describe('The room to scale (sc-4007)', () => {
  const before = config();

  beforeAll(standInPointerEvents);

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    __setConfig(before);
    vi.unstubAllGlobals();
  });

  it('opens fitted, steps through the zoom levels, stops at 25% and 400%, and fits the room again', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });

    await screen.findByRole('group', { name: 'Zoom 51%' });
    press('Zoom in');
    expect(percent()).toBe('75%');
    press('Zoom in', 3);
    expect(percent()).toBe('200%');
    press('Zoom in', 3);
    expect(percent()).toBe('400%');
    expect(screen.getByRole('button', { name: 'Zoom in' }).getAttribute('aria-disabled')).toBe(
      'true',
    );

    press('Fit the room');
    expect(percent()).toBe('51%');
    press('Zoom out', 5);
    expect(percent()).toBe('25%');
    expect(screen.getByRole('button', { name: 'Zoom out' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'Zoom in' }).getAttribute('aria-disabled')).toBe(
      'false',
    );
  });

  it('zooms with Ctrl or Cmd and the wheel, as a trackpad pinch sends it, and moves the view without', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });
    const canvas = await waitFor(() => document.querySelector('.st-canvas.is-plan')!);

    fireEvent.wheel(canvas, { deltaY: -300, ctrlKey: true });
    const zoomed = Number(percent().replace('%', ''));

    expect(zoomed).toBeGreaterThan(57);
    fireEvent.wheel(canvas, { deltaY: 600, metaKey: true });
    expect(Number(percent().replace('%', ''))).toBeLessThan(zoomed);

    const was = centreOf('t1');

    fireEvent.wheel(canvas, { deltaX: 100, deltaY: 0 });
    expect(centreOf('t1')).toBeCloseTo(was - 100, 0);
  });

  it('still pans and zooms the room for a wheel over the Swap with chooser', async () => {
    signedIn();
    const funmi = guest({ id: 'g_funmi', fullName: 'Funmi Adeyemi', position: 2 });
    const kemi = guest({
      id: 'g_kemi',
      fullName: 'Kemi Ade',
      position: 3,
      seat: { kind: 'table', id: 't1', seat: 2 },
    });

    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([funmi, kemi], table())),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Funmi Adeyemi/ }));
    press('Zoom in', 6);
    fireEvent.click(screen.getByRole('button', { name: 'Table 1, Seat 2, Kemi Ade, Coming' }));
    const chooser = await screen.findByRole('dialog', { name: 'Table 1' });
    const zoomed = Number(percent().replace('%', ''));

    expect(fireEvent.wheel(chooser, { deltaY: 600, ctrlKey: true })).toBe(false);
    expect(Number(percent().replace('%', ''))).toBeLessThan(zoomed);

    const was = centreOf('t1');

    expect(fireEvent.wheel(chooser, { deltaX: 100, deltaY: 0 })).toBe(false);
    expect(centreOf('t1')).toBeCloseTo(was - 100, 0);
  });

  it('pans an item Tab lands on into view by the least distance, and not for a click or an item in view', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });
    const item = await screen.findByRole('button', { name: TABLE_1 });

    press('Zoom in', 6);
    expect(percent()).toBe('400%');
    let left = 2000;
    const measured = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        const at = this.getAttribute('data-table') === 't1' ? left : 0;
        const size = at === 0 ? 0 : 100;

        return {
          width: size,
          height: size,
          top: 300,
          left: at,
          right: at + size,
          bottom: 300 + size,
          x: at,
          y: 300,
        } as DOMRect;
      });

    try {
      const was = centreOf('t1');

      fireEvent.pointerDown(item, { button: 0, pointerId: 1 });
      act(() => item.focus());
      expect(centreOf('t1')).toBeCloseTo(was, 0);
      act(() => item.blur());

      fireEvent.keyDown(window, { key: 'Tab' });
      act(() => item.focus());
      expect(percent()).toBe('400%');
      expect(centreOf('t1')).toBeCloseTo(was - (2100 - (718 - 16 - 8)), 0);
      act(() => item.blur());

      const moved = centreOf('t1');

      left = 300;
      fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
      act(() => item.focus());
      expect(centreOf('t1')).toBeCloseTo(moved, 0);
    } finally {
      measured.mockRestore();
    }
  });

  it('ends a pan of the floor with Space held wherever the button comes up, and the next click on the floor still counts', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });
    await screen.findByRole('button', { name: TABLE_1 });
    press('Zoom in', 3);
    const floor = document.querySelector('.st-floor')!;
    const room = document.querySelector('.st-room')!;
    const at = { button: 0, pointerId: 1 };
    const was = centreOf('t1');

    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.pointerDown(floor, { ...at, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(room, { ...at, clientX: 160, clientY: 100 });
    expect(centreOf('t1')).toBeCloseTo(was + 60, 0);
    fireEvent.pointerUp(document.body, { ...at, clientX: 160, clientY: 100 });
    fireEvent.keyUp(window, { key: ' ' });
    fireEvent.pointerMove(room, { ...at, clientX: 260, clientY: 100 });
    expect(centreOf('t1')).toBeCloseTo(was + 60, 0);

    fireEvent.click(screen.getByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();
    fireEvent.pointerDown(floor, { ...at, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(floor, { ...at, clientX: 100, clientY: 100 });
    fireEvent.click(floor);
    expect(screen.queryByRole('heading', { level: 2, name: 'Table 1' })).toBeNull();
  });

  it('draws each item as its outline, name and how full it is under 50%, and its chairs from 50%', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({
          ...withTables(table({ unusableSeats: [2] })),
          rows: [row()],
          singleSeats: [single()],
        }),
    });

    await screen.findByRole('button', { name: 'Table 1, round, 0 of 9 seats taken' });
    press('Zoom out');
    expect(percent()).toBe('50%');
    expect(document.querySelectorAll('[data-table="t1"] .st-chair')).toHaveLength(10);
    expect(document.querySelector('.st-of')).toBeNull();

    press('Zoom out');
    expect(percent()).toBe('40%');
    expect(document.querySelectorAll('.st-room .st-chair')).toHaveLength(0);
    expect(document.querySelector('[data-table="t1"] .st-body.is-out')).not.toBeNull();
    expect([...document.querySelectorAll('.st-of')].map((one) => one.textContent)).toEqual([
      '0 of 10',
      '0 of 9',
    ]);
    expect(document.querySelector('[data-seat="s1"] .st-fill')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Table 1, round, 0 of 9 seats taken' }),
    ).toBeDefined();
  });

  it('makes every chair a pointer target from 150%, so a click opens it with Mark unusable', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(table(), table({ id: 't2', name: 'Table 2', xCm: 400 }))),
    });

    await screen.findByRole('button', { name: TABLE_1 });
    expect(chairTargets('t1')).toHaveLength(0);
    press('Zoom in', 2);
    expect(percent()).toBe('100%');
    expect(chairTargets('t1')).toHaveLength(0);
    press('Zoom in');
    expect(percent()).toBe('150%');
    expect(chairTargets('t1')).toHaveLength(10);
    expect(chairTargets('t1').every((one) => one.getAttribute('tabindex') === '-1')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Table 2, Seat 4, Empty' }));
    expect(await screen.findByRole('button', { name: 'Mark unusable' })).toBeDefined();
    expect(percent()).toBe('150%');

    const room = document.querySelector('.st-room [data-table="t2"]')!;
    expect(room.getAttribute('aria-pressed')).toBe('false');
    expect(room.querySelectorAll('.st-lit')).toHaveLength(1);
    expect(room.querySelector('.st-lit')?.tagName).toBe('circle');
    expect(
      screen.getByRole('button', { name: 'Table 2, Seat 4, Empty' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('lights only the chosen seat of a row, not the row, once a seat is open', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withRowsAndSeats([row()], [])),
    });

    await screen.findByRole('button', { name: /^Row A/ });
    press('Zoom in', 4);
    expect(percent()).toBe('200%');

    fireEvent.click(screen.getByRole('button', { name: 'Row A, seat 4, Empty' }));
    expect(await screen.findByRole('button', { name: 'Mark unusable' })).toBeDefined();

    const drawn = document.querySelector('.st-room [data-row="r1"]')!;
    expect(drawn.getAttribute('aria-pressed')).toBe('false');
    expect(drawn.querySelectorAll('.st-lit')).toHaveLength(1);
    expect(drawn.querySelector('.st-lit')?.tagName).toBe('circle');
    expect(
      within(drawn as HTMLElement)
        .getByRole('button', { name: 'Row A, seat 4, Empty' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('draws the room’s floor with its tables still to come while the plan loads', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => new Promise<Response>(() => {}) });

    const loading = await screen.findByRole('status', { name: 'Loading the seating plan' });
    expect(loading.querySelectorAll('.st-skeleton-room')).toHaveLength(1);
    expect(loading.querySelectorAll('.st-skeleton-block')).toHaveLength(9);
  });

  it('shows the small map with the view on it from 200%', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });

    await screen.findByRole('button', { name: TABLE_1 });
    press('Zoom in', 3);
    expect(percent()).toBe('150%');
    expect(document.querySelector('.st-minimap')).toBeNull();
    press('Zoom in');
    expect(document.querySelector('.st-minimap .st-view-box')).not.toBeNull();
    expect(document.querySelectorAll('.st-minimap .st-body')).toHaveLength(1);
  });

  it('keeps the zoom and view when the page is opened again, and fits a room that changed size since', async () => {
    signedIn();
    const answers = { 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) };
    const { unmount } = await onSeatingMounted(answers);

    await screen.findByRole('button', { name: TABLE_1 });
    press('Zoom in', 4);
    expect(percent()).toBe('200%');
    const at = centreOf('t1');

    unmount();
    vi.restoreAllMocks();
    const again = await onSeatingMounted(answers);

    await screen.findByRole('button', { name: TABLE_1 });
    expect(percent()).toBe('200%');
    expect(centreOf('t1')).toBe(at);

    again.unmount();
    vi.restoreAllMocks();
    await onSeatingMounted({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({ ...withTables(table()), widthCm: 2000, lengthCm: 1600 }),
    });
    await screen.findByRole('button', { name: TABLE_1 });
    expect(percent()).toBe('57%');
  });

  it('lets Tab reach the items top to bottom, then left to right, whatever their kind', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({
          ...withTables(
            table({ id: 't1', name: 'Table 1', xCm: 2000, yCm: 1500 }),
            table({ id: 't2', name: 'Table 2', xCm: 400, yCm: 1500 }),
          ),
          rows: [row({ xCm: 1200, yCm: 400 })],
          singleSeats: [single({ xCm: 300, yCm: 380 })],
        }),
    });

    await screen.findByRole('button', { name: TABLE_1 });
    const order = [
      ...document.querySelectorAll(
        '.st-room [data-table], .st-room [data-row], .st-room [data-seat]',
      ),
    ].map((one) => one.getAttribute('aria-label'));

    expect(order).toEqual([
      'Seat 1, single seat, Empty',
      'Row A, row of 10, 0 of 10 seats taken',
      'Table 2, round, 0 of 10 seats taken',
      TABLE_1,
    ]);
  });

  it('lets Tab keep tables a little out of line on one line, as Renumber reads them', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withTables(
            table({ id: 't1', name: 'Table 1', xCm: 1000, yCm: 170 }),
            table({ id: 't2', name: 'Table 2', xCm: 200, yCm: 190 }),
          ),
        ),
    });

    await screen.findByRole('button', { name: TABLE_1 });
    const order = [...document.querySelectorAll('.st-room [data-table]')].map((one) =>
      one.getAttribute('aria-label'),
    );

    expect(order).toEqual(['Table 2, round, 0 of 10 seats taken', TABLE_1]);
  });

  it('draws a colleague’s saved change without moving the view or clearing the choice', async () => {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'POST /api/events/ev_1/seating-plan/subscriptions': () =>
        json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
    });
    const seatingSource = () =>
      StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));

    await waitFor(() => expect(seatingSource()).toBeDefined());

    press('Zoom in', 2);
    await chooseTable('Table 1, round, 0 of 10 seats taken');
    const at = centreOf('t1');

    seatingSource()!.publish({
      measurementSystem: 'metric',
      plan: withTables(table(), table({ id: 't2', name: 'Table 2', xCm: 400 })),
    });

    await screen.findByRole('button', { name: 'Table 2, round, 0 of 10 seats taken' });
    expect(percent()).toBe('100%');
    expect(centreOf('t1')).toBe(at);
    expect(screen.getByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();
  });

  it('reads no plan again for the room in numbers published on the topic (sc-103)', async () => {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'POST /api/events/ev_1/seating-plan/subscriptions': () =>
        json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
    });
    const seatingSource = () =>
      StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));

    await waitFor(() => expect(seatingSource()).toBeDefined());
    await screen.findByRole('button', { name: TABLE_1 });
    const reads = () => sent.filter((one) => one.line === 'GET /api/events/ev_1/seating-plan');
    const readsBefore = reads().length;

    seatingSource()!.publish({
      reason: null,
      plan: { tables: 1 },
      sections: [],
      noSection: { tables: 0 },
      people: { coming: 2, comingAndSeated: 0, withoutSeat: 2 },
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(reads()).toHaveLength(readsBefore);
  });

  it('refuses a drag whose table a colleague moved between pointer-down and release', async () => {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'POST /api/events/ev_1/seating-plan/subscriptions': () =>
        json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        const [item] = (body as { items: { version: number }[] }).items;

        return item!.version === 2
          ? seating(withTables(table({ version: 3 })))
          : problem('precondition_failed', 412, { stale: ['t1'], changedBy: 'Bola Ade' });
      },
    });
    const seatingSource = () =>
      StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));

    await waitFor(() => expect(seatingSource()).toBeDefined());
    await screen.findByRole('button', { name: TABLE_1 });
    const drawn = document.querySelector('[data-table="t1"]')!;
    const room = document.querySelector('.st-room')!;
    const at = { pointerId: 1, button: 0 };

    fireEvent.pointerDown(drawn, { ...at, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(room, { ...at, clientX: 133, clientY: 117 });
    seatingSource()!.publish({
      measurementSystem: 'metric',
      plan: withTables(table({ xCm: 600, version: 2 })),
    });
    fireEvent.pointerUp(room, { ...at, clientX: 133, clientY: 117 });

    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect((furniture(sent)[0] as { version: number }[])[0]!.version).toBe(1);
    expect(
      await screen.findByText('Bola Ade just moved Table 1. Your change was not saved.'),
    ).toBeDefined();
  });

  it('reads the room in feet and inches where the organisation is US customary', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'us', plan: withTables(table()) } }),
    });

    expect(
      await screen.findByRole('group', {
        name: /^Floor plan, Main hall, 78\u00a0feet 9\u00a0inches by/u,
      }),
    ).toBeDefined();
  });

  it('zooms and reads the room without seating.manage, with nothing to add', async () => {
    signedIn();
    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await screen.findByRole('button', { name: TABLE_1 });
    press('Zoom in', 3);
    expect(percent()).toBe('150%');
    expect(screen.queryByRole('button', { name: 'Add table' })).toBeNull();
  });

  it('opens fitted to the whole canvas for someone without seating.manage, who has no select bar (sc-115089)', async () => {
    signedIn();
    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    expect(await screen.findByRole('group', { name: 'Zoom 57%' })).toBeDefined();
  });

  it('opens an empty room fitted to the whole canvas, under the first-table banner and no select bar (sc-115089)', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });

    expect(
      await screen.findByText('Add your first table, row or seat from the bar below.'),
    ).toBeDefined();
    expect(screen.getByRole('group', { name: 'Zoom 57%' })).toBeDefined();
  });

  it('takes the first-table banner off an empty room while a floor plan’s proposal is drawn there (sc-3996)', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });
    await screen.findByText('Add your first table, row or seat from the bar below.');

    act(() => shareFloor('ev_1', PROPOSED_FLOOR));
    expect(screen.queryByText('Add your first table, row or seat from the bar below.')).toBeNull();

    act(() => shareFloor('ev_1', null));
    expect(screen.getByText('Add your first table, row or seat from the bar below.')).toBeDefined();
  });

  it('sends nothing about the room when the plan opens, zooms and fits', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    await screen.findByRole('button', { name: TABLE_1 });
    press('Zoom in', 4);
    press('Fit the room');
    expect(sent.filter((one) => !one.line.startsWith('GET '))).toEqual([]);
  });
});

describe('The breadcrumb (sc-55300)', () => {
  it('cuts only the event name, whose link still carries it in full', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: { measurementSystem: 'metric', plan: plan() } }),
    });
    const crumb = screen.getByRole('navigation', { name: i18next.t('seating.crumb') });
    const event = within(crumb).getByRole('link', { name: 'Adaeze and Tunde' });

    expect(event.getAttribute('href')).toBe('/app/events/ev_1');
    expect(event.querySelector('.st-crumb-name')?.textContent).toBe('Adaeze and Tunde');
    expect(event.closest('li')?.classList.contains('st-crumb-event')).toBe(true);
    expect(
      within(crumb)
        .getByRole('link', { name: i18next.t('seating.events') })
        .closest('li')
        ?.classList.contains('st-crumb-event'),
    ).toBe(false);
  });

  it('pads its list at least as wide as the desk halo, so a focused link shows it whole (sc-57088)', () => {
    const list = cssRule('.st-crumb ol', stylesheet(import.meta.dirname, 'seating.css'));
    const space = stylesheet(import.meta.dirname, '../../../tokens.css').match(
      /--spaceXs: (\d+)px;/u,
    );
    const halo = stylesheet(import.meta.dirname, '../../../components/SettingsParts.css').match(
      /--deskRing:[^;]*0 0 0 (\d+)px color-mix/u,
    );

    expect(list).toMatch(/padding: var\(--spaceXs\);/u);
    expect(list).toMatch(/margin: calc\(-1 \* var\(--spaceXs\)\);/u);
    expect(Number(space?.[1])).toBeGreaterThanOrEqual(Number(halo?.[1]));
  });
});

function furniture(sent: { line: string; body: unknown }[]) {
  return sent
    .filter((one) => one.line === 'PATCH /api/events/ev_1/seating-plan/furniture')
    .map((one) => (one.body as { items: unknown[] }).items);
}

/** Whether focus rested on the page body after any commit while watched: a hand-over must land in the commit that removes the old holder (sc-109521). */
function watchBody(): { sawBody: () => boolean } {
  let body = false;
  const watch = new MutationObserver(() => {
    if (document.activeElement == null || document.activeElement === document.body) body = true;
  });

  watch.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  return {
    sawBody: () => {
      watch.disconnect();
      return body;
    },
  };
}

function usSeating(planned: unknown, tableId?: string) {
  return json({ seating: { measurementSystem: 'us', plan: planned }, tableId });
}

describe('Moving, turning and resizing on the Floor plan (sc-5028)', () => {
  beforeAll(standInPointerEvents);

  const measure = Element.prototype.getBoundingClientRect;

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return this.matches('[data-table], [data-row], [data-seat]')
        ? new DOMRect(340, 340, 40, 40)
        : measure.call(this);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('moves a chosen table 10 cm with an arrow and 1 m with Shift, each a step with its version', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        const [item] = (body as { items: { xCm: number; yCm: number }[] }).items;

        return seating(withTables(table({ xCm: item!.xCm, yCm: item!.yCm, version: 2 })));
      },
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    const drawn = document.querySelector('[data-table="t1"]')!;

    fireEvent.keyDown(drawn, { key: 'ArrowRight' });
    expect(await screen.findByText('Saved')).toBeDefined();
    fireEvent.keyDown(drawn, { key: 'ArrowDown', shiftKey: true });

    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(furniture(sent)).toEqual([
      [{ kind: 'table', id: 't1', xCm: 1210, yCm: 900, version: 1 }],
      [{ kind: 'table', id: 't1', xCm: 1210, yCm: 1000, version: 2 }],
    ]);
    expect(screen.getByText('Table 1, 12.1 m across, 10 m down.')).toBeDefined();
  });

  it('stops an arrow at the room’s edge and sends nothing past it', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table({ xCm: 145 }))),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withTables(table({ xCm: 140, version: 2 }))),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    const drawn = document.querySelector('[data-table="t1"]')!;

    fireEvent.keyDown(drawn, { key: 'ArrowLeft' });
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect(furniture(sent)[0]).toEqual([
      { kind: 'table', id: 't1', xCm: 140, yCm: 900, version: 1 },
    ]);
    await screen.findByText('Saved');
    fireEvent.keyDown(drawn, { key: 'ArrowLeft' });
    expect(furniture(sent)).toHaveLength(1);
  });

  it('refuses a Diameter that would reach past the wall beside the field, sending nothing', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table({ xCm: 2300 }))),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    leave('Diameter', '300');
    expect(await screen.findByText('Table 1 would sit outside the room.')).toBeDefined();
    expect(screen.getByLabelText('Diameter').getAttribute('aria-invalid')).toBe('true');
    expect(furniture(sent)).toEqual([]);
  });

  it('places a table exactly from Across and Down, refusing a spot outside the room beside the field', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withTables(table({ xCm: 375, version: 2 }))),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(screen.getByLabelText('Across')).toHaveProperty('value', '12\u00a0m');

    leave('Across', '23.5');
    expect(await screen.findByText('Table 1 would sit outside the room.')).toBeDefined();
    leave('Across', 'abc');
    expect(await screen.findByText('Enter a length like 3.75 m or 375 cm.')).toBeDefined();
    expect(furniture(sent)).toEqual([]);

    leave('Across', '3.75');
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect(furniture(sent)[0]).toEqual([
      { kind: 'table', id: 't1', xCm: 375, yCm: 900, version: 1 },
    ]);
    await waitFor(() =>
      expect(screen.getByLabelText('Across')).toHaveProperty('value', '3.75\u00a0m'),
    );
  });

  it('works in feet and inches where the organisation is US customary: 3 in arrows, typed lengths and no bare numbers', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => usSeating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        const [item] = (body as { items: { xCm: number; yCm: number }[] }).items;

        return usSeating(withTables(table({ xCm: item!.xCm, yCm: item!.yCm, version: 2 })));
      },
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(screen.getByLabelText('Across')).toHaveProperty('value', '39\u00a0ft 4\u00a0in');
    expect(screen.getByLabelText('Across').getAttribute('inputmode')).toBe('text');

    leave('Down', '12');
    expect(await screen.findByText('Enter a length like 12 ft 4 in or 148 in.')).toBeDefined();
    expect(furniture(sent)).toEqual([]);

    leave('Down', '12′ 4″');
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect(furniture(sent)[0]).toEqual([
      { kind: 'table', id: 't1', xCm: 1200, yCm: 376, version: 1 },
    ]);
    await screen.findByText('Saved');

    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(furniture(sent)[1]).toEqual([
      { kind: 'table', id: 't1', xCm: 1208, yCm: 376, version: 2 },
    ]);
  });

  it('turns a long table 15° with R, duplicates it with Ctrl+D and asks before Delete', async () => {
    signedIn();
    const long = table({ shape: 'rectangular', seats: 6, widthCm: 180, lengthCm: 76 });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(long)),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withTables({ ...long, rotation: 15, version: 2 })),
      'POST /api/events/ev_1/seating-plan/tables/t1/duplicate': () =>
        seating(
          withTables(
            { ...long, rotation: 15, version: 2 },
            { ...long, id: 't2', name: 'Table 2', yCm: 1320 },
          ),
          't2',
        ),
    });

    await chooseTable('Table 1, rectangular, 0 of 6 seats taken');
    const drawn = document.querySelector('[data-table="t1"]')!;

    fireEvent.keyDown(drawn, { key: 'r' });
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect(furniture(sent)[0]).toEqual([
      { kind: 'table', id: 't1', xCm: 1200, yCm: 900, rotation: 15, version: 1 },
    ]);
    await screen.findByText('Saved');

    fireEvent.keyDown(drawn, { key: 'Delete' });
    const ask = await screen.findByRole('alertdialog');
    expect(within(ask).getByRole('button', { name: 'Delete Table 1' })).toBeDefined();
    fireEvent.keyDown(ask, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'd', ctrlKey: true });
    expect(
      await screen.findByText('Table 2 added, a copy of Table 1 with nobody seated.'),
    ).toBeDefined();
    expect(
      sent.find((one) => one.line === 'POST /api/events/ev_1/seating-plan/tables/t1/duplicate')
        ?.ifMatch,
    ).toBe('"2"');
  });

  it('does not turn a round table with R', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'R' });
    expect(furniture(sent)).toEqual([]);
  });

  it('chooses several with Shift and click, moves them as one step, and lets go with Esc', async () => {
    signedIn();
    const second = table({ id: 't2', name: 'Table 2', xCm: 600 });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second)),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withTables(table({ xCm: 1300, version: 2 }), { ...second, xCm: 700, version: 2 })),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Table 2, round, 0 of 10 seats taken' }), {
      shiftKey: true,
    });
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    expect(screen.getByText('2 tables · 0 guests seated')).toBeDefined();
    expect(
      screen.getByText('Shift and click adds or takes one away. Esc lets go of all of them.'),
    ).toBeDefined();

    fireEvent.keyDown(document.querySelector('[data-table="t2"]')!, {
      key: 'ArrowRight',
      shiftKey: true,
    });
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect(furniture(sent)[0]).toEqual([
      { kind: 'table', id: 't1', xCm: 1300, yCm: 900, version: 1 },
      { kind: 'table', id: 't2', xCm: 700, yCm: 900, version: 1 },
    ]);

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('heading', { name: '2 chosen' })).toBeNull());
    expect(document.querySelectorAll('[aria-pressed="true"][data-table]')).toHaveLength(0);
  });

  it('drags a table, snapping to the grid, and saves it on release', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        const [item] = (body as { items: { xCm: number; yCm: number }[] }).items;

        return seating(withTables(table({ xCm: item!.xCm, yCm: item!.yCm, version: 2 })));
      },
    });
    await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });
    const drawn = document.querySelector('[data-table="t1"]')!;
    const room = document.querySelector('.st-room')!;
    const at = { pointerId: 1, button: 0 };

    fireEvent.pointerDown(drawn, { ...at, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(room, { ...at, clientX: 133, clientY: 117 });
    fireEvent.pointerUp(room, { ...at, clientX: 133, clientY: 117 });
    fireEvent.click(drawn);

    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    const [moved] = furniture(sent)[0] as { xCm: number; yCm: number }[];

    expect(moved!.xCm % 10).toBe(0);
    expect(moved!.yCm % 10).toBe(0);
    expect(moved!.xCm).toBeGreaterThan(1200);
    expect(await screen.findByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();
  });

  it('outlines overlapping tables and says so in the panel', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(table(), table({ id: 't2', name: 'Table 2', xCm: 1350 }))),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(screen.getByText('Overlaps Table 2')).toBeDefined();
    expect(document.querySelectorAll('[data-table] .st-overlap')).toHaveLength(2);
  });

  it('says Saving…, then Couldn’t save and tries again, and after three tries keeps the change with Try again', async () => {
    signedIn();
    let fails = 3;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () => {
        if (fails > 0) {
          fails -= 1;
          return problem('internal', 500);
        }
        return seating(withTables(table({ xCm: 1210, version: 2 })));
      },
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    expect(await screen.findByText('Saving…')).toBeDefined();
    expect(await screen.findByText('Couldn’t save. Trying again…')).toBeDefined();
    expect(
      await screen.findByText('This change was not saved.', {}, { timeout: 6000 }),
    ).toBeDefined();
    expect(document.querySelector('.st-save')?.textContent).toContain('Try again');
    expect(document.querySelector('.st-save .st-no')).not.toBeNull();
    expect(screen.getByLabelText('Across')).toHaveProperty('value', '12.1\u00a0m');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Saved')).toBeDefined();
    expect(furniture(sent)).toHaveLength(4);
  }, 15_000);

  it('refuses a step a colleague got to first, naming them, and snaps back to where they put it', async () => {
    signedIn();
    let reads = 0;
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => {
        reads += 1;
        return seating(withTables(table(reads > 1 ? { xCm: 600, version: 2 } : {})));
      },
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        problem('precondition_failed', 412, { stale: ['t1'], changedBy: 'Bola Ade' }),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });

    const said = await screen.findByText('Bola Ade just moved Table 1. Your change was not saved.');

    expect(said.closest('.st-under-views .st-bar.is-amber')).not.toBeNull();
    expect(said.closest('.st-panel')).toBeNull();
    await waitFor(() =>
      expect(screen.getByLabelText('Across')).toHaveProperty('value', '6\u00a0m'),
    );
  });

  it('clears the refusal from the floor once the host moves again or chooses another table', async () => {
    signedIn();
    let reads = 0;
    let steps = 0;
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => {
        reads += 1;
        return seating(
          withTables(
            table(reads > 1 ? { xCm: 600, version: 2 } : {}),
            table({ id: 't2', name: 'Table 2', xCm: 2400 }),
          ),
        );
      },
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        steps += 1;
        if (steps !== 2)
          return problem('precondition_failed', 412, { stale: ['t1'], changedBy: 'Bola Ade' });
        const [item] = (body as { items: { xCm: number }[] }).items;

        return seating(
          withTables(
            table({ xCm: item!.xCm, version: 3 }),
            table({ id: 't2', name: 'Table 2', xCm: 2400 }),
          ),
        );
      },
    });
    const refusal = 'Bola Ade just moved Table 1. Your change was not saved.';

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await screen.findByText(refusal);
    await waitFor(() =>
      expect(screen.getByLabelText('Across')).toHaveProperty('value', '6\u00a0m'),
    );

    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    expect(screen.queryByText(refusal)).toBeNull();
    expect(await screen.findByText('Saved')).toBeDefined();

    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await screen.findByText(refusal);

    await chooseTable('Table 2, round, 0 of 10 seats taken');
    expect(screen.queryByText(refusal)).toBeNull();
  });

  it('sends a queued step on from the version its own earlier step saved', async () => {
    signedIn();
    let current = 1;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        const [item] = (body as { items: { xCm: number; version: number }[] }).items;

        if (item!.version !== current)
          return problem('precondition_failed', 412, { stale: ['t1'], changedBy: 'Bola Ade' });
        current += 1;
        return seating(withTables(table({ xCm: item!.xCm, version: current })));
      },
    });

    await chooseTable(TABLE_1);
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });

    expect(await screen.findByText('Saved')).toBeDefined();
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(furniture(sent).map((items) => (items as { version: number }[])[0]!.version)).toEqual([
      1, 2,
    ]);
    expect(screen.queryByText(/just moved/u)).toBeNull();
  });

  it('places by a click on the floor, snapped, and keeps placing with Place another until Esc', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(plan()),
      'POST /api/events/ev_1/seating-plan/seats': () =>
        placed(withRowsAndSeats([], [single({ xCm: 1200, yCm: 900 })]), { seatId: 's1' }),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        const [item] = (body as { items: { xCm: number; yCm: number }[] }).items;

        return seating(withRowsAndSeats([], [single({ ...item, version: 2 })]));
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add seat' }));
    expect(screen.getByRole('checkbox', { name: 'Place another' })).toHaveProperty('checked', true);
    const floor = document.querySelector('.st-floor')!;

    fireEvent.pointerDown(floor, { pointerId: 1, button: 0, clientX: 203, clientY: 147 });
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    const [put] = furniture(sent)[0] as { xCm: number; yCm: number }[];

    expect([put!.xCm % 10, put!.yCm % 10]).toEqual([0, 0]);
    expect(
      screen.getByText('Click the floor to place a seat. It snaps to the grid. Esc stops.'),
    ).toBeDefined();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: 'Place another' })).toBeNull(),
    );
  });

  describe('the placing preview (sc-224200)', () => {
    const AT = { pointerId: 1, button: 0, clientX: 203, clientY: 147 };
    const room = () => document.querySelector<SVGSVGElement>('.st-room')!;
    const preview = () => document.querySelector('.st-placing');
    const hover = (clientX: number, clientY: number) =>
      fireEvent.pointerMove(room(), { pointerId: 1, clientX, clientY });
    const shape = (holder: Element | null) =>
      [...(holder?.querySelectorAll('.st-body, .st-chair, .st-row-tab') ?? [])].map((one) =>
        ['cx', 'cy', 'r', 'x', 'y', 'width', 'height', 'transform']
          .map((name) => one.getAttribute(name))
          .join(' '),
      );

    const added = {
      'POST /api/events/ev_1/seating-plan/tables': (body: unknown) => {
        const { shape: kind } = body as { shape: 'round' | 'rectangular' | 'head' | 'cocktail' };

        return seating(withTables(table({ ...TABLE_DEFAULTS[kind], shape: kind })), 't1');
      },
      'POST /api/events/ev_1/seating-plan/rows': () =>
        placed(withRowsAndSeats([row()], []), { rowId: 'r1' }),
      'POST /api/events/ev_1/seating-plan/seats': () =>
        placed(withRowsAndSeats([], [single()]), { seatId: 's1' }),
      'PATCH /api/events/ev_1/seating-plan/furniture': () => new Promise<Response>(() => undefined),
    };

    it.each([
      ['Add table', 0, false],
      ['Add table', 1, true],
      ['Add table', 2, false],
      ['Add table', 3, true],
      ['Add row', null, true],
      ['Add seat', null, false],
    ] as const)(
      'shows %s %s where the click puts it, same shape and size, grid off %s',
      async (button, kind, free) => {
        signedIn();
        const sent = await onSeating({
          'GET /api/events/ev_1/seating-plan': () => seating(plan()),
          ...added,
        });

        fireEvent.click(await screen.findByRole('button', { name: button }));
        if (kind != null) fireEvent.click(screen.getAllByRole('menuitem')[kind]!);
        if (free) fireEvent.click(screen.getByRole('switch', { name: 'Snap to grid' }));
        expect(preview()).toBeNull();
        hover(AT.clientX, AT.clientY);
        const shown = shape(preview());

        expect(shown.length).toBeGreaterThan(0);
        expect(preview()?.getAttribute('aria-hidden')).toBe('true');
        expect(preview()?.querySelector('[role], [tabindex], [aria-label]')).toBeNull();
        fireEvent.pointerDown(room(), AT);
        expect(preview()).toBeNull();
        await waitFor(() => expect(furniture(sent)).toHaveLength(1));
        await waitFor(() => expect(shape(document.querySelector('.st-movable'))).toEqual(shown));
        const [put] = furniture(sent)[0] as { xCm: number }[];

        expect(put!.xCm % 10 === 0).toBe(!free);
        expect(preview()).toBeNull();
        hover(AT.clientX + 200, AT.clientY + 200);
        expect(preview()).not.toBeNull();
        expect(sent.filter((one) => one.line.startsWith('POST'))).toHaveLength(1);
      },
    );

    it('hides off the floor, past the walls and once placing stops, and adds nothing there', async () => {
      signedIn();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
        ...added,
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Add seat' }));
      hover(203, 147);
      expect(preview()).not.toBeNull();
      fireEvent.pointerOut(room(), { pointerId: 1, relatedTarget: document.body });
      expect(preview()).toBeNull();
      hover(2, 2);
      expect(preview()).toBeNull();
      fireEvent.pointerDown(room(), { ...AT, clientX: 2, clientY: 2 });
      hover(203, 147);
      expect(preview()).not.toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Stop placing' }));
      expect(preview()).toBeNull();
      hover(203, 147);
      expect(preview()).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Add row' }));
      expect(preview()).toBeNull();
      hover(203, 147);
      expect(preview()).not.toBeNull();
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(preview()).toBeNull());
      expect(document.querySelectorAll('.st-movable')).toHaveLength(1);
      expect(sent.some((one) => one.line.startsWith('POST'))).toBe(false);
    });

    it('shows no preview under a finger', async () => {
      signedIn();
      await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Add seat' }));
      fireEvent.pointerMove(room(), {
        pointerId: 1,
        pointerType: 'touch',
        clientX: AT.clientX,
        clientY: AT.clientY,
      });
      expect(preview()).toBeNull();
      hover(AT.clientX, AT.clientY);
      expect(preview()).not.toBeNull();
    });

    it('places on a table and a room feature without choosing either', async () => {
      signedIn();
      const stage = {
        id: 'f1',
        kind: 'stage',
        name: null,
        shape: 'rectangle',
        widthCm: 600,
        lengthCm: 300,
        rotation: 0,
        xCm: 400,
        yCm: 300,
        version: 1,
        changedBy: null,
      };
      const withStage = { ...withTables(table()), features: [stage] };
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withStage),
        ...added,
        'POST /api/events/ev_1/seating-plan/seats': () =>
          placed({ ...withStage, singleSeats: [single()] }, { seatId: 's1' }),
        'PATCH /api/events/ev_1/seating-plan/furniture': () =>
          seating({ ...withStage, singleSeats: [single({ version: 2 })] }),
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Add seat' }));
      const posts = () => sent.filter((one) => one.line.startsWith('POST'));

      for (const [count, selector] of [
        [1, '[data-table="t1"]'],
        [2, '[data-feature="f1"]'],
      ] as const) {
        const target = document.querySelector(selector)!;

        fireEvent.pointerDown(target, { ...AT, clientX: 300, clientY: 300 });
        expect(fireEvent.mouseDown(target, { button: 0 })).toBe(false);
        fireEvent.click(target, { detail: 1 });
        await waitFor(() => expect(posts()).toHaveLength(count));
        expect(document.querySelector(selector)?.getAttribute('aria-pressed')).toBe('false');
      }
      expect(document.querySelector('.st-handle-hit')).toBeNull();
    });

    it('keeps a second click clear of the first while that one is still being added', async () => {
      signedIn();
      await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(plan()),
        ...added,
        'POST /api/events/ev_1/seating-plan/tables': () => new Promise<Response>(() => undefined),
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Add table' }));
      fireEvent.click(screen.getAllByRole('menuitem')[0]!);
      hover(300, 300);
      const first = shape(preview());

      expect(preview()?.textContent).toContain('Table 1');
      fireEvent.pointerDown(room(), { ...AT, clientX: 300, clientY: 300 });
      hover(300, 300);
      expect(shape(preview())).not.toEqual(first);
      expect(preview()?.textContent).toContain('Table 2');
    });

    it('shows a viewer no preview', async () => {
      signedIn();
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) }, [
        'events.read',
        'seating.read',
      ]);
      await waitFor(() => expect(document.querySelector('[data-table="t1"]')).not.toBeNull());
      hover(203, 147);
      expect(preview()).toBeNull();
      expect(screen.queryByRole('button', { name: 'Add table' })).toBeNull();
    });
  });

  it.each([
    ['Add table', 0, 'round table'],
    ['Add table', 1, 'rectangular table'],
    ['Add table', 2, 'head table'],
    ['Add table', 3, 'cocktail table'],
    ['Add row', null, 'row'],
    ['Add seat', null, 'seat'],
  ] as const)(
    'names the grid only while Snap to grid is on: %s %s, a %s (sc-215443)',
    async (button, shape, what) => {
      signedIn();
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });

      fireEvent.click(await screen.findByRole('button', { name: button }));
      if (shape != null) fireEvent.click(screen.getAllByRole('menuitem')[shape]!);
      const bar = document.querySelector('.is-placing');
      const line = () => bar?.querySelector('p')?.textContent;
      const withGrid = `Click the floor to place a ${what}. It snaps to the grid. Esc stops.`;
      const snap = screen.getByRole('switch', { name: 'Snap to grid' });

      expect(bar?.getAttribute('role')).toBe('status');
      expect(line()).toBe(withGrid);
      fireEvent.click(snap);
      expect(line()).toBe(`Click the floor to place a ${what}. Esc stops.`);
      fireEvent.click(snap);
      expect(line()).toBe(withGrid);
      expect(document.querySelector('.is-placing')).toBe(bar);
    },
  );

  it('keeps the placing bar in reading order: its words, Place at the centre, Stop placing', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(plan()),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add seat' }));
    const body = screen.getByRole('button', { name: 'Stop placing' }).closest('.st-bar-body');
    const order = [...(body?.querySelectorAll('p, button') ?? [])].map((node) =>
      node.tagName === 'P' ? 'words' : node.textContent,
    );

    expect(order).toEqual(['words', 'Place at the centre', 'Stop placing']);
  });

  it('offers Snap to grid, on at first, and none of this without seating.manage', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });
    const snap = await screen.findByRole('switch', { name: 'Snap to grid' });

    expect(snap.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(snap);
    expect(snap.getAttribute('aria-checked')).toBe('false');
  });

  it('moves nothing for a viewer, and shows no handles or Snap to grid', async () => {
    signedIn();
    const sent = await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    expect(screen.queryByRole('switch', { name: 'Snap to grid' })).toBeNull();
    expect(document.querySelector('.st-handle-hit')).toBeNull();
    expect(screen.queryByLabelText('Across')).toBeNull();
    expect(furniture(sent)).toEqual([]);
  });

  it('gives a chosen table 44 px handles and resizes it from one, saved on release', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        const [item] = (body as { items: { widthCm: number }[] }).items;

        return seating(
          withTables(table({ widthCm: item!.widthCm, lengthCm: item!.widthCm, version: 2 })),
        );
      },
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    const hits = document.querySelectorAll('.st-handle-hit');

    expect(hits).toHaveLength(4);
    expect([hits[0]!.getAttribute('width'), hits[0]!.getAttribute('height')]).toEqual(['44', '44']);
    const room = document.querySelector('.st-room')!;
    const at = { pointerId: 2, button: 0 };

    fireEvent.pointerDown(hits[2]!, { ...at, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(room, { ...at, clientX: 400, clientY: 300 });
    fireEvent.pointerUp(room, { ...at, clientX: 400, clientY: 300 });

    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    const [sized] = furniture(sent)[0] as { widthCm: number; lengthCm: number }[];

    expect(sized!.widthCm).toBe(sized!.lengthCm);
    expect(sized!.widthCm % 10).toBe(0);
  });

  it('moves a chosen long table pressed at its middle, though its s handle’s target covers it', async () => {
    signedIn();
    const long = { shape: 'rectangular', seats: 6, widthCm: 240, lengthCm: 80 };
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(long))),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        const [item] = (body as { items: { xCm: number; yCm: number }[] }).items;

        return seating(withTables(table({ ...long, xCm: item!.xCm, yCm: item!.yCm, version: 2 })));
      },
    });

    await chooseTable('Table 1, rectangular, 0 of 6 seats taken');
    const middle = (name: string) => {
      const hit = document.querySelector(`.st-handle-hit[data-handle="${name}"]`)!;

      return [Number(hit.getAttribute('x')) + 22, Number(hit.getAttribute('y')) + 22];
    };
    const [x, north] = middle('n');
    const [, south] = middle('s');
    const at = { pointerId: 3, button: 0, clientX: x!, clientY: (north! + south!) / 2 };
    const room = document.querySelector('.st-room')!;

    fireEvent.pointerDown(document.querySelector('.st-handle-hit[data-handle="s"]')!, at);
    fireEvent.pointerMove(room, { ...at, clientX: at.clientX + 40, clientY: at.clientY + 30 });
    fireEvent.pointerUp(room, { ...at, clientX: at.clientX + 40, clientY: at.clientY + 30 });

    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    const [moved] = furniture(sent)[0] as Record<string, number>[];

    expect([moved!.xCm, moved!.yCm]).not.toEqual([1200, 900]);
    expect(moved).not.toHaveProperty('widthCm');
    expect(moved).not.toHaveProperty('lengthCm');
  });

  it('moves a table by arrow straight after a click chooses it, focus staying on the table', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withTables(table({ xCm: 1210, version: 2 }))),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    await waitFor(() => expect(document.activeElement?.getAttribute('data-table')).toBe('t1'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });

    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect(furniture(sent)[0]).toEqual([
      { kind: 'table', id: 't1', xCm: 1210, yCm: 900, version: 1 },
    ]);
  });

  it('stops placing a table picked from Add table’s menu with one Esc', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });

    fireEvent.click(await screen.findByRole('button', { name: 'Add table' }));
    const menu = screen.getByRole('menu', { name: 'Add table' });

    fireEvent.click(within(menu).getAllByRole('menuitem')[0]!);
    await screen.findByRole('checkbox', { name: 'Place another' });
    fireEvent.keyDown(document.body, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: 'Place another' })).toBeNull(),
    );
  });

  it('reads Saved from the moment the plan opens for a host who can arrange it, and nothing for a viewer', async () => {
    signedIn();
    const { unmount } = await onSeatingMounted({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });
    expect(document.querySelector('.st-save')?.textContent).toBe('Saved');
    expect(document.querySelector('.st-save .desk-mark.is-yes')).not.toBeNull();
    unmount();

    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );
    await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });
    expect(document.querySelector('.st-save')).toBeNull();
  });
});

describe('A press where a short table’s handle targets overlap (sc-5028)', () => {
  const long = table({ shape: 'rectangular', seats: 6, widthCm: 240, lengthCm: 80 }) as never;

  it('moves the table from its middle, though the n and s targets cover it', () => {
    expect(pressedHandle(long, 's', [0, 5])).toBeNull();
    expect(pressedHandle(long, 'n', [-30, -8])).toBeNull();
  });

  it('gives the drawn e handle to e, and each corner to its corner', () => {
    expect(pressedHandle(long, 'se', [120, 4])).toBe('e');
    expect(pressedHandle(long, 'e', [118, 36])).toBe('se');
    expect(pressedHandle(long, 'w', [-121, -38])).toBe('nw');
    expect(pressedHandle(long, 'sw', [-119, 2])).toBe('w');
  });

  it('keeps the edge handle a press near the edge’s middle meant', () => {
    expect(pressedHandle(long, 'n', [3, -42])).toBe('n');
  });
});

describe('The keys strip and the overlap line in the viewer’s language (sc-56839)', () => {
  const near = withTables(
    table(),
    table({ id: 't2', name: 'Table 2', xCm: 1350 }),
    table({ id: 't3', name: 'Table 3', xCm: 1050 }),
    table({ id: 't4', name: 'Table 4', yCm: 1050 }),
  );
  const firstOf = (count: number) =>
    ({ ...near, tables: near.tables.slice(0, count + 1) }) as unknown as SeatingPlan;

  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
  });

  it('names the keys as the catalogue does', async () => {
    const { container } = render(<KeysStrip system="metric" />);
    const keys = () => [...container.querySelectorAll('kbd')].map((key) => key.textContent);

    expect(keys()).toEqual(['← ↑ → ↓', 'Shift', 'R', 'Ctrl D', 'Delete', 'Ctrl Z', 'Esc']);

    i18next.addResourceBundle(
      'fr',
      'translation',
      {
        seating: { keyName: { shift: 'Maj', delete: 'Suppr', esc: 'Échap', ctrl: 'Ctrl' } },
      },
      true,
      true,
    );
    try {
      await act(() => i18next.changeLanguage('fr'));
      expect(keys()).toEqual(['← ↑ → ↓', 'Maj', 'R', 'Ctrl D', 'Suppr', 'Ctrl Z', 'Échap']);
    } finally {
      i18next.addResourceBundle('fr', 'translation', fr, true, true);
    }
  });

  it('joins one, two and three overlapping names as a list in English', () => {
    const line = (count: number) =>
      render(<Overlaps plan={firstOf(count)} id="t1" />).container.textContent;

    expect(line(1)).toBe('Overlaps Table 2');
    expect(line(2)).toBe('Overlaps Table 2 and Table 3');
    expect(line(3)).toBe('Overlaps Table 2, Table 3 and Table 4');
  });

  it('joins them with the language’s own word in Spanish', async () => {
    await act(() => i18next.changeLanguage('es'));
    const line = (count: number) =>
      render(<Overlaps plan={firstOf(count)} id="t1" />).container.textContent;

    expect(line(1)).toBe('Se solapa con Table 2');
    expect(line(2)).toBe('Se solapa con Table 2 y Table 3');
    expect(line(3)).toBe('Se solapa con Table 2, Table 3 y Table 4');
  });

  it('says nothing for an item that overlaps nothing', () => {
    expect(render(<Overlaps plan={firstOf(0)} id="t1" />).container.textContent).toBe('');
  });
});

describe('Choosing many and the Selection tools (sc-4717)', () => {
  beforeAll(standInPointerEvents);

  const TABLE_2 = 'Table 2, round, 0 of 10 seats taken';
  const second = (more: Record<string, unknown> = {}) =>
    table({ id: 't2', name: 'Table 2', xCm: 600, ...more });

  function stepLine(): string {
    return document.querySelector('.st-under-views .st-bar p')?.textContent ?? '';
  }

  function heard(): string {
    return document.querySelector('p.visually-hidden[aria-live]')?.textContent ?? '';
  }

  function panel() {
    return within(document.querySelector<HTMLElement>('.st-panel')!);
  }

  function posted(sent: { line: string; body: unknown }[], path: string) {
    return sent
      .filter((one) => one.line.endsWith(`/seating-plan/furniture/${path}`))
      .map((one) => (one.body as { items: unknown[] }).items);
  }

  async function chooseBoth(): Promise<void> {
    await chooseTable(TABLE_1);
    fireEvent.click(screen.getByRole('button', { name: TABLE_2 }), { shiftKey: true });
    await screen.findByRole('heading', { level: 2, name: '2 chosen' });
  }

  it('chooses every item a box on the floor touches, and Shift adds a second box to the first', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
    });
    await screen.findByRole('button', { name: TABLE_1 });
    const floor = document.querySelector('.st-floor')!;
    const at = (id: string) => {
      const body = document.querySelector(`[data-table="${id}"] .st-body`)!;

      return [Number(body.getAttribute('cx')), Number(body.getAttribute('cy'))] as const;
    };
    const [x1, y1] = at('t1');
    const [x2] = at('t2');
    const pointer = { button: 0, pointerId: 1 };

    fireEvent.pointerDown(floor, { ...pointer, clientX: x2 - 4, clientY: y1 - 4 });
    fireEvent.pointerMove(window, { ...pointer, clientX: x2 + 4, clientY: y1 + 4 });
    expect(document.querySelector('.st-box-drawn')).not.toBeNull();
    fireEvent.pointerUp(window, { ...pointer, clientX: x2 + 4, clientY: y1 + 4 });
    expect(await screen.findByRole('heading', { level: 2, name: 'Table 2' })).toBeDefined();
    expect(document.querySelector('.st-box-drawn')).toBeNull();

    fireEvent.pointerDown(floor, { ...pointer, clientX: x1 - 4, clientY: y1 - 4, shiftKey: true });
    fireEvent.pointerMove(window, { ...pointer, clientX: x1 + 4, clientY: y1 + 4 });
    fireEvent.pointerUp(window, { ...pointer, clientX: x1 + 4, clientY: y1 + 4 });
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
  });

  it('chooses all with Select all and Ctrl+A, and all of a kind from its menu', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
    });
    await screen.findByRole('button', { name: TABLE_1 });

    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('heading', { name: '2 chosen' })).toBeNull());

    fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });

    const kinds = screen.getByRole('button', { name: 'Select all of a kind' });

    fireEvent.click(kinds);
    expect(kinds.getAttribute('aria-expanded')).toBe('true');
    const menu = within(screen.getByRole('menu', { name: 'Select all of a kind' }));

    expect(menu.getByRole('menuitem', { name: /^Rows/u })).toHaveProperty('disabled', true);
    expect(menu.getByRole('menuitem', { name: /^Rows/u }).textContent).toBe('RowsNone');
    fireEvent.click(menu.getByRole('menuitem', { name: /^Round tables/u }));
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('adds by a click while Add to choice is on, shows its rules, and Esc turns it off before letting go', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
    });
    await screen.findByRole('button', { name: TABLE_1 });
    const add = screen.getByRole('button', { name: 'Add to choice' });

    fireEvent.click(add);
    expect(add.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('note', { name: 'While Add to choice is on' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: TABLE_1 }));
    fireEvent.click(screen.getByRole('button', { name: TABLE_2 }));
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    expect(
      screen.getByText(
        'Esc turns Add to choice off and keeps these chosen. Esc again lets go of them.',
      ),
    ).toBeDefined();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(add.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('heading', { name: '2 chosen' })).toBeNull());
  });

  it('takes a chosen item out, adds what a box touches and keeps the choice on empty floor, while Add to choice is on', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(table(), second(), table({ id: 't3', name: 'Table 3', xCm: 1800 }))),
    });
    await screen.findByRole('button', { name: TABLE_1 });
    const TABLE_3 = 'Table 3, round, 0 of 10 seats taken';

    fireEvent.click(screen.getByRole('button', { name: 'Add to choice' }));
    fireEvent.click(screen.getByRole('button', { name: TABLE_1 }));
    fireEvent.click(screen.getByRole('button', { name: TABLE_2 }));
    fireEvent.click(screen.getByRole('button', { name: TABLE_3 }));
    expect(await screen.findByRole('heading', { level: 2, name: '3 chosen' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: TABLE_3 }));
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();

    const floor = document.querySelector('.st-floor')!;

    fireEvent.click(floor);
    expect(screen.getByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();

    const body = document.querySelector('[data-table="t3"] .st-body')!;
    const [x, y] = [Number(body.getAttribute('cx')), Number(body.getAttribute('cy'))];
    const pointer = { button: 0, pointerId: 1 };

    fireEvent.pointerDown(floor, { ...pointer, clientX: x - 4, clientY: y - 4 });
    fireEvent.pointerMove(window, { ...pointer, clientX: x + 4, clientY: y + 4 });
    fireEvent.pointerUp(window, { ...pointer, clientX: x + 4, clientY: y + 4 });
    expect(await screen.findByRole('heading', { level: 2, name: '3 chosen' })).toBeDefined();
  });

  it('adds and takes out by Enter and Space while Add to choice is on, and by Shift+Enter and Shift+Space while it is off', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(table(), second(), table({ id: 't3', name: 'Table 3', xCm: 1800 }))),
    });
    await screen.findByRole('button', { name: TABLE_1 });
    const TABLE_3 = 'Table 3, round, 0 of 10 seats taken';
    const item = (name: string) => screen.getByRole('button', { name });
    const space = (name: string, shiftKey = false) => {
      act(() => item(name).focus());
      fireEvent.keyDown(item(name), { key: ' ', shiftKey });
      fireEvent.keyUp(item(name), { key: ' ', shiftKey });
    };

    fireEvent.click(screen.getByRole('button', { name: 'Add to choice' }));
    fireEvent.keyDown(item(TABLE_1), { key: 'Enter' });
    space(TABLE_2);
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    fireEvent.keyDown(item(TABLE_3), { key: 'Enter' });
    expect(await screen.findByRole('heading', { level: 2, name: '3 chosen' })).toBeDefined();
    space(TABLE_3);
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    fireEvent.keyDown(item(TABLE_3), { key: 'Enter', shiftKey: true });
    expect(await screen.findByRole('heading', { level: 2, name: '3 chosen' })).toBeDefined();
    space(TABLE_1, true);
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();

    fireEvent.keyDown(item(TABLE_1), { key: 'Enter' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();
  });

  it('aligns as one step that Undo puts back, announcing each once it is saved', async () => {
    signedIn();
    let steps = 0;
    let answer: (response: Response) => void = () => {};
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        new Promise<Response>((done) => {
          steps += 1;
          answer = done;
        }),
    });

    await chooseBoth();
    expect(panel().getByRole('button', { name: 'Across' })).toHaveProperty('disabled', true);
    expect(panel().getByText('Choose 3 or more to space evenly.')).toBeDefined();
    fireEvent.click(panel().getByRole('button', { name: 'Left' }));
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect(furniture(sent)[0]).toEqual([
      { kind: 'table', id: 't1', xCm: 600, yCm: 900, version: 1 },
      { kind: 'table', id: 't2', xCm: 600, yCm: 900, version: 1 },
    ]);
    expect(heard()).toBe('');
    expect(stepLine()).toBe('');
    answer(seating(withTables(table({ xCm: 600, version: 2 }), second({ version: 2 }))));
    await waitFor(() => expect(heard()).toBe('2 tables lined up on their left edges.'));
    expect(stepLine()).toBe('2 tables lined up on their left edges.');
    expect(lineUndo().closest('.st-bar-body')?.querySelector('p')?.textContent).toBe(
      '2 tables lined up on their left edges.',
    );

    fireEvent.click(lineUndo());
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(furniture(sent)[1]).toEqual([
      { kind: 'table', id: 't1', xCm: 1200, yCm: 900, version: 2 },
    ]);
    expect(heard()).toBe('2 tables lined up on their left edges.');
    expect(stepLine()).toBe('2 tables lined up on their left edges.');
    expect(lineUndo()).toBeDefined();
    answer(seating(withTables(table({ version: 3 }), second({ version: 3 }))));
    await waitFor(() => expect(stepLine()).toBe('Undone. Everything is back as it was.'));
    expect(heard()).toBe('');
    expect(lineUndoOrNull()).toBeNull();
    expect(steps).toBe(2);
  });

  it("records Align as one history step: the status line's Undo is the history's, then Redo offers it again (sc-5029)", async () => {
    signedIn();
    let version = 1;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        version += 1;
        const items = (body as { items: { id: string; xCm: number }[] }).items;
        const at = (id: string, xCm: number) => items.find((one) => one.id === id)?.xCm ?? xCm;

        return seating(
          withTables(
            table({ xCm: at('t1', 1200), version }),
            second({ xCm: at('t2', 600), version }),
          ),
        );
      },
    });
    const history = (name: 'Undo' | 'Redo') =>
      screen
        .getAllByRole('button', { name })
        .find((button) => button.closest('.st-history') != null)!
        .getAttribute('aria-disabled');

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Left' }));
    await findLineUndo();
    expect(history('Undo')).toBe('false');

    fireEvent.click(lineUndo());
    await waitFor(() => expect(stepLine()).toBe('Undone. Everything is back as it was.'));
    expect(history('Undo')).toBe('true');
    expect(history('Redo')).toBe('false');

    fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true });
    await waitFor(() => expect(furniture(sent)).toHaveLength(3));
    expect(furniture(sent)[2]).toEqual([
      { kind: 'table', id: 't1', xCm: 600, yCm: 900, version: 3 },
    ]);
    await waitFor(() => expect(history('Undo')).toBe('false'));
  });

  describe('each tool as one history step (sc-5029)', () => {
    const history = (name: 'Undo' | 'Redo') =>
      screen
        .getAllByRole('button', { name })
        .find((button) => button.closest('.st-history') != null)!;
    const disabled = (name: 'Undo' | 'Redo') => history(name).getAttribute('aria-disabled');
    const sections = [{ id: 's1', name: 'Terrace', colour: 'teal' }];

    function room(start: ReturnType<typeof table>[]) {
      let now = start;
      const answer = () => seating({ ...withTables(...now), sections: plan(sections).sections });
      const change = (body: unknown) => {
        const items = (body as { items: ({ id: string } & Record<string, unknown>)[] }).items;

        now = now.map((one) => {
          const to = items.find((item) => item.id === one.id);

          if (to == null) return one;
          const { kind: _kind, version: _version, ...rest } = to;

          return { ...one, ...rest, version: one.version + 1 };
        });
        return answer();
      };

      return {
        'GET /api/events/ev_1/seating-plan': answer,
        'PATCH /api/events/ev_1/seating-plan/furniture': change,
        'PATCH /api/events/ev_1/seating-plan/furniture/names': change,
        'PATCH /api/events/ev_1/seating-plan/furniture/sections': change,
      };
    }

    function sentTo(sent: { line: string; body: unknown }[], path: string) {
      return sent
        .filter((one) => one.line === `PATCH /api/events/ev_1/seating-plan/furniture${path}`)
        .map((one) => (one.body as { items: unknown[] }).items);
    }

    const third = () => table({ id: 't3', name: 'Table 3', xCm: 1800, yCm: 300 });

    async function chooseAll(): Promise<void> {
      await screen.findByRole('button', { name: TABLE_1 });
      fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
      await screen.findByRole('heading', { level: 2, name: '3 chosen' });
    }

    async function undoThenRedo(): Promise<void> {
      await waitFor(() => expect(disabled('Undo')).toBe('false'));
      fireEvent.click(history('Undo'));
      await screen.findByText('Undone. Everything is back as it was.');
      await waitFor(() => expect(disabled('Redo')).toBe('false'));
      expect(disabled('Undo')).toBe('true');
      fireEvent.click(history('Redo'));
      await screen.findByText('Redone.');
      await waitFor(() => expect(disabled('Undo')).toBe('false'));
      expect(disabled('Redo')).toBe('true');
    }

    it('undoes Space evenly, sending each table back, and Redo spaces them again', async () => {
      signedIn();
      const sent = await onSeating(room([table({ xCm: 300 }), second({ xCm: 600 }), third()]));

      await chooseAll();
      fireEvent.click(panel().getByRole('button', { name: 'Across' }));
      await waitFor(() => expect(sentTo(sent, '')).toHaveLength(1));
      const [spaced] = sentTo(sent, '');

      await undoThenRedo();
      const [, back, again] = sentTo(sent, '');

      expect(back).toEqual([expect.objectContaining({ id: 't2', xCm: 600, version: 2 })]);
      expect(again).toEqual([
        expect.objectContaining({
          id: 't2',
          xCm: (spaced as { id: string; xCm: number }[]).find((one) => one.id === 't2')!.xCm,
          version: 3,
        }),
      ]);
    });

    it('undoes Arrange in a grid, sending each table back, and Redo arranges them again', async () => {
      signedIn();
      const sent = await onSeating(room([table(), second(), third()]));

      await chooseAll();
      fireEvent.click(panel().getByRole('button', { name: 'Arrange in a grid' }));
      fireEvent.change(panel().getByLabelText('Columns'), { target: { value: '3' } });
      fireEvent.change(panel().getByLabelText('Gap (m)'), { target: { value: '1' } });
      fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
      await waitFor(() => expect(sentTo(sent, '')).toHaveLength(1));
      type Sent = { id: string; version?: number } & Record<string, unknown>;
      const arranged = sentTo(sent, '')[0] as Sent[];

      await undoThenRedo();
      const [, back, again] = sentTo(sent, '') as Sent[][];
      const moved = arranged.map((one) => one.id);

      expect(back!.map((one) => one.id).sort()).toEqual([...moved].sort());
      expect(back).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: 't1', xCm: 1200, yCm: 900 }),
          expect.objectContaining({ id: 't3', xCm: 1800, yCm: 300 }),
        ]),
      );
      expect(again!.map(({ version: _version, ...one }) => one)).toEqual(
        arranged.map(({ version: _version, ...one }) => one),
      );
    });

    it('undoes Renumber by sending the old names back, and Redo sends the new ones again', async () => {
      signedIn();
      const sent = await onSeating(room([table(), second()]));

      await chooseBoth();
      fireEvent.click(panel().getByRole('button', { name: 'Renumber' }));
      fireEvent.change(panel().getByLabelText('Start at'), { target: { value: '5' } });
      fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
      await waitFor(() => expect(sentTo(sent, '/names')).toHaveLength(1));

      await undoThenRedo();
      const [, back, again] = sentTo(sent, '/names');

      expect(back).toEqual(
        expect.arrayContaining([
          { id: 't1', name: 'Table 1', version: 2 },
          { id: 't2', name: 'Table 2', version: 2 },
        ]),
      );
      expect(again).toEqual(
        expect.arrayContaining([
          { id: 't2', name: 'Table 5', version: 3 },
          { id: 't1', name: 'Table 6', version: 3 },
        ]),
      );
      expect(sentTo(sent, '')).toEqual([]);
    });

    it('undoes Section by sending each table back to no section, and Redo puts them in again', async () => {
      signedIn();
      const sent = await onSeating(room([table(), second()]));

      await chooseBoth();
      fireEvent.click(panel().getByRole('button', { name: 'Section' }));
      fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
      await waitFor(() => expect(sentTo(sent, '/sections')).toHaveLength(1));

      await undoThenRedo();
      const [, back, again] = sentTo(sent, '/sections');

      expect(back).toEqual(
        expect.arrayContaining([
          { kind: 'table', id: 't1', version: 2, sectionId: null },
          { kind: 'table', id: 't2', version: 2, sectionId: null },
        ]),
      );
      expect(again).toEqual(
        expect.arrayContaining([
          { kind: 'table', id: 't1', version: 3, sectionId: 's1' },
          { kind: 'table', id: 't2', version: 3, sectionId: 's1' },
        ]),
      );
      expect(sentTo(sent, '')).toEqual([]);
    });
  });

  describe('only what the plan shows is kept on this device (sc-5029)', () => {
    const sections = [{ id: 's1', name: 'Terrace', colour: 'teal' }];
    const shown = (...tables: ReturnType<typeof table>[]) =>
      seating({ ...withTables(...tables), sections: plan(sections).sections });
    const undo = () =>
      screen
        .getAllByRole('button', { name: 'Undo' })
        .find((button) => button.closest('.st-history') != null)!;

    beforeEach(() => localStorage.clear());
    afterEach(() => localStorage.clear());

    async function reloadOffers(get: () => Response): Promise<string | null> {
      vi.restoreAllMocks();
      signedIn();
      await onSeating({ 'GET /api/events/ev_1/seating-plan': get });
      await waitFor(() => expect(document.querySelector('.st-history')).not.toBeNull());
      return screen.queryByRole('button', { name: 'Restore' }) == null
        ? null
        : (screen.getByText(/was not saved\.$/u).textContent ?? '');
    }

    async function placeOne(): Promise<void> {
      fireEvent.click(await screen.findByRole('button', { name: 'Add table' }));
      fireEvent.click(
        within(screen.getByRole('menu', { name: 'Add table' })).getAllByRole('menuitem')[0]!,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Place at the centre' }));
    }

    it.each([
      {
        tool: 'Duplicate',
        line: 'POST /api/events/ev_1/seating-plan/furniture/duplicate',
        use: () => fireEvent.click(panel().getByRole('button', { name: 'Duplicate' })),
      },
      {
        tool: 'Renumber',
        line: 'PATCH /api/events/ev_1/seating-plan/furniture/names',
        use: () => {
          fireEvent.click(panel().getByRole('button', { name: 'Renumber' }));
          fireEvent.change(panel().getByLabelText('Start at'), { target: { value: '5' } });
          fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
        },
      },
      {
        tool: 'Section',
        line: 'PATCH /api/events/ev_1/seating-plan/furniture/sections',
        use: () => {
          fireEvent.click(panel().getByRole('button', { name: 'Section' }));
          fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
        },
      },
    ])(
      'keeps nothing of a $tool that fails to save',
      async ({ line, use }) => {
        signedIn();
        const get = () => shown(table(), second());
        const first = await onSeatingMounted({
          'GET /api/events/ev_1/seating-plan': get,
          [line]: () => problem('internal', 500),
        });

        await chooseBoth();
        use();
        expect(
          await screen.findByText('This change was not saved.', {}, { timeout: 6000 }),
        ).toBeDefined();
        expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
        expect(undo().getAttribute('aria-disabled')).toBe('true');
        first.unmount();
        expect(await reloadOffers(get)).toBeNull();
      },
      15_000,
    );

    it('keeps nothing of an add that fails to save', async () => {
      signedIn();
      const get = () => shown();
      const first = await onSeatingMounted({
        'GET /api/events/ev_1/seating-plan': get,
        'POST /api/events/ev_1/seating-plan/tables': () => problem('internal', 500),
      });

      await placeOne();
      expect(
        await screen.findByText('This change was not saved.', {}, { timeout: 6000 }),
      ).toBeDefined();
      expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
      expect(undo().getAttribute('aria-disabled')).toBe('true');
      first.unmount();
      expect(await reloadOffers(get)).toBeNull();
    }, 15_000);

    it('keeps a Space evenly that fails to save across a reload', async () => {
      signedIn();
      const get = () =>
        shown(
          table({ xCm: 300 }),
          second({ xCm: 600 }),
          table({ id: 't3', name: 'Table 3', xCm: 1800, yCm: 300 }),
        );
      const first = await onSeatingMounted({
        'GET /api/events/ev_1/seating-plan': get,
        'PATCH /api/events/ev_1/seating-plan/furniture': () => problem('internal', 500),
      });

      await screen.findByRole('button', { name: TABLE_1 });
      fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
      await screen.findByRole('heading', { level: 2, name: '3 chosen' });
      fireEvent.click(panel().getByRole('button', { name: 'Across' }));
      await screen.findByText('This change was not saved.', {}, { timeout: 6000 });
      expect(keptSteps('ev_1', 'u_folake')).toHaveLength(1);
      expect(keptSteps('ev_1', 'u_folake')[0]!.items).toEqual([
        expect.objectContaining({ id: 't1', xCm: 300 }),
        expect.objectContaining({ id: 't2', xCm: 1050 }),
        expect.objectContaining({ id: 't3', xCm: 1800 }),
      ]);
      first.unmount();
      expect(await reloadOffers(get)).toBe('1 change was not saved.');
    }, 15_000);

    it('keeps the move of an add that saved when the move to its spot fails', async () => {
      signedIn();
      let tables: ReturnType<typeof table>[] = [];
      const get = () => shown(...tables);
      const first = await onSeatingMounted({
        'GET /api/events/ev_1/seating-plan': get,
        'POST /api/events/ev_1/seating-plan/tables': () => {
          tables = [table({ xCm: 100, yCm: 100 })];
          return seating(withTables(...tables), 't1');
        },
        'PATCH /api/events/ev_1/seating-plan/furniture': () => problem('internal', 500),
      });

      await placeOne();
      await screen.findByText('This change was not saved.', {}, { timeout: 6000 });
      expect(keptSteps('ev_1', 'u_folake')).toHaveLength(1);
      expect(keptSteps('ev_1', 'u_folake')[0]!.items).toEqual([
        expect.objectContaining({ kind: 'table', id: 't1', version: 1 }),
      ]);
      first.unmount();
      expect(await reloadOffers(get)).toBe('1 change was not saved.');
    }, 15_000);
  });

  it('hands focus to Try again when an Undo runs out of tries, and the next step keeps focus where it is', async () => {
    signedIn();
    let steps = 0;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () => {
        steps += 1;
        return steps === 1
          ? seating(withTables(table({ xCm: 600, version: 2 }), second({ version: 2 })))
          : steps <= 4
            ? problem('internal', 500)
            : seating(withTables(table({ version: 3 }), second({ version: 3 })));
      },
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Left' }));
    const undo = await findLineUndo();

    undo.focus();
    const watched = watchBody();

    fireEvent.click(undo);
    const tryAgain = await screen.findByRole('button', { name: 'Try again' }, { timeout: 6000 });

    await waitFor(() => expect(document.activeElement).toBe(tryAgain));
    expect(watched.sawBody()).toBe(false);
    expect(lineUndoOrNull()).toBeNull();

    const right = panel().getByRole('button', { name: 'Right' });

    right.focus();
    fireEvent.click(right);
    await waitFor(() => expect(furniture(sent)).toHaveLength(5));
    await findLineUndo();
    expect(document.activeElement).toBe(right);
  }, 15_000);

  it('ends an Undo saved on Try again as an Undo: focus on the save line while it saves, then on the Undone message (sc-109521)', async () => {
    signedIn();
    let steps = 0;
    let land = (_: Response) => {};
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () => {
        steps += 1;
        if (steps === 1)
          return seating(withTables(table({ xCm: 600, version: 2 }), second({ version: 2 })));
        if (steps <= 4) return problem('internal', 500);
        return new Promise<Response>((resolve) => {
          land = resolve;
        });
      },
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Left' }));
    const undo = await findLineUndo();

    undo.focus();
    fireEvent.click(undo);
    const tryAgain = await screen.findByRole('button', { name: 'Try again' }, { timeout: 6000 });

    await waitFor(() => expect(document.activeElement).toBe(tryAgain));
    const watched = watchBody();

    fireEvent.click(tryAgain);
    await waitFor(() => expect(steps).toBe(5));
    expect(document.activeElement?.getAttribute('data-said')).toBe('save');
    expect(document.activeElement?.textContent).toBe('Saving…');

    land(seating(withTables(table({ version: 3 }), second({ version: 3 }))));
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe('Undone. Everything is back as it was.'),
    );
    expect(document.activeElement?.getAttribute('data-said')).toBe('bar');
    expect(lineUndoOrNull()).toBeNull();
    expect(watched.sawBody()).toBe(false);
  }, 15_000);

  it('gives Try again focus back when an Undo’s retry runs out of tries again (sc-109521)', async () => {
    signedIn();
    let steps = 0;
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () => {
        steps += 1;
        return steps === 1
          ? seating(withTables(table({ xCm: 600, version: 2 }), second({ version: 2 })))
          : problem('internal', 500);
      },
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Left' }));
    const undo = await findLineUndo();

    undo.focus();
    fireEvent.click(undo);
    const tryAgain = await screen.findByRole('button', { name: 'Try again' }, { timeout: 6000 });

    await waitFor(() => expect(document.activeElement).toBe(tryAgain));
    const watched = watchBody();

    fireEvent.click(tryAgain);
    await waitFor(() => expect(document.activeElement?.getAttribute('data-said')).toBe('save'));
    const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 6000 });

    await waitFor(() => expect(document.activeElement).toBe(again));
    expect(steps).toBe(7);
    expect(watched.sawBody()).toBe(false);
  }, 20_000);

  it('leaves focus where the host put it on the next message after an Undo’s retry runs out again (sc-109521)', async () => {
    signedIn();
    let steps = 0;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () => {
        steps += 1;
        if (steps === 1)
          return seating(withTables(table({ xCm: 600, version: 2 }), second({ version: 2 })));
        if (steps <= 7) return problem('internal', 500);
        return seating(withTables(table({ xCm: 1200, version: 3 }), second({ version: 3 })));
      },
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Left' }));
    const undo = await findLineUndo();

    undo.focus();
    fireEvent.click(undo);
    const tryAgain = await screen.findByRole('button', { name: 'Try again' }, { timeout: 6000 });

    await waitFor(() => expect(document.activeElement).toBe(tryAgain));
    fireEvent.click(tryAgain);
    const right = panel().getByRole('button', { name: 'Right' });

    right.focus();
    await screen.findByRole('button', { name: 'Try again' }, { timeout: 6000 });
    expect(steps).toBe(7);
    expect(document.activeElement).toBe(right);

    fireEvent.click(right);
    await waitFor(() => expect(furniture(sent)).toHaveLength(8));
    await findLineUndo();
    expect(document.activeElement).toBe(right);
  }, 20_000);

  it('ends an Align saved on Try again with its message and Undo, as one saved at once (sc-109521)', async () => {
    signedIn();
    let steps = 0;
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () => {
        steps += 1;
        return steps <= 3
          ? problem('internal', 500)
          : seating(withTables(table({ xCm: 600, version: 2 }), second({ version: 2 })));
      },
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Left' }));
    const tryAgain = await screen.findByRole('button', { name: 'Try again' }, { timeout: 6000 });

    expect(lineUndoOrNull()).toBeNull();
    fireEvent.click(tryAgain);
    await waitFor(() => expect(stepLine()).toBe('2 tables lined up on their left edges.'));
    expect(heard()).toBe('2 tables lined up on their left edges.');
    expect(lineUndo()).toBeDefined();
    expect(steps).toBe(4);
  }, 15_000);

  it('puts no Undo up for a move saved while a later move waits, only for the later one', async () => {
    signedIn();
    const answers: ((response: Response) => void)[] = [];
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        new Promise<Response>((done) => {
          answers.push(done);
        }),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Left' }));
    fireEvent.click(panel().getByRole('button', { name: 'Right' }));
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    answers[0]!(seating(withTables(table({ xCm: 600, version: 2 }), second({ version: 2 }))));
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(heard()).toBe('2 tables lined up on their left edges.');
    expect(stepLine()).toBe('');
    expect(lineUndoOrNull()).toBeNull();

    answers[1]!(seating(withTables(table({ version: 3 }), second({ xCm: 1200, version: 3 }))));
    await waitFor(() => expect(stepLine()).toBe('2 tables lined up on their right edges.'));
    expect(lineUndo()).toBeDefined();
  });

  it('refuses a grid too wide for the room or out of range, beside its fields', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({ ...withTables(table(), second()), widthCm: 1400 }),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Arrange in a grid' }));
    fireEvent.change(panel().getByLabelText('Columns'), { target: { value: '0' } });
    fireEvent.change(panel().getByLabelText('Gap (m)'), { target: { value: '12' } });
    fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
    expect(panel().getByText('Enter a number of columns from 1 to 20.')).toBeDefined();
    expect(panel().getByText('Enter a gap from 0 to 10 m.')).toBeDefined();

    fireEvent.change(panel().getByLabelText('Columns'), { target: { value: '2' } });
    fireEvent.change(panel().getByLabelText('Gap (m)'), { target: { value: '10' } });
    expect(document.querySelectorAll('.st-outline')).toHaveLength(2);
    fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
    expect(panel().getByRole('alert').textContent).toMatch(
      /^This grid is .+ wide; the room is 14/u,
    );
    expect(furniture(sent)).toEqual([]);
  });

  it('refuses a grid too wide for a room in feet, in feet', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        json({
          seating: {
            measurementSystem: 'us',
            plan: { ...withTables(table({ xCm: 900 }), second({ xCm: 300 })), widthCm: 1200 },
          },
        }),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Arrange in a grid' }));
    fireEvent.change(panel().getByLabelText('Columns'), { target: { value: '2' } });
    fireEvent.change(panel().getByLabelText('Gap (ft)'), { target: { value: '33' } });
    fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
    expect(panel().getByText('Enter a gap from 0 to 32 ft.')).toBeDefined();

    fireEvent.change(panel().getByLabelText('Gap (ft)'), { target: { value: '32' } });
    fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
    expect(panel().getByRole('alert').textContent).toMatch(
      /^This grid is 50\sft\s4\sin wide; the room is 39\sft\s4\sin\.$/u,
    );
    expect(furniture(sent)).toEqual([]);
  });

  it('renumbers the chosen tables in reading order, refusing a name a table outside them keeps', async () => {
    signedIn();
    const third = table({ id: 't3', name: 'Table 3', xCm: 600, yCm: 300 });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second(), third)),
      'PATCH /api/events/ev_1/seating-plan/furniture/names': () =>
        seating(withTables(table({ name: 'Table 6' }), second({ name: 'Table 5' }), third)),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Renumber' }));
    fireEvent.change(panel().getByLabelText('Start at'), { target: { value: '2' } });
    fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
    expect(
      panel().getByText('Table 3 is already taken by a table you did not choose.'),
    ).toBeDefined();
    expect(posted(sent, 'names')).toEqual([]);

    fireEvent.change(panel().getByLabelText('Start at'), { target: { value: '5' } });
    fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(posted(sent, 'names')).toHaveLength(1));
    expect(posted(sent, 'names')[0]).toEqual([
      { id: 't2', name: 'Table 5', version: 1 },
      { id: 't1', name: 'Table 6', version: 1 },
    ]);
    await waitFor(() =>
      expect(stepLine()).toBe(
        '2 tables renumbered from 5 to 6, top to bottom, left to right. Guests kept their seats.',
      ),
    );
  });

  it('puts the chosen in a section as one step', async () => {
    signedIn();
    const sections = [{ id: 's1', name: 'Terrace', colour: 'teal' }];
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({ ...withTables(table(), second()), sections: plan(sections).sections }),
      'PATCH /api/events/ev_1/seating-plan/furniture/sections': () =>
        seating({
          ...withTables(table({ sectionId: 's1' }), second({ sectionId: 's1' })),
          sections: plan(sections).sections,
        }),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Section' }));
    fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(posted(sent, 'sections')).toHaveLength(1));
    expect(posted(sent, 'sections')[0]).toEqual([
      { kind: 'table', id: 't1', version: 1, sectionId: 's1' },
      { kind: 'table', id: 't2', version: 1, sectionId: 's1' },
    ]);
    await waitFor(() => expect(stepLine()).toBe('2 tables now in Terrace.'));
  });

  it('duplicates the chosen, chooses the copies, and Undo deletes them', async () => {
    signedIn();
    const copies = [
      table({ id: 't3', name: 'Table 3', xCm: 650, yCm: 950 }),
      table({ id: 't4', name: 'Table 4', xCm: 1250, yCm: 950 }),
    ];
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'POST /api/events/ev_1/seating-plan/furniture/duplicate': () =>
        json(
          {
            seating: {
              measurementSystem: 'metric',
              plan: withTables(table(), second(), ...copies),
            },
            chosen: ['t3', 't4'],
          },
          201,
        ),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () =>
        moved(withTables(table(), second()), []),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Duplicate' }));
    await waitFor(() =>
      expect(stepLine()).toBe(
        '2 copies added 50 cm down and to the right, with nobody seated. The copies are chosen.',
      ),
    );
    expect(posted(sent, 'duplicate')[0]).toEqual([
      { kind: 'table', id: 't1', version: 1 },
      { kind: 'table', id: 't2', version: 1 },
    ]);
    expect(document.querySelector('[data-table="t3"][aria-pressed="true"]')).not.toBeNull();

    fireEvent.click(lineUndo());
    await waitFor(() => expect(posted(sent, 'delete')).toHaveLength(1));
    expect(posted(sent, 'delete')[0]).toEqual([
      { kind: 'table', id: 't3', version: 1 },
      { kind: 'table', id: 't4', version: 1 },
    ]);
  });

  it("shows Undone after the copies' Undo, with focus on it", async () => {
    signedIn();
    const copies = [
      table({ id: 't3', name: 'Table 3', xCm: 650, yCm: 950 }),
      table({ id: 't4', name: 'Table 4', xCm: 1250, yCm: 950 }),
    ];
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'POST /api/events/ev_1/seating-plan/furniture/duplicate': () =>
        json(
          {
            seating: {
              measurementSystem: 'metric',
              plan: withTables(table(), second(), ...copies),
            },
            chosen: ['t3', 't4'],
          },
          201,
        ),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () =>
        moved(withTables(table(), second()), []),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(stepLine()).toContain('2 copies added'));
    const undo = lineUndo();

    undo.focus();
    fireEvent.click(undo);
    await waitFor(() => expect(stepLine()).toBe('Undone. Everything is back as it was.'));
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe('Undone. Everything is back as it was.'),
    );
  });

  it("takes the copy's Undo down while a delete is saving, and offers the delete's Undo once it lands", async () => {
    signedIn();
    const copies = [
      table({ id: 't3', name: 'Table 3', xCm: 650, yCm: 950 }),
      table({ id: 't4', name: 'Table 4', xCm: 1250, yCm: 950 }),
    ];
    let deleted: (answer: Response) => void = () => {};
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'POST /api/events/ev_1/seating-plan/furniture/duplicate': () =>
        json(
          {
            seating: {
              measurementSystem: 'metric',
              plan: withTables(table(), second(), ...copies),
            },
            chosen: ['t3', 't4'],
          },
          201,
        ),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () =>
        new Promise<Response>((done) => {
          deleted = done;
        }),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(stepLine()).toContain('2 copies added'));
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    fireEvent.click(panel().getByRole('button', { name: 'Delete' }));
    const ask = within(await screen.findByRole('alertdialog'));

    fireEvent.click(ask.getByRole('button', { name: 'Delete 4 tables' }));
    await waitFor(() => expect(posted(sent, 'delete')).toHaveLength(1));
    expect(lineUndoOrNull()).toBeNull();
    deleted(moved(withTables(), []));

    await waitFor(() => expect(stepLine()).toBe('4 tables deleted.'));
    expect(lineUndo()).toBeDefined();
    expect(posted(sent, 'delete')).toHaveLength(1);
  });

  it("takes a section step's Undo down while a delete is saving, so it is never sent for deleted tables", async () => {
    signedIn();
    const sections = [{ id: 's1', name: 'Terrace', colour: 'teal' }];
    let deleted: (answer: Response) => void = () => {};
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({ ...withTables(table(), second()), sections: plan(sections).sections }),
      'PATCH /api/events/ev_1/seating-plan/furniture/sections': () =>
        seating({
          ...withTables(
            table({ sectionId: 's1', version: 2 }),
            second({ sectionId: 's1', version: 2 }),
          ),
          sections: plan(sections).sections,
        }),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () =>
        new Promise<Response>((done) => {
          deleted = done;
        }),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Section' }));
    fireEvent.click(panel().getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(stepLine()).toBe('2 tables now in Terrace.'));
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    fireEvent.click(panel().getByRole('button', { name: 'Delete' }));
    const ask = within(await screen.findByRole('alertdialog'));

    fireEvent.click(ask.getByRole('button', { name: 'Delete 2 tables' }));
    await waitFor(() => expect(posted(sent, 'delete')).toHaveLength(1));
    expect(lineUndoOrNull()).toBeNull();
    deleted(moved({ ...withTables(), sections: plan(sections).sections }, []));

    await waitFor(() => expect(stepLine()).toBe('2 tables deleted.'));
    expect(lineUndo()).toBeDefined();
    expect(posted(sent, 'sections')).toHaveLength(1);
  });

  it('asks before deleting the chosen, and Undo puts them back', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () => moved(withTables(), []),
      'POST /api/events/ev_1/seating-plan/furniture/restore': () =>
        json(
          {
            seating: {
              measurementSystem: 'metric',
              plan: withTables(table({ id: 't5' }), second({ id: 't6' })),
            },
            chosen: ['t5', 't6'],
          },
          201,
        ),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Delete' }));
    const ask = within(await screen.findByRole('alertdialog'));

    expect(ask.getByText('Delete 2 tables?')).toBeDefined();
    expect(ask.getByText('Nobody is seated in them.')).toBeDefined();
    fireEvent.click(ask.getByRole('button', { name: 'Delete 2 tables' }));
    await waitFor(() => expect(stepLine()).toBe('2 tables deleted.'));
    expect(posted(sent, 'delete')[0]).toEqual([
      { kind: 'table', id: 't1', version: 1 },
      { kind: 'table', id: 't2', version: 1 },
    ]);

    fireEvent.click(lineUndo());
    await waitFor(() => expect(posted(sent, 'restore')).toHaveLength(1));
    expect(posted(sent, 'restore')[0]).toEqual([
      expect.objectContaining({ kind: 'table', name: 'Table 1', xCm: 1200, yCm: 900 }),
      expect.objectContaining({ kind: 'table', name: 'Table 2', xCm: 600, yCm: 900 }),
    ]);
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
  });

  it('says who changed a chosen table first when a step comes back 412, keeping the choice', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        problem('precondition_failed', 412, { stale: ['t2'], changedBy: 'Bola Ade' }),
    });

    await chooseBoth();
    fireEvent.click(panel().getByRole('button', { name: 'Left' }));
    await waitFor(() =>
      expect(stepLine()).toBe(
        'Bola Ade changed Table 2 after you chose it, so nothing moved. The plan now shows the change; try again.',
      ),
    );
    expect(screen.getByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    expect(lineUndoOrNull()).toBeNull();
    for (const live of document.querySelectorAll('[aria-live]'))
      expect(live.textContent).not.toContain('lined up');
  });

  it('offers none of this without seating.manage', async () => {
    signedIn();
    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second())) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );
    await screen.findByRole('button', { name: TABLE_1 });

    expect(screen.queryByRole('button', { name: 'Select all' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add to choice' })).toBeNull();
    fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
    expect(screen.queryByRole('heading', { name: '2 chosen' })).toBeNull();
  });
});

describe('Who else is on the plan (sc-4719)', () => {
  const before = config();
  const LIST = 'GET /.well-known/mercure/subscriptions/events%2Fev_1%2Fseating';
  const tab = (subscriber: string, userId: string, name: string, editor = true, active = true) => ({
    type: 'Subscription',
    subscriber,
    topic: realtimeTopic('EventSeating', 'ev_1'),
    active,
    payload: { userId, name, editor },
  });
  const PRIYA = tab('urn:uuid:p1', 'u_priya', 'Priya Shah');
  const SADE = tab('urn:uuid:s1', 'u_sade', 'Sade Bello', false);
  const ME = tab('urn:uuid:me', 'u_folake', 'Folake Adeyemi');

  beforeAll(standInPointerEvents);

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    __setConfig(before);
    vi.unstubAllGlobals();
  });

  async function onPlanWith(
    here: unknown[],
    permissions: string[] = OWNER_PERMISSIONS,
    more: Record<string, Answer> = {},
  ) {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    signedIn();
    const subscription = () =>
      json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    const sent = await onSeating(
      {
        'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
        'POST /api/events/ev_1/seating-plan/subscriptions': subscription,
        'POST /api/events/ev_1/messages/subscriptions': subscription,
        'POST /api/realtime/subscriptions': subscription,
        [LIST]: () => json({ subscriptions: here }),
        ...more,
      },
      permissions,
    );
    const seatingSource = () =>
      StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));
    await waitFor(() => expect(seatingSource()).toBeDefined());
    const source = seatingSource()!;
    act(() => source.onopen?.());
    await screen.findByRole('button', { name: TABLE_1 });

    return { sent, source };
  }

  const chosenSent = (sent: { line: string; body: unknown }[]) =>
    sent
      .filter((one) => one.line === 'PUT /api/events/ev_1/seating-plan/chosen')
      .map((one) => one.body);

  it('subscribes to the plan, its editors’ choices, its notes (sc-1364) and who has it open, on one connection', async () => {
    const { source } = await onPlanWith([]);
    const topics = new URL(source.url).searchParams.getAll('topic');

    expect(topics).toEqual([
      realtimeTopic('EventSeating', 'ev_1'),
      realtimeTopic('EventSeatingChoices', 'ev_1'),
      realtimeTopic('EventSeatingNotes', 'ev_1'),
      '/.well-known/mercure/subscriptions/events%2Fev_1%2Fseating{/subscriber}',
    ]);
  });

  it('shows nothing when you are alone, and never yourself', async () => {
    await onPlanWith([ME]);

    expect(document.querySelector('.st-faces')).toBeNull();
    expect(screen.queryByText(/is on this plan/)).toBeNull();
  });

  it('shows two people as one chip and says who is on the plan', async () => {
    await onPlanWith([ME, PRIYA]);

    expect(await screen.findByRole('button', { name: 'Priya Shah' })).toBeDefined();
    expect(screen.getByText('Priya Shah is on this plan')).toBeDefined();
    expect(screen.getByRole('list', { name: 'Priya Shah is on this plan' })).toBeDefined();
  });

  it('counts three people, each once however many tabs they have, and says who can only view', async () => {
    await onPlanWith([ME, PRIYA, tab('urn:uuid:p2', 'u_priya', 'Priya Shah'), SADE]);

    const chips = await screen.findByRole('list', { name: 'Priya Shah and 1 other' });
    expect(
      within(chips)
        .getAllByRole('button')
        .map((one) => one.getAttribute('aria-label')),
    ).toEqual(['Priya Shah', 'Sade Bello, can view']);
    expect(chips.textContent).toBe('PSSB');
  });

  it('shows four chips and +n from six people, and lists them all', async () => {
    const six = [
      'Priya Shah',
      'Sade Bello',
      'Ana Souza',
      'Julien Moreau',
      'Kemi Okafor',
      'Tom Baker',
    ];
    await onPlanWith(six.map((name, index) => tab(`urn:uuid:${index}`, `u_${index}`, name)));

    const more = await screen.findByRole('button', { name: '2 more on this plan' });
    expect(more.textContent).toBe('+2');
    fireEvent.click(more);
    const list = screen.getByRole('dialog', { name: 'On this plan' });
    expect([...list.querySelectorAll('.st-row-name')].map((one) => one.textContent)).toEqual(six);
  });

  it('announces someone joining and leaving politely, but not their second tab', async () => {
    const { source } = await onPlanWith([ME]);
    const heard = () => document.querySelector('.st-top [aria-live="polite"]')?.textContent;

    source.publish(tab('urn:uuid:k1', 'u_kemi', 'Kemi Adeyemi'));
    await waitFor(() => expect(heard()).toBe('Kemi Adeyemi joined the plan.'));
    expect(screen.getByRole('button', { name: 'Kemi Adeyemi' })).toBeDefined();

    source.publish(tab('urn:uuid:k2', 'u_kemi', 'Kemi Adeyemi'));
    source.publish(tab('urn:uuid:k2', 'u_kemi', 'Kemi Adeyemi', true, false));
    expect(heard()).toBe('Kemi Adeyemi joined the plan.');
    expect(screen.getByRole('button', { name: 'Kemi Adeyemi' })).toBeDefined();

    source.publish(tab('urn:uuid:k1', 'u_kemi', 'Kemi Adeyemi', true, false));
    await waitFor(() => expect(heard()).toBe('Kemi Adeyemi left the plan.'), { timeout: 2_000 });
    expect(screen.queryByRole('button', { name: 'Kemi Adeyemi' })).toBeNull();
  });

  it('outlines what a colleague chooses with their initials and names them, until they clear it', async () => {
    const { source } = await onPlanWith([ME, PRIYA]);

    source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
    const chosen = await screen.findByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` });
    expect(chosen.querySelector('.st-ring.p0')).not.toBeNull();
    expect(chosen.querySelector('.st-initials')?.textContent).toBe('PS');

    source.publish({ userId: 'u_priya', chosen: null });
    await screen.findByRole('button', { name: TABLE_1 });
    expect(document.querySelector('.st-ring')).toBeNull();
  });

  it('moves a colleague’s pill off a tool that comes over it, and back once the tool goes (sc-146691)', async () => {
    let tool = { left: 0, top: 0, width: 0, height: 0 };
    const measured = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        const { left, top, width, height } = this.classList.contains('st-test-tool')
          ? tool
          : { left: 0, top: 0, width: 0, height: 0 };

        return {
          width,
          height,
          left,
          top,
          right: left + width,
          bottom: top + height,
          x: left,
          y: top,
        } as DOMRect;
      });

    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    try {
      const { source } = await onPlanWith([ME, PRIYA]);

      source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
      await screen.findByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` });
      const at = () => {
        const pill = document.querySelector('[data-table="t1"] .st-pill rect')!;

        return [Number(pill.getAttribute('x')), Number(pill.getAttribute('y'))] as const;
      };
      const [x, y] = at();
      const float = document.createElement('div');

      float.className = 'st-float st-test-tool';
      tool = { left: x - 10, top: y - 10, width: 50, height: 42 };
      act(() => document.querySelector('.st-canvas.is-plan')!.append(float));
      await waitFor(() => expect(at()).not.toEqual([x, y]));
      const [mx, my] = at();
      const clear =
        mx + 30 <= tool.left ||
        mx >= tool.left + tool.width ||
        my + 22 <= tool.top ||
        my >= tool.top + tool.height;
      expect(clear).toBe(true);

      act(() => float.remove());
      await waitFor(() => expect(at()).toEqual([x, y]));
    } finally {
      measured.mockRestore();
    }
  });

  it('keeps a colleague’s pill off the second line of a name broken at the canvas’s edge (sc-224520)', async () => {
    localStorage.clear();
    const resized: ResizeObserverCallback[] = [];

    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resized.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const { source } = await onPlanWith([ME, PRIYA], OWNER_PERMISSIONS, {
      'GET /api/events/ev_1/seating-plan': () =>
        seating({
          ...withTables(table()),
          singleSeats: [
            single({ name: 'By the door', xCm: 180, yCm: 600 }),
            single({ id: 's2', name: 'Seat 2', xCm: 180, yCm: 1000 }),
          ],
        }),
    });

    act(() => {
      for (const callback of resized)
        callback(
          [{ contentRect: { width: 288, height: 704 } } as ResizeObserverEntry],
          {} as ResizeObserver,
        );
    });
    source.publish({ userId: 'u_priya', chosen: { kind: 'seat', id: 's2', chair: null } });
    await waitFor(() =>
      expect(document.querySelector('[data-seat="s2"] .st-pill rect')).not.toBeNull(),
    );

    const pill = document.querySelector('[data-seat="s2"] .st-pill rect')!;
    const [, second] = seatNames('s1');

    expect(second?.textContent).toBe('door');
    expect(Number(pill.getAttribute('y'))).toBeGreaterThanOrEqual(
      Number(second!.getAttribute('y')) + 9,
    );
  });

  it('keeps a colleague’s pill where a column of tools is only empty canvas (sc-146691)', async () => {
    let column = { left: 0, top: 0, width: 0, height: 0 };
    let tool = { left: 0, top: 0, width: 0, height: 0 };
    const measured = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        const { left, top, width, height } = this.classList.contains('st-test-tool')
          ? tool
          : this.classList.contains('st-under-views')
            ? column
            : { left: 0, top: 0, width: 0, height: 0 };

        return {
          width,
          height,
          left,
          top,
          right: left + width,
          bottom: top + height,
          x: left,
          y: top,
        } as DOMRect;
      });

    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    try {
      const { source } = await onPlanWith([ME, PRIYA]);

      source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
      await screen.findByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` });
      const at = () => {
        const pill = document.querySelector('[data-table="t1"] .st-pill rect')!;

        return [Number(pill.getAttribute('x')), Number(pill.getAttribute('y'))] as const;
      };
      const [x, y] = at();
      const holder = document.querySelector('.st-canvas.is-plan .st-under-views')!;
      const part = document.createElement('div');

      column = { left: x - 200, top: y - 200, width: 520, height: 400 };
      tool = { left: x - 10, top: y - 10, width: 50, height: 42 };
      part.className = 'st-test-tool';
      act(() => holder.append(part));
      await waitFor(() => expect(at()).not.toEqual([x, y]));

      tool = { left: x - 200, top: y - 200, width: 60, height: 40 };
      act(() => part.classList.add('is-moved'));
      await waitFor(() => expect(at()).toEqual([x, y]));
    } finally {
      measured.mockRestore();
    }
  });

  it('rings two colleagues on one table in the order they chose it, and a chosen seat on its chair (#60871)', async () => {
    const KEMI = tab('urn:uuid:k1', 'u_kemi', 'Kemi Adeyemi');
    const JULIEN = tab('urn:uuid:j1', 'u_julien', 'Julien Moreau');
    const { source } = await onPlanWith([ME, PRIYA, KEMI, JULIEN]);
    const pills = () =>
      [...document.querySelectorAll('[data-table="t1"] .st-pill .st-initials')].map(
        (one) => one.textContent,
      );

    source.publish({ userId: 'u_kemi', chosen: { kind: 'table', id: 't1', chair: null } });
    source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
    source.publish({ userId: 'u_julien', chosen: { kind: 'table', id: 't1', chair: 2 } });
    await screen.findByRole('button', {
      name: `${TABLE_1}, chosen by Kemi Adeyemi and Priya Shah, seat 2 chosen by Julien Moreau`,
    });
    expect(pills()).toEqual(['KA', 'PS', 'JM']);
    const drawn = [
      ...document.querySelectorAll('[data-table="t1"] .st-ring, [data-table="t1"] .st-pill'),
    ];
    expect(drawn.map((one) => one.classList[0])).toEqual([
      'st-ring',
      'st-ring',
      'st-ring',
      'st-pill',
      'st-pill',
      'st-pill',
    ]);
    const [inner, outer] = [...document.querySelectorAll('[data-table="t1"] .st-ring-gap')].map(
      (one) => Number(one.getAttribute('r')),
    );
    expect(outer! - inner!).toBe(5);

    const seat = [...document.querySelectorAll('[data-table="t1"] .st-ring')]
      .at(-1)
      ?.querySelector('circle');
    const chair = document.querySelectorAll('[data-table="t1"] .st-chair')[1];
    expect(seat?.getAttribute('cx')).toBe(chair?.getAttribute('cx'));

    while (Number(percent().replace('%', '')) >= 50) press('Zoom out');
    expect(document.querySelectorAll('.st-room .st-chair')).toHaveLength(0);
    expect(pills()).toEqual(['KA', 'PS', 'JM']);
    const rings = [...document.querySelectorAll('[data-table="t1"] .st-ring-gap')].map((one) =>
      one.getAttribute('cx'),
    );
    expect(new Set(rings).size).toBe(1);
  });

  it('moves a colleague who chooses again to the outside ring, after the later choice (#60848)', async () => {
    const KEMI = tab('urn:uuid:k1', 'u_kemi', 'Kemi Adeyemi');
    const { source } = await onPlanWith([ME, PRIYA, KEMI], OWNER_PERMISSIONS, {
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(table(), table({ id: 't2', name: 'Table 2', xCm: 400 }))),
    });
    const pills = () =>
      [...document.querySelectorAll('[data-table="t1"] .st-pill .st-initials')].map(
        (one) => one.textContent,
      );

    source.publish({ userId: 'u_kemi', chosen: { kind: 'table', id: 't1', chair: null } });
    source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
    source.publish({ userId: 'u_kemi', chosen: { kind: 'table', id: 't2', chair: null } });
    await waitFor(() => expect(pills()).toEqual(['PS']));
    source.publish({ userId: 'u_kemi', chosen: { kind: 'table', id: 't1', chair: null } });

    await screen.findByRole('button', {
      name: `${TABLE_1}, chosen by Priya Shah and Kemi Adeyemi`,
    });
    expect(pills()).toEqual(['PS', 'KA']);
  });

  it('names who chose a seat on the chair itself (#60848)', async () => {
    const JULIEN = tab('urn:uuid:j1', 'u_julien', 'Julien Moreau');
    const { source } = await onPlanWith([ME, JULIEN]);

    source.publish({ userId: 'u_julien', chosen: { kind: 'table', id: 't1', chair: 2 } });
    await screen.findByRole('button', { name: `${TABLE_1}, seat 2 chosen by Julien Moreau` });
    while (Number(percent().replace('%', '')) < 150) press('Zoom in');

    expect(
      screen.getByRole('button', { name: 'Table 1, Seat 2, Empty, chosen by Julien Moreau' }),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Table 1, Seat 3, Empty' })).toBeDefined();
  });

  it('drops a colleague’s outline when they close the plan', async () => {
    const { source } = await onPlanWith([ME, PRIYA]);

    source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
    await screen.findByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` });
    source.publish({ ...PRIYA, active: false });

    await screen.findByRole('button', { name: TABLE_1 }, { timeout: 2_000 });
    expect(document.querySelector('.st-ring')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Priya Shah' })).toBeNull();
  });

  it('announces nothing and keeps the outline when a colleague’s connection renews', async () => {
    const { source } = await onPlanWith([ME, PRIYA]);
    const heard = () => document.querySelector('.st-top [aria-live="polite"]')?.textContent ?? '';
    source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
    await screen.findByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` });

    source.publish({ ...PRIYA, active: false });
    source.publish(tab('urn:uuid:p9', 'u_priya', 'Priya Shah'));
    await new Promise((done) => setTimeout(done, 1_200));

    expect(heard()).toBe('');
    expect(screen.getByRole('button', { name: 'Priya Shah' })).toBeDefined();
    expect(screen.getByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` })).toBeDefined();
  });

  it('asks again for who is here when the list fails, while the connection stays open', async () => {
    let asked = 0;
    await onPlanWith([], OWNER_PERMISSIONS, {
      [LIST]: () => (++asked === 1 ? json({}, 404) : json({ subscriptions: [ME, PRIYA] })),
    });
    expect(await screen.findByText('Can’t see who else is here. Reconnecting…')).toBeDefined();

    expect(
      await screen.findByRole('button', { name: 'Priya Shah' }, { timeout: 7_000 }),
    ).toBeDefined();
    expect(screen.queryByText('Can’t see who else is here. Reconnecting…')).toBeNull();
    expect(asked).toBe(2);
  }, 10_000);

  it('never outlines what a viewer chooses', async () => {
    const { source } = await onPlanWith([ME, SADE]);

    source.publish({ userId: 'u_sade', chosen: { kind: 'table', id: 't1', chair: null } });

    await screen.findByRole('button', { name: 'Sade Bello, can view' });
    expect(screen.getByRole('button', { name: TABLE_1 })).toBeDefined();
    expect(document.querySelector('.st-ring')).toBeNull();
  });

  it('tells colleagues what you choose and clear, and again when someone arrives', async () => {
    const { sent, source } = await onPlanWith([ME]);

    await chooseTable(TABLE_1);
    await waitFor(() =>
      expect(chosenSent(sent)).toEqual([{ chosen: { kind: 'table', id: 't1', chair: null } }]),
    );

    source.publish(PRIYA);
    await waitFor(() => expect(chosenSent(sent)).toHaveLength(2));

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(chosenSent(sent).at(-1)).toEqual({ chosen: null }));
  });

  it('tells a choice whose send failed again at the next beat (sc-60716)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let refuse = true;
    const { sent } = await onPlanWith([ME], OWNER_PERMISSIONS, {
      'PUT /api/events/ev_1/seating-plan/chosen': () =>
        refuse
          ? Promise.reject(new TypeError('Failed to fetch'))
          : new Response(null, { status: 204 }),
    });

    await chooseTable(TABLE_1);
    await waitFor(() => expect(chosenSent(sent)).toHaveLength(1));
    refuse = false;
    act(() => vi.advanceTimersByTime(6_000));

    await waitFor(() =>
      expect(chosenSent(sent)).toEqual([
        { chosen: { kind: 'table', id: 't1', chair: null } },
        { chosen: { kind: 'table', id: 't1', chair: null } },
      ]),
    );
  });

  it('never tells anyone what a viewer chooses', async () => {
    const { sent } = await onPlanWith([ME, PRIYA], ['events.read', 'seating.read']);

    await chooseTable(TABLE_1);

    expect(chosenSent(sent)).toEqual([]);
  });

  it('says in the panel when you choose what a colleague has, and changes nothing', async () => {
    const { source } = await onPlanWith([ME, PRIYA]);

    source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
    await chooseTable(`${TABLE_1}, chosen by Priya Shah`);

    expect(
      screen.getByText(
        'Priya Shah has chosen this too. You can still change it. If you both save, the later change is refused and says why.',
      ),
    ).toBeDefined();
    expect(screen.getByLabelText('Seats')).not.toHaveProperty('disabled', true);
  });

  it('hides the chips and every colleague’s ring, and says so, when its own connection drops (#62213)', async () => {
    const { source } = await onPlanWith([ME, PRIYA]);
    source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
    await screen.findByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` });

    act(() => source.onerror?.());

    expect(await screen.findByText('Can’t see who else is here. Reconnecting…')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Priya Shah' })).toBeNull();
    expect(screen.getByRole('button', { name: TABLE_1 })).toBeDefined();
    expect(document.querySelector('.st-ring')).toBeNull();
    expect(source.readyState).toBe(StubSource.CLOSED);
  });

  describe('on Tables and in the List (sc-60717)', () => {
    afterEach(() => localStorage.clear());

    const CARD_1 = 'Table 1, 0 of 10';
    const KEMI = tab('urn:uuid:k1', 'u_kemi', 'Kemi Adeyemi');
    const JULIEN = tab('urn:uuid:j1', 'u_julien', 'Julien Moreau');
    const cardPills = (id = 't1') =>
      [...document.querySelectorAll(`[data-card="${id}"] > .st-card-ring .st-who`)].map(
        (one) => one.textContent,
      );
    const toView = (name: 'Floor plan' | 'Tables' | 'List') =>
      fireEvent.click(screen.getByRole('button', { name }));

    it('rings a card a colleague chose, in their colour with their initials, until they clear it', async () => {
      const { source } = await onPlanWith([ME, PRIYA]);
      toView('Tables');

      source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
      const card = await screen.findByRole('button', { name: `${CARD_1}, chosen by Priya Shah` });
      expect(card.closest('.st-card')?.classList.contains('is-marked')).toBe(true);
      expect(document.querySelector('[data-card="t1"] > .st-card-ring.is-k0.p0')).not.toBeNull();
      expect(cardPills()).toEqual(['PS']);

      source.publish({ userId: 'u_priya', chosen: null });
      await screen.findByRole('button', { name: CARD_1 });
      expect(document.querySelector('.st-card-ring')).toBeNull();
      expect(document.querySelector('.st-card.is-marked')).toBeNull();
    });

    it('rings the card and the chair on its drawing for a chosen seat, and names the seat', async () => {
      const { source } = await onPlanWith([ME, JULIEN]);
      toView('Tables');

      source.publish({ userId: 'u_julien', chosen: { kind: 'table', id: 't1', chair: 2 } });
      await screen.findByRole('button', { name: `${CARD_1}, seat 2 chosen by Julien Moreau` });
      expect(cardPills()).toEqual(['JM']);
      const seat = document.querySelector('[data-card="t1"] .st-card-art .st-ring circle');
      const chair = document.querySelectorAll('[data-card="t1"] .st-card-art .st-chair')[1];
      expect(seat?.getAttribute('cx')).toBe(chair?.getAttribute('cx'));
      expect(
        document.querySelector('[data-card="t1"] .st-card-art .st-initials')?.textContent,
      ).toBe('JM');
    });

    it('rings two and three colleagues in the order they chose, and joins their names', async () => {
      const { source } = await onPlanWith([ME, PRIYA, KEMI, JULIEN]);
      toView('Tables');

      source.publish({ userId: 'u_kemi', chosen: { kind: 'table', id: 't1', chair: null } });
      source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
      await screen.findByRole('button', {
        name: `${CARD_1}, chosen by Kemi Adeyemi and Priya Shah`,
      });
      expect(cardPills()).toEqual(['KA', 'PS']);

      source.publish({ userId: 'u_julien', chosen: { kind: 'table', id: 't1', chair: null } });
      await screen.findByRole('button', {
        name: `${CARD_1}, chosen by Kemi Adeyemi, Priya Shah and Julien Moreau`,
      });
      expect(
        [...document.querySelectorAll('[data-card="t1"] > .st-card-ring')].map(
          (one) => one.className,
        ),
      ).toEqual(['st-card-ring is-k0 p1', 'st-card-ring is-k1 p0', 'st-card-ring is-k2 p2']);

      toView('List');
      const row = await screen.findByRole('button', {
        name: /chosen by Kemi Adeyemi, Priya Shah and Julien Moreau/,
      });
      expect(
        [...row.querySelectorAll('.st-row-line > .st-whos > .st-who')].map(
          (one) => one.textContent,
        ),
      ).toEqual(['KA', 'PS', 'JM']);
    });

    it('rings four colleagues on a card and counts a fifth as +1 on the fourth, naming all five', async () => {
      const TOM = tab('urn:uuid:t1', 'u_tom', 'Tom Baker');
      const NGOZI = tab('urn:uuid:n1', 'u_ngozi', 'Ngozi Eze');
      const { source } = await onPlanWith([ME, PRIYA, KEMI, JULIEN, TOM, NGOZI]);
      toView('Tables');

      for (const userId of ['u_priya', 'u_kemi', 'u_julien', 'u_tom', 'u_ngozi']) {
        source.publish({ userId, chosen: { kind: 'table', id: 't1', chair: null } });
      }
      await screen.findByRole('button', {
        name: `${CARD_1}, chosen by Priya Shah, Kemi Adeyemi, Julien Moreau, Tom Baker and Ngozi Eze`,
      });
      expect(
        [...document.querySelectorAll('[data-card="t1"] > .st-card-ring')].map((one) =>
          one.className.split(' ').slice(0, 2).join(' '),
        ),
      ).toEqual([
        'st-card-ring is-k0',
        'st-card-ring is-k1',
        'st-card-ring is-k2',
        'st-card-ring is-k3',
      ]);
      expect(cardPills()).toEqual(['PS', 'KA', 'JM', 'TB', '+1']);
      expect(
        document.querySelector('[data-card="t1"] > .st-card-ring.is-k3 .st-who.is-more')
          ?.textContent,
      ).toBe('+1');
    });

    it('counts seven on a card as +3, and rings the fifth when one of the first four clears', async () => {
      const others = [
        tab('urn:uuid:t1', 'u_tom', 'Tom Baker'),
        tab('urn:uuid:n1', 'u_ngozi', 'Ngozi Eze'),
        tab('urn:uuid:a1', 'u_ade', 'Ade Okafor'),
        tab('urn:uuid:l1', 'u_lena', 'Lena Park'),
      ];
      const { source } = await onPlanWith([ME, PRIYA, KEMI, JULIEN, ...others]);
      toView('Tables');

      const order = ['u_priya', 'u_kemi', 'u_julien', 'u_tom', 'u_ngozi', 'u_ade', 'u_lena'];
      for (const userId of order) {
        source.publish({ userId, chosen: { kind: 'table', id: 't1', chair: null } });
      }
      await screen.findByRole('button', {
        name: `${CARD_1}, chosen by Priya Shah, Kemi Adeyemi, Julien Moreau, Tom Baker, Ngozi Eze, Ade Okafor and Lena Park`,
      });
      expect(cardPills()).toEqual(['PS', 'KA', 'JM', 'TB', '+3']);

      for (const userId of ['u_ade', 'u_lena']) {
        source.publish({ userId, chosen: null });
      }
      source.publish({ userId: 'u_kemi', chosen: null });
      await screen.findByRole('button', {
        name: `${CARD_1}, chosen by Priya Shah, Julien Moreau, Tom Baker and Ngozi Eze`,
      });
      expect(cardPills()).toEqual(['PS', 'JM', 'TB', 'NE']);
      expect(document.querySelector('.st-who.is-more')).toBeNull();
    });

    it('keeps a card’s four rings and the +n inside its own slot, clear of the next card’s', () => {
      const sheet = stylesheet(import.meta.dirname, 'seating.css');
      const px = (body: string, prop: string) =>
        (new RegExp(`(?:^|\\s)${prop}: ([^;]+);`, 'u').exec(body)?.[1] ?? '')
          .match(/\d+(?=px)/gu)
          ?.map(Number) ?? [];
      const [top = 0, side = 0, bottom = 0] = px(cssRule('.st-card-slot', sheet), 'padding');
      const [fourth = 0] = px(cssRule('.st-card-ring.is-k3', sheet), '--out');
      const [pillTop = 0] = px(cssRule('.st-card-ring .st-who', sheet), 'top');
      const [track = 0] = px(cssRule('.st-cards', sheet), 'grid-template-columns');
      const [card = 0] = px(cssRule('.st-card', sheet), 'width');

      expect(fourth).toBe(20);
      expect(Math.min(side, bottom)).toBeGreaterThanOrEqual(fourth);
      expect(top).toBeGreaterThanOrEqual(fourth + pillTop);
      expect(px(cssRule('.st-card-ring', sheet), 'inset').slice(0, 3)).toEqual([top, side, bottom]);
      expect(track).toBe(card + 2 * side);
    });

    describe('four or more on one chair of a card (sc-139836)', () => {
      const TOM = tab('urn:uuid:t1', 'u_tom', 'Tom Baker');
      const NGOZI = tab('urn:uuid:n1', 'u_ngozi', 'Ngozi Eze');
      const chairMarks = () =>
        [...document.querySelectorAll('[data-card="t1"] .st-card-art .st-initials')].map(
          (one) => `${one.classList.contains('is-more') ? 'more ' : ''}${one.textContent}`,
        );
      const chairRings = () =>
        document.querySelectorAll('[data-card="t1"] .st-card-art .st-ring').length;
      const onChair = async (userIds: readonly string[], names: string) => {
        const { source } = await onPlanWith([ME, PRIYA, KEMI, JULIEN, TOM, NGOZI]);
        toView('Tables');
        for (const userId of userIds) {
          source.publish({ userId, chosen: { kind: 'table', id: 't1', chair: 2 } });
        }
        await screen.findByRole('button', { name: `${CARD_1}, seat 2 chosen by ${names}` });

        return source;
      };

      it('rings three on one chair, with no +n', async () => {
        await onChair(
          ['u_priya', 'u_kemi', 'u_julien'],
          'Priya Shah, Kemi Adeyemi and Julien Moreau',
        );
        expect(chairMarks()).toEqual(['PS', 'KA', 'JM']);
        expect(chairRings()).toBe(3);
      });

      it('rings two of four and counts the others as +2 in the third pill’s place', async () => {
        await onChair(
          ['u_priya', 'u_kemi', 'u_julien', 'u_tom'],
          'Priya Shah, Kemi Adeyemi, Julien Moreau and Tom Baker',
        );
        expect(chairMarks()).toEqual(['PS', 'KA', 'more +2']);
        expect(chairRings()).toBe(2);
      });

      it('rings two of five as +3, names all five, and shows every one in the List row', async () => {
        await onChair(
          ['u_priya', 'u_kemi', 'u_julien', 'u_tom', 'u_ngozi'],
          'Priya Shah, Kemi Adeyemi, Julien Moreau, Tom Baker and Ngozi Eze',
        );
        expect(chairMarks()).toEqual(['PS', 'KA', 'more +3']);
        expect(chairRings()).toBe(2);
        expect(cardPills()).toEqual(['PS', 'KA', 'JM', 'TB', '+1']);

        toView('List');
        const row = await screen.findByRole('button', { name: /^Table 1.*Ngozi Eze/ });
        expect([...row.querySelectorAll('.st-who')].map((one) => one.textContent)).toEqual([
          'PS',
          'KA',
          'JM',
          'TB',
          'NE',
        ]);
      });

      it('rings all three left when one of the first two of four clears', async () => {
        const source = await onChair(
          ['u_priya', 'u_kemi', 'u_julien', 'u_tom'],
          'Priya Shah, Kemi Adeyemi, Julien Moreau and Tom Baker',
        );
        source.publish({ userId: 'u_priya', chosen: null });
        await screen.findByRole('button', {
          name: `${CARD_1}, seat 2 chosen by Kemi Adeyemi, Julien Moreau and Tom Baker`,
        });
        expect(chairMarks()).toEqual(['KA', 'JM', 'TB']);
        expect(chairRings()).toBe(3);
      });
    });

    it('keeps every colleague’s choice across the views, with no reload', async () => {
      const { source } = await onPlanWith([ME, PRIYA]);

      source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
      await screen.findByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` });
      toView('Tables');
      expect(screen.getByRole('button', { name: `${CARD_1}, chosen by Priya Shah` })).toBeDefined();
      toView('List');
      expect(screen.getByRole('button', { name: /Table 1.*chosen by Priya Shah/ })).toBeDefined();
      toView('Floor plan');
      expect(
        await screen.findByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` }),
      ).toBeDefined();
    });

    it('tells colleagues a card chosen on Tables, as one chosen on the plan', async () => {
      const { sent } = await onPlanWith([ME, PRIYA]);
      toView('Tables');

      fireEvent.click(screen.getByRole('button', { name: CARD_1 }));
      await waitFor(() =>
        expect(chosenSent(sent)).toEqual([{ chosen: { kind: 'table', id: 't1', chair: null } }]),
      );
    });

    it('tells nobody when a List row is opened', async () => {
      const { sent } = await onPlanWith([ME, PRIYA]);
      toView('List');

      fireEvent.click(screen.getByRole('button', { name: /^Table 1/ }));
      await screen.findByText('Seat 1');
      expect(chosenSent(sent)).toEqual([]);
    });

    it('shows no viewer’s choice, and an editor’s to a viewer', async () => {
      const { source } = await onPlanWith([ME, PRIYA, SADE], ['events.read', 'seating.read']);
      toView('Tables');

      source.publish({ userId: 'u_sade', chosen: { kind: 'table', id: 't1', chair: null } });
      await screen.findByRole('button', { name: 'Sade Bello, can view' });
      expect(document.querySelector('.st-card-ring')).toBeNull();

      source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
      expect(
        await screen.findByRole('button', { name: `${CARD_1}, chosen by Priya Shah` }),
      ).toBeDefined();
      expect(cardPills()).toEqual(['PS']);
    });

    it('drops the marks when a colleague leaves, and while its own connection is down', async () => {
      const { source } = await onPlanWith([ME, PRIYA, KEMI]);
      toView('Tables');

      source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
      source.publish({ userId: 'u_kemi', chosen: { kind: 'table', id: 't1', chair: null } });
      await screen.findByRole('button', {
        name: `${CARD_1}, chosen by Priya Shah and Kemi Adeyemi`,
      });
      source.publish({ ...PRIYA, active: false });
      await screen.findByRole(
        'button',
        { name: `${CARD_1}, chosen by Kemi Adeyemi` },
        { timeout: 2_000 },
      );

      act(() => source.onerror?.());
      await screen.findByText('Can’t see who else is here. Reconnecting…');
      expect(screen.getByRole('button', { name: CARD_1 })).toBeDefined();
      expect(document.querySelector('.st-card-ring')).toBeNull();
      toView('List');
      expect(document.querySelector('.st-who')).toBeNull();
    });

    it('hides a mark with its card behind a Section chip, and shows it again with the card', async () => {
      const sectioned = {
        ...withTables(table(), table({ id: 't2', name: 'Table 2', xCm: 400, sectionId: 's1' })),
        sections: plan([{ id: 's1', name: 'Stage', colour: 'blue' }]).sections,
      };
      const { source } = await onPlanWith([ME, PRIYA], OWNER_PERMISSIONS, {
        'GET /api/events/ev_1/seating-plan': () => seating(sectioned),
      });
      toView('Tables');

      source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
      await screen.findByRole('button', { name: `${CARD_1}, chosen by Priya Shah` });
      fireEvent.click(screen.getByRole('button', { name: 'Stage' }));
      expect(document.querySelector('[data-card="t1"]')).toBeNull();
      expect(document.querySelector('.st-card-ring')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'All sections' }));
      expect(cardPills()).toEqual(['PS']);
    });

    it('hides a mark with its row behind With space, and shows it again on Full', async () => {
      const oneFull = {
        ...withGuests(
          [guest({ seat: { kind: 'table', id: 't2', seat: 1 } })],
          table(),
          table({ id: 't2', name: 'Table 2', xCm: 400, seats: 1 }),
        ),
        sections: [],
      };
      const { source } = await onPlanWith([ME, PRIYA], OWNER_PERMISSIONS, {
        'GET /api/events/ev_1/seating-plan': () => seating(oneFull),
      });

      source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't2', chair: null } });
      await screen.findByRole('button', { name: /^Table 2, .*chosen by Priya Shah$/ });
      toView('List');
      expect(
        screen.getByRole('button', { name: 'With space · 1' }).getAttribute('aria-pressed'),
      ).toBe('true');
      expect(screen.queryByRole('button', { name: /^Table 2/ })).toBeNull();
      expect(document.querySelector('.st-who')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Full · 1' }));
      const row = screen.getByRole('button', { name: /^Table 2.*chosen by Priya Shah/ });
      expect([...row.querySelectorAll('.st-who')].map((one) => one.textContent)).toEqual(['PS']);
    });
  });

  const seatingSources = () =>
    StubSource.made.filter((one) => decodeURIComponent(one.url).includes('/seating'));
  const beatsSent = (sent: { line: string }[]) =>
    sent.filter((one) => one.line === 'POST /api/events/ev_1/seating-plan/here').length;
  const heardOwn = (source: StubSource) => source.publish({ userId: 'u_folake', here: true });

  it('says it is still here every 5 seconds while its connection is open, as a viewer too', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { sent, source } = await onPlanWith([ME], ['events.read', 'seating.read']);
    await waitFor(() => expect(beatsSent(sent)).toBe(1));

    act(() => vi.advanceTimersByTime(5_000));
    heardOwn(source);

    await waitFor(() => expect(beatsSent(sent)).toBe(2));
  });

  it('lets a colleague whose connection died without a word go within 30 seconds, ring and all, and back once heard (#62200)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { source } = await onPlanWith([ME, PRIYA]);
    const heard = () => document.querySelector('.st-top [aria-live="polite"]')?.textContent ?? '';
    source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't1', chair: null } });
    await screen.findByRole('button', { name: `${TABLE_1}, chosen by Priya Shah` });

    for (let second = 0; second < 30; second += 1) {
      act(() => vi.advanceTimersByTime(1_000));
      heardOwn(source);
    }

    expect(screen.queryByRole('button', { name: 'Priya Shah' })).toBeNull();
    expect(screen.getByRole('button', { name: TABLE_1 })).toBeDefined();
    expect(document.querySelector('.st-ring')).toBeNull();
    expect(heard()).toBe('Priya Shah left the plan.');
    expect(screen.queryByText('Can’t see who else is here. Reconnecting…')).toBeNull();

    source.publish({ userId: 'u_priya', here: true });

    expect(await screen.findByRole('button', { name: 'Priya Shah' })).toBeDefined();
    expect(heard()).toBe('Priya Shah joined the plan.');
  });

  it('keeps a colleague who keeps saying they are here', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { source } = await onPlanWith([ME, PRIYA]);
    await screen.findByRole('button', { name: 'Priya Shah' });

    for (let second = 0; second < 30; second += 1) {
      act(() => vi.advanceTimersByTime(1_000));
      heardOwn(source);
      if (second % 5 === 0) source.publish({ userId: 'u_priya', here: true });
    }

    expect(screen.getByRole('button', { name: 'Priya Shah' })).toBeDefined();
  });

  it('takes its own connection for dead when it hears nothing, says so, and opens a new one (#62200)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { source } = await onPlanWith([ME, PRIYA]);
    await screen.findByRole('button', { name: 'Priya Shah' });

    act(() => vi.advanceTimersByTime(13_000));

    expect(await screen.findByText('Can’t see who else is here. Reconnecting…')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Priya Shah' })).toBeNull();
    expect(source.readyState).toBe(StubSource.CLOSED);

    act(() => vi.advanceTimersByTime(5_000));
    await waitFor(() => expect(seatingSources()).toHaveLength(2));
    act(() => seatingSources()[1]!.onopen?.());

    expect(await screen.findByRole('button', { name: 'Priya Shah' })).toBeDefined();
  });

  it('keeps one read-out across Reconnecting and back, its words as they were (sc-164116)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const here = [ME];
    const { source } = await onPlanWith(here);
    const readOuts = () => document.querySelectorAll('.st-top p.desk-unseen[role="status"]');
    const readOut = readOuts()[0] as HTMLElement;
    readOut.dataset.mark = '1';
    const same = () => {
      expect(readOuts()).toHaveLength(1);
      expect((readOuts()[0] as HTMLElement).dataset.mark).toBe('1');
    };

    source.publish(PRIYA);
    here.push(PRIYA);
    await screen.findByRole('button', { name: 'Priya Shah' });
    same();
    expect(readOut.textContent).toBe('Priya Shah joined the plan.');

    act(() => vi.advanceTimersByTime(13_000));
    await screen.findByText('Can’t see who else is here. Reconnecting…');
    same();
    expect(readOut.textContent).toBe('Priya Shah joined the plan.');

    act(() => vi.advanceTimersByTime(5_000));
    await waitFor(() => expect(seatingSources()).toHaveLength(2));
    act(() => seatingSources()[1]!.onopen?.());
    await waitFor(() =>
      expect(screen.queryByText('Can’t see who else is here. Reconnecting…')).toBeNull(),
    );
    same();
    expect(readOut.textContent).toBe('Priya Shah joined the plan.');

    const live = seatingSources()[1]!;
    live.publish({ ...PRIYA, active: false });
    act(() => vi.advanceTimersByTime(1_000));
    await waitFor(() => expect(readOut.textContent).toBe('Priya Shah left the plan.'));
    expect(screen.queryByRole('button', { name: 'Priya Shah' })).toBeNull();
    same();

    live.publish(PRIYA);
    await screen.findByRole('button', { name: 'Priya Shah' });
    same();
    expect(readOut.textContent).toBe('Priya Shah joined the plan.');
  });

  class StubWorker {
    static made: StubWorker[] = [];
    url = '';
    every = 0;
    onmessage: (() => void) | null = null;
    onerror: (() => void) | null = null;
    terminated = false;
    constructor(url: URL) {
      this.url = url.href;
      StubWorker.made.push(this);
    }
    postMessage(ms: number) {
      this.every = ms;
    }
    terminate() {
      this.terminated = true;
    }
  }

  it('beats from a worker served from its own origin, whose timers a hidden tab does not hold back to one a minute', async () => {
    StubWorker.made = [];
    vi.stubGlobal('Worker', StubWorker);
    const { sent } = await onPlanWith([ME]);
    await waitFor(() => expect(beatsSent(sent)).toBe(1));
    const beating = StubWorker.made.find((one) => one.every === 5_000)!;

    expect(new URL(beating.url).origin).toBe(window.location.origin);

    act(() => beating.onmessage?.());

    await waitFor(() => expect(beatsSent(sent)).toBe(2));
  });

  it('beats from the page when the worker is refused after it was made, rather than going silent', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    StubWorker.made = [];
    vi.stubGlobal('Worker', StubWorker);
    const { sent, source } = await onPlanWith([ME]);
    await waitFor(() => expect(beatsSent(sent)).toBe(1));

    act(() => StubWorker.made.forEach((one) => one.onerror?.()));
    act(() => vi.advanceTimersByTime(5_000));
    heardOwn(source);

    await waitFor(() => expect(beatsSent(sent)).toBe(2));
    expect(StubWorker.made.every((one) => one.terminated)).toBe(true);
  });

  it('neither leaves nor reconnects when its timers wake a minute late, and says it is here at once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { sent, source } = await onPlanWith([ME, PRIYA]);
    const heard = () => document.querySelector('.st-top [aria-live="polite"]')?.textContent ?? '';
    await waitFor(() => expect(beatsSent(sent)).toBe(1));

    vi.setSystemTime(Date.now() + 60_000);
    act(() => vi.advanceTimersByTime(1_000));
    act(() => vi.advanceTimersByTime(1_000));

    await waitFor(() => expect(beatsSent(sent)).toBeGreaterThanOrEqual(2));
    expect(screen.queryByText('Can’t see who else is here. Reconnecting…')).toBeNull();
    expect(source.readyState).not.toBe(StubSource.CLOSED);
    expect(seatingSources()).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Priya Shah' })).toBeDefined();
    expect(heard()).not.toContain('left the plan');
  });

  it('shows no email address', async () => {
    await onPlanWith([ME, PRIYA, SADE]);
    await screen.findByRole('button', { name: 'Priya Shah' });

    expect(document.body.textContent).not.toContain('@');
  });
});

describe('A second finger on a box pans and keeps the choice (sc-60666)', () => {
  beforeAll(standInPointerEvents);

  const TABLE_2 = 'Table 2, round, 0 of 10 seats taken';
  const threeTables = () =>
    seating(
      withTables(
        table(),
        table({ id: 't2', name: 'Table 2', xCm: 600 }),
        table({ id: 't3', name: 'Table 3', xCm: 1800 }),
      ),
    );

  function finger(
    kind: 'down' | 'move' | 'up',
    id: number,
    [clientX, clientY]: readonly [number, number],
    on: Element | Window = window,
  ): void {
    const init = { button: 0, pointerId: id, pointerType: 'touch', clientX, clientY };

    if (kind === 'down') fireEvent.pointerDown(on, init);
    else if (kind === 'move') fireEvent.pointerMove(on, init);
    else fireEvent.pointerUp(on, init);
  }

  function centre(id: string): [number, number] {
    const body = document.querySelector(`[data-table="${id}"] .st-body`)!;

    return [Number(body.getAttribute('cx')), Number(body.getAttribute('cy'))];
  }

  function floorAt(): [string | null, string | null] {
    const floor = document.querySelector('.st-floor');

    return [floor?.getAttribute('x') ?? null, floor?.getAttribute('y') ?? null];
  }

  function heard(): string {
    return document.querySelector('p.visually-hidden[aria-live]')?.textContent ?? '';
  }

  async function onThree(): Promise<{ line: string; body: unknown }[]> {
    signedIn();
    const sent = await onSeating({ 'GET /api/events/ev_1/seating-plan': threeTables });

    await screen.findByRole('button', { name: TABLE_1 });
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    return sent;
  }

  async function chooseOneAndTwo(): Promise<void> {
    await chooseTable(TABLE_1);
    fireEvent.click(screen.getByRole('button', { name: TABLE_2 }), { shiftKey: true });
    await screen.findByRole('heading', { level: 2, name: '2 chosen' });
  }

  async function boxOverTable3(): Promise<[number, number]> {
    const [x, y] = centre('t3');

    finger('down', 1, [x - 4, y - 4], document.querySelector('.st-floor')!);
    finger('move', 1, [x + 4, y + 4]);
    expect(document.querySelector('.st-box-drawn')).not.toBeNull();
    return [x + 4, y + 4];
  }

  function secondFingerPans(at: readonly [number, number], on: Element): void {
    finger('down', 2, [at[0] + 40, at[1]], on);
    expect(document.querySelector('.st-box-drawn')).toBeNull();
    const was = floorAt();

    finger('move', 1, [at[0] + 30, at[1] + 30]);
    finger('move', 2, [at[0] + 70, at[1] + 30]);
    expect(floorAt()).not.toEqual(was);
    finger('up', 1, [at[0] + 30, at[1] + 30]);
    finger('up', 2, [at[0] + 70, at[1] + 30]);
    fireEvent.click(document.querySelector('.st-floor')!);
  }

  it('puts back the choice from before the box, and lifting after the pan neither clears it nor announces it', async () => {
    await onThree();
    await chooseOneAndTwo();
    const said = heard();
    const at = await boxOverTable3();

    expect(await screen.findByRole('heading', { level: 2, name: 'Table 3' })).toBeDefined();
    secondFingerPans(at, document.querySelector('.st-floor')!);
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    expect(heard()).toBe(said);
  });

  it('opens the one item’s panel again when one was chosen before the box', async () => {
    await onThree();
    await chooseTable(TABLE_1);
    const at = await boxOverTable3();

    expect(await screen.findByRole('heading', { level: 2, name: 'Table 3' })).toBeDefined();
    secondFingerPans(at, document.querySelector('.st-floor')!);
    expect(await screen.findByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();
  });

  it('takes out what the box added while Add to choice is on, and leaves Add to choice on', async () => {
    await onThree();
    const add = screen.getByRole('button', { name: 'Add to choice' });

    fireEvent.click(add);
    fireEvent.click(screen.getByRole('button', { name: TABLE_1 }));
    fireEvent.click(screen.getByRole('button', { name: TABLE_2 }));
    await screen.findByRole('heading', { level: 2, name: '2 chosen' });
    const at = await boxOverTable3();

    expect(await screen.findByRole('heading', { level: 2, name: '3 chosen' })).toBeDefined();
    secondFingerPans(at, document.querySelector('.st-floor')!);
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    expect(add.getAttribute('aria-pressed')).toBe('true');
  });

  it('ends with nothing chosen when nothing was chosen before the box', async () => {
    await onThree();
    const at = await boxOverTable3();

    expect(await screen.findByRole('heading', { level: 2, name: 'Table 3' })).toBeDefined();
    secondFingerPans(at, document.querySelector('.st-floor')!);
    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 2, name: 'Table 3' })).toBeNull(),
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Room' })).toBeDefined();
  });

  it('pans from a second finger on an item without moving it, choosing it or taking it out', async () => {
    const sent = await onThree();

    await chooseOneAndTwo();
    const onFloor = () => centre('t1')[0] - Number(floorAt()[0]);
    const was = onFloor();
    const at = await boxOverTable3();
    const item = screen.getByRole('button', { name: TABLE_1 });

    secondFingerPans(at, item);
    fireEvent.click(item);
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    expect(sent.some((one) => one.line.includes('/seating-plan/furniture'))).toBe(false);
    expect(onFloor()).toBeCloseTo(was, 0);
  });

  it('pans from a second finger on a resize handle without resizing the table', async () => {
    const sent = await onThree();

    await chooseTable(TABLE_1);
    const at = await boxOverTable3();

    expect(await screen.findByRole('heading', { level: 2, name: 'Table 3' })).toBeDefined();
    const handle = document.querySelector('.st-handle-hit[data-handle="se"]')!;

    secondFingerPans(at, handle);
    expect(await screen.findByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();
    expect(sent.some((one) => one.line.includes('/seating-plan/furniture'))).toBe(false);
  });

  it('pans and keeps the choice when both fingers land together', async () => {
    await onThree();
    await chooseOneAndTwo();
    const [x, y] = centre('t3');
    const floor = document.querySelector('.st-floor')!;

    finger('down', 1, [x, y + 200], floor);
    finger('down', 2, [x + 40, y + 200], floor);
    const was = floorAt();

    finger('move', 1, [x + 30, y + 230]);
    finger('move', 2, [x + 70, y + 230]);
    expect(floorAt()).not.toEqual(was);
    finger('up', 1, [x + 30, y + 230]);
    finger('up', 2, [x + 70, y + 230]);
    fireEvent.click(floor);
    expect(screen.getByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
  });
});

function guest(more: Record<string, unknown> = {}) {
  return {
    id: 'g_ada',
    fullName: 'Ada Obi',
    leadId: null,
    position: 1,
    reply: 'coming',
    groupId: null,
    groupName: 'Family',
    seat: null,
    ...more,
  };
}

const ADA_PARTY = [
  guest(),
  guest({ id: 'g_ada2', fullName: 'Chidi Obi', leadId: 'g_ada', position: 2 }),
  guest({ id: 'g_ada3', fullName: null, leadId: 'g_ada', position: 3 }),
  guest({
    id: 'g_bola',
    fullName: 'Bọ́lá Ade',
    position: 4,
    groupName: 'Work',
    reply: 'maybe',
  }),
];

function withGuests(guests: unknown[], ...tables: ReturnType<typeof table>[]) {
  return { ...withTables(...tables), guests };
}

function moved(planned: unknown, moves: unknown[], apart = false) {
  return json({ seating: { measurementSystem: 'metric', plan: planned }, moves, apart });
}

describe('Seating a guest at a desk (sc-4013)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('describes a picked party with the saved access requests of each person', async () => {
    signedIn();
    const leadRequest = 'Room for my guide dog.';
    const companionRequest = 'A seat facing the speeches.';
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withGuests(
            [
              guest({ accessRequest: leadRequest }),
              guest({
                id: 'unnamed',
                fullName: null,
                leadId: 'g_ada',
                position: 2,
                accessRequest: companionRequest,
              }),
              guest({ id: 'no-request', fullName: 'Bola Ade', leadId: 'g_ada', position: 3 }),
            ],
            table(),
          ),
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    const party = within(screen.getByRole('list', { name: 'Without a seat' })).getByRole('button', {
      name: /Ada Obi/,
    });
    expect(screen.queryByText(leadRequest)).toBeNull();
    fireEvent.click(party);
    const description = document.getElementById(party.getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toContain(`Ada Obi${leadRequest}`);
    expect(description?.textContent).toContain(`Guest of Ada Obi${companionRequest}`);
    expect(description?.textContent).not.toContain('Bola Ade');
    expect(screen.getByText(companionRequest).getAttribute('dir')).toBe('auto');
  });

  it('names an unnamed companion picked alone once, in their row', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withGuests(
            [
              guest({ seat: { kind: 'table', id: 't1', seat: 1 } }),
              guest({
                id: 'unnamed',
                fullName: null,
                leadId: 'g_ada',
                position: 2,
                accessRequest: 'Near the door.',
              }),
            ],
            table(),
          ),
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    const list = within(screen.getByRole('list', { name: 'Without a seat' }));
    fireEvent.click(list.getByRole('button', { name: /Guest of Ada Obi/ }));
    expect(list.getByText('Near the door.')).toBeDefined();
    expect(list.getAllByText('Guest of Ada Obi')).toHaveLength(1);
  });

  it('keeps each access request with its own chair, including a held companion chair', async () => {
    signedIn();
    const leadRequest = 'Room for my guide dog.';
    const companionRequest = 'A seat facing the speeches.';
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withGuests(
            [
              guest({
                accessRequest: leadRequest,
                seat: { kind: 'table', id: 't1', seat: 1 },
              }),
              guest({
                id: 'unnamed',
                fullName: null,
                leadId: 'g_ada',
                position: 2,
                accessRequest: companionRequest,
                seat: { kind: 'table', id: 't1', seat: 2 },
              }),
            ],
            table(),
          ),
        ),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'List' }));
    fireEvent.click(screen.getByRole('button', { name: /All · 1/ }));
    fireEvent.click(screen.getByRole('button', { name: /Table 1/ }));

    const lead = screen.getByRole('button', { name: 'Ada Obi', description: /my guide dog/ });
    const companion = screen.getByRole('cell', { description: /seat facing the speeches/ });
    expect(lead.closest('tr')?.textContent).not.toContain(companionRequest);
    expect(companion.textContent).toContain('Guest of Ada Obi');
    expect(companion.textContent).not.toContain(leadRequest);
  });

  it('lists who is coming without a seat in Seat, with Not sure yet behind the switch, and finds by name', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(ADA_PARTY, table())),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    expect(screen.getByRole('tab', { name: 'Seat' }).getAttribute('aria-selected')).toBe('true');
    const list = screen.getByRole('list', { name: 'Without a seat' });

    expect(
      within(list)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['AOAda Obi + 2Family']);
    expect(document.querySelector('.st-tray-count')?.textContent).toBe('3');

    fireEvent.click(screen.getByRole('switch', { name: 'Also show Not sure yet and No reply' }));
    expect(screen.getByText('1 more: Not sure yet or No reply')).toBeDefined();
    expect(within(list).getAllByRole('button')).toHaveLength(2);
    expect(within(list).getByText('Work · Not sure yet')).toBeDefined();
    expect(document.querySelector('.st-tray-count')?.textContent).toBe('4');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search by name' }), {
      target: { value: 'bola' },
    });
    expect(
      within(list)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['BABọ́lá AdeWork · Not sure yet']);

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search by name' }), {
      target: { value: 'nobody' },
    });
    expect(screen.getByText('Nobody without a seat matches this search.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search and group' }));
    expect(
      within(screen.getByRole('list', { name: 'Without a seat' })).getAllByRole('button'),
    ).toHaveLength(2);
  });

  const chiefs = [
    guest({
      id: 'g_place',
      fullName: null,
      leadId: 'g_chief',
      household: 'Chief Okonkwo-Williams',
      position: 2,
    }),
    guest({
      id: 'g_ifeoma',
      fullName: 'Ifeoma Okonkwo-Williams',
      leadId: 'g_chief',
      household: 'Chief Okonkwo-Williams',
      position: 3,
    }),
    guest({
      id: 'g_kamsi',
      fullName: 'Kamsi Okonkwo-Williams',
      leadId: 'g_chief',
      household: 'Chief Okonkwo-Williams',
      position: 4,
    }),
  ];

  async function waitingRows(guests: unknown[]): Promise<(string | null)[]> {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(guests, table())),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));

    return within(screen.getByRole('list', { name: 'Without a seat' }))
      .getAllByRole('button')
      .map((one) => one.textContent);
  }

  it('leads a household waiting without its named guest by its first named companion (sc-5223)', async () => {
    expect(await waitingRows(chiefs)).toEqual(['IOIfeoma Okonkwo-Williams + 2Family']);
  });

  it('names its unnamed place, left waiting alone, as the named guest’s (sc-5223)', async () => {
    const seated = { kind: 'table', id: 't1', seat: 1 };
    const left = chiefs.map((one) => (one.fullName == null ? one : { ...one, seat: seated }));

    expect(await waitingRows(left)).toEqual(['GOGuest of Chief Okonkwo-WilliamsFamily']);
  });

  it('seats both unnamed companions of a seated lead from a single tray row (sc-177723)', async () => {
    const ada = guest({ seat: { kind: 'table', id: 't1', seat: 1 } });
    const companions = [1, 2].map((position) =>
      guest({ id: `g_place${position}`, fullName: null, leadId: ada.id, position }),
    );
    const second = table({ id: 't2', name: 'Table 2', xCm: 400 });
    const seated = companions.map((one, index) => ({
      ...one,
      seat: { kind: 'table', id: 't2', seat: index + 1 },
    }));
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ada, ...companions], table(), second)),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(
          withGuests([ada, ...seated], table(), second),
          seated.map((one) => ({ guestId: one.id, from: null, to: one.seat })),
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    const list = within(screen.getByRole('list', { name: 'Without a seat' }));
    const party = list.getByRole('button', { name: /Guest of Ada Obi \+ 1/ });
    expect(list.getAllByRole('button')).toEqual([party]);
    expect(document.querySelector('.st-tray-count')?.textContent).toBe('2');
    fireEvent.click(party);
    fireEvent.click(screen.getByRole('button', { name: /^Table 2, (?!Seat)/ }));

    expect(
      await screen.findAllByText('Guest of Ada Obi and 1 guest are at Table 2.'),
    ).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/seat'))?.body).toMatchObject({
      guestId: 'g_place1',
      placeId: 't2',
    });
    expect(screen.queryByRole('button', { name: /Guest of Ada Obi \+ 1/ })).toBeNull();
    expect(document.querySelector('.st-tray-count')?.textContent).toBe('0');
  });

  it('says nobody matches under a search, not that everyone has a seat, when the last party is seated', async () => {
    signedIn();
    const seated = ADA_PARTY.map((one, index) =>
      index < 3 ? { ...one, seat: { kind: 'table', id: 't1', seat: index + 1 } } : one,
    );
    const moves = [0, 1, 2].map((index) => ({
      guestId: ADA_PARTY[index]!.id,
      from: null,
      to: { kind: 'table', id: 't1', seat: index + 1 },
    }));
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(ADA_PARTY, table())),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(withGuests(seated, table()), moves),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search by name' }), {
      target: { value: 'ada' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi \+ 2/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));

    expect(await screen.findByText('Nobody without a seat matches this search.')).toBeDefined();
    expect(screen.queryByText('Everyone who is coming has a seat.')).toBeNull();
  });

  it('lists the tray by group in the chips’ order, then by name, with No group last', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withGuests(
            [
              guest({ id: 'g_z', fullName: 'Zainab Bello', position: 1, groupName: 'Groom' }),
              guest({ id: 'g_a', fullName: 'Ada Obi', position: 2, groupName: 'Bride' }),
              guest({ id: 'g_k', fullName: 'Kunle Ade', position: 3, groupName: null }),
              guest({ id: 'g_b', fullName: 'Bola Eze', position: 4, groupName: 'Bride' }),
            ],
            table(),
          ),
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    expect(
      within(screen.getByRole('list', { name: 'Without a seat' }))
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['AOAda ObiBride', 'BEBola EzeBride', 'ZBZainab BelloGroom', 'KAKunle AdeNo group']);
  });

  it('says everyone has a seat when everyone coming is seated', async () => {
    signedIn();
    const seated = guest({ seat: { kind: 'table', id: 't1', seat: 1 } });
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([seated], table())),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    expect(screen.getByText('Everyone who is coming has a seat.')).toBeDefined();
  });

  it('shows Nobody has said they’re coming yet with nobody seated and nobody coming', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([guest({ reply: 'noReply' })], table())),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    expect(screen.getByText('Nobody has said they’re coming yet.')).toBeDefined();
  });

  it('picks a party, seats it at the table clicked with Undo, and Undo puts it back', async () => {
    signedIn();
    const seated = ADA_PARTY.map((one, index) =>
      index < 3 ? { ...one, seat: { kind: 'table', id: 't1', seat: index + 1 } } : one,
    );
    const moves = [0, 1, 2].map((index) => ({
      guestId: ADA_PARTY[index]!.id,
      from: null,
      to: { kind: 'table', id: 't1', seat: index + 1 },
    }));
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(ADA_PARTY, table())),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(withGuests(seated, table()), moves),
      'POST /api/events/ev_1/seating-plan/guests/undo': () =>
        moved(withGuests(ADA_PARTY, table()), []),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi \+ 2/ }));
    expect(screen.getByRole('button', { name: /Ada Obi \+ 2/, pressed: true })).toBeDefined();
    expect(screen.getByText('Now pick a table for Ada Obi and 2 guests.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));
    expect(await screen.findAllByText('Ada Obi and 2 guests are at Table 1.')).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/seat'))?.body).toEqual({
      guestId: 'g_ada',
      kind: 'table',
      placeId: 't1',
      seat: null,
      justGuest: false,
    });
    expect(screen.queryByRole('list', { name: 'Without a seat' })).toBeNull();
    expect(screen.getByText('Everyone who is coming has a seat.')).toBeDefined();

    fireEvent.click(lineUndo());
    await waitFor(() =>
      expect(sent.find((one) => one.line.endsWith('/guests/undo'))?.body).toEqual({ moves }),
    );
    expect(await screen.findByRole('button', { name: /Ada Obi \+ 2/ })).toBeDefined();
  });

  it('asks before taking a guest’s chair, swaps on Swap with, and Undo trades them back', async () => {
    signedIn();
    const funmi = guest({ id: 'g_funmi', fullName: 'Funmi Adeyemi', position: 2 });
    const kemi = guest({
      id: 'g_kemi',
      fullName: 'Kemi Ade',
      position: 3,
      seat: { kind: 'table', id: 't1', seat: 2 },
    });
    const before = [guest({ seat: { kind: 'table', id: 't1', seat: 3 } }), funmi, kemi];
    const moves = [
      { guestId: 'g_funmi', from: null, to: { kind: 'table', id: 't1', seat: 3 } },
      { guestId: 'g_ada', from: { kind: 'table', id: 't1', seat: 3 }, to: null },
    ];
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(before, table())),
      'POST /api/events/ev_1/seating-plan/guests/swap': () =>
        moved(withGuests([guest(), { ...funmi, seat: moves[0]!.to }, kemi], table()), moves),
      'POST /api/events/ev_1/seating-plan/guests/undo': () =>
        moved(withGuests(before, table()), []),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Funmi Adeyemi/ }));
    press('Zoom in', 6);
    const kemiChair = screen.getByRole('button', { name: 'Table 1, Seat 2, Kemi Ade, Coming' });

    kemiChair.focus();
    fireEvent.keyDown(kemiChair, { key: 'Enter' });
    const asked = await screen.findByRole('dialog', { name: 'Table 1' });

    expect(asked.textContent).toContain('Table 1, seat 2 is Kemi Ade’s.');
    expect(document.activeElement).toBe(within(asked).getByRole('button', { name: 'Cancel' }));
    expect(document.querySelector('.st-under-views')?.textContent).not.toContain('Kemi Ade’s');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Table 1' })).toBeNull();
    expect(screen.getByText('Now pick a table for Funmi Adeyemi.')).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(kemiChair));

    fireEvent.click(kemiChair);
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );
    expect(screen.queryByText('Table 1, seat 2 is Kemi Ade’s.')).toBeNull();
    expect(sent.some((one) => one.line.endsWith('/guests/swap'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Table 1, Seat 3, Ada Obi, Coming' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Swap with Ada Obi' }));
    expect(await screen.findAllByText('Funmi Adeyemi is at Table 1.')).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/swap'))?.body).toEqual({
      guestId: 'g_funmi',
      withGuestId: 'g_ada',
    });

    fireEvent.click(lineUndo());
    await waitFor(() =>
      expect(sent.find((one) => one.line.endsWith('/guests/undo'))?.body).toEqual({ moves }),
    );
  });

  it('keeps the pick and says nothing when the seat answer moved nobody (sc-145124)', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([guest()], table())),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(withGuests([guest()], table()), []),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));

    await waitFor(() => expect(sent.some((one) => one.line.endsWith('/guests/seat'))).toBe(true));
    expect(await screen.findByRole('button', { name: /Ada Obi/, pressed: true })).toBeDefined();
    expect(screen.queryByText(/are at|is at/)).toBeNull();
    expect(lineUndoOrNull()).toBeNull();
  });

  it('says a full table and a short one, keeping the pick, and seats just the guest when asked', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withGuests(
            ADA_PARTY,
            table({ seats: 2 }),
            table({ id: 't2', name: 'Table 13', seats: 4, xCm: 400 }),
          ),
        ),
      'POST /api/events/ev_1/seating-plan/guests/seat': (body) =>
        (body as { placeId: string }).placeId === 't2'
          ? problem('seating_table_full', 409)
          : (body as { justGuest: boolean }).justGuest
            ? moved(
                withGuests(
                  [{ ...ADA_PARTY[0], seat: { kind: 'table', id: 't1', seat: 1 } }],
                  table({ seats: 2 }),
                ),
                [{ guestId: 'g_ada', from: null, to: { kind: 'table', id: 't1', seat: 1 } }],
              )
            : problem('seating_table_short', 409, { free: 2, party: 3 }),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi \+ 2/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Table 13, (?!Seat)/ }));
    expect(
      await screen.findByText(
        'Table 13 is full. Pick another table, or move someone off it first.',
      ),
    ).toBeDefined();
    expect(lineUndoOrNull()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));
    expect(
      await screen.findByText('Table 1 has 2 free seats. Ada Obi’s party is 3.'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Seat just Ada Obi' }));
    expect(await screen.findAllByText('Ada Obi is at Table 1.')).not.toHaveLength(0);
    expect(
      sent.filter((one) => one.line.endsWith('/guests/seat')).map((one) => one.body),
    ).toMatchObject([{ placeId: 't2' }, { placeId: 't1' }, { placeId: 't1', justGuest: true }]);
  });

  it('says the race and a refused Undo with no Undo of their own', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([guest()], table())),
      'POST /api/events/ev_1/seating-plan/guests/seat': () => problem('seating_seat_taken', 409),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    expect(screen.getByText('Now pick a table for Ada Obi.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));
    expect(
      await screen.findByText('Someone just took that seat. Ada Obi is still without a seat.'),
    ).toBeDefined();
    expect(lineUndoOrNull()).toBeNull();
  });

  it.each([
    [{ kind: 'table', id: 't9', seat: 2, name: 'Table 9' }, 'Table 9'],
    [{ kind: 'row', id: 'r1', seat: 3, name: 'B' }, 'Row B'],
  ])('says where a colleague has seated the picked guest (sc-145506)', async (nowAt, place) => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([guest()], table())),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        problem('seating_seat_taken', 409, { nowAt }),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));
    expect(
      await screen.findByText(`Someone just took that seat. Ada Obi is now at ${place}.`),
    ).toBeDefined();
    expect(lineUndoOrNull()).toBeNull();
  });

  it('says on a refused Swap with where a colleague has seated the picked guest (sc-145506)', async () => {
    signedIn();
    const funmi = guest({ id: 'g_funmi', fullName: 'Funmi Adeyemi', position: 2 });
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withGuests([guest({ seat: { kind: 'table', id: 't1', seat: 3 } }), funmi], table()),
        ),
      'POST /api/events/ev_1/seating-plan/guests/swap': () =>
        problem('seating_seat_taken', 409, {
          nowAt: { kind: 'row', id: 'r1', seat: 3, name: 'B' },
        }),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Funmi Adeyemi/ }));
    press('Zoom in', 6);
    fireEvent.click(screen.getByRole('button', { name: 'Table 1, Seat 3, Ada Obi, Coming' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Swap with Ada Obi' }));
    expect(
      await screen.findByText('Someone just took that seat. Funmi Adeyemi is now at Row B.'),
    ).toBeDefined();
    expect(lineUndoOrNull()).toBeNull();
  });

  it('drops the pick on Esc and on Cancel', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([guest()], table())),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByText('Now pick a table for Ada Obi.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Now pick a table for Ada Obi.')).toBeNull();
  });

  it('lets nobody be picked without seating.manage', async () => {
    signedIn();
    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withGuests([guest()], table())) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    expect(screen.getByRole('button', { name: /Ada Obi/ })).toHaveProperty('disabled', true);
  });
});

describe('Holding Space pans with an item focused, and Space acts on release (sc-62095)', () => {
  beforeAll(standInPointerEvents);

  const TABLE_2 = 'Table 2, round, 0 of 10 seats taken';
  const at = { button: 0, pointerId: 1 };

  function heard(): string {
    return document.querySelector('p.visually-hidden[aria-live]')?.textContent ?? '';
  }

  function chosen(): string | null {
    return document.querySelector('.st-panel h2')?.textContent ?? null;
  }

  function item(name: string): Element {
    return screen.getByRole('button', { name });
  }

  async function onTwo(): Promise<void> {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(table(), table({ id: 't2', name: 'Table 2', xCm: 600 }))),
    });
    await screen.findByRole('button', { name: TABLE_1 });
    press('Zoom in', 3);
  }

  function spaceDrag(on: Element): void {
    const floor = document.querySelector('.st-floor')!;
    const room = document.querySelector('.st-room')!;
    const was = centreOf('t1');

    fireEvent.keyDown(on, { key: ' ' });
    expect(fireEvent.mouseDown(floor, { button: 0 })).toBe(false);
    fireEvent.pointerDown(floor, { ...at, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(room, { ...at, clientX: 160, clientY: 100 });
    expect(centreOf('t1')).toBeCloseTo(was + 60, 0);
    fireEvent.pointerUp(document.body, { ...at, clientX: 160, clientY: 100 });
    fireEvent.click(floor);
    fireEvent.keyUp(on, { key: ' ' });
  }

  async function addToChoice(): Promise<void> {
    fireEvent.click(screen.getByRole('button', { name: 'Add to choice' }));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Add to choice' }).getAttribute('aria-pressed'),
      ).toBe('true'),
    );
  }

  it.each([
    ['clicked', false],
    ['reached by Tab', true],
  ])(
    'pans with Table 1 %s and chosen alone, and keeps the choice, the panel and the focus',
    async (_how, byTab) => {
      await onTwo();
      if (byTab) fireEvent.keyDown(window, { key: 'Tab' });
      else await chooseTable(TABLE_1);
      act(() => (item(TABLE_1) as SVGElement).focus());
      if (byTab) {
        fireEvent.keyDown(item(TABLE_1), { key: 'Enter' });
        await screen.findByRole('heading', { level: 2, name: 'Table 1' });
      }
      const said = heard();

      spaceDrag(item(TABLE_1));
      expect(chosen()).toBe('Table 1');
      expect(document.activeElement).toBe(item(TABLE_1));
      expect(heard()).toBe(said);
    },
  );

  it.each([false, true])(
    'pans with Table 1 focused and nothing chosen, Add to choice %s, and chooses nothing',
    async (adding) => {
      await onTwo();
      if (adding) await addToChoice();
      act(() => (item(TABLE_1) as SVGElement).focus());
      spaceDrag(item(TABLE_1));
      expect(item(TABLE_1).getAttribute('aria-pressed')).toBe('false');
      expect(document.activeElement).toBe(item(TABLE_1));
      expect(screen.queryByRole('heading', { level: 2, name: 'Table 1' })).toBeNull();
    },
  );

  it.each([false, true])(
    'pans with Table 1 focused and two chosen, Add to choice %s, and keeps both',
    async (adding) => {
      await onTwo();
      await chooseTable(TABLE_1);
      fireEvent.click(item(TABLE_2), { shiftKey: true });
      await screen.findByRole('heading', { level: 2, name: '2 chosen' });
      if (adding) await addToChoice();
      act(() => (item(TABLE_1) as SVGElement).focus());
      const said = heard();

      spaceDrag(item(TABLE_1));
      expect(chosen()).toBe('2 chosen');
      expect(document.activeElement).toBe(item(TABLE_1));
      expect(heard()).toBe(said);
    },
  );

  it('pans with Table 1 focused and chosen alone while Add to choice is on, and does not take it out', async () => {
    await onTwo();
    await chooseTable(TABLE_1);
    await addToChoice();
    act(() => (item(TABLE_1) as SVGElement).focus());
    spaceDrag(item(TABLE_1));
    expect(item(TABLE_1).getAttribute('aria-pressed')).toBe('true');
  });

  it('chooses on release, not on the press, and chooses Table 2 alone', async () => {
    await onTwo();
    await chooseTable(TABLE_1);
    act(() => (item(TABLE_2) as SVGElement).focus());
    fireEvent.keyDown(item(TABLE_2), { key: ' ' });
    expect(chosen()).toBe('Table 1');
    fireEvent.keyUp(item(TABLE_2), { key: ' ' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Table 2' })).toBeDefined();
  });

  it('adds on release with Shift held, as with Shift held only when Space comes up', async () => {
    await onTwo();
    await chooseTable(TABLE_1);
    act(() => (item(TABLE_2) as SVGElement).focus());
    fireEvent.keyDown(item(TABLE_2), { key: ' ', shiftKey: true });
    expect(chosen()).toBe('Table 1');
    fireEvent.keyUp(item(TABLE_2), { key: ' ', shiftKey: true });
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();

    fireEvent.keyDown(item(TABLE_2), { key: ' ' });
    fireEvent.keyUp(item(TABLE_2), { key: ' ', shiftKey: true });
    expect(await screen.findByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();
  });

  it('adds once on release while Add to choice is on, however long Space repeats', async () => {
    await onTwo();
    await chooseTable(TABLE_1);
    await addToChoice();
    act(() => (item(TABLE_2) as SVGElement).focus());
    fireEvent.keyDown(item(TABLE_2), { key: ' ' });
    for (let times = 0; times < 5; times += 1)
      fireEvent.keyDown(item(TABLE_2), { key: ' ', repeat: true });
    expect(chosen()).toBe('Table 1');
    fireEvent.keyUp(item(TABLE_2), { key: ' ' });
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
  });

  it('does nothing on release once the focus has left the item Space went down on', async () => {
    await onTwo();
    await chooseTable(TABLE_1);
    act(() => (item(TABLE_2) as SVGElement).focus());
    fireEvent.keyDown(item(TABLE_2), { key: ' ' });
    act(() => (item(TABLE_1) as SVGElement).focus());
    fireEvent.keyUp(item(TABLE_1), { key: ' ' });
    expect(chosen()).toBe('Table 1');
  });

  it('still acts on the press of Enter and Shift+Enter', async () => {
    await onTwo();
    await chooseTable(TABLE_1);
    fireEvent.keyDown(item(TABLE_2), { key: 'Enter', shiftKey: true });
    expect(await screen.findByRole('heading', { level: 2, name: '2 chosen' })).toBeDefined();
    fireEvent.keyDown(item(TABLE_2), { key: 'Enter' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Table 2' })).toBeDefined();
  });
});

describe('An item moved by keys stays clear of the keys strip (sc-61042)', () => {
  beforeAll(standInPointerEvents);
  beforeEach(() => localStorage.clear());

  const STRIP = { left: 100, right: 618, top: 600, bottom: 680 };
  let below = 0;

  function floorTop(): number {
    return Number(document.querySelector('.st-room-line')?.getAttribute('y'));
  }

  function rect(left: number, top: number, width: number, height: number): DOMRect {
    return {
      width,
      height,
      left,
      top,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
    } as DOMRect;
  }

  function measure() {
    return vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.getAttribute('data-table') === 't1') return rect(300, floorTop() + below, 100, 100);
      if (this.classList.contains('st-keys'))
        return rect(STRIP.left, STRIP.top, STRIP.right - STRIP.left, STRIP.bottom - STRIP.top);
      return rect(0, 0, 0, 0);
    });
  }

  async function keyed(
    answers: Record<string, Answer> = {},
    more: Record<string, unknown> = {},
    at = 400,
  ) {
    signedIn();
    const long = table({ shape: 'rectangular', seats: 6, widthCm: 180, lengthCm: 76, ...more });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(long)),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        const [item] = (body as { items: Record<string, number>[] }).items;

        return seating(withTables({ ...long, ...item, version: 2 }));
      },
      ...answers,
    });

    await chooseTable('Table 1, rectangular, 0 of 6 seats taken');
    const drawn = document.querySelector('[data-table="t1"]') as SVGGElement & HTMLElement;

    act(() => drawn.focus());
    const was = floorTop();

    below = at - was;
    fireEvent.keyDown(drawn, { key: 'Shift' });
    expect(document.querySelector('.st-keys')).not.toBeNull();
    return { drawn, sent, was };
  }

  async function nextFrame() {
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  }

  function watchShows() {
    const shows: MutationCallback[] = [];

    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(callback: MutationCallback) {
          shows.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    return shows;
  }

  it('pans by the least distance once an arrow, Shift+arrow or R has moved the item under the strip', async () => {
    const measured = measure();

    try {
      const { drawn } = await keyed();
      const zoom = percent();

      for (const key of [
        { key: 'ArrowUp' },
        { key: 'ArrowDown', shiftKey: true },
        { key: 'ArrowLeft' },
        { key: 'R' },
      ]) {
        const was = floorTop();

        below = 520 - was;
        fireEvent.keyDown(drawn, key);
        expect(floorTop()).toBeCloseTo(was - 28, 0);
        expect(percent()).toBe(zoom);
      }
    } finally {
      measured.mockRestore();
    }
  });

  it('does not move the plan for an item a key leaves clear', async () => {
    const measured = measure();

    try {
      const { drawn } = await keyed();
      const was = floorTop();

      fireEvent.keyDown(drawn, { key: 'ArrowUp' });
      expect(floorTop()).toBe(was);
    } finally {
      measured.mockRestore();
    }
  });

  it('keeps the item clear when the room’s foot stops the arrow', async () => {
    const measured = measure();

    try {
      const { drawn, sent } = await keyed({}, { yCm: 1762 });
      const was = floorTop();

      below = 520 - was;
      fireEvent.keyDown(drawn, { key: 'ArrowDown' });
      expect(furniture(sent)).toEqual([]);
      expect(floorTop()).toBeCloseTo(was - 28, 0);
    } finally {
      measured.mockRestore();
    }
  });

  it('pans when the strip grows to a second line while the item has focus', async () => {
    const measured = measure();
    const watched: { callback: ResizeObserverCallback; targets: Element[] }[] = [];

    vi.stubGlobal(
      'ResizeObserver',
      class {
        targets: Element[] = [];
        constructor(callback: ResizeObserverCallback) {
          watched.push({ callback, targets: this.targets });
        }
        observe(target: Element) {
          this.targets.push(target);
        }
        disconnect() {}
      },
    );

    try {
      await keyed();
      const was = floorTop();
      const strip = document.querySelector('.st-keys')!;
      const grow = () =>
        act(() => {
          for (const one of watched)
            if (one.targets.includes(strip))
              one.callback(
                [{ target: strip, contentRect: strip.getBoundingClientRect() }] as never,
                {} as ResizeObserver,
              );
        });

      STRIP.top = 640;
      grow();
      below = 520 - was;
      STRIP.top = 600;
      grow();
      await nextFrame();
      expect(floorTop()).toBeCloseTo(was - 28, 0);
    } finally {
      STRIP.top = 600;
      vi.unstubAllGlobals();
      measured.mockRestore();
    }
  });

  it('pans for where the item lies once a resize that grew the strip has been drawn', async () => {
    const measured = measure();
    const watched: { callback: ResizeObserverCallback; targets: Element[] }[] = [];

    vi.stubGlobal(
      'ResizeObserver',
      class {
        targets: Element[] = [];
        constructor(callback: ResizeObserverCallback) {
          watched.push({ callback, targets: this.targets });
        }
        observe(target: Element) {
          this.targets.push(target);
        }
        disconnect() {}
      },
    );

    try {
      await keyed();
      const was = floorTop();
      const strip = document.querySelector('.st-keys')!;
      const grow = () =>
        act(() => {
          for (const one of watched)
            if (one.targets.includes(strip))
              one.callback(
                [{ target: strip, contentRect: strip.getBoundingClientRect() }] as never,
                {} as ResizeObserver,
              );
        });

      STRIP.top = 640;
      grow();
      STRIP.top = 600;
      grow();
      below = 520 - was;
      await nextFrame();
      expect(floorTop()).toBeCloseTo(was - 28, 0);
    } finally {
      STRIP.top = 600;
      vi.unstubAllGlobals();
      measured.mockRestore();
    }
  });

  it('pans when the strip shows over the item that has focus', async () => {
    const measured = measure();

    watchShows();
    try {
      const { was } = await keyed({}, {}, 520);

      expect(floorTop()).toBeCloseTo(was - 28, 0);
    } finally {
      vi.unstubAllGlobals();
      measured.mockRestore();
    }
  });

  it('pans when a bar appears over the item that has focus', async () => {
    const measured = measure();
    const shows = watchShows();

    try {
      const { was } = await keyed();
      const strip = document.querySelector('.st-keys')!;

      below = 520 - was;
      act(() => {
        for (const show of shows)
          show(
            [{ addedNodes: [strip], removedNodes: [] } as unknown as MutationRecord],
            {} as never,
          );
      });
      await nextFrame();
      expect(floorTop()).toBeCloseTo(was - 28, 0);
    } finally {
      vi.unstubAllGlobals();
      measured.mockRestore();
    }
  });

  it('does not pan when the small map a zoom brings in shows while the item has focus', async () => {
    const measured = measure();
    const shows = watchShows();

    try {
      const { was } = await keyed();
      const small = document.createElement('div');

      small.className = 'st-float st-minimap';
      below = 520 - was;
      act(() => {
        for (const show of shows)
          show(
            [{ addedNodes: [small], removedNodes: [] } as unknown as MutationRecord],
            {} as never,
          );
      });
      await nextFrame();
      expect(floorTop()).toBe(was);
    } finally {
      vi.unstubAllGlobals();
      measured.mockRestore();
    }
  });

  it('never moves the plan for a click or a drag, even with the item where the strip was', async () => {
    const measured = measure();

    try {
      const { drawn } = await keyed();
      const was = floorTop();

      below = 520 - was;
      fireEvent.pointerDown(drawn, { button: 0, pointerId: 1, clientX: 350, clientY: 570 });
      fireEvent.pointerUp(drawn, { button: 0, pointerId: 1, clientX: 350, clientY: 570 });
      fireEvent.click(drawn);
      expect(floorTop()).toBe(was);

      fireEvent.pointerDown(drawn, { button: 0, pointerId: 1, clientX: 350, clientY: 570 });
      fireEvent.pointerMove(drawn, { button: 0, pointerId: 1, clientX: 350, clientY: 640 });
      fireEvent.pointerUp(drawn, { button: 0, pointerId: 1, clientX: 350, clientY: 640 });
      expect(floorTop()).toBe(was);
    } finally {
      measured.mockRestore();
    }
  });
});

describe('A table’s guests in Seat, and the chairs in their states (sc-4013)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const AT_T1 = [
    guest({ reply: 'maybe', seat: { kind: 'table', id: 't1', seat: 1 } }),
    guest({
      id: 'g_ada2',
      fullName: null,
      leadId: 'g_ada',
      position: 2,
      reply: 'maybe',
      seat: { kind: 'table', id: 't1', seat: 2 },
    }),
  ];
  const T2 = table({ id: 't2', name: 'Table 2', seats: 4, xCm: 400 });
  const T3 = table({ id: 't3', name: 'Table 3', seats: 2, unusableSeats: [1], xCm: 700 });

  it('draws a taken and a held chair, counts them, and names each in the legend', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(AT_T1, table())),
    });

    await chooseTable('Table 1, round, 2 of 10 seats taken');
    expect(
      screen.getByRole('button', { name: 'Table 1, Seat 1, Ada Obi, Not sure yet' }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Table 1, Seat 2, Held for a companion' }),
    ).toBeDefined();
    expect(document.querySelectorAll('.st-chair.is-taken')).toHaveLength(1);
    expect(document.querySelectorAll('.st-chair.is-held')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Table 1, Seat 1, Ada Obi, Not sure yet' }));
    expect(
      within(await screen.findByRole('list', { name: 'What the seats show' }))
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual(['Taken', 'Held for a companion', 'Empty', 'Unusable']);
  });

  it('shows a chosen table’s chairs in words in Seat, and Unseat everyone empties it with Undo', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(AT_T1, table())),
      'POST /api/events/ev_1/seating-plan/guests/unseat': () =>
        moved(
          withGuests(
            AT_T1.map((one) => ({ ...one, seat: null })),
            table(),
          ),
          AT_T1.map((one) => ({ guestId: one.id, from: one.seat, to: null })),
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    await chooseTable('Table 1, round, 2 of 10 seats taken');
    expect(screen.getByRole('heading', { level: 2, name: 'Table 1' })).toBeDefined();
    const chairs = document.querySelectorAll('.st-panel .st-row.is-dense');

    expect([...chairs].slice(0, 3).map((one) => one.textContent)).toEqual([
      'Seat 1Ada Obi · Not sure yet',
      'Seat 2Held for a companion · Not sure yet',
      'Seat 3Empty',
    ]);
    expect(chairs).toHaveLength(10);

    fireEvent.click(screen.getByRole('button', { name: 'Unseat everyone' }));
    expect(await screen.findAllByText('Table 1 is empty now.')).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/unseat'))?.body).toEqual({
      kind: 'table',
      placeId: 't1',
    });
    expect(lineUndo()).toBeDefined();
    expect(
      screen.getByText('Nobody here yet. Pick a guest in Seat, then this table.'),
    ).toBeDefined();
  });

  it('offers only the tables with room for all in Move everyone to…, and moves them there', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(AT_T1, table(), T2, T3)),
      'POST /api/events/ev_1/seating-plan/guests/move-everyone': () =>
        moved(
          withGuests(
            AT_T1.map((one, index) => ({
              ...one,
              seat: { kind: 'table', id: 't2', seat: index + 1 },
            })),
            table(),
            T2,
            T3,
          ),
          AT_T1.map((one, index) => ({
            guestId: one.id,
            from: one.seat,
            to: { kind: 'table', id: 't2', seat: index + 1 },
          })),
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    await chooseTable('Table 1, round, 2 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Move everyone to…' }));
    const pop = screen.getByRole('dialog', { name: 'Move everyone to…' });

    expect(within(pop).getByText('Tables with room for all 2.')).toBeDefined();
    expect(
      within(pop)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Table 2No section · 4 free']);

    fireEvent.click(within(pop).getByRole('button', { name: /Table 2/ }));
    expect(await screen.findAllByText('2 guests moved to Table 2.')).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/move-everyone'))?.body).toEqual({
      from: { kind: 'table', id: 't1' },
      to: { kind: 'table', id: 't2' },
    });
    expect(screen.queryByRole('dialog', { name: 'Move everyone to…' })).toBeNull();
  });

  it('says a free seat for them in Move everyone to… on a table of one', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([AT_T1[0]], table(), T2)),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    await chooseTable('Table 1, round, 1 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Move everyone to…' }));
    const pop = screen.getByRole('dialog', { name: 'Move everyone to…' });

    expect(within(pop).getByText('Tables with a free seat for them.')).toBeDefined();
  });

  it('says no other table has room in Move everyone to…, with no list under it', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(AT_T1, table(), T3)),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    await chooseTable('Table 1, round, 2 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Move everyone to…' }));
    const pop = screen.getByRole('dialog', { name: 'Move everyone to…' });

    expect(
      within(pop).getByText('No other table has room for all 2. Move them one at a time.'),
    ).toBeDefined();
    expect(within(pop).queryByRole('list')).toBeNull();
  });

  it('picks a seated guest from their chair in Seat, and moves just them to the next table', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(AT_T1, table(), T2)),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(
          withGuests(
            [{ ...AT_T1[0], seat: { kind: 'table', id: 't2', seat: 1 } }, AT_T1[1]],
            table(),
            T2,
          ),
          [
            {
              guestId: 'g_ada',
              from: { kind: 'table', id: 't1', seat: 1 },
              to: { kind: 'table', id: 't2', seat: 1 },
            },
          ],
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    await chooseTable('Table 1, round, 2 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Table 1, Seat 1, Ada Obi, Not sure yet' }));
    expect(screen.getByText('Now pick a table for Ada Obi.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /^Table 2, (?!Seat)/ }));
    expect(await screen.findAllByText('Ada Obi is at Table 2.')).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/seat'))?.body).toMatchObject({
      guestId: 'g_ada',
      placeId: 't2',
    });
  });

  it('seats by keyboard: a picked guest, arrows step between tables, Enter seats, Esc drops', async () => {
    signedIn();
    const T2 = table({ id: 't2', name: 'Table 2', seats: 4, xCm: 400 });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([guest()], table(), T2)),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(withGuests([guest({ seat: { kind: 'table', id: 't1', seat: 1 } })], table(), T2), [
          { guestId: 'g_ada', from: null, to: { kind: 'table', id: 't1', seat: 1 } },
        ]),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    const ada = screen.getByRole('button', { name: /Ada Obi/ });

    fireEvent.click(ada);
    expect(screen.getByText('Now pick a table for Ada Obi.')).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('Now pick a table for Ada Obi.')).toBeNull();

    fireEvent.click(ada);
    const t2 = screen.getByRole('button', { name: /^Table 2, (?!Seat)/ });
    const t1 = screen.getByRole('button', { name: /^Table 1, (?!Seat)/ });

    t2.focus();
    fireEvent.keyDown(t2, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(t1);
    fireEvent.keyDown(t1, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(t2);
    fireEvent.keyDown(t2, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(t1);

    fireEvent.keyDown(t1, { key: 'Enter' });
    expect(await screen.findAllByText('Ada Obi is at Table 1.')).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/seat'))?.body).toMatchObject({
      guestId: 'g_ada',
      placeId: 't1',
    });
  });

  it('takes Rename back to Arrange with the name field', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(AT_T1, table())),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    await chooseTable('Table 1, round, 2 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    expect(screen.getByRole('tab', { name: 'Arrange' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeDefined();
  });
});

describe('The Tables view (sc-4013)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const SECTIONS = [
    { id: 's_stage', name: 'Stage', colour: 'blue', version: 1 },
    { id: 's_garden', name: 'Garden', colour: 'olive', version: 1 },
  ];

  function roomOfCards() {
    return {
      ...withGuests(
        [
          guest({ seat: { kind: 'table', id: 't10', seat: 1 } }),
          guest({ id: 'g_bo', fullName: 'Bo Ade', position: 2 }),
        ],
        table({ id: 't10', name: 'Table 10', sectionId: 's_stage', xCm: 300 }),
        table({ id: 't2', name: 'Table 2', sectionId: 's_stage', xCm: 700, seats: 8 }),
        table({ id: 't1', name: 'Table 1', sectionId: 's_garden', xCm: 1100 }),
        table({ id: 't3', name: 'Table 3', sectionId: null, xCm: 1500 }),
      ),
      sections: plan(SECTIONS).sections,
    };
  }

  it('shows a card per table by section, then by name in number order, and filters by section', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(roomOfCards()),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Tables' }));
    const cards = () =>
      [...document.querySelectorAll('.st-cards .st-card-hit')].map((one) =>
        one.getAttribute('aria-label'),
      );

    expect(cards()).toEqual([
      'Table 2, 0 of 8, Stage',
      'Table 10, 1 of 10, Stage',
      'Table 1, 0 of 10, Garden',
      'Table 3, 0 of 10',
    ]);
    expect(document.querySelectorAll('.st-cards .st-chair.is-taken')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Garden' }));
    expect(cards()).toEqual(['Table 1, 0 of 10, Garden']);
    fireEvent.click(screen.getByRole('button', { name: 'All sections' }));
    expect(cards()).toHaveLength(4);
  });

  it('seats a picked guest at the card clicked, with Undo', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(roomOfCards()),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(roomOfCards(), [
          { guestId: 'g_bo', from: null, to: { kind: 'table', id: 't3', seat: 1 } },
        ]),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Tables' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Bo Ade/ }));
    expect(
      screen.getByText('Now pick a table for Bo Ade.').closest('.st-bar')?.className,
    ).toContain('is-tint');

    fireEvent.click(screen.getByRole('button', { name: 'Table 3, 0 of 10' }));
    expect(await screen.findAllByText('Bo Ade is at Table 3.')).not.toHaveLength(0);
    expect(lineUndo()).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Table 3, 0 of 10' }).closest('.st-card')?.className,
    ).toContain('is-lit');
    expect((await screen.findByText('Saved')).closest('.st-canvas')?.className).toContain(
      'is-tables',
    );
    expect(sent.find((one) => one.line.endsWith('/guests/seat'))?.body).toMatchObject({
      guestId: 'g_bo',
      kind: 'table',
      placeId: 't3',
    });
  });

  it('moves between the cards with the arrow keys', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(roomOfCards()),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Tables' }));
    const card = (name: string) => screen.getByRole('button', { name });

    card('Table 2, 0 of 8, Stage').focus();
    fireEvent.keyDown(card('Table 2, 0 of 8, Stage'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(card('Table 10, 1 of 10, Stage'));
    fireEvent.keyDown(card('Table 10, 1 of 10, Stage'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(card('Table 1, 0 of 10, Garden'));
    fireEvent.keyDown(card('Table 1, 0 of 10, Garden'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(card('Table 10, 1 of 10, Stage'));
    card('Table 2, 0 of 8, Stage').focus();
    fireEvent.keyDown(card('Table 2, 0 of 8, Stage'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(card('Table 3, 0 of 10'));
  });

  it('seats a picked guest in the chair clicked on a card, and lights the chair under the pointer', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(roomOfCards()),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(roomOfCards(), [
          { guestId: 'g_bo', from: null, to: { kind: 'table', id: 't3', seat: 6 } },
        ]),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Tables' }));
    expect(screen.queryByRole('button', { name: 'Table 3, Seat 6, Empty' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Bo Ade/ }));

    const chair = screen.getByRole('button', { name: 'Table 3, Seat 6, Empty' });

    fireEvent.pointerEnter(chair);
    expect(chair.closest('.st-card')?.className).toContain('is-lit');
    expect(chair.closest('svg')?.querySelectorAll('.st-lit')).toHaveLength(1);

    fireEvent.click(chair);
    expect(await screen.findAllByText('Bo Ade is at Table 3.')).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/seat'))?.body).toMatchObject({
      guestId: 'g_bo',
      kind: 'table',
      placeId: 't3',
      seat: 6,
    });
  });

  it('offers Swap with at a taken chair on a card, and Cancel changes nothing', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(roomOfCards()),
      'POST /api/events/ev_1/seating-plan/guests/swap': () =>
        moved(roomOfCards(), [
          { guestId: 'g_bo', from: null, to: { kind: 'table', id: 't10', seat: 1 } },
          { guestId: 'g_ada', from: { kind: 'table', id: 't10', seat: 1 }, to: null },
        ]),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Tables' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Bo Ade/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Table 10, Seat 1, Ada Obi' }));
    expect(await screen.findByText('Table 10, seat 1 is Ada Obi’s.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(sent.some((one) => one.line.endsWith('/guests/swap'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Table 10, Seat 1, Ada Obi' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Swap with Ada Obi' }));
    expect(await screen.findAllByText('Bo Ade is at Table 10.')).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/swap'))?.body).toEqual({
      guestId: 'g_bo',
      withGuestId: 'g_ada',
    });
  });

  it('picks a seated guest from their chair or their row in Seat, and moves only them', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(roomOfCards()),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(roomOfCards(), [
          {
            guestId: 'g_ada',
            from: { kind: 'table', id: 't10', seat: 1 },
            to: { kind: 'table', id: 't3', seat: 1 },
          },
        ]),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Tables' }));
    fireEvent.click(screen.getByRole('button', { name: 'Table 10, Seat 1, Ada Obi' }));
    expect(await screen.findByText('Now pick a table for Ada Obi.')).toBeDefined();
    const row = () =>
      within(document.querySelector<HTMLElement>('.st-panel')!).getByRole('button', {
        name: /Seat 1.*Ada Obi/,
      });

    expect(row().getAttribute('aria-pressed')).toBe('true');
    expect(
      screen
        .getByRole('button', { name: 'Table 10, Seat 1, Ada Obi' })
        .getAttribute('aria-pressed'),
    ).toBe('true');

    fireEvent.click(row());
    expect(screen.queryByText('Now pick a table for Ada Obi.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Table 10, 1 of 10, Stage' }));
    fireEvent.click(row());
    expect(screen.getByText('Now pick a table for Ada Obi.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Table 3, 0 of 10' }));
    expect(await screen.findAllByText('Ada Obi is at Table 3.')).not.toHaveLength(0);
    expect(sent.find((one) => one.line.endsWith('/guests/seat'))?.body).toMatchObject({
      guestId: 'g_ada',
      placeId: 't3',
    });
  });
});

describe('Deleting many with guests in them (sc-57680)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const at = (id: string, seat: number, kind = 'table') => ({ kind, id, seat });
  const ada = guest({ seat: at('t1', 2) });
  const chidi = guest({
    id: 'g_ada2',
    fullName: 'Chidi Obi',
    leadId: 'g_ada',
    position: 2,
    seat: at('t1', 3),
  });
  const held = guest({ id: 'g_ada3', fullName: null, leadId: 'g_ada', position: 3 });
  const first = table({
    seated: [
      { seat: 2, guestId: 'g_ada' },
      { seat: 3, guestId: 'g_ada2' },
    ],
  });
  const freed = [
    { guestId: 'g_ada', from: at('t1', 2), to: null },
    { guestId: 'g_ada2', from: at('t1', 3), to: null },
  ];

  function stepLine(): string {
    return document.querySelector('.st-under-views .st-bar p')?.textContent ?? '';
  }

  function heard(): string {
    return document.querySelector('p.visually-hidden[aria-live]')?.textContent ?? '';
  }

  function panel() {
    return within(document.querySelector<HTMLElement>('.st-panel')!);
  }

  function bodies(sent: { line: string; body: unknown }[], path: string) {
    return sent
      .filter((one) => one.line.endsWith(`/seating-plan/furniture/${path}`))
      .map((one) => one.body as { items: Record<string, unknown>[]; emptyOnly?: boolean });
  }

  async function chooseTwo(second: RegExp): Promise<void> {
    fireEvent.click(await screen.findByRole('button', { name: /^Table 1, (?!Seat)/ }));
    fireEvent.click(screen.getByRole('button', { name: second }), { shiftKey: true });
    await screen.findByRole('heading', { level: 2, name: '2 chosen' });
  }

  it('counts every taken chair in the ask, frees them with the delete, and Undo seats each back in their chair', async () => {
    signedIn();
    const second = table({
      id: 't2',
      name: 'Table 2',
      xCm: 600,
      seated: [{ seat: 1, guestId: 'g_ada3' }],
    });
    const everyone = [ada, chidi, { ...held, seat: at('t2', 1) }];
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(everyone, first, second)),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () =>
        moved(withGuests([guest(), chidi, held].map((one) => ({ ...one, seat: null }))), [
          ...freed,
          { guestId: 'g_ada3', from: at('t2', 1), to: null },
        ]),
      'POST /api/events/ev_1/seating-plan/furniture/restore': () =>
        json(
          {
            seating: {
              measurementSystem: 'metric',
              plan: withGuests(everyone, { ...first, id: 't5' }, { ...second, id: 't6' }),
            },
            chosen: ['t5', 't6'],
          },
          201,
        ),
    });

    await chooseTwo(/^Table 2, (?!Seat)/);
    expect(panel().getByText('2 tables · 3 guests seated')).toBeDefined();
    fireEvent.click(panel().getByRole('button', { name: 'Delete' }));
    const ask = within(await screen.findByRole('alertdialog'));

    expect(ask.getByText('Delete 2 tables?')).toBeDefined();
    expect(ask.getByText('3 guests will be moved to Without a seat.')).toBeDefined();
    fireEvent.click(ask.getByRole('button', { name: 'Delete 2 tables' }));
    await waitFor(() =>
      expect(stepLine()).toBe('2 tables deleted. 3 guests moved to Without a seat.'),
    );
    expect(heard()).toBe('2 tables deleted. 3 guests moved to Without a seat.');
    await waitFor(() => expect(document.activeElement).toBe(lineUndo()));

    fireEvent.click(lineUndo());
    await waitFor(() => expect(heard()).toBe('Undone. Everything is back as it was.'));
    await screen.findByRole('heading', { level: 2, name: '2 chosen' });
    await waitFor(() => expect(document.activeElement?.getAttribute('data-table')).toBe('t6'));
    expect(bodies(sent, 'restore')[0]?.items.map((item) => item.guests)).toEqual([
      [
        { guestId: 'g_ada', seat: 2 },
        { guestId: 'g_ada2', seat: 3 },
      ],
      [{ guestId: 'g_ada3', seat: 1 }],
    ]);
  });

  it('asks about 2 items when a row is chosen with a table, and counts its held chair', async () => {
    signedIn();
    const everyone = [ada, chidi, { ...held, seat: at('r1', 4, 'row') }];
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({
          ...withGuests(everyone, first),
          rows: [row({ seated: [{ seat: 4, guestId: 'g_ada3' }] })],
        }),
    });

    await chooseTwo(/^Row A,/);
    fireEvent.click(panel().getByRole('button', { name: 'Delete' }));
    const ask = within(await screen.findByRole('alertdialog'));

    expect(ask.getByText('Delete 2 items?')).toBeDefined();
    expect(ask.getByText('3 guests will be moved to Without a seat.')).toBeDefined();
    fireEvent.click(ask.getByRole('button', { name: 'Keep them' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.querySelectorAll('[data-table="t1"]')).toHaveLength(1);
  });

  it.each([
    [
      'Keep them',
      (ask: ReturnType<typeof within>) =>
        fireEvent.click(ask.getByRole('button', { name: 'Keep them' })),
    ],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
  ])('puts focus back on the Delete that asked after %s', async (_, close) => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withGuests([ada, chidi, held], first, table({ id: 't2', name: 'Table 2', xCm: 600 })),
        ),
    });

    await chooseTwo(/^Table 2, (?!Seat)/);
    const remove = panel().getByRole('button', { name: 'Delete' });

    remove.focus();
    fireEvent.click(remove);
    close(within(await screen.findByRole('alertdialog')));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(remove));
  });

  it('changes nothing when Undo finds a freed guest has moved since, and offers no Undo of that', async () => {
    signedIn();
    const second = table({ id: 't2', name: 'Table 2', xCm: 600 });
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ada, chidi, held], first, second)),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () =>
        moved(withGuests([guest(), { ...chidi, seat: null }, held]), freed),
      'POST /api/events/ev_1/seating-plan/furniture/restore': () =>
        problem('seating_undo_stale', 409),
    });

    await chooseTwo(/^Table 2, (?!Seat)/);
    fireEvent.click(panel().getByRole('button', { name: 'Delete' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Delete 2 tables',
      }),
    );
    await waitFor(() =>
      expect(stepLine()).toBe('2 tables deleted. 2 guests moved to Without a seat.'),
    );
    fireEvent.click(lineUndo());

    await waitFor(() => expect(stepLine()).toBe('These seats changed since. Nothing was undone.'));
    expect(lineUndoOrNull()).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(document.querySelector('.st-under-views .st-bar p')),
    );
  });

  it('refuses the Undo of a Duplicate once somebody sits in a copy', async () => {
    signedIn();
    const second = table({ id: 't2', name: 'Table 2', xCm: 600 });
    const copies = [table({ id: 't3', name: 'Table 3' }), table({ id: 't4', name: 'Table 4' })];
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(), second)),
      'POST /api/events/ev_1/seating-plan/furniture/duplicate': () =>
        json(
          {
            seating: {
              measurementSystem: 'metric',
              plan: withTables(table(), second, ...copies),
            },
            chosen: ['t3', 't4'],
          },
          201,
        ),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () =>
        problem('seating_undo_stale', 409),
    });

    await chooseTwo(/^Table 2, (?!Seat)/);
    fireEvent.click(panel().getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(stepLine()).toContain('2 copies added'));
    fireEvent.click(lineUndo());

    await waitFor(() => expect(stepLine()).toBe('These seats changed since. Nothing was undone.'));
    expect(bodies(sent, 'delete')[0]?.emptyOnly).toBe(true);
    expect(lineUndoOrNull()).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(document.querySelector('.st-under-views .st-bar p')),
    );
  });
});

describe('Seating on the Floor plan (sc-5030)', () => {
  beforeAll(standInPointerEvents);

  beforeEach(() => {
    localStorage.clear();
  });

  const SEATED = guest({
    id: 'g_sofia',
    fullName: 'Sofia Rossi',
    reply: 'maybe',
    seat: { kind: 'table', id: 't1', seat: 1 },
  });
  const T2 = table({ id: 't2', name: 'Table 2', seats: 2, unusableSeats: [1], xCm: 400 });
  const AT_T2 = guest({
    id: 'g_kemi',
    fullName: 'Kemi Ade',
    seat: { kind: 'table', id: 't2', seat: 2 },
  });

  function seatedAt(seat: number | null) {
    return moved(
      withGuests(
        [guest({ seat: { kind: 'table', id: 't1', seat: seat ?? 2 } }), SEATED, AT_T2],
        table(),
        T2,
      ),
      [{ guestId: 'g_ada', from: null, to: { kind: 'table', id: 't1', seat: seat ?? 2 } }],
    );
  }

  async function pickAda() {
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([guest(), SEATED, AT_T2], table(), T2)),
      'POST /api/events/ev_1/seating-plan/guests/seat': () => seatedAt(3),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    expect(screen.getByText('Now pick a table for Ada Obi.')).toBeDefined();
    return sent;
  }

  function tags(): string[] {
    return [...document.querySelectorAll('.st-free text')].map((one) => one.textContent ?? '');
  }

  function seatSent(sent: Awaited<ReturnType<typeof onSeating>>) {
    return sent.find((one) => one.line.endsWith('/guests/seat'))?.body;
  }

  it('outlines every table while a guest is picked: "{n} free" in green, or Full in grey', async () => {
    signedIn();
    await pickAda();

    expect(tags()).toEqual(['Full', '9 free']);
    expect(document.querySelectorAll('[data-table="t1"] .st-room-for:not(.is-full)')).toHaveLength(
      1,
    );
    expect(document.querySelectorAll('[data-table="t2"] .st-room-for.is-full')).toHaveLength(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(tags()).toEqual([]);
    expect(document.querySelectorAll('.st-room-for')).toHaveLength(0);
  });

  it('lights the table under the pointer in Tint while a guest is picked', async () => {
    signedIn();
    await pickAda();

    const t1 = document.querySelector('[data-table="t1"]')!;

    expect(t1.querySelectorAll('.st-lit')).toHaveLength(0);
    fireEvent.pointerEnter(t1.parentElement!);
    expect(t1.querySelectorAll('.st-lit')).toHaveLength(1);
    expect(t1.getAttribute('aria-pressed')).toBe('false');
    fireEvent.pointerLeave(t1.parentElement!);
    expect(t1.querySelectorAll('.st-lit')).toHaveLength(0);
  });

  it('below 50% draws no chairs, puts the tag in place of the bar, and seats at the table clicked', async () => {
    signedIn();
    const sent = await pickAda();

    press('Zoom out', 2);
    expect(percent()).toBe('40%');
    expect(document.querySelectorAll('[data-table="t1"] .st-chair')).toHaveLength(0);
    expect(document.querySelectorAll('[data-table="t1"] .st-chair-hit')).toHaveLength(0);
    expect(document.querySelectorAll('.st-fill')).toHaveLength(0);
    expect(tags()).toEqual(['Full', '9 free']);

    fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));
    await screen.findAllByText('Ada Obi is at Table 1.');
    expect(seatSent(sent)).toMatchObject({ guestId: 'g_ada', placeId: 't1', seat: null });
  });

  it('gives a chair’s click to its table until its closest two chairs are 44 px apart', async () => {
    signedIn();
    const sent = await pickAda();

    press('Zoom in', 2);
    expect(percent()).toBe('100%');
    expect(chairTargets('t1')).toHaveLength(10);
    expect(chairTargets('t1').every((one) => one.classList.contains('is-keys'))).toBe(true);

    fireEvent.click(document.querySelectorAll('[data-table="t1"] .st-chair')[3]!);
    await screen.findAllByText('Ada Obi is at Table 1.');
    expect(seatSent(sent)).toMatchObject({ placeId: 't1', seat: null });
  });

  it('from the zoom where the closest two chairs are 44 px apart, each chair takes its own click', async () => {
    signedIn();
    const sent = await pickAda();

    press('Zoom in', 3);
    expect(percent()).toBe('150%');
    expect(chairTargets('t1').some((one) => one.classList.contains('is-keys'))).toBe(false);
    expect(chairTargets('t1').every((one) => one.getAttribute('r') === '22')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Table 1, Seat 3, Empty' }));
    await screen.findAllByText('Ada Obi is at Table 1.');
    expect(seatSent(sent)).toMatchObject({ placeId: 't1', seat: 3 });
  });

  it('holds a row’s chairs back until its 50 cm spacing measures 44 px, at 200%', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({ ...withRowsAndSeats([row()], []), guests: [guest()] }),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    const rowTargets = () => [...document.querySelectorAll('[data-row="r1"] .st-chair-hit')];

    press('Zoom in', 3);
    expect(percent()).toBe('150%');
    expect(rowTargets().every((one) => one.classList.contains('is-keys'))).toBe(true);
    press('Zoom in');
    expect(percent()).toBe('200%');
    expect(rowTargets().some((one) => one.classList.contains('is-keys'))).toBe(false);
  });

  it('gives a Rectangular table’s chairs the pointer once its corner pair, its closest two, is 44 px apart', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withGuests(
            [guest()],
            table({ shape: 'rectangular', seats: 8, widthCm: 240, lengthCm: 90, endSeats: 1 }),
          ),
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    const closest = () => {
      const at = chairTargets('t1').map((one) => [
        Number(one.getAttribute('cx')),
        Number(one.getAttribute('cy')),
      ]);

      return Math.min(
        ...at.flatMap(([x, y], i) => at.slice(i + 1).map(([u, v]) => Math.hypot(x! - u!, y! - v!))),
      );
    };
    const seen: boolean[] = [];

    press('Zoom in', 2);
    for (let step = 0; step < 6; step += 1) {
      const held = chairTargets('t1').every((one) => one.classList.contains('is-keys'));

      expect(held).toBe(closest() < 44);
      seen.push(held);
      press('Zoom in');
    }
    expect(seen).toContain(true);
    expect(seen).toContain(false);
  });

  it('keeps every table’s hit area at least 44 × 44 px at 25%', async () => {
    signedIn();
    await pickAda();

    press('Zoom out', 4);
    expect(percent()).toBe('25%');
    const hit = document.querySelector('[data-table="t2"] .st-hit')!;

    expect(Number(hit.getAttribute('r'))).toBeGreaterThanOrEqual(22);
  });

  it('names each chair with its seat, guest and reply, and shows that label on hover or focus', async () => {
    signedIn();
    await pickAda();

    press('Zoom in', 3);
    const sofia = screen.getByRole('button', {
      name: 'Table 1, Seat 1, Sofia Rossi, Not sure yet',
    });

    fireEvent.pointerEnter(sofia);
    expect(document.querySelector('.st-tip text')?.textContent).toBe(
      'Seat 1, Sofia Rossi, Not sure yet',
    );
    fireEvent.pointerLeave(sofia);
    expect(document.querySelector('.st-tip')).toBeNull();

    const empty = screen.getByRole('button', { name: 'Table 1, Seat 2, Empty' });

    fireEvent.focus(empty);
    expect(document.querySelector('.st-tip text')?.textContent).toBe('Seat 2, Empty');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.querySelector('.st-tip')).toBeNull();
  });

  it('by keyboard from 50%, Tab goes from a table to its chairs, Seat 1 first, and Enter on a chair seats there', async () => {
    signedIn();
    const sent = await pickAda();

    const t1 = screen.getByRole('button', { name: /^Table 1, (?!Seat)/ });
    const reachable = [...t1.querySelectorAll('[tabindex="0"]')];

    expect(reachable.map((one) => one.getAttribute('aria-label'))).toEqual(
      Array.from({ length: 10 }, (_, index) =>
        index === 0
          ? 'Table 1, Seat 1, Sofia Rossi, Not sure yet'
          : `Table 1, Seat ${index + 1}, Empty`,
      ),
    );
    fireEvent.keyDown(reachable[2]!, { key: 'Enter' });
    await screen.findAllByText('Ada Obi is at Table 1.');
    expect(seatSent(sent)).toMatchObject({ placeId: 't1', seat: 3 });
  });

  it('below 50% Tab reaches no chairs', async () => {
    signedIn();
    await pickAda();

    press('Zoom out', 2);
    expect(document.querySelectorAll('.st-room [data-table] [tabindex="0"]')).toHaveLength(0);
  });

  it('makes no target of a held or an unusable chair, so a click there seats at the table', async () => {
    signedIn();
    const held = guest({
      id: 'g_sofia2',
      fullName: null,
      leadId: 'g_sofia',
      position: 3,
      seat: { kind: 'table', id: 't1', seat: 2 },
    });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({
          ...withGuests([guest(), SEATED, held], table(), T2),
          rows: [row({ seats: 4, unusableSeats: [2] })],
        }),
      'POST /api/events/ev_1/seating-plan/guests/seat': () => seatedAt(3),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    press('Zoom in', 3);
    expect(percent()).toBe('150%');
    expect(screen.queryByRole('button', { name: /^Table 1, Seat 2,/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Table 2, Seat 1,/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Row A, seat 2,/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Table 1, Seat 3, Empty' })).toBeDefined();
    expect(screen.getByRole('button', { name: /^Row A, seat 3,/ })).toBeDefined();

    fireEvent.click(document.querySelectorAll('[data-table="t1"] .st-chair')[1]!);
    await screen.findAllByText('Ada Obi is at Table 1.');
    expect(seatSent(sent)).toMatchObject({ placeId: 't1', seat: null });
  });

  it('keeps focus on the table after Enter on one of its chairs seats the guest', async () => {
    signedIn();
    await pickAda();

    const t1 = screen.getByRole('button', { name: /^Table 1, (?!Seat)/ });
    const chair = screen.getByRole('button', { name: 'Table 1, Seat 3, Empty' });

    chair.focus();
    fireEvent.keyDown(chair, { key: 'Enter' });
    await screen.findAllByText('Ada Obi is at Table 1.');
    await waitFor(() => expect(document.activeElement).toBe(t1));
  });

  it('keeps focus on the table it seats at after a Swap with from a chair', async () => {
    signedIn();
    const bea = guest({ id: 'g_bea', fullName: 'Bea Lane', position: 2 });
    const swapped = guest({ seat: { kind: 'table', id: 't1', seat: 1 } });
    const sofiaOut = { ...SEATED, seat: null };
    const atT2 = { ...bea, seat: { kind: 'table', id: 't2', seat: 2 } };
    const after = [swapped, sofiaOut, bea];

    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([guest(), SEATED, bea], table(), T2)),
      'POST /api/events/ev_1/seating-plan/guests/swap': () =>
        moved(withGuests(after, table(), T2), [
          { guestId: 'g_ada', from: null, to: { kind: 'table', id: 't1', seat: 1 } },
          { guestId: 'g_sofia', from: { kind: 'table', id: 't1', seat: 1 }, to: null },
        ]),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(withGuests([swapped, sofiaOut, atT2], table(), T2), [
          { guestId: 'g_bea', from: null, to: { kind: 'table', id: 't2', seat: 2 } },
        ]),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    press('Zoom in', 3);
    const sofia = screen.getByRole('button', {
      name: 'Table 1, Seat 1, Sofia Rossi, Not sure yet',
    });

    sofia.focus();
    fireEvent.keyDown(sofia, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('button', { name: 'Swap with Sofia Rossi' }));
    await screen.findAllByText('Ada Obi is at Table 1.');

    fireEvent.click(screen.getByRole('button', { name: /Bea Lane/ }));
    const t2 = screen.getByRole('button', { name: /^Table 2, (?!Seat)/ });

    t2.focus();
    fireEvent.keyDown(t2, { key: 'Enter' });
    await screen.findAllByText('Bea Lane is at Table 2.');
    await waitFor(() => expect(document.activeElement).toBe(t2));
  });

  it('keeps focus in the room after Swap with from a chair that takes the keyboard but not the pointer', async () => {
    signedIn();
    const swapped = guest({ seat: { kind: 'table', id: 't1', seat: 1 } });

    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([guest(), SEATED, AT_T2], table(), T2)),
      'POST /api/events/ev_1/seating-plan/guests/swap': () =>
        moved(withGuests([swapped, { ...SEATED, seat: null }, AT_T2], table(), T2), [
          { guestId: 'g_ada', from: null, to: { kind: 'table', id: 't1', seat: 1 } },
          { guestId: 'g_sofia', from: { kind: 'table', id: 't1', seat: 1 }, to: null },
        ]),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    const t1 = screen.getByRole('button', { name: /^Table 1, (?!Seat)/ });
    const sofia = screen.getByRole('button', {
      name: 'Table 1, Seat 1, Sofia Rossi, Not sure yet',
    });

    expect(sofia.classList.contains('is-keys')).toBe(true);
    sofia.focus();
    fireEvent.keyDown(sofia, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('button', { name: 'Swap with Sofia Rossi' }));
    await screen.findAllByText('Ada Obi is at Table 1.');
    await waitFor(() => expect(document.activeElement).toBe(t1));
  });

  it('gives focus to the table when Esc drops the pick on a chair that takes the keyboard but not the pointer', async () => {
    signedIn();
    await pickAda();

    const t1 = screen.getByRole('button', { name: /^Table 1, (?!Seat)/ });
    const chair = screen.getByRole('button', { name: 'Table 1, Seat 3, Empty' });

    expect(chair.classList.contains('is-keys')).toBe(true);
    chair.focus();
    fireEvent.keyDown(chair, { key: 'Escape' });
    expect(screen.queryByText('Now pick a table for Ada Obi.')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(t1));
  });

  it('steps the arrows through tables, rows and single seats in reading order, and Enter on a row seats there', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({
          ...withRowsAndSeats([row()], [single()]),
          tables: [table()],
          guests: [guest()],
        }),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(
          {
            ...withRowsAndSeats([row()], [single()]),
            tables: [table()],
            guests: [guest({ seat: { kind: 'row', id: 'r1', seat: 1 } })],
          },
          [{ guestId: 'g_ada', from: null, to: { kind: 'row', id: 'r1', seat: 1 } }],
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    const one = (at: string) => document.querySelector<SVGElement>(`.st-room ${at}`)!;

    one('[data-seat="s1"]').focus();
    fireEvent.keyDown(one('[data-seat="s1"]'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(one('[data-row="r1"]'));
    fireEvent.keyDown(one('[data-row="r1"]'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(one('[data-table="t1"]'));
    fireEvent.keyDown(one('[data-table="t1"]'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(one('[data-seat="s1"]'));
    fireEvent.keyDown(one('[data-seat="s1"]'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(one('[data-table="t1"]'));
    fireEvent.keyDown(one('[data-table="t1"]'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(one('[data-row="r1"]'));

    fireEvent.keyDown(one('[data-row="r1"]'), { key: 'Enter' });
    await screen.findAllByText('Ada Obi is at Row A.');
    expect(seatSent(sent)).toMatchObject({ guestId: 'g_ada', placeId: 'r1', seat: null });
  });

  it('takes the choose bar down while a guest is picked, as the demo does', async () => {
    signedIn();
    await pickAda();

    expect(screen.queryByRole('group', { name: /choose/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Select all' })).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Select all' })).toBeDefined();
  });

  it('draws no resize handles and no legend for a table chosen in Seat', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([SEATED], table())),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    await chooseTable('Table 1, round, 1 of 10 seats taken');
    expect(document.querySelectorAll('.st-handles')).toHaveLength(0);
    expect(screen.queryByRole('list', { name: 'What the seats show' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Arrange' }));
    expect(document.querySelectorAll('.st-handles')).toHaveLength(1);
  });

  it('picks nobody and outlines nothing without seating.manage', async () => {
    signedIn();
    await onSeating(
      {
        'GET /api/events/ev_1/seating-plan': () => seating(withGuests([guest(), SEATED], table())),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    const ada = screen.getByRole('button', { name: /Ada Obi/ });

    expect((ada as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(ada);
    expect(screen.queryByText('Now pick a table for Ada Obi.')).toBeNull();
    expect(tags()).toEqual([]);
  });
});

describe('Share tables with guests (sc-4022)', () => {
  const SEATED = ADA_PARTY.map((one, index) =>
    index < 2 ? { ...one, seat: { kind: 'table', id: 't1', seat: index + 1 } } : one,
  );

  function sharing(sharedAt: string | null, shareBy: string | null = null) {
    return { ...withGuests(SEATED, table()), sharing: { sharedAt, shareBy } };
  }

  it('shares after asking, with how many will see a table and how many have no seat, then stops', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(sharing(null)),
      'PATCH /api/events/ev_1/seating-plan/sharing': (body) =>
        seating(sharing((body as { shared: boolean }).shared ? '2026-11-17T10:00:00+01:00' : null)),
    });

    expect(await screen.findByText('1 guest doesn’t have a seat yet.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Share tables with guests' }));
    const ask = screen.getByRole('alertdialog', { name: 'Share tables with guests?' });

    expect(
      within(ask).getByText(
        '2 guests who are coming will see their table on their page from now on. If you change the plan, their page changes with it.',
      ),
    ).toBeDefined();
    expect(
      within(ask).getByText(
        '1 guest who is coming doesn’t have a seat yet. They’ll see nothing about seating until they do.',
      ),
    ).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Share tables' }));

    expect(await screen.findByText('Tables are shared with guests')).toBeDefined();
    expect(
      screen.getByText('Since Tue, Nov 17. Each guest’s page follows the plan as you change it.'),
    ).toBeDefined();
    expect(sent.find((one) => one.line.startsWith('PATCH'))?.body).toEqual({ shared: true });
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }));
    const stop = screen.getByRole('alertdialog', { name: 'Stop sharing tables?' });
    fireEvent.click(within(stop).getByRole('button', { name: 'Stop sharing' }));

    expect(await screen.findByText('Guests’ pages no longer show their table.')).toBeDefined();
    expect(sent.filter((one) => one.line.startsWith('PATCH')).at(-1)?.body).toEqual({
      shared: false,
    });
    expect(screen.getByRole('button', { name: 'Share tables with guests' })).toBeDefined();
  });

  it('keeps the question open with what went wrong when sharing fails', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(sharing(null)),
      'PATCH /api/events/ev_1/seating-plan/sharing': () => problem('internal_error', 500),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Share tables with guests' }));
    const ask = screen.getByRole('alertdialog', { name: 'Share tables with guests?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Share tables' }));

    expect(
      await within(ask).findByText(
        'We could not share the tables. Check your connection and try again.',
      ),
    ).toBeDefined();
    expect(screen.queryByText('Tables are shared with guests')).toBeNull();
  });

  it('refuses an empty, a past or an on-the-day Share by beside its field, and saves a good one', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(sharing(null)),
      'PATCH /api/events/ev_1/seating-plan/sharing': () => seating(sharing(null, '2030-11-01')),
    });

    const field = await screen.findByLabelText(/^Share by/);
    const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save the date' }));

    save();
    expect(screen.getByText('Choose a date, or leave Share by empty.')).toBeDefined();
    fireEvent.change(field, { target: { value: '2030-11-14' } });
    save();
    expect(screen.getByText('Choose a date before the event, Thu, Nov 14.')).toBeDefined();
    fireEvent.change(field, { target: { value: '2020-01-01' } });
    save();
    expect(screen.getByText('Choose today or a later date.')).toBeDefined();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(sent.some((one) => one.line.startsWith('PATCH'))).toBe(false);

    fireEvent.change(field, { target: { value: '2030-11-01' } });
    save();

    expect(
      await screen.findByText('Share tables by Fri, Nov 1. Nothing is shared until you share it.'),
    ).toBeDefined();
    expect(screen.getByText('Fri, Nov 1')).toBeDefined();
    expect(sent.find((one) => one.line.startsWith('PATCH'))?.body).toEqual({
      shareBy: '2030-11-01',
    });
    expect(screen.getByRole('button', { name: 'Change' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDefined();
  });

  it('marks a Share by that has passed, with nothing shared yet', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(sharing(null, '2020-01-02')),
    });

    expect(await screen.findByText('Passed')).toBeDefined();
    expect(
      screen.getByText(/^Share tables by .*\. That date has passed, and nothing is shared yet\.$/),
    ).toBeDefined();
  });

  it('shows the state without its controls to someone who cannot manage seating', async () => {
    signedIn();
    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(sharing(null, '2030-11-01')) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    expect(await screen.findByText('Not shared')).toBeDefined();
    expect(
      screen.getByText('You can see this. Changing it needs the Manage seating permission.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Share tables with guests' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    expect(screen.queryByLabelText(/^Share by/)).toBeNull();
  });
});

describe('The keyboard focus ring on the Floor plan (sc-64879)', () => {
  const SHEET = stylesheet(import.meta.dirname, 'seating.css');
  const KINDS = [
    ['Round table', '[data-table="t1"]'],
    ['Rectangular table', '[data-table="t2"]'],
    ['Head table', '[data-table="t3"]'],
    ['Cocktail table', '[data-table="t4"]'],
    ['Row of chairs', '[data-row="r1"]'],
    ['Single seat', '[data-seat="s1"]'],
  ] as const;

  function everyKind(turned = 0) {
    const tables = [
      table({ xCm: 400, yCm: 400 }),
      table({
        id: 't2',
        name: 'Table 2',
        shape: 'rectangular',
        seats: 6,
        widthCm: 180,
        lengthCm: 76,
        endSeats: 1,
        rotation: turned,
        xCm: 1100,
        yCm: 400,
      }),
      table({
        id: 't3',
        name: 'Table 3',
        shape: 'head',
        seats: 4,
        widthCm: 240,
        lengthCm: 76,
        xCm: 1800,
        yCm: 400,
      }),
      table({
        id: 't4',
        name: 'Table 4',
        shape: 'cocktail',
        seats: 4,
        widthCm: 70,
        lengthCm: 70,
        xCm: 400,
        yCm: 1200,
      }),
    ];
    const seated = guest({ seat: { kind: 'table', id: 't1', seat: 1 } });
    const rows = [row({ seats: 6, xCm: 1100, yCm: 1200 })];
    const singleSeats = [single({ xCm: 1800, yCm: 1200 })];

    return {
      ...withGuests([seated], ...tables),
      rows,
      singleSeats,
      counts: { ...NONE, tables: 4, rows: 1, singleSeats: 1, seatedGuests: 1 },
    };
  }

  function ringOf(item: Element): Element {
    const rings = [...item.children].filter((one) => one.matches('.st-focus-ring'));

    expect(rings).toHaveLength(1);
    return rings[0]!;
  }

  function num(of: Element | null | undefined, name: string): number {
    return Number(of?.getAttribute(name));
  }

  /** How far from the item's centre its ring's inner edge lies, along each axis before turning. */
  function innerEdge(ring: Element): { cx: number; cy: number; ix: number; iy: number } {
    const line = ring.querySelector('.st-focus')!;

    if (line.tagName === 'circle')
      return {
        cx: num(line, 'cx'),
        cy: num(line, 'cy'),
        ix: num(line, 'r') - 1,
        iy: num(line, 'r') - 1,
      };
    const [, tx, ty] = /translate\(([-\d.]+) ([-\d.]+)\)/u.exec(ring.getAttribute('transform')!)!;

    return {
      cx: Number(tx),
      cy: Number(ty),
      ix: -num(line, 'x') - 1,
      iy: -num(line, 'y') - 1,
    };
  }

  /** The points a mark reaches, relative to (cx, cy), unturned: a circle's four, a rect's corners. */
  function corners(item: Element, mark: Element, cx: number, cy: number): [number, number][] {
    const owner = mark.parentElement?.closest('[transform]');
    const local = owner != null && owner !== item && item.contains(owner);
    const [dx, dy] = local ? [0, 0] : [-cx, -cy];

    if (mark.tagName === 'circle') {
      const [x, y, r] = [num(mark, 'cx') + dx, num(mark, 'cy') + dy, num(mark, 'r')];
      const out = Math.hypot(x, y) + r;
      const along = Math.hypot(x, y) === 0 ? [1, 0] : [x / Math.hypot(x, y), y / Math.hypot(x, y)];

      return [
        [x + r, y],
        [x - r, y],
        [x, y + r],
        [x, y - r],
        [along[0]! * out, along[1]! * out],
      ];
    }
    const [x, y] = [num(mark, 'x') + dx, num(mark, 'y') + dy];
    const [w, h] = [num(mark, 'width'), num(mark, 'height')];

    return [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h],
    ];
  }

  function clearOf(item: Element, marks: Element[], gap: number): void {
    const ring = ringOf(item);
    const { cx, cy, ix, iy } = innerEdge(ring);
    const round = ring.querySelector('.st-focus')!.tagName === 'circle';

    // A rect's far edge is its x plus its width, each rounded to 0.1 px on its own.
    const drawn = 0.1 + 1e-9;

    expect(marks.length).toBeGreaterThan(0);
    for (const [x, y] of marks.flatMap((mark) => corners(item, mark, cx, cy))) {
      if (round) expect(Math.hypot(x, y)).toBeLessThanOrEqual(ix - gap + drawn);
      else {
        expect(Math.abs(x)).toBeLessThanOrEqual(ix - gap + drawn);
        expect(Math.abs(y)).toBeLessThanOrEqual(iy - gap + drawn);
      }
    }
  }

  it.each(KINDS)('draws one ring and its halo on a %s, outside its chairs', async (_kind, at) => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(everyKind()) });
    await screen.findByRole('button', { name: /^Table 1,/u });
    const item = document.querySelector(at)!;
    const ring = ringOf(item);

    expect(ring.querySelectorAll('.st-focus')).toHaveLength(1);
    expect(ring.querySelectorAll('.st-focus-halo')).toHaveLength(1);
    expect(ring.getAttribute('aria-hidden')).toBe('true');
    expect(item.lastElementChild).toBe(ring);
    clearOf(item, [...item.querySelectorAll('.st-chair, .st-body.is-single, .st-row-tab')], 0);
  });

  it('keeps a seated guest’s chair inside the ring', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(everyKind()) });
    await screen.findByRole('button', { name: /^Table 1,/u });
    const item = document.querySelector('[data-table="t1"]')!;
    const taken = item.querySelectorAll('.st-chair:not(.is-empty)');

    expect(taken.length).toBeGreaterThan(0);
    clearOf(item, [...taken], 0);
  });

  it.each(KINDS)(
    'lies wholly outside the Tint of a chosen %s, with a 3 px gap',
    async (_kind, at) => {
      const tint = `${at} > .st-lit, ${at} > g > .st-lit`;

      signedIn();
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(everyKind()) });
      await screen.findByRole('button', { name: /^Table 1,/u });
      fireEvent.click(document.querySelector(at)!);
      await waitFor(() => expect(document.querySelector(tint)).not.toBeNull());

      clearOf(document.querySelector(at)!, [document.querySelector(tint)!], 3);
    },
  );

  it('turns a turned table’s ring with it', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(everyKind(30)) });
    await screen.findByRole('button', { name: /^Table 2,/u });

    expect(ringOf(document.querySelector('[data-table="t2"]')!).getAttribute('transform')).toMatch(
      /rotate\(30\)$/u,
    );
  });

  it('keeps the ring on a focused table an arrow key moved', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withTables(table({ xCm: 1210, version: 2 }))),
    });
    await chooseTable('Table 1, round, 0 of 10 seats taken');
    const item = document.querySelector('[data-table="t1"]') as SVGElement;
    const before = innerEdge(ringOf(item)).cx;

    act(() => item.focus());
    fireEvent.keyDown(item, { key: 'ArrowRight' });
    await waitFor(() => expect(innerEdge(ringOf(item)).cx).toBeGreaterThan(before));
    expect(document.activeElement).toBe(item);
    expect(innerEdge(ringOf(item)).cx).toBeCloseTo(centreOf('t1'), 0);
  });

  it('shows the ring only under keyboard focus, in the demo’s Accent and halo, and drops the old one', () => {
    expect(cssRule('.st-focus-ring', SHEET)).toMatch(/display: none;/u);
    expect(cssRule('.st-item:focus-visible > .st-focus-ring', SHEET)).toMatch(/display: inline;/u);
    expect(SHEET).not.toMatch(/\.st-item:focus(?:-visible)?\s+\.st-hit/u);
    expect(SHEET).not.toMatch(/\.st-item:focus\b(?!-)/u);
    expect(cssRule('.st-focus', SHEET)).toMatch(
      /stroke: var\(--colorAccent\);\s*stroke-width: 2;/u,
    );
    expect(cssRule('.st-focus-halo', SHEET)).toMatch(
      /stroke: color-mix\(in srgb, var\(--colorAccent\) 22%, transparent\);\s*stroke-width: 5;/u,
    );
  });
});

describe('the zoom bar at 40rem and under (sc-91971)', () => {
  const SHEET = stylesheet(import.meta.dirname, 'seating.css');
  const NARROW = mediaBlock('(width <= 40rem)', SHEET.slice(SHEET.indexOf('sc-91971')));

  it('wraps by rule onto two rows, Fit the room across the second, and stays 12 px inside the room', () => {
    expect(cssRule('.st-zoom', NARROW)).toMatch(
      /display: grid;\s+grid-template-columns: repeat\(3, auto\);[\s\S]+max-width: calc\(100% - 2 \* var\(--spaceLg\)\);/u,
    );
    expect(cssRule('.st-zoom > .st-tool', NARROW)).toMatch(
      /grid-column: 1 \/ -1;\s+justify-self: stretch;/u,
    );
    expect(cssRule('.st-tool', SHEET)).toMatch(
      /height: var\(--sizeHit\);[\s\S]+white-space: nowrap;/u,
    );
  });

  it('steps what stands above it up by that 46 px row, crowded or not, in a 704 px room', () => {
    expect(cssRule('.st-minimap,\n  .st-another', NARROW)).toContain('bottom: 126px;');
    expect(cssRule('.st-keys', NARROW)).toContain('bottom: 124px;');
    expect(
      cssRule('.st-canvas:has(> .st-add.is-crowded) :is(.st-minimap, .st-another)', NARROW),
    ).toContain('bottom: 190px;');
    expect(cssRule('.st-canvas:has(> .st-add.is-crowded) .st-keys', NARROW)).toContain(
      'bottom: 188px;',
    );
    expect(cssRule('.st-main:not(.is-none) .st-canvas.is-plan', NARROW)).toContain(
      'height: calc(704px + var(--stToolRow, 0px) + var(--stAddStep, 0px));',
    );
  });
});

function seatNames(id: string): SVGTextElement[] {
  return [...document.querySelectorAll<SVGTextElement>(`[data-seat="${id}"] .st-name`)];
}

describe('Add to the room beside the zoom bar (sc-224520)', () => {
  beforeAll(standInPointerEvents);
  beforeEach(() => localStorage.clear());

  const drawnAt = (room: () => number, add: () => number, zoomTall: number) => {
    const resized: ResizeObserverCallback[] = [];

    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resized.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const measured = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        const [width, height] = this.classList.contains('rf-add')
          ? [add(), 44]
          : this.classList.contains('st-zoom')
            ? [152, zoomTall]
            : [0, 0];

        return new DOMRect(0, 0, width, height);
      });

    return {
      resize: () =>
        act(() => {
          for (const callback of resized)
            callback(
              [{ contentRect: { width: room(), height: 704 } } as ResizeObserverEntry],
              {} as ResizeObserver,
            );
        }),
      restore: () => {
        measured.mockRestore();
        vi.unstubAllGlobals();
      },
    };
  };
  const isUp = () => document.querySelector('.st-canvas.is-room-add-up') != null;

  it('steps up while fewer than 12 px would stay between them, and back as the window widens and narrows', async () => {
    signedIn();
    let width = 369;
    const drawn = drawnAt(
      () => width,
      () => 182,
      98,
    );

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });
      await screen.findByRole('button', { name: 'Add to the room' });
      drawn.resize();
      await waitFor(() => expect(isUp()).toBe(true));

      width = 370;
      drawn.resize();
      await waitFor(() => expect(isUp()).toBe(false));

      width = 343;
      drawn.resize();
      await waitFor(() => expect(isUp()).toBe(true));

      fireEvent.click(screen.getByRole('button', { name: 'Add table' }));
      fireEvent.click(screen.getByRole('menuitem', { name: /^Round table/u }));
      await screen.findByRole('button', { name: 'Stop placing' });
      expect(screen.queryByRole('button', { name: 'Add to the room' })).toBeNull();
      expect(isUp()).toBe(true);
    } finally {
      drawn.restore();
    }
  });

  it('measures the label in the page’s language', async () => {
    signedIn();
    const drawn = drawnAt(
      () => 370,
      () => 10 * (document.querySelector('.rf-add')?.textContent?.length ?? 0) + 30,
      98,
    );

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });
      await screen.findByRole('button', { name: 'Add to the room' });
      drawn.resize();
      await waitFor(() => expect(isUp()).toBe(false));

      await act(() => i18next.changeLanguage('fr'));
      await screen.findByRole('button', { name: 'Ajouter à la salle' });
      await waitFor(() => expect(isUp()).toBe(true));
    } finally {
      drawn.restore();
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('breaks a single seat’s name at the edge of a narrow canvas', async () => {
    signedIn();
    const drawn = drawnAt(
      () => 288,
      () => 182,
      98,
    );

    try {
      await onSeating({
        'GET /api/events/ev_1/seating-plan': () =>
          seating(withRowsAndSeats([], [single({ name: 'By the door', xCm: 180 })])),
      });
      await screen.findByRole('button', { name: 'By the door, single seat, Empty' });
      drawn.resize();
      await waitFor(() =>
        expect(seatNames('s1').map((line) => line.textContent)).toEqual(['By the', 'door']),
      );
    } finally {
      drawn.restore();
    }
  });

  it('stays where it is beside a zoom bar on one row', async () => {
    signedIn();
    const drawn = drawnAt(
      () => 343,
      () => 182,
      52,
    );

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });
      await screen.findByRole('button', { name: 'Add to the room' });
      drawn.resize();
      await waitFor(() => expect(isUp()).toBe(false));
    } finally {
      drawn.restore();
    }
  });

  it('gives focus back to the button on Escape from its menu, and on Escape or Cancel from Name the area', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });
    const pill = await screen.findByRole('button', { name: 'Add to the room' });
    const nameArea = () => {
      fireEvent.click(pill);
      fireEvent.click(screen.getByRole('menuitem', { name: /^Area/u }));
      return screen.getByRole('dialog', { name: 'Name the area' });
    };

    fireEvent.click(pill);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: 'Add to the room' })).toBeNull();
    expect(document.activeElement).toBe(pill);

    nameArea();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Name the area' })).toBeNull();
    expect(document.activeElement).toBe(pill);

    fireEvent.click(within(nameArea()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Name the area' })).toBeNull();
    expect(document.activeElement).toBe(pill);
  });
});

describe('the save line beside the switch (sc-91971)', () => {
  it.each([
    [282, false],
    [283, true],
  ])(
    'on a 718 px room with the switch 400 px wide and the save line %i px, the save line steps down: %s',
    async (saveWidth, down) => {
      signedIn();
      const measured = vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockImplementation(function (this: HTMLElement) {
          const width = this.classList.contains('st-views')
            ? 400
            : this.classList.contains('st-top-right')
              ? saveWidth
              : 0;

          return {
            width,
            height: 0,
            top: 0,
            left: 0,
            right: width,
            bottom: 0,
            x: 0,
            y: 0,
          } as DOMRect;
        });

      try {
        await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });
        await screen.findByRole('group', { name: 'View' });

        await waitFor(() =>
          expect(document.querySelector('.st-canvas.is-row-down') != null).toBe(down),
        );
      } finally {
        measured.mockRestore();
      }
    },
  );

  it("measures the row as drawn in the page's language: Floor plan · Saved steps down, Plano · Guardado stays", async () => {
    signedIn();
    const measured = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        const drawn =
          this.classList.contains('st-views') || this.classList.contains('st-top-right');
        const words = this.classList.contains('st-top-right')
          ? (this.querySelector('.st-save')?.textContent ?? '')
          : (this.textContent ?? '');
        const width = drawn ? 28 * words.length : 0;

        return {
          width,
          height: 0,
          top: 0,
          left: 0,
          right: width,
          bottom: 0,
          x: 0,
          y: 0,
        } as DOMRect;
      });

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });
      await screen.findByRole('group', { name: 'View' });
      await waitFor(() => expect(document.querySelector('.st-canvas.is-row-down')).not.toBeNull());

      await act(() => i18next.changeLanguage('es'));
      await screen.findByText('Guardado');
      await waitFor(() => expect(document.querySelector('.st-canvas.is-row-down')).toBeNull());
    } finally {
      measured.mockRestore();
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('steps the save line one line down, and what stood on that line a line further', () => {
    const SHEET = stylesheet(import.meta.dirname, 'seating.css');

    expect(cssRule('.st-top-right', SHEET)).toContain('top: var(--stPrintTop);');
    expect(cssRule('.is-row-down', SHEET)).toContain('--stPrintTop: 72px;');
    expect(
      cssRule('.is-row-down > :is(.st-bar:not(.is-floor), .st-under-views, .st-view-wrap)', SHEET),
    ).toContain('top: 132px;');
  });
});

describe('the header and toolbar at 40rem and under (sc-218861)', () => {
  const SHEET = stylesheet(import.meta.dirname, 'seating.css');
  const HEADER = mediaBlock('(width <= 40rem)', SHEET.slice(SHEET.indexOf('.st-crumb h1 {')));
  const TOOLS = mediaBlock('(width <= 40rem)', SHEET.slice(SHEET.indexOf('sc-218861: List')));

  it('gives the trail a line of its own, unwrapped, with the chair count under it', () => {
    expect(cssRule('.st-top', HEADER)).toMatch(/flex-wrap: wrap;\s+height: auto;/u);
    expect(cssRule('.st-crumb', HEADER)).toContain('flex: 1 0 100%;');
    expect(HEADER).not.toContain('white-space');
    expect(cssRule('.st-crumb ol', SHEET)).toContain('white-space: nowrap;');
  });

  it('gives List the second row and keeps Print in one piece', () => {
    expect(cssRule('.st-seg', TOOLS)).toMatch(/flex-wrap: wrap;[\s\S]+height: auto;/u);
    expect(cssRule('.st-views > .st-seg-one:last-child', TOOLS)).toContain('flex-basis: 100%;');
    expect(cssRule('.st-top-right', TOOLS)).toContain('flex-wrap: wrap;');
    expect(cssRule('.st-print-button', SHEET)).toMatch(/flex: none;[\s\S]+white-space: nowrap;/u);
  });

  it('steps Print under the two rows, and what stands below it by each row it takes', () => {
    expect(cssRule('.is-row-down', TOOLS)).toMatch(
      /--stPrintTop: 118px;\s+--stUnderTools: 178px;/u,
    );
    expect(cssRule('.is-row-down.is-tools-wrapped', TOOLS)).toContain('--stUnderTools: 238px;');
    expect(
      cssRule(
        '.st-canvas > :is(.st-bar:not(.is-floor), .st-bar.is-top, .st-under-views, .st-view-wrap)',
        TOOLS,
      ),
    ).toContain('top: var(--stUnderTools);');
  });

  it.each([
    [52, false],
    [104, true],
  ])('with the save line and Print %i px tall, they count as wrapped: %s', async (height, on) => {
    signedIn();
    const measured = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        return new DOMRect(0, 0, 276, this.classList.contains('st-top-right') ? height : 0);
      });

    try {
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });
      await screen.findByRole('group', { name: 'View' });

      await waitFor(() =>
        expect(document.querySelector('.st-canvas.is-tools-wrapped') != null).toBe(on),
      );
    } finally {
      measured.mockRestore();
    }
  });

  it('keeps the canvas as it is from Saved to Saving…, where only Saving… would wrap the tools', async () => {
    const rule = cssRule('.st-save[data-other]::after', TOOLS);
    expect(rule).toContain('content: attr(data-other);');
    expect(rule).toMatch(/height: 0;[\s\S]+visibility: hidden;/u);

    signedIn();
    const measured = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (!this.classList.contains('st-top-right')) return new DOMRect();
        const save = this.querySelector<HTMLElement>('.st-save');
        const held = Math.max(save?.textContent.length ?? 0, save?.dataset.other?.length ?? 0);

        return new DOMRect(0, 0, 276, held >= 'Saving…'.length ? 104 : 52);
      });

    try {
      let answer = () => {};
      const answered = new Promise<void>((resolve) => {
        answer = resolve;
      });
      await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
        'PATCH /api/events/ev_1/seating-plan/furniture': async () => {
          await answered;
          return seating(withTables(table({ xCm: 1210, version: 2 })));
        },
      });
      await chooseTable('Table 1, round, 0 of 10 seats taken');
      const classes = () => document.querySelector('.st-canvas')?.className;
      const saved = classes();
      expect(saved).toContain('is-tools-wrapped');

      fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
      await screen.findByText('Saving…');
      expect(classes()).toBe(saved);

      answer();
      await screen.findByText('Saved');
      expect(classes()).toBe(saved);
    } finally {
      measured.mockRestore();
    }
  });

  describe("the room's caption and the select bar", () => {
    beforeAll(standInPointerEvents);

    beforeEach(() => localStorage.clear());

    const captionY = () => Number(document.querySelector('.st-room-line')?.getAttribute('y'));

    /** Each tool row the canvas counts puts the select bar 60 px lower, its own size unchanged. */
    const drawnWith = (tools: (words: string) => { width: number; height: number }) =>
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        if (this.classList.contains('st-top-right')) {
          const { width, height } = tools(this.querySelector('.st-save')?.textContent ?? '');
          return new DOMRect(0, 0, width, height);
        }
        if (!this.classList.contains('st-choose')) return new DOMRect();
        const on = this.closest('.st-canvas')!.classList;
        const rows = Number(on.contains('is-row-down')) + Number(on.contains('is-tools-wrapped'));

        return new DOMRect(0, 72 + 60 * rows, 276, 52);
      });

    it('moves the caption down with the bar when the tools take a second row', async () => {
      signedIn();
      const measured = drawnWith((words) => ({
        width: 276,
        height: words === 'Saved' ? 52 : 104,
      }));

      try {
        await onSeating({
          'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
        });
        await screen.findByRole('group', { name: 'Add to the room' });
        expect(document.querySelector('.st-canvas.is-tools-wrapped')).toBeNull();
        expect(captionY()).toBeGreaterThan(124);

        await act(() => i18next.changeLanguage('fr'));
        await waitFor(() =>
          expect(document.querySelector('.st-canvas.is-tools-wrapped')).not.toBeNull(),
        );
        expect(captionY()).toBeGreaterThan(184);
      } finally {
        measured.mockRestore();
        await act(() => i18next.changeLanguage('en'));
      }
    });

    it.each([
      { said: 'Saving…', refusals: 0 },
      { said: 'Couldn’t save. Trying again…', refusals: 1 },
    ])('holds the caption while $said alone steps the bar down', async ({ said, refusals }) => {
      signedIn();
      const measured = drawnWith((words) => ({
        width: words === said ? 700 : 276,
        height: 52,
      }));

      try {
        let refused = 0;
        let answer = () => {};
        const answered = new Promise<void>((resolve) => {
          answer = resolve;
        });
        await onSeating({
          'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
          'PATCH /api/events/ev_1/seating-plan/furniture': async () => {
            if (refused < refusals) {
              refused += 1;
              return problem('internal', 503);
            }
            await answered;
            return seating(withTables(table({ xCm: 1210, version: 2 })));
          },
        });
        await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });
        const fitted = captionY();

        const at = { pointerId: 1, button: 0 };
        const room = document.querySelector('.st-room')!;
        fireEvent.pointerDown(document.querySelector('[data-table="t1"]')!, {
          ...at,
          clientX: 100,
          clientY: 100,
        });
        fireEvent.pointerMove(room, { ...at, clientX: 133, clientY: 117 });
        fireEvent.pointerUp(room, { ...at, clientX: 133, clientY: 117 });
        await screen.findByText(said);
        expect(document.querySelector('.st-canvas.is-row-down')).not.toBeNull();
        expect(captionY()).toBe(fitted);

        answer();
        await screen.findByText('Saved', {}, { timeout: 4000 });
        expect(captionY()).toBe(fitted);
      } finally {
        measured.mockRestore();
      }
    });
  });

  it('leaves the Print panel the foot of the room on Tables and List, which have no zoom bar', () => {
    expect(cssRule('.st-canvas:not(.is-plan) .st-print', TOOLS)).toContain(
      'max-height: calc(100cqh - var(--stUnderTools) - 14px);',
    );
  });

  it.each(['Floor plan', 'Tables', 'List'])(
    'reaches the views before Print, as they are drawn, on %s',
    async (view) => {
      signedIn();
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });
      const views = await screen.findByRole('group', { name: 'View' });

      fireEvent.click(within(views).getByRole('button', { name: view }));
      const print = screen.getByRole('button', { name: 'Print' });

      expect(
        screen.getByRole('group', { name: 'View' }).compareDocumentPosition(print) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    },
  );
});

describe('The List and the summary line (sc-4016)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const SECTIONS = [{ id: 's_stage', name: 'Stage', colour: 'blue', version: 1 }];
  const NUMBERS = {
    reason: null,
    plan: {
      tables: 2,
      tablesByShape: {},
      rows: 0,
      singleSeats: 0,
      seats: 18,
      taken: 1,
      heldForCompanion: 0,
      unusable: 0,
      free: 17,
    },
    sections: [],
    noSection: {},
    people: { coming: 3, comingAndSeated: 1, withoutSeat: 2 },
  };

  function listRoom(full = false) {
    return {
      ...withGuests(
        [
          guest({ seat: { kind: 'table', id: 't1', seat: 1 } }),
          guest({ id: 'g_bo', fullName: 'Bo Ade', position: 2 }),
        ],
        table({ id: 't1', name: 'Table 1', sectionId: 's_stage', seats: full ? 1 : 8 }),
        table({
          id: 't2',
          name: 'Table 2',
          xCm: 1800,
          seats: full ? 1 : 10,
          unusableSeats: full ? [] : [3],
        }),
      ),
      sections: plan(SECTIONS).sections,
    };
  }

  const answers = (room: unknown) => ({
    'GET /api/events/ev_1/seating-plan': () => seating(room),
    'GET /api/events/ev_1/seating-numbers': () => json(NUMBERS),
  });

  it('says the room from sc-103’s numbers above the plan', async () => {
    signedIn();
    await onSeating(answers(listRoom()));

    expect(await screen.findByText('2 tables · 1 of 3 seated · 17 seats free')).toBeDefined();
  });

  it('opens on the Floor plan, then on the view this device last used', async () => {
    signedIn();
    const first = await onSeatingMounted(answers(listRoom()));

    expect(document.querySelector('.st-canvas.is-plan')).not.toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));
    expect(document.querySelector('.st-canvas.is-list')).not.toBeNull();
    first.unmount();

    await onSeatingMounted(answers(listRoom()));
    expect(await screen.findByRole('table')).toBeDefined();
    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('lists each table with its shape, section, taken of usable chairs and who sits there', async () => {
    signedIn();
    await onSeating(answers(listRoom()));
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));

    const headers = screen.getAllByRole('columnheader').map((one) => one.textContent);
    expect(headers.slice(0, 4)).toEqual(['Name', 'Section', 'Seats', 'Seated']);
    const rows = screen
      .getAllByRole('row')
      .slice(1)
      .map((one) => one.textContent);
    expect(rows[0]).toContain('Table 1');
    expect(rows[0]).toContain('Round table');
    expect(rows[0]).toContain('Stage');
    expect(rows[0]).toContain('1 of 8');
    expect(rows[0]).toContain('Ada Obi');
    expect(rows[1]).toContain('0 of 9');
    expect(rows[1]).toContain('Nobody yet');
  });

  it('opens on With space, or on All when everything is full, and counts each tab', async () => {
    signedIn();
    await onSeating(answers(listRoom()));
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));

    expect(
      screen.getByRole('button', { name: 'With space · 2' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByRole('button', { name: 'Full · 0' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Full · 0' }));
    expect(screen.getByText('Nothing is full yet.')).toBeDefined();
  });

  it('opens on All when no table has space, and says so on With space', async () => {
    signedIn();
    const full = {
      ...withGuests(
        [guest({ seat: { kind: 'table', id: 't1', seat: 1 } })],
        table({ id: 't1', name: 'Table 1', seats: 1 }),
      ),
      sections: [],
    };

    await onSeating(answers(full));
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));
    expect(screen.getByRole('button', { name: 'All · 1' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'With space · 0' }));
    expect(screen.getByText('Every table, row and seat is full.')).toBeDefined();
  });

  it('expands a row to its chairs in words', async () => {
    signedIn();
    await onSeating(answers(listRoom()));
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));
    fireEvent.click(screen.getByRole('button', { name: /Table 2/ }));

    expect(screen.getByText('Unusable')).toBeDefined();
    expect(screen.getAllByText('Empty')).toHaveLength(9);
  });

  it('seats a picked guest from Seat here, and a viewer sees no Seat here', async () => {
    signedIn();
    const sent = await onSeating({
      ...answers(listRoom()),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(listRoom(), [
          { guestId: 'g_bo', from: null, to: { kind: 'table', id: 't2', seat: 1 } },
        ]),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'List' }));
    expect(screen.queryByRole('button', { name: 'Seat here' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Bo Ade/ }));
    const here = screen.getAllByRole('button', { name: 'Seat here' });

    fireEvent.click(here[1]!);
    await screen.findAllByText('Bo Ade is at Table 2.');
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/seating-plan/guests/seat')).toBe(
      true,
    );
  });

  const HUB = 'http://hub.test/.well-known/mercure';
  const LIVE = {
    'POST /api/events/ev_1/seating-plan/subscriptions': () =>
      json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
  };

  async function onLiveList(room: unknown, more: Record<string, Answer> = {}, planned = true) {
    const before = config();
    __setConfig({ ...before, mercureUrl: HUB });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    signedIn();
    await onSeating({ ...answers(room), ...LIVE, ...more });
    const source = () =>
      StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));
    await waitFor(() => expect(source()).toBeDefined());
    act(() => source()!.onopen?.());
    if (planned) fireEvent.click(await screen.findByRole('button', { name: 'List' }));

    return { source: source()!, restore: () => __setConfig(before) };
  }

  it('puts the summary line in the header band, after the trail', async () => {
    signedIn();
    await onSeating(answers(listRoom()));

    const line = await screen.findByText('2 tables · 1 of 3 seated · 17 seats free');
    const band = line.closest('header.st-top');
    expect(band).not.toBeNull();
    expect(line.getAttribute('role')).toBe('status');
    expect(band!.querySelector('nav.st-crumb')!.nextElementSibling).toBe(line);
  });

  it('changes the summary line when numbers are published on the topic', async () => {
    const { source, restore } = await onLiveList(listRoom());

    await screen.findByText('2 tables · 1 of 3 seated · 17 seats free');
    source.publish({
      ...NUMBERS,
      plan: { ...NUMBERS.plan, taken: 2, free: 16 },
      people: { coming: 3, comingAndSeated: 2, withoutSeat: 1 },
    });

    expect(await screen.findByText('2 tables · 2 of 3 seated · 16 seats free')).toBeDefined();
    restore();
    vi.unstubAllGlobals();
  });

  it("reads the plan again when the server's count of guests coming moves, and the new guest reaches the tray", async () => {
    let reads = 0;
    let arrived = false;
    const joined = {
      ...listRoom(),
      guests: [
        ...listRoom().guests,
        guest({ id: 'g_new', fullName: 'Nia Newcomer', position: 3, groupName: 'Friends' }),
      ],
    };
    const { source, restore } = await onLiveList(listRoom(), {
      'GET /api/events/ev_1/seating-plan': () => {
        reads += 1;
        return seating(arrived ? joined : listRoom());
      },
      'GET /api/events/ev_1/seating-numbers': () =>
        json(
          arrived
            ? { ...NUMBERS, people: { coming: 4, comingAndSeated: 1, withoutSeat: 3 } }
            : NUMBERS,
        ),
    });

    await screen.findByText('2 tables · 1 of 3 seated · 17 seats free');
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    expect(screen.queryByText('Nia Newcomer')).toBeNull();
    const before = reads;
    arrived = true;
    source.publish({
      ...NUMBERS,
      people: { coming: 4, comingAndSeated: 1, withoutSeat: 3 },
    });
    await waitFor(() => expect(reads).toBeGreaterThan(before));
    const list = await screen.findByRole('list', { name: 'Without a seat' });
    expect(await within(list).findByText(/Nia Newcomer/)).toBeDefined();

    const settled = reads;
    source.publish({
      ...NUMBERS,
      people: { coming: 4, comingAndSeated: 1, withoutSeat: 3 },
    });
    await screen.findByText('2 tables · 1 of 4 seated · 17 seats free');
    expect(reads).toBe(settled);
    restore();
    vi.unstubAllGlobals();
  });

  it('does not read the plan again when a seat move changes only who is without a seat', async () => {
    let reads = 0;
    const { source, restore } = await onLiveList(listRoom(), {
      'GET /api/events/ev_1/seating-plan': () => {
        reads += 1;
        return seating(listRoom());
      },
    });

    await screen.findByText('2 tables · 1 of 3 seated · 17 seats free');
    const settled = reads;
    source.publish({
      ...NUMBERS,
      plan: { ...NUMBERS.plan, taken: 2, free: 16 },
      people: { coming: 3, comingAndSeated: 2, withoutSeat: 1 },
    });
    await screen.findByText('2 tables · 2 of 3 seated · 16 seats free');
    expect(reads).toBe(settled);
    restore();
    vi.unstubAllGlobals();
  });

  const READ = 'GET /api/events/ev_1/seating-plan';
  const asks = 'Room for my guide dog.';

  it('keeps a saved access request through a colleague’s change, without reading the plan again (sc-202198)', async () => {
    const room = listRoom();
    const [ada, bo] = room.guests as ReturnType<typeof guest>[];
    let reads = 0;
    const { source, restore } = await onLiveList(room, {
      [READ]: () => {
        reads += 1;
        return seating({ ...room, guests: [{ ...ada, accessRequest: asks }, bo] });
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'All · 2' }));
    fireEvent.click(screen.getByRole('button', { name: /Table 1/ }));
    expect(await screen.findByText(asks)).toBeDefined();
    const settled = reads;

    source.publish({
      measurementSystem: 'metric',
      plan: { ...room, guests: [ada, { ...bo, fullName: 'Bo Adeyemi' }] },
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    expect(await screen.findByRole('button', { name: /Bo Adeyemi/ })).toBeDefined();
    expect(screen.getByText(asks)).toBeDefined();
    expect(reads).toBe(settled);
    restore();
    vi.unstubAllGlobals();
  });

  it.each([
    ['a first plan', false],
    ['a plan with a guest who joined', true],
  ])('reads %s heard live again for its access requests (sc-202198)', async (_, started) => {
    const room = listRoom();
    const [ada, bo] = room.guests as ReturnType<typeof guest>[];
    let arrived = false;
    const { source, restore } = await onLiveList(
      room,
      {
        [READ]: () =>
          arrived
            ? seating({ ...room, guests: [ada, { ...bo, accessRequest: asks }] })
            : seating(started ? { ...room, guests: [ada] } : null),
      },
      started,
    );

    arrived = true;
    source.publish({ measurementSystem: 'metric', plan: room });
    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(await screen.findByRole('button', { name: /Bo Ade/ }));
    expect(await screen.findByText(asks)).toBeDefined();
    restore();
    vi.unstubAllGlobals();
  });

  it('reads again rather than putting an older plan over a colleague’s later change (sc-202198)', async () => {
    const room = listRoom();
    const [ada, bo] = room.guests as ReturnType<typeof guest>[];
    const later = { ...bo, fullName: 'Bo Adeyemi' };
    const held: ((answer: Response) => void)[] = [];
    let holding = false;
    const { source, restore } = await onLiveList(room, {
      [READ]: () =>
        holding
          ? new Promise<Response>((answer) => held.push(answer))
          : seating({ ...room, guests: [ada] }),
    });

    holding = true;
    source.publish({ measurementSystem: 'metric', plan: room });
    await waitFor(() => expect(held).toHaveLength(1));
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    source.publish({ measurementSystem: 'metric', plan: { ...room, guests: [ada, later] } });
    expect(await screen.findByRole('button', { name: /Bo Adeyemi/ })).toBeDefined();

    await act(async () => held[0]!(seating(room)));
    await waitFor(() => expect(held).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: /Bo Adeyemi/ }));

    await act(async () =>
      held[1]!(seating({ ...room, guests: [ada, { ...later, accessRequest: asks }] })),
    );
    expect(await screen.findByText(asks)).toBeDefined();
    expect(held).toHaveLength(2);
    restore();
    vi.unstubAllGlobals();
  });

  it('keeps the open row, the picked guest and the tab when a plan is published', async () => {
    const { source, restore } = await onLiveList(listRoom());

    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Bo Ade/ }));
    fireEvent.click(screen.getByRole('button', { name: 'All · 2' }));
    fireEvent.click(screen.getByRole('button', { name: /Table 2/ }));
    const open = () => screen.getByRole('button', { name: /Table 2/ });
    expect(open().getAttribute('aria-expanded')).toBe('true');

    const nearlyFull = withGuests(
      [
        guest({ seat: { kind: 'table', id: 't1', seat: 1 } }),
        guest({ id: 'g_bo', fullName: 'Bo Ade', position: 2 }),
      ],
      table({ id: 't1', name: 'Table 1', sectionId: 's_stage', seats: 1 }),
      table({ id: 't2', name: 'Table 2', xCm: 700, seats: 10, unusableSeats: [3] }),
    );

    source.publish({
      measurementSystem: 'metric',
      plan: { ...nearlyFull, sections: plan(SECTIONS).sections },
    });

    await screen.findByRole('button', { name: 'With space · 1' });
    expect(screen.getByRole('button', { name: 'All · 2' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(open().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('button', { name: 'Seat here' }).length).toBeGreaterThan(0);
    restore();
    vi.unstubAllGlobals();
  });

  it('stays on With space when the last free seat is taken while it is read', async () => {
    const { source, restore } = await onLiveList(listRoom());
    const full = withGuests(
      [
        guest({ seat: { kind: 'table', id: 't1', seat: 1 } }),
        guest({
          id: 'g_bo',
          fullName: 'Bo Ade',
          position: 2,
          seat: { kind: 'table', id: 't2', seat: 1 },
        }),
      ],
      table({ id: 't1', name: 'Table 1', seats: 1 }),
      table({ id: 't2', name: 'Table 2', xCm: 700, seats: 1 }),
    );

    source.publish({ measurementSystem: 'metric', plan: { ...full, sections: [] } });

    await screen.findByRole('button', { name: 'With space · 0' });
    expect(
      screen.getByRole('button', { name: 'With space · 0' }).getAttribute('aria-pressed'),
    ).toBe('true');
    restore();
    vi.unstubAllGlobals();
  });

  it('draws a colleague’s choice on the row and on its chair, in initials and in words', async () => {
    const PRIYA = {
      type: 'Subscription',
      subscriber: 'urn:uuid:p1',
      topic: realtimeTopic('EventSeating', 'ev_1'),
      active: true,
      payload: { userId: 'u_priya', name: 'Priya Shah', editor: true },
    };
    const { source, restore } = await onLiveList(listRoom(), {
      'GET /.well-known/mercure/subscriptions/events%2Fev_1%2Fseating': () =>
        json({ subscriptions: [PRIYA] }),
    });

    source.publish({ userId: 'u_priya', chosen: { kind: 'table', id: 't2', chair: 2 } });
    const row = await screen.findByRole('button', { name: /Table 2.*seat 2 chosen by Priya Shah/ });

    expect(row.querySelector('.st-who')?.textContent).toBe('PS');
    expect(row.querySelector('.st-shape-tile')).not.toBeNull();
    fireEvent.click(row);
    expect(screen.getByText('Seat 2, chosen by Priya Shah')).toBeDefined();
    restore();
    vi.unstubAllGlobals();
  });

  it('says how many more sit at a table with its own plural', async () => {
    signedIn();
    const crowded = withGuests(
      ['g_a', 'g_b', 'g_c', 'g_d'].map((id, index) =>
        guest({
          id,
          fullName: `Guest ${id.slice(2).toUpperCase()}`,
          position: index + 1,
          seat: { kind: 'table', id: 't1', seat: index + 1 },
        }),
      ),
      table({ id: 't1', name: 'Table 1', seats: 8 }),
    );

    await onSeating(answers({ ...crowded, sections: [] }));
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));

    expect(screen.getByText('Guest A, Guest B and 2 more')).toBeDefined();
  });

  it('lists in the room’s reading order, top to bottom and then left to right', async () => {
    signedIn();
    const room = withGuests(
      [],
      table({ id: 'a', name: 'Alpha', xCm: 900, yCm: 100 }),
      table({ id: 'b', name: 'Bravo', xCm: 100, yCm: 900 }),
      table({ id: 'c', name: 'Charlie', xCm: 100, yCm: 100 }),
    );

    await onSeating(answers({ ...room, sections: [] }));
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));

    const names = screen
      .getAllByRole('rowheader')
      .map((one) => one.querySelector('.st-row-name')?.textContent);
    expect(names).toEqual(['Charlie', 'Alpha', 'Bravo']);
  });

  it('gives a member who can only view the List, with nothing to pick', async () => {
    signedIn();
    await onSeating(answers(listRoom()), ['seating.read', 'guests.read']);
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));

    expect(screen.getByRole('table')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Seat here' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Table 2/ }));
    expect(screen.queryByRole('button', { name: 'Seat here' })).toBeNull();
  });
});

describe('The List moves, swaps and unseats a seated guest (sc-108939)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const AT_7 = (seat: number) => ({ kind: 'table', id: 't7', seat });
  const room = {
    ...withGuests(
      [
        guest({ seat: AT_7(1) }),
        guest({ id: 'g_ada2', fullName: 'Chidi Obi', leadId: 'g_ada', position: 2, seat: AT_7(2) }),
        guest({ id: 'g_ada3', fullName: null, leadId: 'g_ada', position: 3, seat: AT_7(3) }),
        guest({ id: 'g_bo', fullName: 'Bo Ade', position: 4, seat: AT_7(4) }),
        guest({ id: 'g_nia', fullName: 'Nia Eze', position: 5 }),
      ],
      table({ id: 't7', name: 'Table 7', seats: 8 }),
      table({ id: 't2', name: 'Table 2', xCm: 1800, seats: 10 }),
    ),
    sections: [],
  };
  const answer = () => moved(room, []);
  const seated = () =>
    moved(room, [{ guestId: 'g_ada', from: AT_7(1), to: { kind: 'table', id: 't2', seat: 1 } }]);

  async function onList(more: Record<string, Answer> = {}, permissions = OWNER_PERMISSIONS) {
    signedIn();
    const sent = await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(room), ...more },
      permissions,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));
    fireEvent.click(screen.getByRole('button', { name: /Table 7/ }));

    return { sent, list: within(screen.getByRole('table')) };
  }
  const bodyOf = (sent: { line: string; body: unknown }[], line: string) =>
    sent.find((one) => one.line === `POST /api/events/ev_1/seating-plan/guests/${line}`)?.body;
  const focusIsOnUndo = () =>
    waitFor(() => expect(document.activeElement?.getAttribute('data-act')).toBe('undo'));

  it('picks a seated guest from their chair, and moves them alone to another table', async () => {
    const { sent, list } = await onList({
      'POST /api/events/ev_1/seating-plan/guests/seat': seated,
    });
    const ada = list.getByRole('button', { name: 'Ada Obi' });

    expect(ada.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(ada);
    expect(ada.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Now pick a table for Ada Obi.')).toBeDefined();
    expect(list.queryByRole('button', { name: 'Chidi Obi' })).toBeNull();
    expect(list.queryByRole('button', { name: 'Unseat' })).toBeNull();
    expect(list.queryByRole('button', { name: 'Unseat everyone' })).toBeNull();

    const here = list.getAllByRole('button', { name: 'Seat here' });
    expect(here).toHaveLength(5);
    fireEvent.click(here[4]!);

    await screen.findAllByText('Ada Obi is at Table 2.');
    expect(bodyOf(sent, 'seat')).toEqual({
      guestId: 'g_ada',
      kind: 'table',
      placeId: 't2',
      seat: null,
      justGuest: false,
    });
    await focusIsOnUndo();
  });

  it('moves a seated guest to an Empty chair at the table they sit at, and drops the pick when pressed again', async () => {
    const { sent, list } = await onList({
      'POST /api/events/ev_1/seating-plan/guests/seat': seated,
    });

    fireEvent.click(list.getByRole('button', { name: 'Ada Obi' }));
    fireEvent.click(list.getByRole('button', { name: 'Ada Obi' }));
    expect(screen.queryByText('Now pick a table for Ada Obi.')).toBeNull();
    expect(list.queryAllByRole('button', { name: 'Seat here' })).toHaveLength(0);

    fireEvent.click(list.getByRole('button', { name: 'Ada Obi' }));
    fireEvent.click(list.getAllByRole('button', { name: 'Seat here' })[0]!);

    await screen.findAllByText('Ada Obi is at Table 7.');
    expect(bodyOf(sent, 'seat')).toMatchObject({ guestId: 'g_ada', placeId: 't7', seat: 5 });
    await focusIsOnUndo();
  });

  it('swaps two seated guests, and a guest from Without a seat takes a chair', async () => {
    const { sent, list } = await onList({
      'POST /api/events/ev_1/seating-plan/guests/swap': answer,
    });

    fireEvent.click(list.getByRole('button', { name: 'Ada Obi' }));
    expect(list.queryByRole('button', { name: /Swap with Held/ })).toBeNull();
    fireEvent.click(list.getByRole('button', { name: 'Swap with Bo Ade' }));

    await screen.findAllByText('Ada Obi is at Table 7.');
    expect(bodyOf(sent, 'swap')).toEqual({ guestId: 'g_ada', withGuestId: 'g_bo' });
    await focusIsOnUndo();

    const tray = screen.getByRole('list', { name: 'Without a seat' });
    fireEvent.click(within(tray).getByRole('button', { name: /Nia Eze/ }));
    fireEvent.click(list.getByRole('button', { name: 'Swap with Ada Obi' }));

    await screen.findAllByText('Nia Eze is at Table 7.');
    expect(sent.filter((one) => one.line.endsWith('/guests/swap')).at(-1)?.body).toEqual({
      guestId: 'g_nia',
      withGuestId: 'g_ada',
    });
    await focusIsOnUndo();
  });

  it('drops the pick with Cancel beside Swap with', async () => {
    const { list } = await onList();

    fireEvent.click(list.getByRole('button', { name: 'Ada Obi' }));
    fireEvent.click(list.getAllByRole('button', { name: 'Cancel' })[0]!);

    expect(list.getByRole('button', { name: 'Ada Obi' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(list.queryByRole('button', { name: /Swap with/ })).toBeNull();
  });

  it('unseats one guest with Undo, and says so when Undo is refused because the chair is taken', async () => {
    const { sent, list } = await onList({
      'POST /api/events/ev_1/seating-plan/guests/unseat': () =>
        moved(room, [{ guestId: 'g_ada', from: AT_7(1), to: null }]),
      'POST /api/events/ev_1/seating-plan/guests/undo': () => problem('seating_undo_stale', 409),
    });

    expect(list.getAllByRole('button', { name: 'Unseat' })).toHaveLength(3);
    fireEvent.click(list.getAllByRole('button', { name: 'Unseat' })[0]!);

    await screen.findAllByText('Ada Obi no longer has a seat.');
    expect(bodyOf(sent, 'unseat')).toEqual({ guestIds: ['g_ada'] });
    await focusIsOnUndo();

    fireEvent.click(document.activeElement!);
    await screen.findAllByText('These seats changed since. Nothing was undone.');
    expect(bodyOf(sent, 'undo')).toEqual({
      moves: [{ guestId: 'g_ada', from: AT_7(1), to: null }],
    });
    await waitFor(() => expect(document.activeElement?.getAttribute('data-said')).toBe('bar'));
  });

  it('shows a Held for a companion chair as plain text, with nothing to pick, unseat or swap', async () => {
    const { list } = await onList();
    const held = list.getByText('Held for a companion');

    expect(held.tagName).toBe('SPAN');
    expect(within(held.closest('tr')!).queryAllByRole('button')).toHaveLength(0);
    fireEvent.click(list.getByRole('button', { name: 'Bo Ade' }));
    expect(within(held.closest('tr')!).queryAllByRole('button')).toHaveLength(0);
  });

  it('unseats everyone at the opened row, and moves everyone to a table with room for all', async () => {
    const { sent, list } = await onList({
      'POST /api/events/ev_1/seating-plan/guests/unseat': answer,
      'POST /api/events/ev_1/seating-plan/guests/move-everyone': () =>
        moved(
          room,
          [1, 2, 3, 4].map((seat) => ({
            guestId: `g_${seat}`,
            from: AT_7(seat),
            to: { kind: 'table', id: 't2', seat },
          })),
        ),
    });

    fireEvent.click(list.getByRole('button', { name: 'Unseat everyone' }));
    await screen.findAllByText('Table 7 is empty now.');
    expect(bodyOf(sent, 'unseat')).toEqual({ kind: 'table', placeId: 't7' });
    await focusIsOnUndo();

    fireEvent.click(list.getByRole('button', { name: 'Move everyone to…' }));
    const chooser = screen.getByRole('dialog', { name: 'Move everyone to…' });
    expect(within(chooser).getByText('Tables with room for all 4.')).toBeDefined();
    fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));

    await screen.findAllByText('4 guests moved to Table 2.');
    expect(bodyOf(sent, 'move-everyone')).toEqual({
      from: { kind: 'table', id: 't7' },
      to: { kind: 'table', id: 't2' },
    });
    await focusIsOnUndo();
  });

  it('gives a member who can only view the names as plain text, with none of the actions', async () => {
    const { list } = await onList({}, ['seating.read', 'guests.read']);

    expect(list.getByText('Ada Obi')).toBeDefined();
    expect(list.queryByRole('button', { name: 'Ada Obi' })).toBeNull();
    for (const name of ['Unseat', 'Unseat everyone', 'Move everyone to…', /Swap with/])
      expect(list.queryByRole('button', { name })).toBeNull();
  });
});

describe('Seating notes (sc-1364)', () => {
  const before = config();
  const ADA_AT_1 = guest({ seat: { kind: 'table', id: 't1', seat: 1 } });
  const BOLA_AT_1 = guest({
    id: 'g_bola',
    fullName: 'Bọ́lá Ade',
    position: 4,
    seat: { kind: 'table', id: 't1', seat: 2 },
  });
  const BOLA_AT_2 = { ...BOLA_AT_1, seat: { kind: 'table', id: 't2', seat: 1 } };
  const KEMI = guest({ id: 'g_kemi', fullName: 'Kẹ́mi Lawal', position: 5 });
  const NAMED = [
    { id: 'g_ada', fullName: 'Ada Obi' },
    { id: 'g_bola', fullName: 'Bọ́lá Ade' },
    { id: 'g_kemi', fullName: 'Kẹ́mi Lawal' },
    { id: 'g_femi', fullName: 'Femi Okoro' },
  ];
  const APART = { id: 'n1', kind: 'apart', guestId: 'g_ada', otherGuestId: 'g_bola' };
  const TOGETHER = { ...APART, kind: 'together' };
  const TWO_TABLES = [table(), table({ id: 't2', name: 'Table 2', xCm: 600 })];
  const notes = (...list: unknown[]) => json({ notes: list, guests: NAMED });

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    __setConfig(before);
  });

  it('counts a broken Apart beside Without a seat, lists it in Notes, and tags its table in short words with the sentence read out', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ADA_AT_1, BOLA_AT_1, KEMI], table())),
      'GET /api/events/ev_1/seating-plan/notes': () => notes(APART),
    });

    const sentence = 'Apart: Ada Obi and Bọ́lá Ade are both at Table 1.';
    const tableOnPlan = await screen.findByRole('button', {
      name: `Table 1, round, 2 of 10 seats taken. ${sentence}`,
    });

    expect(tableOnPlan.querySelector('.snote-tag text')?.textContent).toBe('Apart');
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    const notesTab = within(
      screen.getByRole('group', { name: 'Without a seat or notes' }),
    ).getByRole('button', { name: /Notes/ });

    expect(notesTab.textContent).toBe('Notes1');
    fireEvent.click(notesTab);
    expect(screen.getByRole('heading', { level: 2, name: '1 broken note' })).toBeDefined();
    const entry = screen.getByRole('button', { name: `${sentence} Show Table 1` });

    fireEvent.click(entry);
    expect(
      await screen.findByRole('button', { name: `${sentence} Show Table 1`, pressed: true }),
    ).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: '1 broken note' })).toBeDefined();
    expect(screen.getByText('1 note in all')).toBeDefined();
  });

  it('presses only the Notes entry chosen when another broken note shares its table', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(
          withGuests(
            [ADA_AT_1, BOLA_AT_1, { ...KEMI, seat: { kind: 'table', id: 't1', seat: 3 } }],
            table(),
          ),
        ),
      'GET /api/events/ev_1/seating-plan/notes': () =>
        notes(APART, { id: 'n2', kind: 'apart', guestId: 'g_ada', otherGuestId: 'g_kemi' }),
    });

    await screen.findByRole('button', { name: /^Table 1, round, 3 of 10 seats taken\./u });
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Without a seat or notes' })).getByRole('button', {
        name: /Notes/,
      }),
    );
    const entry = (who: string) =>
      screen.getByRole('button', {
        name: `Apart: Ada Obi and ${who} are both at Table 1. Show Table 1`,
      });

    fireEvent.click(entry('Bọ́lá Ade'));
    await waitFor(() => expect(entry('Bọ́lá Ade').getAttribute('aria-pressed')).toBe('true'));
    expect(entry('Kẹ́mi Lawal').getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(entry('Kẹ́mi Lawal'));
    await waitFor(() => expect(entry('Kẹ́mi Lawal').getAttribute('aria-pressed')).toBe('true'));
    expect(entry('Bọ́lá Ade').getAttribute('aria-pressed')).toBe('false');
    expect(entry('Bọ́lá Ade').classList.contains('is-on')).toBe(false);
  });

  it('tags both tables of a Together broken across two, and puts the sentence on each Tables card', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ADA_AT_1, BOLA_AT_2], ...TWO_TABLES)),
      'GET /api/events/ev_1/seating-plan/notes': () => notes(TOGETHER),
    });

    const sentence = 'Together: Ada Obi is at Table 1 and Bọ́lá Ade is at Table 2.';

    await screen.findByRole('button', { name: `Table 1, round, 1 of 10 seats taken. ${sentence}` });
    expect(
      screen.getByRole('button', { name: `Table 2, round, 1 of 10 seats taken. ${sentence}` }),
    ).toBeDefined();
    expect([...document.querySelectorAll('.snote-tag text')].map((one) => one.textContent)).toEqual(
      ['Together', 'Together'],
    );

    fireEvent.click(screen.getByRole('button', { name: 'Tables' }));
    const cards = document.querySelectorAll('.snote-card-broken');

    expect(cards).toHaveLength(2);
    expect([...cards].map((one) => one.querySelector('.snote-card-note')?.textContent)).toEqual([
      sentence,
      sentence,
    ]);
  });

  it('marks no note kept at one table, nor one whose guest has no seat, and says so in words', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ADA_AT_1, BOLA_AT_1, KEMI], table())),
      'GET /api/events/ev_1/seating-plan/notes': () =>
        notes(TOGETHER, { id: 'n2', kind: 'apart', guestId: 'g_ada', otherGuestId: 'g_kemi' }),
    });

    await screen.findByRole('button', { name: 'Table 1, round, 2 of 10 seats taken' });
    expect(document.querySelector('.snote-tag')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Without a seat or notes' })).getByRole('button', {
        name: /Notes/,
      }),
    );
    expect(screen.getByText('No note is broken.')).toBeDefined();
    expect(screen.getByText('2 notes in all')).toBeDefined();
  });

  it('opens a guest’s notes from Without a seat, names what is missing, and adds a note with the guest chosen', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ADA_AT_1, BOLA_AT_1, KEMI], table())),
      'GET /api/events/ev_1/seating-plan/notes': () => notes(),
      'POST /api/events/ev_1/seating-plan/notes': () =>
        json(
          {
            notes: [{ id: 'n9', kind: 'together', guestId: 'g_kemi', otherGuestId: 'g_femi' }],
            guests: NAMED,
          },
          201,
        ),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Notes for Kẹ́mi Lawal, 0 notes' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Kẹ́mi Lawal' })).toBeDefined();
    expect(
      screen.getByText('Seen only by people who can manage seating. Never printed or shared.'),
    ).toBeDefined();
    expect(screen.getByText('No notes for Kẹ́mi Lawal yet.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Together with' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    expect(screen.getByText('Choose a kind of note.')).toBeDefined();
    expect(screen.getByText('Choose a guest.')).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/seating-plan/notes')).toBe(false);

    const picks = () =>
      within(screen.getByRole('list', { name: 'Guest' }))
        .getAllByRole('button')
        .map((one) => one.querySelector('.st-row-name')?.textContent);

    expect(picks()).toEqual(['Ada Obi', 'Bọ́lá Ade', 'Femi Okoro']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Guest' }), {
      target: { value: 'bola' },
    });
    expect(picks()).toEqual(['Bọ́lá Ade']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Guest' }), {
      target: { value: 'Tunde' },
    });
    expect(screen.getByText('No guest matches “Tunde”.')).toBeDefined();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Guest' }), {
      target: { value: 'fem' },
    });

    fireEvent.click(screen.getByRole('radio', { name: 'Together with' }));
    fireEvent.click(screen.getByRole('button', { name: /Femi Okoro/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));

    expect(await screen.findByText('Note added: Together with Femi Okoro.')).toBeDefined();
    expect(
      sent.find((one) => one.line === 'POST /api/events/ev_1/seating-plan/notes')?.body,
    ).toEqual({ guestId: 'g_kemi', otherGuestId: 'g_femi', kind: 'together', replace: false });
    expect(screen.getByRole('button', { name: 'Remove the note with Femi Okoro' })).toBeDefined();
    expect(screen.getByText('Not seated yet')).toBeDefined();
  });

  it('refuses the same note again beside the guest, asks before the other kind replaces it, and Cancel keeps it', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ADA_AT_1, BOLA_AT_1, KEMI], table())),
      'GET /api/events/ev_1/seating-plan/notes': () => notes(APART),
      'POST /api/events/ev_1/seating-plan/notes': () => notes(TOGETHER),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Table 1, round, 2 of 10 seats taken. Apart: Ada Obi and Bọ́lá Ade are both at Table 1.',
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Notes for Ada Obi, 1 note' }));
    expect(screen.getByText('Broken')).toBeDefined();

    const choose = (kind: string) => {
      fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
      fireEvent.click(screen.getByRole('radio', { name: kind }));
      fireEvent.click(
        within(screen.getByRole('list', { name: 'Guest' })).getByRole('button', {
          name: /Bọ́lá Ade/,
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    };

    choose('Not at the same table as');
    expect(screen.getByText('Ada Obi already has this note with Bọ́lá Ade.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    choose('Together with');
    const ask = screen.getByRole('alertdialog', { name: 'Replace the note?' });

    expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Replace' }));
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(
      screen.getByText('The note is unchanged: Not at the same table as Bọ́lá Ade.'),
    ).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/seating-plan/notes')).toBe(false);

    choose('Together with');
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
    expect(await screen.findByText('Note replaced: Together with Bọ́lá Ade.')).toBeDefined();
    expect(
      sent.find((one) => one.line === 'POST /api/events/ev_1/seating-plan/notes')?.body,
    ).toEqual({ guestId: 'g_ada', otherGuestId: 'g_bola', kind: 'together', replace: true });
  });

  it('asks to replace when someone else added the other kind first', async () => {
    signedIn();
    let reads = 0;

    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ADA_AT_1, BOLA_AT_1, KEMI], table())),
      'GET /api/events/ev_1/seating-plan/notes': () => (reads++ === 0 ? notes() : notes(APART)),
      'POST /api/events/ev_1/seating-plan/notes': () => problem('seating_note_replaces', 409),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /^Table 1, round/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Notes for Ada Obi, 0 notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Together with' }));
    fireEvent.click(
      within(screen.getByRole('list', { name: 'Guest' })).getByRole('button', { name: /Bọ́lá Ade/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));

    const ask = await screen.findByRole('alertdialog', { name: 'Replace the note?' });

    expect(ask.textContent).toContain('“Not at the same table as Bọ́lá Ade”');
    expect(reads).toBe(2);
  });

  it('removes a note from either guest', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ADA_AT_1, BOLA_AT_1, KEMI], table())),
      'GET /api/events/ev_1/seating-plan/notes': () => notes(APART),
      'DELETE /api/events/ev_1/seating-plan/notes/n1': () => notes(),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /^Table 1, round/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Notes for Bọ́lá Ade, 1 note' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove the note with Ada Obi' }));

    expect(
      await screen.findByText('Note removed: Not at the same table as Ada Obi.'),
    ).toBeDefined();
    expect(sent.some((one) => one.line === 'DELETE /api/events/ev_1/seating-plan/notes/n1')).toBe(
      true,
    );
    expect(screen.getByText('No notes for Bọ́lá Ade yet.')).toBeDefined();
    expect(document.querySelector('.snote-tag')).toBeNull();
  });

  it('shows no tag, no Notes and reads no notes without Manage seating', async () => {
    signedIn();
    const sent = await onSeating(
      {
        'GET /api/events/ev_1/seating-plan': () =>
          seating(withGuests([ADA_AT_1, BOLA_AT_1, KEMI], table())),
        'GET /api/events/ev_1/seating-plan/notes': () => notes(APART),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await screen.findByRole('button', { name: 'Table 1, round, 2 of 10 seats taken' });
    expect(document.querySelector('.snote-tag')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Without a seat or notes' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Notes for/ })).toBeNull();
    expect(sent.some((one) => one.line.endsWith('/notes'))).toBe(false);
  });

  it('reads the notes again when they change on another plan, and listens for them only with Manage seating', async () => {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    signedIn();
    let reads = 0;

    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ADA_AT_1, BOLA_AT_1, KEMI], table())),
      'GET /api/events/ev_1/seating-plan/notes': () => (reads++ === 0 ? notes() : notes(APART)),
      'POST /api/events/ev_1/seating-plan/subscriptions': () =>
        json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
    });
    const source = () =>
      StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));

    await waitFor(() => expect(source()).toBeDefined());
    expect(new URL(source()!.url).searchParams.getAll('topic')).toContain(
      realtimeTopic('EventSeatingNotes', 'ev_1'),
    );
    await screen.findByRole('button', { name: 'Table 1, round, 2 of 10 seats taken' });

    source()!.publish({ notes: 'changed' });
    expect(
      await screen.findByRole('button', {
        name: 'Table 1, round, 2 of 10 seats taken. Apart: Ada Obi and Bọ́lá Ade are both at Table 1.',
      }),
    ).toBeDefined();
  });

  it('clears the tag when a colleague’s move mends the note, and says so', async () => {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([ADA_AT_1, BOLA_AT_1], ...TWO_TABLES)),
      'GET /api/events/ev_1/seating-plan/notes': () => notes(APART),
      'POST /api/events/ev_1/seating-plan/subscriptions': () =>
        json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
    });
    const source = () =>
      StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));

    await waitFor(() => expect(source()).toBeDefined());
    await waitFor(() => expect(document.querySelector('.snote-tag')).not.toBeNull());

    source()!.publish({
      measurementSystem: 'metric',
      plan: withGuests([ADA_AT_1, BOLA_AT_2], ...TWO_TABLES),
    });

    await waitFor(() => expect(document.querySelector('.snote-tag')).toBeNull());
    expect(
      [...document.querySelectorAll('[aria-live="polite"]')].map((one) => one.textContent),
    ).toContain('1 note is no longer broken.');
  });
});

describe('Print (sc-4024), as its demo draws it', () => {
  it('opens on its heading, closes on Escape, and a failed document says so with Try again', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(plan()),
      'POST /api/events/ev_1/seating/print/table-lists': () => problem('internal_error', 500),
    });

    const open = await screen.findByRole('button', { name: 'Print' });
    fireEvent.click(open);
    const heading = await screen.findByRole('heading', { name: 'Print' });
    expect(document.activeElement).toBe(heading);

    fireEvent.click(screen.getByRole('button', { name: 'Download Table lists' }));
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();

    fireEvent.keyDown(heading, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  it('returns focus to Print on Close, and on Escape after focus has dropped to the page', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });
    const open = await screen.findByRole('button', { name: 'Print' });

    fireEvent.click(open);
    fireEvent.click(screen.getByRole('button', { name: 'Close Print' }));
    expect(document.activeElement).toBe(open);

    fireEvent.click(open);
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  it.each([
    ['in the middle', false, () => plan()],
    [
      'at the top right',
      true,
      () => ({
        ...plan(),
        features: [
          {
            id: 'f_stage',
            kind: 'stage',
            name: null,
            shape: 'rectangle',
            widthCm: 600,
            lengthCm: 300,
            rotation: 0,
            xCm: 1200,
            yCm: 900,
            version: 1,
            changedBy: null,
          },
        ],
      }),
    ],
  ])(
    'draws the open panel above the empty room’s hint %s, the two side by side in the canvas (sc-146637)',
    async (_, top, room) => {
      const SHEET = stylesheet(import.meta.dirname, 'seating.css');
      signedIn();
      await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(room()) });
      const hint = (
        await screen.findByText('Add your first table, row or seat from the bar below.')
      ).parentElement!;

      fireEvent.click(screen.getByRole('button', { name: 'Print' }));
      const panel = screen.getByRole('dialog', { name: 'Print' });

      expect(panel.parentElement).toBe(hint.parentElement);
      expect(panel.parentElement!.classList.contains('st-canvas')).toBe(true);
      expect(cssRule('.st-print', SHEET)).toContain('z-index: 8;');
      expect(cssRule('.st-bar', SHEET)).toContain('z-index: 5;');
      expect(hint.textContent).toBe('Add your first table, row or seat from the bar below.');
      expect(hint.classList.contains('is-top')).toBe(top);
    },
  );

  it('has one Print button in each view', async () => {
    localStorage.clear();
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(plan()) });
    await screen.findByRole('button', { name: 'Print' });

    for (const view of ['Floor plan', 'Tables', 'List']) {
      fireEvent.click(screen.getByRole('button', { name: view }));
      expect(screen.getAllByRole('button', { name: 'Print' }), view).toHaveLength(1);
    }
    localStorage.clear();
  });
});

describe('Move everyone to… takes focus, and Undo leaves it on its message (sc-109521)', () => {
  const before = config();

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    __setConfig(before);
    vi.unstubAllGlobals();
  });

  const AT_7 = (seat: number) => ({ kind: 'table', id: 't7', seat });
  const roomWith = (...others: ReturnType<typeof table>[]) => ({
    ...withGuests(
      [
        guest({ seat: AT_7(1) }),
        guest({ id: 'g_bo', fullName: 'Bo Ade', position: 2, seat: AT_7(2) }),
      ],
      table({ id: 't7', name: 'Table 7', seats: 8 }),
      ...others,
    ),
    sections: [],
  });
  const ROOMY = roomWith(
    table({ id: 't2', name: 'Table 2', xCm: 1800, seats: 10 }),
    table({ id: 't3', name: 'Table 3', xCm: 3000, seats: 10 }),
  );
  const FULL = roomWith(table({ id: 't2', name: 'Table 2', xCm: 1800, seats: 1 }));
  const MOVED = [1, 2].map((seat) => ({
    guestId: seat === 1 ? 'g_ada' : 'g_bo',
    from: AT_7(seat),
    to: { kind: 'table', id: 't2', seat },
  }));

  const VIEWS = {
    'the Floor plan': async () => {
      fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
      await chooseTable('Table 7, round, 2 of 8 seats taken');
    },
    Tables: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Tables' }));
      fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
      fireEvent.click(screen.getByRole('button', { name: /^Table 7, 2 of 8/ }));
    },
    List: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'List' }));
      fireEvent.click(screen.getByRole('button', { name: /Table 7/ }));
    },
  };

  async function openChooser(
    view: keyof typeof VIEWS,
    room: ReturnType<typeof roomWith>,
    more: Record<string, Answer> = {},
  ) {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(room),
      ...more,
    });
    await VIEWS[view]();
    const opener = await screen.findByRole('button', { name: 'Move everyone to…' });

    fireEvent.click(opener);
    return { sent, opener, chooser: screen.getByRole('dialog', { name: 'Move everyone to…' }) };
  }

  describe.each(Object.keys(VIEWS) as (keyof typeof VIEWS)[])('on %s', (view) => {
    it('puts focus on the first table, and Tab and Shift+Tab wrap among the tables', async () => {
      const { chooser } = await openChooser(view, ROOMY);
      const [first, last] = within(chooser).getAllByRole('button');

      expect(document.activeElement).toBe(first);
      expect(fireEvent.keyDown(first!, { key: 'Tab' })).toBe(true);
      last!.focus();
      expect(fireEvent.keyDown(last!, { key: 'Tab' })).toBe(false);
      expect(document.activeElement).toBe(first);
      expect(fireEvent.keyDown(first!, { key: 'Tab', shiftKey: true })).toBe(false);
      expect(document.activeElement).toBe(last);
    });

    it('puts focus on the line when no table has room, and keeps it there on Tab', async () => {
      const { chooser } = await openChooser(view, FULL);
      const line = within(chooser).getByText(
        'No other table has room for all 2. Move them one at a time.',
      );

      expect(document.activeElement).toBe(line);
      expect(fireEvent.keyDown(line, { key: 'Tab' })).toBe(false);
      expect(fireEvent.keyDown(line, { key: 'Tab', shiftKey: true })).toBe(false);
      expect(document.activeElement).toBe(line);
    });

    it('closes on Esc, moves nobody, and gives focus back to Move everyone to…', async () => {
      const { sent, opener } = await openChooser(view, ROOMY);

      const watched = watchBody();

      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'Move everyone to…' })).toBeNull();
      expect(document.activeElement).toBe(opener);
      expect(watched.sawBody()).toBe(false);
      expect(sent.some((one) => one.line.endsWith('/move-everyone'))).toBe(false);
    });

    it('puts focus on Undo once they are moved, then on the Undone message after Undo', async () => {
      const { chooser } = await openChooser(view, ROOMY, {
        'POST /api/events/ev_1/seating-plan/guests/move-everyone': () => moved(ROOMY, MOVED),
        'POST /api/events/ev_1/seating-plan/guests/undo': () => moved(ROOMY, []),
      });

      fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
      await screen.findAllByText('2 guests moved to Table 2.');
      await waitFor(() => expect(document.activeElement?.getAttribute('data-act')).toBe('undo'));

      fireEvent.click(document.activeElement!);
      await waitFor(() =>
        expect(document.activeElement?.textContent).toBe('Undone. Everything is back as it was.'),
      );
      const said = document.activeElement!;

      expect(said.getAttribute('data-said')).toBe('bar');
      expect(said.closest('[role="status"]')).not.toBeNull();
      expect(lineUndoOrNull()).toBeNull();
      expect(document.querySelector('p.visually-hidden[aria-live]')?.textContent ?? '').toBe('');
    });

    it('holds focus on Move everyone to… while the move saves, opening nothing, then on Undo', async () => {
      let land = (_: Response) => {};
      const { chooser } = await openChooser(view, ROOMY, {
        'POST /api/events/ev_1/seating-plan/guests/move-everyone': () =>
          new Promise<Response>((resolve) => {
            land = resolve;
          }),
      });

      const watched = watchBody();

      fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
      expect(screen.queryByRole('dialog', { name: 'Move everyone to…' })).toBeNull();
      const opener = await screen.findByRole('button', { name: 'Move everyone to…' });

      expect(document.activeElement).toBe(opener);
      fireEvent.click(opener);
      expect(screen.queryByRole('dialog', { name: 'Move everyone to…' })).toBeNull();
      expect(document.activeElement).toBe(opener);

      land(moved(ROOMY, MOVED));
      await screen.findAllByText('2 guests moved to Table 2.');
      expect(document.activeElement?.getAttribute('data-act')).toBe('undo');
      expect(watched.sawBody()).toBe(false);
    });

    it('keeps Move everyone to… when the live plan says they moved before the answer, then hands focus straight to Undo', async () => {
      __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
      StubSource.made = [];
      vi.stubGlobal('EventSource', StubSource);
      const AT_2 = (seat: number) => ({ kind: 'table', id: 't2', seat });
      const AFTER = {
        ...withGuests(
          [
            guest({ seat: AT_2(1) }),
            guest({ id: 'g_bo', fullName: 'Bo Ade', position: 2, seat: AT_2(2) }),
          ],
          table({ id: 't7', name: 'Table 7', seats: 8 }),
          table({ id: 't2', name: 'Table 2', xCm: 1800, seats: 10 }),
          table({ id: 't3', name: 'Table 3', xCm: 3000, seats: 10 }),
        ),
        sections: [],
      };
      let land = (_: Response) => {};
      const { chooser } = await openChooser(view, ROOMY, {
        'POST /api/events/ev_1/seating-plan/subscriptions': () =>
          json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
        'POST /api/events/ev_1/seating-plan/guests/move-everyone': () =>
          new Promise<Response>((resolve) => {
            land = resolve;
          }),
      });
      const source = () =>
        StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));

      await waitFor(() => expect(source()).toBeDefined());
      fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
      const opener = await screen.findByRole('button', { name: 'Move everyone to…' });
      const watched = watchBody();

      source()!.publish({ measurementSystem: 'metric', plan: AFTER });
      expect(document.activeElement).toBe(opener);

      land(moved(AFTER, MOVED));
      await screen.findAllByText('2 guests moved to Table 2.');
      expect(document.activeElement?.getAttribute('data-act')).toBe('undo');
      expect(watched.sawBody()).toBe(false);
    });

    it('holds focus on Undo while the Undo saves, and a second press sends nothing', async () => {
      let land = (_: Response) => {};
      const { sent, chooser } = await openChooser(view, ROOMY, {
        'POST /api/events/ev_1/seating-plan/guests/move-everyone': () => moved(ROOMY, MOVED),
        'POST /api/events/ev_1/seating-plan/guests/undo': () =>
          new Promise<Response>((resolve) => {
            land = resolve;
          }),
      });
      const undos = () => sent.filter((one) => one.line.endsWith('/undo')).length;

      fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
      await waitFor(() => expect(document.activeElement?.getAttribute('data-act')).toBe('undo'));
      const undo = document.activeElement!;

      const watched = watchBody();

      fireEvent.click(undo);
      await waitFor(() => expect(undos()).toBe(1));
      expect(document.activeElement).toBe(undo);
      expect(undo.closest('[role="status"]')?.textContent).toMatch(/^2 guests moved to Table 2\./);

      fireEvent.click(undo);
      await new Promise((resolve) => window.setTimeout(resolve, 50));
      expect(undos()).toBe(1);
      expect(document.activeElement).toBe(undo);

      land(moved(ROOMY, []));
      await screen.findAllByText('Undone. Everything is back as it was.');
      expect(document.activeElement?.textContent).toBe('Undone. Everything is back as it was.');
      expect(watched.sawBody()).toBe(false);
    });
  });

  it('draws the person’s own change made while Move everyone to… is still saving', async () => {
    const BO_OUT = {
      ...withGuests(
        [guest({ seat: AT_7(1) }), guest({ id: 'g_bo', fullName: 'Bo Ade', position: 2 })],
        table({ id: 't7', name: 'Table 7', seats: 8 }),
        table({ id: 't2', name: 'Table 2', xCm: 1800, seats: 10 }),
        table({ id: 't3', name: 'Table 3', xCm: 3000, seats: 10 }),
      ),
      sections: [],
    };
    const { chooser } = await openChooser('List', ROOMY, {
      'POST /api/events/ev_1/seating-plan/guests/move-everyone': () =>
        new Promise<Response>(() => {}),
      'POST /api/events/ev_1/seating-plan/guests/unseat': () =>
        moved(BO_OUT, [{ guestId: 'g_bo', from: AT_7(2), to: null }]),
    });
    fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
    const list = within(screen.getByRole('table'));
    expect(list.getAllByRole('button', { name: 'Unseat' })).toHaveLength(2);

    fireEvent.click(list.getAllByRole('button', { name: 'Unseat' })[1]!);

    await screen.findAllByText('Bo Ade no longer has a seat.');
    expect(list.getAllByRole('button', { name: 'Unseat' })).toHaveLength(1);
  });

  describe('draws the API’s seating once a held Move everyone to… lands (sc-122138)', () => {
    const AT_2 = (seat: number) => ({ kind: 'table', id: 't2', seat });
    const after = (bo: boolean, third = 'Table 3') => ({
      ...withGuests(
        [
          guest({ seat: AT_2(1) }),
          guest({ id: 'g_bo', fullName: 'Bo Ade', position: 2, ...(bo ? { seat: AT_2(2) } : {}) }),
        ],
        table({ id: 't7', name: 'Table 7', seats: 8 }),
        table({ id: 't2', name: 'Table 2', xCm: 1800, seats: 10 }),
        table({ id: 't3', name: third, xCm: 3000, seats: 10 }),
      ),
      sections: [],
    });

    it.each(Object.keys(VIEWS) as (keyof typeof VIEWS)[])(
      'on %s, shows a colleague’s rename pushed during the hold, with the move',
      async (view) => {
        __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
        StubSource.made = [];
        vi.stubGlobal('EventSource', StubSource);
        let now: unknown = ROOMY;
        let land = (_: Response) => {};
        const { chooser } = await openChooser(view, ROOMY, {
          'GET /api/events/ev_1/seating-plan': () => seating(now),
          'POST /api/events/ev_1/seating-plan/subscriptions': () =>
            json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
          'POST /api/events/ev_1/seating-plan/guests/move-everyone': () =>
            new Promise<Response>((resolve) => {
              land = resolve;
            }),
        });
        const source = () =>
          StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));

        await waitFor(() => expect(source()).toBeDefined());
        fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
        await screen.findByRole('button', { name: 'Move everyone to…' });
        source()!.publish({ measurementSystem: 'metric', plan: after(true) });
        now = after(true, 'Table 9');
        source()!.publish({ measurementSystem: 'metric', plan: now });
        expect(screen.queryAllByRole('button', { name: /^Table 9\b/ })).toHaveLength(0);

        land(moved(after(true), MOVED));
        await screen.findAllByText('2 guests moved to Table 2.');
        await waitFor(() =>
          expect(screen.queryAllByRole('button', { name: /^Table 9\b/ }).length).toBeGreaterThan(0),
        );
        expect(document.activeElement?.getAttribute('data-act')).toBe('undo');
        expect(screen.queryAllByRole('button', { name: /^Table 3\b/ })).toHaveLength(0);
      },
    );

    it('keeps a guest unseated during the hold under Without a seat once the answer lands', async () => {
      let now: unknown = ROOMY;
      let land = (_: Response) => {};
      const { sent, chooser } = await openChooser('List', ROOMY, {
        'GET /api/events/ev_1/seating-plan': () => seating(now),
        'POST /api/events/ev_1/seating-plan/guests/move-everyone': () =>
          new Promise<Response>((resolve) => {
            land = resolve;
          }),
        'POST /api/events/ev_1/seating-plan/guests/unseat': () =>
          moved(after(false), [{ guestId: 'g_bo', from: AT_2(2), to: null }]),
      });
      fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
      const list = within(screen.getByRole('table'));
      fireEvent.click(list.getAllByRole('button', { name: 'Unseat' })[1]!);
      await screen.findAllByText('Bo Ade no longer has a seat.');
      now = after(false);
      const reads = () =>
        sent.filter((one) => one.line === 'GET /api/events/ev_1/seating-plan').length;
      const readsBefore = reads();

      land(moved(after(true), MOVED));
      await screen.findAllByText('2 guests moved to Table 2.');
      await waitFor(() => expect(reads()).toBe(readsBefore + 1));
      await waitFor(() => {
        const row = screen
          .getAllByRole('row')
          .find((one) => /^Table 2/.test(one.textContent ?? ''));
        expect(row?.textContent).toContain('1 of 10');
      });
    });
  });

  it('leaves focus where the person put it when Undo lands after they moved on', async () => {
    let land = (_: Response) => {};
    const { sent, chooser } = await openChooser('List', ROOMY, {
      'POST /api/events/ev_1/seating-plan/guests/move-everyone': () => moved(ROOMY, MOVED),
      'POST /api/events/ev_1/seating-plan/guests/undo': () =>
        new Promise<Response>((resolve) => {
          land = resolve;
        }),
    });

    fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
    await waitFor(() => expect(document.activeElement?.getAttribute('data-act')).toBe('undo'));
    fireEvent.click(document.activeElement!);
    const elsewhere = screen.getByRole('button', { name: 'Tables' });

    elsewhere.focus();
    await waitFor(() => expect(sent.some((one) => one.line.endsWith('/undo'))).toBe(true));
    land(moved(ROOMY, []));
    await screen.findAllByText('Undone. Everything is back as it was.');
    await new Promise((resolve) => window.setTimeout(resolve, 50));
    expect(document.activeElement).toBe(elsewhere);
  });

  it.each(['seating_table_full', 'seating_table_short'])(
    'puts focus on the message when the table filled up meanwhile (%s)',
    async (code) => {
      const { chooser } = await openChooser('Tables', ROOMY, {
        'POST /api/events/ev_1/seating-plan/guests/move-everyone': () => problem(code, 409),
      });

      fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
      await waitFor(() => expect(document.activeElement?.getAttribute('data-said')).toBe('bar'));
      expect(document.activeElement?.textContent).toMatch(/^Table 2 is full/);
    },
  );

  describe.each(['Tables', 'List'] as const)('on %s (sc-110324)', (view) => {
    it.each([
      ['several tables have room', ROOMY],
      ['no other table has room', FULL],
    ])('opens at the top of the view, under the view switch, when %s', async (_, room) => {
      const { chooser } = await openChooser(view, room);
      const top = chooser.parentElement!;

      expect(chooser.classList.contains('st-float')).toBe(false);
      expect(top.classList.contains('st-view-top')).toBe(true);
      expect(top.parentElement!.classList.contains('st-view-wrap')).toBe(true);
      expect(top.parentElement!.firstElementChild).toBe(top);
    });

    it('closes once a table is chosen, and the moved message shows at the top of the view', async () => {
      const { chooser } = await openChooser(view, ROOMY, {
        'POST /api/events/ev_1/seating-plan/guests/move-everyone': () => moved(ROOMY, MOVED),
      });

      fireEvent.click(within(chooser).getByRole('button', { name: /Table 2/ }));
      const [said] = await screen.findAllByText('2 guests moved to Table 2.');

      expect(screen.queryByRole('dialog', { name: 'Move everyone to…' })).toBeNull();
      expect(said!.closest('.st-view-top')).not.toBeNull();
    });
  });

  it('keeps the chooser floating at the right of the room on the Floor plan', async () => {
    const { chooser } = await openChooser('the Floor plan', ROOMY);

    expect(chooser.classList.contains('st-float')).toBe(true);
    expect(chooser.closest('.st-view-top')).toBeNull();
    expect(
      cssRule('.st-float.st-pop.is-move-all', stylesheet(import.meta.dirname, 'seating.css')),
    ).toContain('right: 16px;');
  });

  it('holds the top of the view in place as the cards scroll under it', () => {
    const top = cssRule('.st-view-top', stylesheet(import.meta.dirname, 'seating.css'));

    expect(top).toContain('position: sticky;');
    expect(top).toContain('top: 0;');
  });

  describe('with 17 tables with room (sc-111073)', () => {
    const MANY = roomWith(
      ...Array.from({ length: 17 }, (_, at) =>
        table({
          id: `t${at + 10}`,
          name: `Table ${at + 10}`,
          xCm: 250 + (at % 6) * 380,
          yCm: [250, 550, 1550][Math.floor(at / 6)],
        }),
      ),
    );
    const TO_LAST = [1, 2].map((seat) => ({
      guestId: seat === 1 ? 'g_ada' : 'g_bo',
      from: AT_7(seat),
      to: { kind: 'table', id: 't26', seat },
    }));

    it.each(Object.keys(VIEWS) as (keyof typeof VIEWS)[])(
      'offers all 17 on %s, and the last one moves everyone there',
      async (view) => {
        const { chooser } = await openChooser(view, MANY, {
          'POST /api/events/ev_1/seating-plan/guests/move-everyone': () => moved(MANY, TO_LAST),
        });
        const tables = within(chooser).getAllByRole('button');
        const last = tables[tables.length - 1]!;

        expect(tables).toHaveLength(17);
        expect(last.querySelector('.st-row-name')?.textContent).toBe('Table 26');
        fireEvent.click(last);
        await screen.findAllByText('2 guests moved to Table 26.');
        expect(screen.queryByRole('dialog', { name: 'Move everyone to…' })).toBeNull();
      },
    );

    it.each(Object.keys(VIEWS) as (keyof typeof VIEWS)[])(
      'leaves a wheel on the list on %s to scroll the list, not the room behind it',
      async (view) => {
        const { chooser } = await openChooser(view, MANY);
        const rows = chooser.querySelector('.st-rows')!;
        const was = centreOf('t10');

        expect(fireEvent.wheel(rows, { deltaY: 120 })).toBe(true);
        expect(fireEvent.wheel(rows, { deltaX: 80, deltaY: 0 })).toBe(true);
        expect(centreOf('t10')).toBe(was);
      },
    );

    it('stops the list at four and a half rows, scrolling inside itself with the ring inside it', () => {
      const sheet = stylesheet(import.meta.dirname, 'seating.css');
      const rows = cssRule('.st-pop.is-move-all .st-rows', sheet);

      expect(rows).toContain('max-height: 288px;');
      expect(rows).toContain('overflow: hidden auto;');
      expect(rows).toContain('overscroll-behavior: contain;');
      expect(rows).toContain('padding: 0 10px;');
      expect(cssRule('.st-pop.is-move-all .st-party:focus-visible', sheet)).toContain(
        'outline-offset: -2px;',
      );
    });

    it('stops the Floor plan’s chooser 16 px above the zoom bar, stepped up or not', () => {
      const sheet = stylesheet(import.meta.dirname, 'seating.css');
      const float = cssRule('.st-float.st-pop.is-move-all', sheet);

      expect(float).toContain('top: 140px;');
      expect(float).toContain('max-height: calc(100% - 220px);');
      expect(
        cssRule('.st-canvas:has(> .st-add.is-crowded) .st-float.st-pop.is-move-all', sheet),
      ).toContain('max-height: calc(100% - 288px);');
    });
  });
});

describe('Room features and access needs (sc-4010)', () => {
  const BAR = {
    id: 'f_bar',
    kind: 'bar',
    name: null,
    shape: 'rectangle',
    widthCm: 300,
    lengthCm: 80,
    rotation: 0,
    xCm: 1800,
    yCm: 1500,
    version: 1,
    changedBy: null,
  };
  const EXIT = {
    ...BAR,
    id: 'f_exit',
    kind: 'exit',
    widthCm: 160,
    lengthCm: 30,
    xCm: 1200,
    yCm: 15,
  };
  const withFeatures = (planned: Record<string, unknown>, ...features: unknown[]) => ({
    ...planned,
    features,
  });

  beforeEach(() => {
    localStorage.clear();
  });

  it('draws each feature under the furniture as a named button, never counted among the tables', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withFeatures(withTables(table()), BAR, EXIT)),
    });

    const bar = await screen.findByRole('button', { name: /^Bar, Bar, /u });
    const layer = screen.getByRole('group', { name: 'Room features' });

    expect(layer.contains(bar)).toBe(true);
    expect(
      layer.compareDocumentPosition(document.querySelector('[data-table="t1"]')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(document.querySelector('[data-feature="f_exit"] .rf-chip text')?.textContent).toBe(
      'Exit',
    );
  });

  it('wraps a long name on its chip over the room’s caption, keeps the full name for screen readers, and leaves the Exit’s chip on one line (sc-112629)', async () => {
    signedIn();
    const area = { ...BAR, id: 'f_area', kind: 'area', name: 'W'.repeat(40) };
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withFeatures(withTables(table()), area, BAR, EXIT)),
    });

    await screen.findByRole('button', { name: new RegExp(`^${'W'.repeat(40)}, Area, `, 'u') });
    const lines = Array.from(document.querySelectorAll('[data-feature="f_area"] .rf-chip text'));

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((line) => line.textContent).join('')).toBe('W'.repeat(40));
    expect(
      document.querySelector('[data-feature="f_area"] .rf-chip')?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(
      Array.from(
        document.querySelectorAll('[data-feature="f_bar"] .rf-chip text'),
        (one) => one.textContent,
      ),
    ).toEqual(['Bar']);
    expect(document.querySelectorAll('[data-feature="f_exit"] .rf-chip text')).toHaveLength(1);
    expect(
      document.querySelector('[data-feature="f_exit"] .rf-chip rect')?.getAttribute('height'),
    ).toBe('22');
    expect(
      document
        .querySelector('.st-room-line')!
        .compareDocumentPosition(screen.getByRole('group', { name: 'Room features' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('offers the six kinds by name after the Add bar, and says where a new one landed', async () => {
    signedIn();
    const stage = { ...BAR, id: 'f_stage', kind: 'stage', widthCm: 600, lengthCm: 300 };
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'POST /api/events/ev_1/seating-plan/features': () =>
        json(
          {
            seating: {
              measurementSystem: 'metric',
              plan: withFeatures(withTables(table()), stage),
            },
            featureId: 'f_stage',
            atCentre: true,
          },
          201,
        ),
    });

    const pill = await screen.findByRole('button', { name: 'Add to the room' });
    const add = screen.getByRole('group', { name: 'Add to the room' });

    expect(add.compareDocumentPosition(pill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(pill);
    const menu = screen.getByRole('menu', { name: 'Add to the room' });

    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((one) => one.firstChild?.nextSibling?.firstChild?.textContent),
    ).toEqual(['Stage', 'Dance floor', 'Bar', 'Exit', 'Pillar', 'Area']);
    expect(
      [...menu.querySelectorAll('.st-row-line')].map((line) =>
        line.textContent?.replaceAll('\u00a0', ' '),
      ),
    ).toEqual(['6 m × 3 m', '5 m × 5 m', '3 m × 0.8 m', '1.6 m × 0.3 m', '0.5 m', '1.5 m × 1.5 m']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: /^Stage/u }));

    expect(await screen.findByText('Stage added at the centre of the room.')).toBeDefined();
    expect(sent.find((one) => one.line.startsWith('POST'))?.body).toEqual({ kind: 'stage' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Stage' })).toBeDefined();
  });

  it('asks an area for its name first, and refuses a blank one without sending', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add to the room' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^Area/u }));
    const dialog = screen.getByRole('dialog', { name: 'Name the area' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Add the area' }));
    expect(await within(dialog).findByText('Enter a name for the area.')).toBeDefined();
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'x'.repeat(41) } });
    expect(within(dialog).getByText('41 of 40').className).toContain('is-over');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add the area' }));
    expect(
      await within(dialog).findByText('Shorten the name to 40 characters or fewer.'),
    ).toBeDefined();
    expect(sent.some((one) => one.line.endsWith('/features'))).toBe(false);
  });

  it('tops the first-table banner once the room has a feature, and leaves it in the middle without one (sc-114994)', async () => {
    signedIn();
    const stage = { ...BAR, id: 'f_stage', kind: 'stage', widthCm: 600, lengthCm: 300 };
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(plan(), stage)),
    });

    const banner = (
      await screen.findByText('Add your first table, row or seat from the bar below.')
    ).parentElement!;

    expect(banner.className).toBe('st-float st-bar is-tint is-floor is-top');
    expect(banner.getAttribute('role')).toBe('status');
    expect(banner.getAttribute('aria-live')).toBe('polite');
  });

  it('gives the banner’s place to the add’s bar, and keeps it out of the middle (sc-114994)', async () => {
    signedIn();
    const stage = { ...BAR, id: 'f_stage', kind: 'stage', widthCm: 600, lengthCm: 300 };
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(plan())),
      'POST /api/events/ev_1/seating-plan/features': () =>
        json(
          {
            seating: { measurementSystem: 'metric', plan: withFeatures(plan(), stage) },
            featureId: 'f_stage',
            atCentre: true,
          },
          201,
        ),
    });

    const first = 'Add your first table, row or seat from the bar below.';

    expect((await screen.findByText(first)).parentElement!.classList.contains('is-top')).toBe(
      false,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add to the room' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^Stage/u }));

    expect(await screen.findByText('Stage added at the centre of the room.')).toBeDefined();
    expect(screen.queryByText(first)).toBeNull();
  });

  it('shows no banner under the add’s Undo or its Undone, and puts it back in the middle on the next load (sc-114994)', async () => {
    signedIn();
    const stage = { ...BAR, id: 'f_stage', kind: 'stage', widthCm: 600, lengthCm: 300 };
    const { unmount } = await onSeatingMounted({
      'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(plan())),
      'POST /api/events/ev_1/seating-plan/features': () =>
        json(
          {
            seating: { measurementSystem: 'metric', plan: withFeatures(plan(), stage) },
            featureId: 'f_stage',
            atCentre: true,
          },
          201,
        ),
      'DELETE /api/events/ev_1/seating-plan/features/f_stage': () => seating(withFeatures(plan())),
    });
    const first = 'Add your first table, row or seat from the bar below.';

    fireEvent.click(await screen.findByRole('button', { name: 'Add to the room' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^Stage/u }));
    expect(await screen.findByText('Stage added at the centre of the room.')).toBeDefined();
    fireEvent.click(lineUndo());
    expect(await screen.findByText('Undone. Everything is back as it was.')).toBeDefined();
    expect(screen.queryByText(first)).toBeNull();

    unmount();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(plan())) });
    expect((await screen.findByText(first)).parentElement!.className).toBe(
      'st-float st-bar is-tint is-floor',
    );
  });

  it('shows no banner under a delete’s bar, and puts it back in the middle on the next load (sc-114994)', async () => {
    signedIn();
    const stage = { ...BAR, id: 'f_stage', kind: 'stage', widthCm: 600, lengthCm: 300 };
    const { unmount } = await onSeatingMounted({
      'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(plan(), stage)),
      'DELETE /api/events/ev_1/seating-plan/features/f_stage': () => seating(withFeatures(plan())),
    });
    const first = 'Add your first table, row or seat from the bar below.';

    expect((await screen.findByText(first)).parentElement!.classList.contains('is-top')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /^Stage, Stage/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete…' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: 'Delete the Stage?' })).getByRole('button', {
        name: 'Delete the Stage',
      }),
    );
    expect(await screen.findByText('Stage deleted.')).toBeDefined();
    expect(screen.queryByText(first)).toBeNull();

    unmount();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(plan())) });
    expect((await screen.findByText(first)).parentElement!.className).toBe(
      'st-float st-bar is-tint is-floor',
    );
  });

  it('moves the banner to the top when a colleague adds the first feature, and shortens a long name before it (sc-114994)', async () => {
    const before = config();

    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const banner = this.classList.contains('is-floor') && this.classList.contains('st-bar');
      const box = !banner
        ? { left: 0, top: 0, width: 0, height: 0 }
        : this.classList.contains('is-top')
          ? { left: 236, top: -1000, width: 470, height: 3000 }
          : { left: 124, top: 5000, width: 470, height: 48 };

      return {
        ...box,
        right: box.left + box.width,
        bottom: box.top + box.height,
        x: box.left,
        y: box.top,
      } as DOMRect;
    });
    const long = 'The Grand Ballroom, North Wing';
    const room = { ...plan(), roomName: long };
    const stage = { ...BAR, id: 'f_stage', kind: 'stage', widthCm: 600, lengthCm: 300 };

    try {
      signedIn();
      await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(room)),
        'POST /api/events/ev_1/seating-plan/subscriptions': () =>
          json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
      });
      const seatingSource = () =>
        StubSource.made.find((one) => decodeURIComponent(one.url).includes('/seating'));
      const caption = () => document.querySelector('.st-room-line')?.textContent ?? '';
      const first = 'Add your first table, row or seat from the bar below.';

      await waitFor(() => expect(seatingSource()).toBeDefined());
      const banner = (await screen.findByText(first)).parentElement!;

      expect(caption()).toContain(long);
      seatingSource()!.publish({ measurementSystem: 'metric', plan: withFeatures(room, stage) });

      await waitFor(() => expect(banner.classList.contains('is-top')).toBe(true));
      expect(screen.getByText(first).parentElement).toBe(banner);
      await waitFor(() => expect(caption()).toContain('…'));
      expect(caption()).not.toContain(long);

      seatingSource()!.publish({ measurementSystem: 'metric', plan: withFeatures(room) });
      await waitFor(() => expect(banner.classList.contains('is-top')).toBe(false));
      expect(screen.getByText(first).parentElement).toBe(banner);
      await waitFor(() => expect(caption()).toContain(long));
    } finally {
      __setConfig(before);
      vi.unstubAllGlobals();
    }
  });

  it('keeps a room with a feature and a table free of the banner (sc-114994)', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(withTables(table()), BAR)),
    });

    await screen.findByRole('button', { name: /^Bar, Bar/u });
    expect(screen.queryByText('Add your first table, row or seat from the bar below.')).toBeNull();
  });

  it("heads a manager's panel with the size in hundredths, and its fields in centimetres", async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(withTables(table()), BAR)),
    });

    fireEvent.click(await screen.findByRole('button', { name: /^Bar, Bar/u }));
    expect((await screen.findByText(/^Bar · /u)).textContent?.replaceAll('\u00a0', ' ')).toBe(
      'Bar · 3 m × 0.80 m',
    );
    expect((screen.getByLabelText('Width (cm)') as HTMLInputElement).value).toBe('300');
    expect((screen.getByLabelText('Length (cm)') as HTMLInputElement).value).toBe('80');
  });

  it('shows a reader the features as facts, with nothing to add or change', async () => {
    signedIn();
    await onSeating(
      {
        'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(withTables(table()), BAR)),
      },
      ['events.read', 'seating.read'],
    );

    fireEvent.click(await screen.findByRole('button', { name: /^Bar, Bar/u }));
    expect(
      await screen.findByText('You can see the room features. Changing them needs Manage seating.'),
    ).toBeDefined();
    const facts = [...document.querySelectorAll('.st-facts > div')].map((row) => [
      row.querySelector('dt')?.textContent,
      row.querySelector('dd')?.textContent,
    ]);

    expect(facts).toContainEqual(['Width (cm)', '300']);
    expect(facts).toContainEqual(['Length (cm)', '80']);
    expect(screen.queryByRole('button', { name: 'Add to the room' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete…' })).toBeNull();
  });

  it('turns a chosen feature with R and moves it with the arrows, one step each', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(withTables(table()), BAR)),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withFeatures(withTables(table()), { ...BAR, version: 2 })),
    });

    const bar = await screen.findByRole('button', { name: /^Bar, Bar/u });

    fireEvent.keyDown(bar, { key: 'Enter' });
    await screen.findByRole('heading', { level: 2, name: 'Bar' });
    fireEvent.keyDown(bar, { key: 'r' });
    await waitFor(() =>
      expect(sent.filter((one) => one.line.endsWith('/furniture'))).toHaveLength(1),
    );
    fireEvent.keyDown(bar, { key: 'ArrowLeft' });
    await waitFor(() =>
      expect(sent.filter((one) => one.line.endsWith('/furniture'))).toHaveLength(2),
    );
    const steps = sent.filter((one) => one.line.endsWith('/furniture')).map((one) => one.body);

    expect(steps[0]).toEqual({
      items: [{ kind: 'feature', id: 'f_bar', version: 1, xCm: 1800, yCm: 1500, rotation: 15 }],
    });
    expect(steps[1]).toMatchObject({ items: [{ kind: 'feature', id: 'f_bar', xCm: 1790 }] });
  });

  it('asks before deleting a feature, in the panel, with Cancel first', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withFeatures(withTables(table()), EXIT)),
      'DELETE /api/events/ev_1/seating-plan/features/f_exit': () => seating(withTables(table())),
    });

    fireEvent.click(await screen.findByRole('button', { name: /^Exit, Exit/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete…' }));
    const ask = screen.getByRole('alertdialog', { name: 'Delete the Exit?' });

    expect(document.activeElement?.textContent).toBe('Cancel');
    expect(
      within(ask).getByText(
        'Nobody is unseated. Seats near an exit are checked again against the exits left. You can’t undo this.',
      ),
    ).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete the Exit' }));
    expect(await screen.findByText('Exit deleted. Access notes updated.')).toBeDefined();
    expect(sent.find((one) => one.line.startsWith('DELETE'))?.ifMatch).toBe('"1"');
  });

  it('makes a chair a wheelchair space and puts it back, sending the whole list each time', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(table({ wheelchairSpaces: [5] }))),
      'PATCH /api/events/ev_1/seating-plan/tables/t1': (body) =>
        seating(
          withTables(
            table({
              wheelchairSpaces: (body as { wheelchairSpaces: number[] }).wheelchairSpaces,
              version: 2,
            }),
          ),
          't1',
        ),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: /^Table 1, Seat 3, / }));
    fireEvent.click(await screen.findByRole('button', { name: 'Make a wheelchair space' }));
    const back = await screen.findByRole('button', { name: 'Put a chair back' });

    expect(document.querySelector('.st-state-line .st-state-mark .is-space')).not.toBeNull();
    fireEvent.click(back);

    await waitFor(() => expect(sent.filter((one) => one.line.startsWith('PATCH'))).toHaveLength(2));
    expect(sent.filter((one) => one.line.startsWith('PATCH')).map((one) => one.body)).toEqual([
      { wheelchairSpaces: [3, 5] },
      { wheelchairSpaces: [5] },
    ]);
  });

  it('refuses a wheelchair space where a guest sits, naming them, before sending', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests([guest({ seat: { kind: 'table', id: 't1', seat: 1 } })], table())),
    });

    await chooseTable('Table 1, round, 1 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: /^Table 1, Seat 1, / }));
    fireEvent.click(await screen.findByRole('button', { name: 'Make a wheelchair space' }));

    const words = await screen.findByText('Ada Obi is in this seat. Move them first.');
    expect(words.closest('.st-alert')?.classList.contains('is-amber')).toBe(true);
    expect(sent.some((one) => one.line.startsWith('PATCH'))).toBe(false);
  });

  it('says a feature is not a seat while seating a guest, sends nothing and keeps the pick', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withFeatures(withGuests([guest()], table()), BAR)),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(withGuests([guest({ seat: { kind: 'table', id: 't1', seat: 1 } })], table()), [
          { guestId: 'g_ada', from: null, to: { kind: 'table', id: 't1', seat: 1 } },
        ]),
    });

    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Bar, Bar/u }));

    expect(await screen.findByText('Bar is not a seat. Pick a table, row or seat.')).toBeDefined();
    expect(sent.some((one) => one.line.endsWith('/guests/seat'))).toBe(false);
    expect(screen.queryByRole('heading', { level: 2, name: 'Bar' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));
    await waitFor(() =>
      expect(sent.filter((one) => one.line.endsWith('/guests/seat'))).toHaveLength(1),
    );
    expect(sent.find((one) => one.line.endsWith('/guests/seat'))?.body).toMatchObject({
      placeId: 't1',
    });
  });

  it('shows a guest seated far from every exit as a broken need, and a wheelchair space as one', async () => {
    signedIn();
    const sofia = guest({
      id: 'g_sofia',
      fullName: 'Sofia Rossi',
      seat: { kind: 'table', id: 't1', seat: 1 },
    });
    const elena = guest({
      id: 'g_elena',
      fullName: 'Elena Rossi',
      position: 2,
      seat: { kind: 'table', id: 't1', seat: 2 },
    });
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withFeatures(withGuests([sofia, elena], table()), EXIT)),
      'GET /api/events/ev_1/seating-plan/notes': () =>
        json({
          notes: [],
          guests: [
            { id: 'g_sofia', fullName: 'Sofia Rossi', access: ['near_exit'] },
            { id: 'g_elena', fullName: 'Elena Rossi', access: ['wheelchair_space'] },
          ],
        }),
    });

    const tableOnPlan = await screen.findByRole('button', {
      name: /^Table 1, round, 2 of 10 seats taken\./u,
    });

    expect(tableOnPlan.querySelector('.snote-tag text')?.textContent).toBe('2 notes');
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Without a seat or notes' })).getByRole('button', {
        name: /Notes/,
      }),
    );
    expect(
      screen.getByText('Needs a seat near an exit · nearest exit 7.8 m from Table 1'),
    ).toBeDefined();
    expect(
      screen.getByText('Needs space for a wheelchair · Seated in a chair at Table 1'),
    ).toBeDefined();
    expect(screen.getAllByText('Needs · broken')).toHaveLength(2);
    expect(screen.getByText('2 notes in all')).toBeDefined();
  });
});

describe('Cancel on a pick puts focus on the guest it named (sc-112706)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const AT_1 = { kind: 'table', id: 't1', seat: 3 };
  const room = {
    ...withGuests(
      [guest({ seat: AT_1 }), guest({ id: 'g_bo', fullName: 'Bo Ade', position: 2 })],
      table(),
    ),
    sections: [],
  };
  const CHAIR = 'Table 1, Seat 3, Ada Obi';

  async function onView(view: 'Floor plan' | 'Tables' | 'List') {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(room) });
    fireEvent.click(await screen.findByRole('button', { name: view }));
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
  }
  const bar = () => screen.getByText(/^Now pick a table for /u).closest('.st-bar') as HTMLElement;
  const pressCancel = (button: HTMLElement) => {
    button.focus();
    fireEvent.click(button);
  };
  const cancel = () => pressCancel(within(bar()).getByRole('button', { name: 'Cancel' }));
  const focusOn = (check: (at: Element) => boolean) =>
    waitFor(() => {
      expect(screen.queryByText(/^Now pick a table for /u)).toBeNull();
      expect(document.activeElement).not.toBe(document.body);
      expect(check(document.activeElement!)).toBe(true);
    });
  const onChair = (one: Element) =>
    one.getAttribute('data-chair') === 't1:3' && one.getAttribute('tabindex') !== '-1';
  const onName = (one: Element) => one.getAttribute('data-party') === 'g_bo';
  const onSeatTab = (one: Element) => one.id === 'st-tab-seat';
  const pickBo = () => fireEvent.click(screen.getByRole('button', { name: /Bo Ade/u }));
  const hideBo = () =>
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search by name' }), {
      target: { value: 'nobody' },
    });

  async function pickAdaFromTheirTable(view: 'Floor plan' | 'Tables') {
    await onView(view);
    if (view === 'Tables') {
      fireEvent.click(screen.getByRole('button', { name: /^Table 1, 1 of 10/u }));
    } else await chooseTable('Table 1, round, 1 of 10 seats taken');
    fireEvent.click(
      within(screen.getByRole('complementary', { name: 'Panel' })).getByRole('button', {
        name: /Seat 3.*Ada Obi/u,
      }),
    );
    expect(bar().textContent).toContain('Now pick a table for Ada Obi.');
  }

  for (const view of ['Floor plan', 'Tables'] as const) {
    it(`on ${view}, gives focus to a seated guest’s chair`, async () => {
      await pickAdaFromTheirTable(view);
      cancel();
      await focusOn(onChair);
      expect(document.activeElement?.getAttribute('aria-label')).toContain(CHAIR);
    });

    it(`on ${view}, gives focus to the name under Without a seat, or to the Seat tab`, async () => {
      await onView(view);
      pickBo();
      cancel();
      await focusOn(onName);

      pickBo();
      hideBo();
      cancel();
      await focusOn(onSeatTab);
    });
  }

  it('on the Floor plan below 50%, gives focus to the table', async () => {
    await pickAdaFromTheirTable('Floor plan');
    press('Zoom out', 10);
    expect(document.querySelector('[data-chair="t1:3"]')).toBeNull();
    cancel();
    await focusOn((one) => one.matches('.st-room [data-table="t1"]'));
  });

  async function onListPicked(who: 'Ada Obi' | 'Bo Ade') {
    await onView('List');
    fireEvent.click(screen.getByRole('button', { name: /^Round table.*Table 1|Table 1/u }));
    if (who === 'Bo Ade') pickBo();
    else fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: who }));
  }
  const tableName = () => document.querySelector<HTMLElement>('[data-list-place="t1"]')!;

  it('on the List, gives focus to a seated guest’s name on their chair’s row', async () => {
    await onListPicked('Ada Obi');
    cancel();
    await focusOn(onChair);
    expect(document.activeElement?.textContent).toBe('Ada Obi');
  });

  it('on the List with their table folded, gives focus to the table’s name', async () => {
    await onListPicked('Ada Obi');
    fireEvent.click(tableName());
    cancel();
    await focusOn((one) => one === tableName());
  });

  it('on the List, gives focus to the name under Without a seat, or to the Seat tab', async () => {
    await onListPicked('Bo Ade');
    cancel();
    await focusOn(onName);

    pickBo();
    hideBo();
    cancel();
    await focusOn(onSeatTab);
  });

  async function arriveWithAdaPicked(view: 'Floor plan' | 'List') {
    window.history.replaceState(null, '', '?guest=g_ada');
    try {
      await onView(view);
    } finally {
      window.history.replaceState(null, '', window.location.pathname);
    }
    expect(bar().textContent).toContain('Now pick a table for Ada Obi.');
  }
  const chosenTableLists = () =>
    within(screen.getByRole('complementary', { name: 'Panel' })).getByRole('button', {
      name: /Seat 3.*Ada Obi/u,
    });

  it('on the Floor plan, ends a pick from another page on their chair, their table chosen', async () => {
    await arriveWithAdaPicked('Floor plan');
    cancel();
    await focusOn(onChair);
    expect(document.activeElement?.getAttribute('aria-label')).toContain(CHAIR);
    expect(chosenTableLists()).toBeDefined();
  });

  it('on the List, ends a pick from another page on their folded table’s name, the table chosen', async () => {
    await arriveWithAdaPicked('List');
    cancel();
    await focusOn((one) => one === tableName());
    expect(chosenTableLists()).toBeDefined();
  });

  it('on the List, ends a pick from another page on their chair’s row once unfolded', async () => {
    await arriveWithAdaPicked('List');
    fireEvent.click(tableName());
    cancel();
    await focusOn(onChair);
    expect(document.activeElement?.textContent).toBe('Ada Obi');
    expect(chosenTableLists()).toBeDefined();
  });

  it('ends a pick the same way from the Cancel beside Swap with', async () => {
    await onListPicked('Bo Ade');
    const swap = within(screen.getByRole('table')).getByRole('button', {
      name: 'Swap with Ada Obi',
    });

    pressCancel(within(swap.closest('td')!).getByRole('button', { name: 'Cancel' }));
    await focusOn(onName);
  });
});

describe('A focus the product moves pans the Floor plan as Tab does (sc-115743)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  type Edges = [number, number, number, number];
  const ZOOM_BAR: Edges = [423, 656, 706, 708];
  const HALF_UNDER: Edges = [600, 640, 644, 684];
  const GONE: Edges = [2000, -3000, 2044, -2956];
  const IN_VIEW: Edges = [400, 300, 444, 344];
  const room = {
    ...withGuests(
      [
        guest({ seat: { kind: 'table', id: 't1', seat: 3 } }),
        guest({ id: 'g_bo', fullName: 'Bo Ade', position: 2 }),
      ],
      table(),
    ),
    sections: [],
  };

  function floorAt(): [number, number] {
    const body = document.querySelector('[data-table="t1"] .st-body');

    return [Number(body?.getAttribute('cx')), Number(body?.getAttribute('cy'))];
  }

  /** The target's box follows the room as it pans, and the zoom bar floats over the bottom of the view. */
  function measure(target: (one: Element) => boolean, edges: Edges) {
    const [x0, y0] = floorAt();
    const shifted = (): Edges => {
      const [x, y] = floorAt();

      return [edges[0] + x - x0, edges[1] + y - y0, edges[2] + x - x0, edges[3] + y - y0];
    };
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const [left, top, right, bottom] = this.classList.contains('st-zoom')
        ? ZOOM_BAR
        : target(this)
          ? shifted()
          : [0, 0, 0, 0];

      return {
        left,
        top,
        right,
        bottom,
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
      } as DOMRect;
    });

    return { at: shifted, restore: () => spy.mockRestore() };
  }

  function hideRing() {
    const matches = Element.prototype.matches;

    return vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      return selector === ':focus-visible' ? false : matches.call(this, selector);
    });
  }

  const isChair = (one: Element) => one.getAttribute('data-chair') === 't1:3';
  const isTable = (one: Element) => one.getAttribute('data-table') === 't1';
  const bar = () => screen.getByText(/^Now pick a table for /u).closest('.st-bar') as HTMLElement;
  const cancelButton = () => within(bar()).getByRole('button', { name: 'Cancel' });

  async function pickAdaFromTheirChair() {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(room) });
    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    await chooseTable('Table 1, round, 1 of 10 seats taken');
    fireEvent.click(
      within(screen.getByRole('complementary', { name: 'Panel' })).getByRole('button', {
        name: /Seat 3.*Ada Obi/u,
      }),
    );
    expect(bar().textContent).toContain('Now pick a table for Ada Obi.');
  }

  function cancelByKey() {
    const button = cancelButton();

    button.focus();
    fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.click(button);
  }

  const landsOn = (check: (one: Element) => boolean) =>
    waitFor(() => {
      expect(screen.queryByText(/^Now pick a table for /u)).toBeNull();
      expect(check(document.activeElement!)).toBe(true);
    });

  async function still(before: [number, number]) {
    await new Promise((done) => window.setTimeout(done, 50));
    expect(floorAt()).toEqual(before);
  }

  it('slides a chair half between the bottom bars just clear of them, the zoom kept', async () => {
    await pickAdaFromTheirChair();
    const zoom = percent();
    const chair = measure(isChair, HALF_UNDER);

    try {
      cancelByKey();
      await landsOn(isChair);
      // 684 up to 719 - 84 of bars - 8: 57 up, and nothing across.
      await waitFor(() => expect(chair.at()[3]).toBeCloseTo(719 - 84 - 8, 0));
      expect(chair.at()[0]).toBeCloseTo(HALF_UNDER[0], 0);
      expect(percent()).toBe(zoom);
    } finally {
      chair.restore();
    }
  });

  it('brings back a chair wholly out of the view by the least distance', async () => {
    await pickAdaFromTheirChair();
    const chair = measure(isChair, GONE);

    try {
      cancelByKey();
      await landsOn(isChair);
      await waitFor(() => expect(chair.at()[2]).toBeCloseTo(718 - 16 - 8, 0));
      expect(chair.at()[1]).toBeCloseTo(84 + 8, 0);
    } finally {
      chair.restore();
    }
  });

  it('below 50%, slides the table focus lands on into view', async () => {
    await pickAdaFromTheirChair();
    press('Zoom out', 10);
    const t1 = measure(isTable, [2000, 300, 2100, 400]);

    try {
      cancelByKey();
      await landsOn((one) => one.matches('.st-room [data-table="t1"]'));
      await waitFor(() => expect(t1.at()[2]).toBeCloseTo(718 - 16 - 8, 0));
    } finally {
      t1.restore();
    }
  });

  it('leaves the view where it is when the chair is already clear', async () => {
    await pickAdaFromTheirChair();
    const chair = measure(isChair, IN_VIEW);

    try {
      const before = floorAt();

      cancelByKey();
      await landsOn(isChair);
      await still(before);
    } finally {
      chair.restore();
    }
  });

  it('after a pointer Cancel, pans only on the first key press that shows the ring', async () => {
    await pickAdaFromTheirChair();
    const chair = measure(isChair, GONE);
    const ring = hideRing();

    try {
      const before = floorAt();
      const button = cancelButton();

      fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
      button.focus();
      fireEvent.click(button);
      await landsOn(isChair);
      await still(before);

      ring.mockRestore();
      fireEvent.keyDown(document.activeElement!, { key: 'Shift' });
      await waitFor(() => expect(chair.at()[2]).toBeCloseTo(718 - 16 - 8, 0));

      const after = floorAt();

      fireEvent.keyDown(document.activeElement!, { key: 'Shift' });
      await still(after);
    } finally {
      ring.mockRestore();
      chair.restore();
    }
  });

  it('a click on a table, then a key press, still moves nothing (sc-4007)', async () => {
    signedIn();
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(room) });
    const item = await screen.findByRole('button', { name: /^Table 1, (?!Seat)/u });
    const t1 = measure(isTable, [2000, 300, 2100, 400]);
    const ring = hideRing();

    try {
      const before = floorAt();

      fireEvent.pointerDown(item, { button: 0, pointerId: 1 });
      act(() => item.focus());
      ring.mockRestore();
      fireEvent.keyDown(item, { key: 'Shift' });
      await still(before);
    } finally {
      ring.mockRestore();
      t1.restore();
    }
  });

  it('Esc dropping a pick keeps the view where it is (sc-4013)', async () => {
    await pickAdaFromTheirChair();
    const chair = measure(isChair, HALF_UNDER);

    try {
      const seat = document.querySelector<SVGElement>('[data-chair="t1:3"]:not([tabindex="-1"])')!;

      act(() => seat.focus());
      const before = floorAt();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByText(/^Now pick a table for /u)).toBeNull();
      await still(before);
    } finally {
      chair.restore();
    }
  });

  it('the swap choice’s Cancel goes back to the chair and slides it clear', async () => {
    signedIn();
    const funmi = guest({ id: 'g_funmi', fullName: 'Funmi Adeyemi', position: 2 });
    const kemi = guest({
      id: 'g_kemi',
      fullName: 'Kemi Ade',
      position: 3,
      seat: { kind: 'table', id: 't1', seat: 2 },
    });

    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([funmi, kemi], table())),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Funmi Adeyemi/u }));
    const kemiChair = screen.getByRole('button', { name: 'Table 1, Seat 2, Kemi Ade, Coming' });

    kemiChair.focus();
    fireEvent.keyDown(kemiChair, { key: 'Enter' });
    const asked = await screen.findByRole('dialog', { name: 'Table 1' });
    const chair = measure((one) => one === kemiChair, HALF_UNDER);

    try {
      const cancel = within(asked).getByRole('button', { name: 'Cancel' });

      cancel.focus();
      fireEvent.keyDown(cancel, { key: 'Enter' });
      fireEvent.click(cancel);
      await waitFor(() => expect(document.activeElement).toBe(kemiChair));
      await waitFor(() => expect(chair.at()[3]).toBeCloseTo(719 - 84 - 8, 0));
    } finally {
      chair.restore();
    }
  });

  it('Esc on the swap choice goes back to the chair and slides it clear, as its Cancel does', async () => {
    signedIn();
    const funmi = guest({ id: 'g_funmi', fullName: 'Funmi Adeyemi', position: 2 });
    const kemi = guest({
      id: 'g_kemi',
      fullName: 'Kemi Ade',
      position: 3,
      seat: { kind: 'table', id: 't1', seat: 2 },
    });

    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([funmi, kemi], table())),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Funmi Adeyemi/u }));
    const kemiChair = screen.getByRole('button', { name: 'Table 1, Seat 2, Kemi Ade, Coming' });

    kemiChair.focus();
    fireEvent.keyDown(kemiChair, { key: 'Enter' });
    const asked = await screen.findByRole('dialog', { name: 'Table 1' });
    const chair = measure((one) => one === kemiChair, HALF_UNDER);

    try {
      const cancel = within(asked).getByRole('button', { name: 'Cancel' });

      cancel.focus();
      fireEvent.keyDown(cancel, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Table 1' })).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(kemiChair));
      await waitFor(() => expect(chair.at()[3]).toBeCloseTo(719 - 84 - 8, 0));
    } finally {
      chair.restore();
    }
  });

  it('the short-party choice’s Cancel goes back to the table and slides it clear', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withGuests(ADA_PARTY, table({ seats: 2 }))),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        problem('seating_table_short', 409, { free: 2, party: 3 }),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    fireEvent.click(screen.getByRole('button', { name: /Ada Obi \+ 2/u }));
    const t1 = screen.getByRole('button', { name: /^Table 1, (?!Seat)/u });

    t1.focus();
    fireEvent.keyDown(t1, { key: 'Enter' });
    const asked = await screen.findByRole('dialog', { name: 'Table 1' });

    expect(asked.textContent).toContain('Table 1 has 2 free seats. Ada Obi’s party is 3.');
    const item = measure((one) => one === t1, [560, 600, 660, 700]);

    try {
      const cancel = within(asked).getByRole('button', { name: 'Cancel' });

      cancel.focus();
      fireEvent.keyDown(cancel, { key: 'Enter' });
      fireEvent.click(cancel);
      await waitFor(() => expect(document.activeElement).toBe(t1));
      await waitFor(() => expect(item.at()[3]).toBeCloseTo(719 - 84 - 8, 0));
    } finally {
      item.restore();
    }
  });
});

describe('Holding Space pans with a chair focused, and Space on a chair acts on release (sc-117271)', () => {
  beforeAll(standInPointerEvents);

  beforeEach(() => {
    localStorage.clear();
  });

  const at = { button: 0, pointerId: 1 };
  const SOFIA = guest({
    id: 'g_sofia',
    fullName: 'Sofia Rossi',
    position: 2,
    seat: { kind: 'table', id: 't1', seat: 1 },
  });
  const BEA = guest({
    id: 'g_bea',
    fullName: 'Bea Lane',
    position: 3,
    seat: { kind: 'row', id: 'r1', seat: 1 },
  });
  const ON = {
    table: {
      item: /^Table 1, (?!Seat)/u,
      heading: 'Table 1',
      empty: 'Table 1, Seat 3, Empty',
      other: 'Table 1, Seat 4, Empty',
      seated: /^Table 1, Seat 1, Sofia Rossi/u,
      who: 'Sofia Rossi',
    },
    row: {
      item: /^Row A, (?!seat)/u,
      heading: 'Row A',
      empty: /^Row A, seat 3,/u,
      other: /^Row A, seat 4,/u,
      seated: /^Row A, seat 1, Bea Lane/u,
      who: 'Bea Lane',
    },
  } as const;
  type Kind = keyof typeof ON;

  function heard(): string {
    return document.querySelector('p.visually-hidden[aria-live]')?.textContent ?? '';
  }

  function chosen(): string | null {
    return document.querySelector('.st-panel h2')?.textContent ?? null;
  }

  function pickLine(): string | null {
    return screen.queryByText(/^Now pick a table for /u)?.textContent ?? null;
  }

  function button(name: string | RegExp): HTMLElement {
    return screen.getByRole('button', { name });
  }

  let sent: Awaited<ReturnType<typeof onSeating>> = [];
  const moves = () => sent.filter((one) => /\/guests\/(seat|swap|unseat|move)/u.test(one.line));

  async function onRoom(): Promise<void> {
    signedIn();
    sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating({ ...withGuests([guest(), SOFIA, BEA], table()), rows: [row()] }),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(withGuests([guest({ seat: { kind: 'table', id: 't1', seat: 3 } }), SOFIA, BEA]), [
          { guestId: 'g_ada', from: null, to: { kind: 'table', id: 't1', seat: 3 } },
        ]),
    });
    await screen.findByRole('button', { name: ON.table.item });
    press('Zoom in', 3);
  }

  async function choose(kind: Kind): Promise<void> {
    fireEvent.click(button(ON[kind].item));
    await screen.findByRole('heading', { level: 2, name: ON[kind].heading });
  }

  async function addToChoice(): Promise<void> {
    fireEvent.click(button('Add to choice'));
    await waitFor(() => expect(button('Add to choice').getAttribute('aria-pressed')).toBe('true'));
  }

  async function arrange(kind: Kind, adding: boolean): Promise<void> {
    await onRoom();
    await choose(kind);
    if (adding) await addToChoice();
  }

  async function seatTab(kind: Kind, picked: boolean, adding = false): Promise<void> {
    await onRoom();
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    if (picked) fireEvent.click(screen.getByRole('button', { name: /Ada Obi/u }));
    else await choose(kind);
    if (adding) await addToChoice();
  }

  function chairOf(name: string | RegExp): HTMLElement {
    return within(document.querySelector<HTMLElement>('.st-room')!).getByRole('button', { name });
  }

  function focus(name: string | RegExp): HTMLElement {
    const chair = chairOf(name);

    act(() => chair.focus());
    expect(document.activeElement).toBe(chair);
    return chair;
  }

  function spaceDrag(on: Element): void {
    const floor = document.querySelector('.st-floor')!;
    const room = document.querySelector('.st-room')!;
    const was = centreOf('t1');

    fireEvent.keyDown(on, { key: ' ' });
    expect(fireEvent.mouseDown(floor, { button: 0 })).toBe(false);
    fireEvent.pointerDown(floor, { ...at, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(room, { ...at, clientX: 160, clientY: 100 });
    expect(centreOf('t1')).toBeCloseTo(was + 60, 0);
    fireEvent.pointerUp(document.body, { ...at, clientX: 160, clientY: 100 });
    fireEvent.click(floor);
    fireEvent.keyUp(on, { key: ' ' });
  }

  function snapshot() {
    return { chosen: chosen(), pick: pickLine(), heard: heard(), moves: moves().length };
  }

  async function unchanged(before: ReturnType<typeof snapshot>, chair: Element): Promise<void> {
    await new Promise((done) => window.setTimeout(done, 20));
    expect(snapshot()).toEqual(before);
    expect(document.activeElement).toBe(chair);
  }

  describe.each(['table', 'row'] as const)('on a %s’s chair', (kind) => {
    it.each([false, true])(
      'on Arrange with no guest picked, Add to choice %s, pans and keeps the choice and the focus',
      async (adding) => {
        await arrange(kind, adding);
        const chair = focus(ON[kind].empty);
        const before = snapshot();

        spaceDrag(chair);
        await unchanged(before, chair);
        expect(chair.getAttribute('aria-pressed')).toBe('false');
      },
    );

    it.each([false, true])(
      'on Seat with no guest picked, Add to choice %s, pans and picks nobody from a seated guest’s chair',
      async (adding) => {
        await seatTab(kind, false, adding);
        const chair = focus(ON[kind].seated);
        const before = snapshot();

        spaceDrag(chair);
        await unchanged(before, chair);
        expect(pickLine()).toBeNull();
      },
    );

    it.each([
      ['an empty chair', 'empty'],
      ['a seated guest’s chair', 'seated'],
    ] as const)(
      'on Seat with a guest picked, pans from %s and seats, swaps and drops nobody',
      async (_what, which) => {
        await seatTab(kind, true);
        const chair = focus(ON[kind][which]);
        const before = snapshot();

        expect(before.pick).toBe('Now pick a table for Ada Obi.');
        spaceDrag(chair);
        await unchanged(before, chair);
        expect(screen.queryByRole('dialog')).toBeNull();
      },
    );

    it('on Arrange, Space pressed and released chooses the chair, on the release', async () => {
      await arrange(kind, false);
      const chair = focus(ON[kind].empty);

      fireEvent.keyDown(chair, { key: ' ' });
      expect(chair.getAttribute('aria-pressed')).toBe('false');
      fireEvent.keyUp(chair, { key: ' ' });
      await waitFor(() =>
        expect(chairOf(ON[kind].empty).getAttribute('aria-pressed')).toBe('true'),
      );
    });

    it('on Seat with no guest picked, Space released on a seated guest’s chair picks them', async () => {
      await seatTab(kind, false);
      const chair = focus(ON[kind].seated);

      fireEvent.keyDown(chair, { key: ' ' });
      expect(pickLine()).toBeNull();
      fireEvent.keyUp(chair, { key: ' ' });
      await waitFor(() => expect(pickLine()).toBe(`Now pick a table for ${ON[kind].who}.`));
    });

    it('on Seat with a guest picked, Space held with key repeat seats them once, on release', async () => {
      await seatTab(kind, true);
      const chair = focus(ON[kind].empty);

      fireEvent.keyDown(chair, { key: ' ' });
      for (let times = 0; times < 5; times += 1)
        fireEvent.keyDown(chair, { key: ' ', repeat: true });
      expect(moves()).toHaveLength(0);
      fireEvent.keyUp(chair, { key: ' ' });
      await waitFor(() => expect(moves()).toHaveLength(1));
      expect(moves()[0]!.body).toMatchObject({
        guestId: 'g_ada',
        placeId: kind === 'table' ? 't1' : 'r1',
        seat: 3,
      });
      await new Promise((done) => window.setTimeout(done, 20));
      expect(moves()).toHaveLength(1);
    });

    it('does nothing when Space comes up after Tab has moved the focus off the chair', async () => {
      await seatTab(kind, true);
      const chair = focus(ON[kind].empty);

      fireEvent.keyDown(chair, { key: ' ' });
      const next = focus(ON[kind].other);

      fireEvent.keyUp(next, { key: ' ' });
      await new Promise((done) => window.setTimeout(done, 20));
      expect(moves()).toHaveLength(0);
      expect(pickLine()).toBe('Now pick a table for Ada Obi.');
    });

    it('still seats on the press of Enter', async () => {
      await seatTab(kind, true);
      const chair = focus(ON[kind].empty);

      fireEvent.keyDown(chair, { key: 'Enter' });
      await waitFor(() => expect(moves()).toHaveLength(1));
    });
  });

  it('after a pointer Cancel on a pick, Space+drag pans from the chair and is not pulled back', async () => {
    await onRoom();
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    await choose('table');
    fireEvent.click(
      within(screen.getByRole('complementary', { name: 'Panel' })).getByRole('button', {
        name: /Seat 1.*Sofia Rossi/u,
      }),
    );
    const cancel = within(
      screen.getByText(/^Now pick a table for /u).closest('.st-bar') as HTMLElement,
    ).getByRole('button', { name: 'Cancel' });

    fireEvent.pointerDown(cancel, at);
    cancel.focus();
    fireEvent.click(cancel);
    await waitFor(() => expect(document.activeElement?.getAttribute('data-chair')).toBe('t1:1'));
    const chair = document.activeElement!;

    fireEvent.keyDown(chair, { key: ' ' });
    await new Promise((done) => window.setTimeout(done, 20));
    const floor = document.querySelector('.st-floor')!;
    const room = document.querySelector('.st-room')!;
    const was = centreOf('t1');

    fireEvent.pointerDown(floor, { ...at, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(room, { ...at, clientX: 160, clientY: 100 });
    fireEvent.pointerUp(document.body, { ...at, clientX: 160, clientY: 100 });
    fireEvent.keyUp(chair, { key: ' ' });
    await new Promise((done) => window.setTimeout(done, 50));
    expect(centreOf('t1')).toBeCloseTo(was + 60, 0);
    expect(document.activeElement).toBe(chair);
    expect(pickLine()).toBeNull();
  });
});

describe('Undo and Redo on the Floor plan (sc-5029)', () => {
  it('lets pointer events reach the plan beneath the keys strip', () => {
    const sheet = stylesheet(import.meta.dirname, 'seating.css');

    expect(cssRule('.st-keys', sheet)).toContain('pointer-events: none;');
  });

  const historyButton = (name: 'Undo' | 'Redo') =>
    screen
      .getAllByRole('button', { name })
      .find((button) => button.closest('.st-history') != null)!;
  const disabled = (name: 'Undo' | 'Redo') => historyButton(name).getAttribute('aria-disabled');
  const tablesOf = (live: ReturnType<typeof room>) => live.tables();
  const withSeats =
    (seats: number) =>
    <T extends object>(one: T): T => ({ ...one, seats });

  function room(start: ReturnType<typeof table>[]) {
    let now = start;

    return {
      tables: () => now,
      bump: (id: string) => {
        now = now.map((one) => (one.id === id ? { ...one, version: one.version + 1 } : one));
      },
      get: () => seating(withTables(...now)),
      patch: (body: unknown) => {
        const items = (body as { items: ({ id: string } & Record<string, unknown>)[] }).items;

        now = now.map((one) => {
          const to = items.find((item) => item.id === one.id);

          if (to == null) return one;
          const { kind: _kind, version: _version, ...spot } = to;

          return { ...one, ...spot, version: one.version + 1 };
        });
        return seating(withTables(...now));
      },
    };
  }

  it('steps back and forward through a move by the buttons and the keys, each disabled with nothing to step to', async () => {
    signedIn();
    const live = room([table()]);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(disabled('Undo')).toBe('true');
    expect(disabled('Redo')).toBe('true');
    fireEvent.click(historyButton('Undo'));
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(furniture(sent)).toEqual([]);

    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
    const moved = (furniture(sent)[0] as { xCm: number }[])[0]!.xCm;

    historyButton('Undo').focus();
    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(furniture(sent)[1]).toEqual([
      { kind: 'table', id: 't1', xCm: 1200, yCm: 900, version: 2 },
    ]);
    await screen.findByText('Undone. Everything is back as it was.');
    expect(disabled('Undo')).toBe('true');
    expect(disabled('Redo')).toBe('false');
    expect(document.activeElement).toBe(historyButton('Undo'));

    fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true });
    await waitFor(() => expect(furniture(sent)).toHaveLength(3));
    expect(furniture(sent)[2]).toEqual([
      { kind: 'table', id: 't1', xCm: moved, yCm: 900, version: 3 },
    ]);
    await screen.findByText('Redone.');
    expect(disabled('Redo')).toBe('true');

    fireEvent.keyDown(document.body, { key: 'z', metaKey: true });
    await waitFor(() => expect(furniture(sent)).toHaveLength(4));
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowDown' });
    await waitFor(() => expect(furniture(sent)).toHaveLength(5));
    await waitFor(() => expect(disabled('Redo')).toBe('true'));
  });

  it('leaves Ctrl+Z in a text field to the field, and never changes the plan', async () => {
    signedIn();
    const live = room([table()]);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
    const field = screen.getByLabelText('Across');

    field.focus();
    fireEvent.keyDown(field, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(field, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(furniture(sent)).toHaveLength(1);
    expect(disabled('Undo')).toBe('false');
  });

  it('undoes a move after your own seats change to the same table, skipping nothing', async () => {
    signedIn();
    const live = room([table()]);
    let seats = 10;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        seating(withTables(...tablesOf(live).map(withSeats(seats)))),
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        live.patch(body);
        return seating(withTables(...tablesOf(live).map(withSeats(seats))));
      },
      'PATCH /api/events/ev_1/seating-plan/tables/t1': (body) => {
        seats = (body as { seats: number }).seats;
        live.bump('t1');
        return seating(withTables(...tablesOf(live).map(withSeats(seats))), 't1');
      },
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
    leave('Seats', '8');
    await waitFor(() =>
      expect(sent.some((one) => one.line === 'PATCH /api/events/ev_1/seating-plan/tables/t1')).toBe(
        true,
      ),
    );
    await waitFor(() => expect(tablesOf(live)[0]!.version).toBe(3));

    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(furniture(sent)[1]).toEqual([
      { kind: 'table', id: 't1', xCm: 1200, yCm: 900, version: 3 },
    ]);
    await screen.findByText('Undone. Everything is back as it was.');
  });

  it('records two arrow presses sent before the first save answers as two steps', async () => {
    signedIn();
    const live = room([table()]);
    const answers: (() => void)[] = [];
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) =>
        new Promise<Response>((done) => answers.push(() => done(live.patch(body)))),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    const t1 = () => document.querySelector('[data-table="t1"]')!;

    fireEvent.keyDown(t1(), { key: 'ArrowRight' });
    fireEvent.keyDown(t1(), { key: 'ArrowRight' });
    await waitFor(() => expect(answers).toHaveLength(1));
    answers.shift()!();
    await waitFor(() => expect(answers).toHaveLength(1));
    answers.shift()!();
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
    expect(furniture(sent).map((items) => (items[0] as { xCm: number }).xCm)).toEqual([1210, 1220]);

    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(answers).toHaveLength(1));
    answers.shift()!();
    await screen.findByText('Undone. Everything is back as it was.');
    expect((furniture(sent)[2]![0] as { xCm: number }).xCm).toBe(1210);
    expect(disabled('Undo')).toBe('false');

    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(answers).toHaveLength(1));
    answers.shift()!();
    await waitFor(() => expect(furniture(sent)).toHaveLength(4));
    expect((furniture(sent)[3]![0] as { xCm: number }).xCm).toBe(1200);
    await waitFor(() => expect(disabled('Undo')).toBe('true'));
  });

  it('leaves the step where it was when its Undo comes back 412', async () => {
    signedIn();
    const live = room([table()]);
    let refuse = false;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) =>
        refuse
          ? problem('precondition_failed', 412, { stale: ['t1'], changedBy: 'Bola' })
          : live.patch(body),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
    refuse = true;
    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(
      await screen.findByText('Bola just moved Table 1. Your change was not saved.'),
    ).toBeDefined();
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
    expect(disabled('Redo')).toBe('true');

    refuse = false;
    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(furniture(sent)).toHaveLength(3));
    expect((furniture(sent)[2]![0] as { xCm: number }).xCm).toBe(1200);
  });

  it('refuses an Undo whose Try again meets a 412 in the words of a step, not of a tool', async () => {
    signedIn();
    const live = room([table()]);
    let answer: 'save' | 'fail' | 'refuse' = 'save';
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) =>
        answer === 'fail'
          ? problem('internal', 500)
          : answer === 'refuse'
            ? problem('precondition_failed', 412, { stale: ['t1'], changedBy: 'Bola' })
            : live.patch(body),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
    answer = 'fail';
    fireEvent.click(historyButton('Undo'));
    const tryAgain = await screen.findByRole('button', { name: 'Try again' }, { timeout: 6000 });

    answer = 'refuse';
    fireEvent.click(tryAgain);
    await waitFor(() => expect(furniture(sent)).toHaveLength(5));
    expect(
      await screen.findByText('Bola just moved Table 1. Your change was not saved.'),
    ).toBeDefined();
  }, 15_000);

  it('sends a size left while the name is still saving at the version the name saved', async () => {
    signedIn();
    const live = room([table()]);
    let named: () => void = () => {};
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
      'PATCH /api/events/ev_1/seating-plan/tables/t1': () =>
        new Promise<Response>((done) => {
          named = () => {
            live.bump('t1');
            done(seating(withTables(...live.tables()), 't1'));
          };
        }),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    leave('Name', 'Top table');
    leave('Diameter', '200');
    await waitFor(() => expect(sent.some((one) => one.line.endsWith('/tables/t1'))).toBe(true));
    expect(furniture(sent)).toHaveLength(0);
    named();
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect(furniture(sent)[0]).toEqual([
      expect.objectContaining({ id: 't1', widthCm: 200, lengthCm: 200, version: 2 }),
    ]);
  });

  it('makes a size from the panel one step by the furniture path, which Undo takes back', async () => {
    signedIn();
    const live = room([table()]);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(disabled('Undo')).toBe('true');
    leave('Diameter', '200');
    await waitFor(() => expect(furniture(sent)).toHaveLength(1));
    expect(furniture(sent)[0]).toEqual([
      expect.objectContaining({ id: 't1', widthCm: 200, lengthCm: 200, version: 1 }),
    ]);
    await waitFor(() => expect(disabled('Undo')).toBe('false'));

    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(furniture(sent)[1]).toEqual([
      expect.objectContaining({ id: 't1', widthCm: 180, lengthCm: 180, version: 2 }),
    ]);
  });

  describe('after an Undo', () => {
    const STAGE = {
      id: 'f_stage',
      kind: 'stage',
      name: null,
      shape: 'rectangle',
      widthCm: 600,
      lengthCm: 300,
      rotation: 0,
      xCm: 1200,
      yCm: 900,
      version: 1,
      changedBy: null,
    };

    async function undoneMove(): Promise<void> {
      await chooseTable('Table 1, round, 0 of 10 seats taken');
      fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
      await waitFor(() => expect(disabled('Undo')).toBe('false'));
      fireEvent.click(historyButton('Undo'));
      await screen.findByText('Undone. Everything is back as it was.');
      expect(disabled('Redo')).toBe('false');
    }

    it('empties Redo when the host renames a table', async () => {
      signedIn();
      const live = room([table()]);

      await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
        'PATCH /api/events/ev_1/seating-plan/tables/t1': () =>
          seating(withTables(...live.tables().map((one) => ({ ...one, name: 'Top table' })))),
      });
      await undoneMove();

      leave('Name', 'Top table');
      await waitFor(() => expect(disabled('Redo')).toBe('true'));
    });

    it('empties Redo when the host adds a room feature', async () => {
      signedIn();
      const live = room([table()]);

      await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
        'POST /api/events/ev_1/seating-plan/features': () =>
          json(
            {
              seating: {
                measurementSystem: 'metric',
                plan: { ...withTables(...live.tables()), features: [STAGE] },
              },
              featureId: 'f_stage',
              atCentre: true,
            },
            201,
          ),
      });
      await undoneMove();
      fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'Escape' });

      fireEvent.click(screen.getByRole('button', { name: 'Add to the room' }));
      fireEvent.click(screen.getByRole('menuitem', { name: /^Stage/u }));
      await screen.findByText('Stage added at the centre of the room.');
      expect(disabled('Redo')).toBe('true');
    });

    it('empties Redo when the host seats a guest', async () => {
      signedIn();
      const live = room([table()]);
      const seated = ADA_PARTY.map((one, index) =>
        index < 3 ? { ...one, seat: { kind: 'table', id: 't1', seat: index + 1 } } : one,
      );

      await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withGuests(ADA_PARTY, ...live.tables())),
        'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
          live.patch(body);
          return seating(withGuests(ADA_PARTY, ...live.tables()));
        },
        'POST /api/events/ev_1/seating-plan/guests/seat': () =>
          moved(
            withGuests(seated, ...live.tables()),
            [0, 1, 2].map((index) => ({
              guestId: ADA_PARTY[index]!.id,
              from: null,
              to: { kind: 'table', id: 't1', seat: index + 1 },
            })),
          ),
      });
      await undoneMove();

      fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
      fireEvent.click(await screen.findByRole('button', { name: /Ada Obi \+ 2/ }));
      fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));
      await screen.findAllByText('Ada Obi and 2 guests are at Table 1.');
      expect(disabled('Redo')).toBe('true');
    });

    it('keeps Redo through a colleague’s change', async () => {
      const before = config();

      __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
      StubSource.made = [];
      vi.stubGlobal('EventSource', StubSource);
      try {
        signedIn();
        const live = room([table()]);

        await onSeating({
          'GET /api/events/ev_1/seating-plan': live.get,
          'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
          'POST /api/events/ev_1/seating-plan/subscriptions': () =>
            json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
        });
        await undoneMove();

        StubSource.made
          .find((one) => decodeURIComponent(one.url).includes('/seating'))!
          .publish({
            measurementSystem: 'metric',
            plan: withTables(...live.tables(), table({ id: 't2', name: 'Table 2', xCm: 400 })),
          });
        await screen.findByRole('button', { name: 'Table 2, round, 0 of 10 seats taken' });
        expect(disabled('Redo')).toBe('false');
      } finally {
        __setConfig(before);
        vi.unstubAllGlobals();
      }
    });
  });

  it('has no Undo or Redo without seating.manage', async () => {
    signedIn();
    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await waitFor(() => expect(document.querySelector('[data-table="t1"]')).not.toBeNull());
    expect(document.querySelector('.st-history')).toBeNull();
  });
});

describe('Changes not saved, kept on this device (sc-5029)', () => {
  const historyButton = (name: 'Undo' | 'Redo') =>
    screen
      .getAllByRole('button', { name })
      .find((button) => button.closest('.st-history') != null)!;
  const moved = (id: string, xCm: number) => ({
    kind: 'table' as const,
    id,
    xCm,
    yCm: 900,
    version: 1,
  });
  const two = () => [table(), table({ id: 't2', name: 'Table 2', xCm: 600 })];

  function room(start: ReturnType<typeof table>[]) {
    let now = start;

    return {
      get: () => seating(withTables(...now)),
      patch: (body: unknown) => {
        const items = (body as { items: { id: string; xCm: number; yCm: number }[] }).items;

        now = now.map((one) => {
          const to = items.find((item) => item.id === one.id);

          return to == null ? one : { ...one, xCm: to.xCm, yCm: to.yCm, version: one.version + 1 };
        });
        return seating(withTables(...now));
      },
    };
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('restores every move shown before an earlier furniture save finishes', async () => {
    signedIn();
    const live = room([...two(), table({ id: 't3', name: 'Table 3', xCm: 1800 })]);
    const first = await onSeatingMounted({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': () => new Promise<Response>(() => {}),
    });

    await chooseTable(TABLE_1);
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(furniture(first.sent)).toHaveLength(1));

    await chooseTable('Table 2, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t2"]')!, { key: 'ArrowRight' });
    await chooseTable('Table 3, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t3"]')!, { key: 'ArrowRight' });
    expect(furniture(first.sent)).toHaveLength(1);
    first.unmount();
    vi.restoreAllMocks();

    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    expect(await screen.findByText('3 changes were not saved.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('3 changes restored.')).toBeDefined();
    expect(furniture(sent)).toEqual([[moved('t1', 1210)], [moved('t2', 610)], [moved('t3', 1810)]]);
  });

  it('keeps the version an earlier save returns for a move still waiting in the queue', async () => {
    signedIn();
    const live = room(two());
    const answers: (() => void)[] = [];
    const first = await onSeatingMounted({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) =>
        new Promise<Response>((done) => answers.push(() => done(live.patch(body)))),
    });

    await chooseTable(TABLE_1);
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(answers).toHaveLength(1));
    await chooseTable('Table 2, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t2"]')!, { key: 'ArrowRight' });
    await chooseTable(TABLE_1);
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    answers.shift()!();
    await waitFor(() => expect(furniture(first.sent)).toHaveLength(2));
    first.unmount();
    vi.restoreAllMocks();

    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    expect(await screen.findByText('2 changes were not saved.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('2 changes restored.')).toBeDefined();
    expect(furniture(sent)).toEqual([[moved('t2', 610)], [{ ...moved('t1', 1220), version: 2 }]]);
  });

  it('keeps a step that ran out of tries across a reload, and a step that saved is not kept', async () => {
    signedIn();
    let fails = 3;
    const live = room([table()]);
    const first = await onSeatingMounted({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        if (fails > 0) {
          fails -= 1;
          return problem('internal', 500);
        }
        return live.patch(body);
      },
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await screen.findByText('This change was not saved.', {}, { timeout: 6000 });
    expect(keptSteps('ev_1', 'u_folake')).toHaveLength(1);
    expect(keptSteps('ev_1', 'u_folake')[0]!.items).toEqual([moved('t1', 1210)]);
    first.unmount();
    vi.restoreAllMocks();

    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });
    expect(await screen.findByText('1 change was not saved.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Restore' })).toBeDefined();
  }, 15_000);

  it('keeps a size from the panel that ran out of tries across a reload, and Restore saves it', async () => {
    signedIn();
    let fails = 3;
    const live = room([table()]);
    const first = await onSeatingMounted({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
        if (fails > 0) {
          fails -= 1;
          return problem('internal', 500);
        }
        return live.patch(body);
      },
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    leave('Diameter', '200');
    await screen.findByText('This change was not saved.', {}, { timeout: 6000 });
    const sized = { ...moved('t1', 1200), widthCm: 200, lengthCm: 200 };

    expect(keptSteps('ev_1', 'u_folake').map((one) => one.items)).toEqual([[sized]]);
    first.unmount();
    vi.restoreAllMocks();

    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('1 change restored.')).toBeDefined();
    expect(furniture(sent)).toEqual([[sized]]);
    expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
  }, 15_000);

  it('holds the plan until Restore or Discard: nothing can be chosen, moved, added or undone', async () => {
    signedIn();
    keepStep('ev_1', 'u_folake', { token: 'a', items: [moved('t1', 1300)] });
    const live = room([table()]);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    await screen.findByText('1 change was not saved.');
    fireEvent.click(screen.getByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' }));
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(screen.queryByRole('heading', { level: 2, name: 'Table 1' })).toBeNull();
    expect(historyButton('Undo').getAttribute('aria-disabled')).toBe('true');
    expect(historyButton('Redo').getAttribute('aria-disabled')).toBe('true');
    expect(furniture(sent)).toEqual([]);
  });

  it('keeps the room caption at its fitted position under the restore question', async () => {
    signedIn();
    const answers = { 'GET /api/events/ev_1/seating-plan': room([table()]).get };
    const captionY = () => Number(document.querySelector('.st-room-line')?.getAttribute('y'));
    const normal = await onSeatingMounted(answers);

    await screen.findByRole('group', { name: 'Add to the room' });
    const fittedY = captionY();

    expect(fittedY).toBeGreaterThan(0);
    normal.unmount();

    keepStep('ev_1', 'u_folake', { token: 'a', items: [moved('t1', 1300)] });
    await onSeating(answers);

    await screen.findByRole('button', { name: 'Restore' });
    expect(screen.queryByRole('group', { name: 'Add to the room' })).toBeNull();
    expect(captionY()).toBeCloseTo(fittedY);
  });

  it('restores the kept steps in order with their versions, then Undo takes back only what it saved', async () => {
    signedIn();
    keepStep('ev_1', 'u_folake', { token: 'a', items: [moved('t1', 1300)] });
    keepStep('ev_1', 'u_folake', { token: 'b', items: [moved('t2', 700)] });
    const live = room(two());
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('2 changes restored.')).toBeDefined();
    expect(furniture(sent)).toEqual([[moved('t1', 1300)], [moved('t2', 700)]]);
    expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();

    fireEvent.click(lineUndo());
    await waitFor(() => expect(furniture(sent)).toHaveLength(3));
    expect(furniture(sent)[2]).toEqual([
      { kind: 'table', id: 't1', xCm: 1200, yCm: 900, version: 2 },
      { kind: 'table', id: 't2', xCm: 600, yCm: 900, version: 2 },
    ]);
    expect(await screen.findByText('Undone. Everything is back as it was.')).toBeDefined();
  });

  it('drops a kept step a colleague got to first, and one whose item was deleted since', async () => {
    signedIn();
    keepStep('ev_1', 'u_folake', { token: 'a', items: [moved('t1', 1300)] });
    keepStep('ev_1', 'u_folake', { token: 'b', items: [moved('t2', 700)] });
    keepStep('ev_1', 'u_folake', { token: 'c', items: [moved('t9', 100)] });
    const live = room(two());
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': (body) =>
        (body as { items: { id: string }[] }).items[0]!.id === 't2'
          ? problem('stale', 412, { stale: ['t2'], changedBy: 'Bola' })
          : live.patch(body),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(
      await screen.findByText('1 change restored. 2 were not saved: those items changed since.'),
    ).toBeDefined();
    expect(furniture(sent)).toEqual([[moved('t1', 1300)], [moved('t2', 700)]]);
    expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
  });

  it('drops a kept step that would now sit outside the room', async () => {
    signedIn();
    keepStep('ev_1', 'u_folake', { token: 'a', items: [moved('t1', 9900)] });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        problem('validation', 422, { errors: [{ field: 'items', message: 'Outside the room.' }] }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(
      await screen.findByText(
        'Nothing was restored. 1 change was not saved: that item changed since.',
      ),
    ).toBeDefined();
    expect(furniture(sent)).toHaveLength(1);
    expect(lineUndoOrNull()).toBeNull();
  });

  it('sends a second kept step of the same item with the version the first one saved', async () => {
    signedIn();
    keepStep('ev_1', 'u_folake', { token: 'a', items: [moved('t1', 1210)] });
    keepStep('ev_1', 'u_folake', { token: 'b', items: [moved('t1', 1220)] });
    const live = room([table()]);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('2 changes restored.')).toBeDefined();
    expect(furniture(sent)).toEqual([[moved('t1', 1210)], [{ ...moved('t1', 1220), version: 2 }]]);
  });

  it('offers recovery and saves a kept move when neither confirmation answers', async () => {
    signedIn();
    keepStep('ev_1', 'u_folake', {
      token: crypto.randomUUID(),
      sitting: crypto.randomUUID(),
      items: [moved('t1', 1210)],
    });
    const live = room([table()]);
    const confirm = vi.fn(() => new Promise<Response>(() => {}));
    vi.useFakeTimers({ shouldAdvanceTime: true });

    try {
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'POST /api/events/ev_1/seating-plan/furniture/confirm': confirm,
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
      });

      await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(3_000));
      expect(screen.getByText('1 change was not saved.')).toBeDefined();
      expect(screen.getByRole('button', { name: 'Discard' })).toBeDefined();
      expect(furniture(sent)).toHaveLength(0);

      fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
      await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
      expect(furniture(sent)).toHaveLength(0);
      await act(() => vi.advanceTimersByTimeAsync(3_000));
      expect(await screen.findByText('1 change restored.')).toBeDefined();
      expect(furniture(sent)).toEqual([[moved('t1', 1210)]]);
      expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears a move whose answer was lost and undoes only the second move saved by Restore', async () => {
    signedIn();
    const live = room([table()]);
    let firstToken: string | null = null;
    const first = await onSeatingMounted({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': (body, headers) => {
        firstToken = headers.get('Idempotency-Key');
        live.patch(body);
        return new Promise<Response>(() => {});
      },
    });

    await chooseTable(TABLE_1);
    const arrow = () =>
      fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    arrow();
    await waitFor(() => expect(furniture(first.sent)).toHaveLength(1));
    expect(firstToken).toEqual(keptSteps('ev_1', 'u_folake')[0]?.token);
    arrow();
    first.unmount();
    vi.restoreAllMocks();

    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'POST /api/events/ev_1/seating-plan/furniture/confirm': async (body) => {
        const { tokens } = body as { tokens: string[] };
        const saves = tokens.includes(firstToken!)
          ? [{ token: firstToken, versions: [{ id: 't1', version: 2 }] }]
          : [];
        return json({ ...(await live.get().json()), saves });
      },
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    await screen.findByText('1 change was not saved.');
    expect(keptSteps('ev_1', 'u_folake')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await screen.findByText('1 change restored.');
    expect(furniture(sent)).toEqual([[{ ...moved('t1', 1220), version: 2 }]]);

    fireEvent.click(lineUndo());
    await screen.findByText('Undone. Everything is back as it was.');
    expect(furniture(sent)[1]).toEqual([{ ...moved('t1', 1210), version: 3 }]);
  });

  it.each(['opening', 'prompt', 'write'] as const)(
    'closes recovery without a result or Undo when both saves are confirmed at %s',
    async (when) => {
      signedIn();
      const sitting = crypto.randomUUID();
      const first = { token: crypto.randomUUID(), sitting, items: [moved('t1', 1210)] };
      const second = { token: crypto.randomUUID(), sitting, items: [moved('t1', 1220)] };
      keepStep('ev_1', 'u_folake', first);
      keepStep('ev_1', 'u_folake', second);
      let checks = 0;
      const pending = () => seating(withTables(table()));
      const saved = () => seating(withTables(table({ xCm: 1220, version: 3 })));
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': when === 'opening' ? saved : pending,
        'POST /api/events/ev_1/seating-plan/furniture/confirm': async () => {
          const landed = when === 'opening' || (when === 'prompt' && checks > 0);
          checks += 1;
          return json({
            ...(await (landed ? saved() : pending()).json()),
            saves: landed
              ? [first, second].map(({ token }, index) => ({
                  token,
                  versions: [{ id: 't1', version: index + 2 }],
                }))
              : [],
          });
        },
        'PATCH /api/events/ev_1/seating-plan/furniture': async (body, headers) => {
          const firstWrite = headers.get('Idempotency-Key') === first.token;
          expect(body).toEqual({
            items: [{ ...moved('t1', firstWrite ? 1210 : 1220), version: firstWrite ? 1 : 2 }],
          });
          return json({
            ...(await saved().json()),
            arrangement: { replayed: true, versions: [{ id: 't1', version: firstWrite ? 2 : 3 }] },
          });
        },
      });

      if (when !== 'opening')
        fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
      await waitFor(() => expect(keptSteps('ev_1', 'u_folake')).toEqual([]));
      expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
      expect(screen.queryByText(/restored|changed since/u)).toBeNull();
      expect(lineUndoOrNull()).toBeNull();
      expect(historyButton('Undo').getAttribute('aria-disabled')).toBe('true');
      expect(furniture(sent)).toHaveLength(when === 'write' ? 2 : 0);
    },
  );

  it.each(['same sitting', 'another tab'] as const)(
    'keeps a newer server edit when the remaining move comes from the %s',
    async (source) => {
      signedIn();
      const sitting = crypto.randomUUID();
      const token = crypto.randomUUID();
      keepStep('ev_1', 'u_folake', { token, sitting, items: [moved('t1', 1210)] });
      keepStep('ev_1', 'u_folake', {
        token: crypto.randomUUID(),
        sitting: source === 'another tab' ? crypto.randomUUID() : sitting,
        items: [moved('t1', 1220)],
      });
      const live = () => seating(withTables(table({ xCm: 1350, version: 3 })));
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live,
        'POST /api/events/ev_1/seating-plan/furniture/confirm': async () =>
          json({
            ...(await live().json()),
            saves: [{ token, versions: [{ id: 't1', version: 2 }] }],
          }),
        'PATCH /api/events/ev_1/seating-plan/furniture': () =>
          problem('stale', 412, { stale: ['t1'] }),
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
      await screen.findByText(
        'Nothing was restored. 1 change was not saved: that item changed since.',
      );
      expect(furniture(sent)).toEqual([
        [{ ...moved('t1', 1220), version: source === 'another tab' ? 1 : 2 }],
      ]);
      expect(lineUndoOrNull()).toBeNull();
    },
  );

  it.each([false, true])(
    'leaves a failed Delete out of history and Restore (seated guest: %s)',
    async (seated) => {
      signedIn();
      const guests = seated ? [guest({ seat: { kind: 'table', id: 't1', seat: 2 } })] : [];
      const items = table({ seated: seated ? [{ seat: 2, guestId: 'g_ada' }] : [] });
      const get = () => seating(withGuests(guests, items));
      const first = await onSeatingMounted({
        'GET /api/events/ev_1/seating-plan': get,
        'DELETE /api/events/ev_1/seating-plan/tables/t1': () => problem('internal', 500),
        'POST /api/events/ev_1/seating-plan/furniture/delete': () => problem('internal', 500),
      });
      const tableName = `Table 1, round, ${guests.length} of 10 seats taken`;

      await chooseTable(tableName);
      fireEvent.click(screen.getByRole('button', { name: 'Delete table' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Delete Table 1',
        }),
      );
      expect(await screen.findByText('This change was not saved.')).toBeDefined();
      expect(screen.getByText('Saved')).toBeDefined();
      expect(screen.getByRole('button', { name: tableName })).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
      expect(historyButton('Undo').getAttribute('aria-disabled')).toBe('true');
      expect(historyButton('Redo').getAttribute('aria-disabled')).toBe('true');
      expect(keptSteps('ev_1', 'u_folake')).toEqual([]);

      first.unmount();
      vi.restoreAllMocks();

      signedIn();
      await onSeating({ 'GET /api/events/ev_1/seating-plan': get });

      expect(await screen.findByRole('button', { name: tableName })).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    },
  );

  it('leaves a failed group Delete out of history and kept changes', async () => {
    signedIn();
    await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(...two())),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () => problem('internal', 500),
    });

    await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    fireEvent.click(
      within(document.querySelector<HTMLElement>('.st-panel')!).getByRole('button', {
        name: 'Delete',
      }),
    );
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Delete 2 tables',
      }),
    );

    expect(await screen.findByText('This change was not saved.')).toBeDefined();
    expect(screen.getByText('Saved')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Table 2, round, 0 of 10 seats taken' }),
    ).toBeDefined();
    expect(historyButton('Undo').getAttribute('aria-disabled')).toBe('true');
    expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
  });

  it('discards the kept steps, sends nothing and lets the plan be changed', async () => {
    signedIn();
    keepStep('ev_1', 'u_folake', { token: 'a', items: [moved('t1', 1300)] });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
    expect(screen.queryByText('1 change was not saved.')).toBeNull();
    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(furniture(sent)).toEqual([]);
  });

  it('never offers another person’s kept steps', async () => {
    signedIn();
    keepStep('ev_1', 'u_bola', { token: 'a', items: [moved('t1', 1300)] });
    await onSeating({ 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    expect(keptSteps('ev_1', 'u_bola')).toHaveLength(1);
  });

  it('drops kept steps without asking once the person no longer has seating.manage', async () => {
    signedIn();
    keepStep('ev_1', 'u_folake', { token: 'a', items: [moved('t1', 1300)] });
    await onSeating(
      { 'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())) },
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );

    await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
  });

  it('takes a step never saved off this device when it is undone', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () => problem('internal', 500),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await screen.findByText('This change was not saved.', {}, { timeout: 6000 });
    expect(keptSteps('ev_1', 'u_folake')).toHaveLength(1);
    const tries = furniture(sent).length;

    fireEvent.click(historyButton('Undo'));
    expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
    expect(furniture(sent)).toHaveLength(tries);
  }, 15_000);
});

describe('The room’s other changes through Undo and Redo (sc-5029)', () => {
  beforeAll(standInPointerEvents);

  const measure = Element.prototype.getBoundingClientRect;
  const historyButton = (name: 'Undo' | 'Redo') =>
    screen
      .getAllByRole('button', { name })
      .find((button) => button.closest('.st-history') != null)!;
  const disabled = (name: 'Undo' | 'Redo') => historyButton(name).getAttribute('aria-disabled');
  const long = { shape: 'rectangular', seats: 6, widthCm: 180, lengthCm: 76 };

  function posted(sent: { line: string; body: unknown }[], path: string) {
    return sent
      .filter((one) => one.line === `POST /api/events/ev_1/seating-plan/furniture/${path}`)
      .map((one) => one.body as { items: Record<string, unknown>[]; emptyOnly?: boolean });
  }

  function room(start: ReturnType<typeof table>[]) {
    let now = start;

    return {
      get: () => seating(withTables(...now)),
      patch: (body: unknown) => {
        const items = (body as { items: ({ id: string } & Record<string, unknown>)[] }).items;

        now = now.map((one) => {
          const to = items.find((item) => item.id === one.id);

          if (to == null) return one;
          const { kind: _kind, version: _version, ...spot } = to;

          return { ...one, ...spot, version: one.version + 1 };
        });
        return seating(withTables(...now));
      },
    };
  }

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return this.matches('[data-table], [data-row], [data-seat]')
        ? new DOMRect(340, 340, 40, 40)
        : measure.call(this);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('undoes and redoes a turn by R from the buttons', async () => {
    signedIn();
    const live = room([table(long)]);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    await chooseTable('Table 1, rectangular, 0 of 6 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'r' });
    await waitFor(() => expect(disabled('Undo')).toBe('false'));

    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(furniture(sent)[1]).toEqual([
      expect.objectContaining({ id: 't1', rotation: 0, version: 2 }),
    ]);
    await screen.findByText('Undone. Everything is back as it was.');

    fireEvent.click(historyButton('Redo'));
    await waitFor(() => expect(furniture(sent)).toHaveLength(3));
    expect(furniture(sent)[2]).toEqual([
      expect.objectContaining({ id: 't1', rotation: 15, version: 3 }),
    ]);
    await waitFor(() => expect(disabled('Redo')).toBe('true'));
  });

  it('undoes and redoes a resize from a handle with the buttons', async () => {
    signedIn();
    const live = room([table()]);
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': live.get,
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    const hits = document.querySelectorAll('.st-handle-hit');
    const floor = document.querySelector('.st-room')!;
    const at = { pointerId: 2, button: 0 };

    fireEvent.pointerDown(hits[2]!, { ...at, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(floor, { ...at, clientX: 400, clientY: 300 });
    fireEvent.pointerUp(floor, { ...at, clientX: 400, clientY: 300 });
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
    const [sized] = furniture(sent)[0] as { widthCm: number }[];

    expect(sized!.widthCm).not.toBe(180);
    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(furniture(sent)).toHaveLength(2));
    expect(furniture(sent)[1]).toEqual([
      expect.objectContaining({ id: 't1', widthCm: 180, lengthCm: 180, version: 2 }),
    ]);

    fireEvent.click(historyButton('Redo'));
    await waitFor(() => expect(furniture(sent)).toHaveLength(3));
    expect(furniture(sent)[2]).toEqual([
      expect.objectContaining({ id: 't1', widthCm: sized!.widthCm, version: 3 }),
    ]);
  });

  it('undoes an added table by deleting it while empty, and Redo puts it back', async () => {
    signedIn();
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(plan()),
      'POST /api/events/ev_1/seating-plan/tables': () => seating(withTables(table()), 't1'),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () => moved(withTables(), []),
      'POST /api/events/ev_1/seating-plan/furniture/restore': () =>
        json(
          {
            seating: { measurementSystem: 'metric', plan: withTables(table({ id: 't5' })) },
            chosen: ['t5'],
          },
          201,
        ),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add table' }));
    fireEvent.click(
      within(screen.getByRole('menu', { name: 'Add table' })).getAllByRole('menuitem')[0]!,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Place at the centre' }));
    await waitFor(() => expect(disabled('Undo')).toBe('false'));

    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(posted(sent, 'delete')).toHaveLength(1));
    expect(posted(sent, 'delete')[0]).toEqual({
      items: [{ kind: 'table', id: 't1', version: 1 }],
      emptyOnly: true,
    });
    await waitFor(() => expect(disabled('Redo')).toBe('false'));

    fireEvent.click(historyButton('Redo'));
    await waitFor(() => expect(posted(sent, 'restore')).toHaveLength(1));
    expect(posted(sent, 'restore')[0]!.items).toEqual([
      expect.objectContaining({ kind: 'table', name: 'Table 1', xCm: 1200, yCm: 900 }),
    ]);
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
  });

  it('undoes a duplicate by Ctrl+D by deleting the copy while empty', async () => {
    signedIn();
    const copy = table({ ...long, id: 't2', name: 'Table 2', yCm: 1320 });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withTables(table(long))),
      'POST /api/events/ev_1/seating-plan/tables/t1/duplicate': () =>
        seating(withTables(table(long), copy), 't2'),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () =>
        moved(withTables(table(long)), []),
    });

    await chooseTable('Table 1, rectangular, 0 of 6 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'd', ctrlKey: true });
    await screen.findByText('Table 2 added, a copy of Table 1 with nobody seated.');
    await waitFor(() => expect(disabled('Undo')).toBe('false'));

    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(posted(sent, 'delete')).toHaveLength(1));
    expect(posted(sent, 'delete')[0]).toEqual({
      items: [{ kind: 'table', id: 't2', version: 1 }],
      emptyOnly: true,
    });
    await waitFor(() => expect(disabled('Undo')).toBe('true'));
    expect(disabled('Redo')).toBe('false');
  });

  it('undoes a deletion that freed a guest from the buttons, seating them back, and Redo deletes it again', async () => {
    signedIn();
    const there = table({ seated: [{ seat: 1, guestId: 'g_ada' }] });
    const ada = guest({ seat: { kind: 'table', id: 't1', seat: 1 } });
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests([ada], there)),
      'DELETE /api/events/ev_1/seating-plan/tables/t1': () => seating(withGuests([guest()])),
      'POST /api/events/ev_1/seating-plan/furniture/restore': () =>
        json(
          {
            seating: {
              measurementSystem: 'metric',
              plan: withGuests([{ ...ada, seat: { kind: 'table', id: 't5', seat: 1 } }], {
                ...there,
                id: 't5',
              }),
            },
            chosen: ['t5'],
          },
          201,
        ),
      'POST /api/events/ev_1/seating-plan/furniture/delete': () =>
        moved(withGuests([guest()]), [
          { guestId: 'g_ada', from: { kind: 'table', id: 't5', seat: 1 }, to: null },
        ]),
    });

    await chooseTable('Table 1, round, 1 of 10 seats taken');
    fireEvent.click(screen.getByRole('button', { name: 'Delete table' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Delete Table 1',
      }),
    );
    await waitFor(() => expect(disabled('Undo')).toBe('false'));

    fireEvent.click(historyButton('Undo'));
    await waitFor(() => expect(posted(sent, 'restore')).toHaveLength(1));
    expect(posted(sent, 'restore')[0]!.items).toEqual([
      expect.objectContaining({
        kind: 'table',
        name: 'Table 1',
        guests: [{ guestId: 'g_ada', seat: 1 }],
      }),
    ]);
    await waitFor(() => expect(disabled('Redo')).toBe('false'));

    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(posted(sent, 'delete')).toHaveLength(1));
    expect(posted(sent, 'delete')[0]!.items).toEqual([
      expect.objectContaining({ kind: 'table', id: 't5' }),
    ]);
    await waitFor(() =>
      expect(document.activeElement).toBe(document.querySelector('.st-bar [data-said="bar"]')),
    );
  });

  it.each(['seating_undo_stale', 'seating_guests_seated'])(
    'takes a deletion out of the history when its Undo is refused with %s, saying nothing was undone',
    async (code) => {
      signedIn();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
        'DELETE /api/events/ev_1/seating-plan/tables/t1': () => seating(plan()),
        'POST /api/events/ev_1/seating-plan/furniture/restore': () => problem(code, 409),
      });

      await chooseTable('Table 1, round, 0 of 10 seats taken');
      fireEvent.click(screen.getByRole('button', { name: 'Delete table' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Delete Table 1',
        }),
      );
      await waitFor(() => expect(disabled('Undo')).toBe('false'));

      fireEvent.click(historyButton('Undo'));
      await screen.findByText('These seats changed since. Nothing was undone.');
      expect(posted(sent, 'restore')).toHaveLength(1);
      expect(disabled('Undo')).toBe('true');
      expect(disabled('Redo')).toBe('true');
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
      expect(posted(sent, 'restore')).toHaveLength(1);
    },
  );

  it('empties the history when the plan is deleted', async () => {
    signedIn();
    const live = room([table()]);
    let deleted = false;
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () =>
        deleted ? json({ seating: { measurementSystem: 'metric', plan: null } }) : live.get(),
      'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
      'DELETE /api/events/ev_1/seating-plan': () => {
        deleted = true;
        return json({ seating: { measurementSystem: 'metric', plan: null } });
      },
      'POST /api/events/ev_1/seating-plan': () =>
        json(
          {
            seating: {
              measurementSystem: 'metric',
              plan: { ...withTables(table()), id: 'plan_2' },
            },
          },
          201,
        ),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(disabled('Undo')).toBe('false'));
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'Escape' });
    fireEvent.click(await screen.findByRole('button', { name: 'Room settings' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete the plan' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Delete the plan',
      }),
    );
    await screen.findByText('No seating plan yet');

    fireEvent.click(screen.getByRole('button', { name: 'Start the plan' }));
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '24' } });
    fireEvent.change(screen.getByLabelText('Length'), { target: { value: '18' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start the plan' }));
    await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });

    expect(disabled('Undo')).toBe('true');
    expect(disabled('Redo')).toBe('true');
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(furniture(sent)).toHaveLength(1);
  });

  it('presses a seating’s Undo by Ctrl+Z before the room’s history', async () => {
    signedIn();
    const seated = ADA_PARTY.map((one, index) =>
      index < 3 ? { ...one, seat: { kind: 'table', id: 't1', seat: index + 1 } } : one,
    );
    const moves = [0, 1, 2].map((index) => ({
      guestId: ADA_PARTY[index]!.id,
      from: null,
      to: { kind: 'table', id: 't1', seat: index + 1 },
    }));
    const sent = await onSeating({
      'GET /api/events/ev_1/seating-plan': () => seating(withGuests(ADA_PARTY, table())),
      'PATCH /api/events/ev_1/seating-plan/furniture': () =>
        seating(withGuests(ADA_PARTY, table({ xCm: 1210, version: 2 }))),
      'POST /api/events/ev_1/seating-plan/guests/seat': () =>
        moved(withGuests(seated, table({ xCm: 1210, version: 2 })), moves),
      'POST /api/events/ev_1/seating-plan/guests/undo': () =>
        moved(withGuests(ADA_PARTY, table({ xCm: 1210, version: 2 })), []),
    });

    await chooseTable('Table 1, round, 0 of 10 seats taken');
    fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
    await waitFor(() => expect(disabled('Undo')).toBe('false'));

    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    fireEvent.click(await screen.findByRole('button', { name: /Ada Obi \+ 2/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Table 1, (?!Seat)/ }));
    await screen.findAllByText('Ada Obi and 2 guests are at Table 1.');

    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    await waitFor(() =>
      expect(sent.find((one) => one.line.endsWith('/guests/undo'))?.body).toEqual({ moves }),
    );
    expect(furniture(sent)).toHaveLength(1);
  });

  describe("the assistant's seats, accepted", () => {
    const seated = ADA_PARTY.map((one, index) =>
      index < 3 ? { ...one, seat: { kind: 'table', id: 't1', seat: index + 1 } } : one,
    );
    const moves = [0, 1, 2].map((index) => ({
      guestId: ADA_PARTY[index]!.id,
      from: null,
      to: { kind: 'table', id: 't1', seat: index + 1 },
    }));
    const accept = (plan: unknown) =>
      act(() => {
        const bridge = sharedNow('ev_1').bridge!;

        bridge.take(asSeating({ measurementSystem: 'metric', plan })!);
        bridge.seated('Ada Obi and 2 guests are at Table 1.', moves as never, () => {});
      });

    it('empty Redo', async () => {
      signedIn();
      await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withGuests(ADA_PARTY, table())),
        'PATCH /api/events/ev_1/seating-plan/furniture': () =>
          seating(withGuests(ADA_PARTY, table())),
      });
      await chooseTable('Table 1, round, 0 of 10 seats taken');
      fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
      await waitFor(() => expect(disabled('Undo')).toBe('false'));
      fireEvent.click(historyButton('Undo'));
      await screen.findByText('Undone. Everything is back as it was.');
      expect(disabled('Redo')).toBe('false');

      await accept(withGuests(seated, table()));
      await waitFor(() => expect(disabled('Redo')).toBe('true'));
    });

    it('takes Ctrl+Z to the seating’s Undo after a failed Delete', async () => {
      signedIn();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withGuests(ADA_PARTY, table())),
        'DELETE /api/events/ev_1/seating-plan/tables/t1': () => problem('internal', 500),
        'POST /api/events/ev_1/seating-plan/guests/undo': () =>
          moved(withGuests(ADA_PARTY, table()), []),
      });
      await chooseTable('Table 1, round, 0 of 10 seats taken');
      fireEvent.click(screen.getByRole('button', { name: 'Delete table' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Delete Table 1',
        }),
      );
      await screen.findByText('This change was not saved.');

      await accept(withGuests(seated, table()));
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
      await waitFor(() =>
        expect(sent.find((one) => one.line.endsWith('/guests/undo'))?.body).toEqual({ moves }),
      );
      expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
    });
  });

  describe("the assistant's floor plan, accepted", () => {
    const WORDS = 'Table 4 is in the room.';
    const barUndo = () => document.querySelector<HTMLElement>('.st-bar [data-act="undo"]');

    async function offered() {
      signedIn();
      await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
      });
      await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });
      vi.useFakeTimers();
      const undo = vi.fn(async () => {});
      const gone = vi.fn();

      act(() => sharedNow('ev_1').bridge!.added(WORDS, undo, gone));
      expect(barUndo()).not.toBeNull();
      return { undo, gone };
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it('offers Undo for 10 seconds, then says once that it has gone', async () => {
      const { undo, gone } = await offered();

      act(() => vi.advanceTimersByTime(9_999));
      expect(barUndo()).not.toBeNull();
      expect(gone).not.toHaveBeenCalled();

      act(() => vi.advanceTimersByTime(1));
      expect(barUndo()).toBeNull();
      expect(gone).toHaveBeenCalledTimes(1);

      act(() => vi.advanceTimersByTime(20_000));
      expect(gone).toHaveBeenCalledTimes(1);
      expect(undo).not.toHaveBeenCalled();
    });

    it('undoes on Undo, and does not say it has gone', async () => {
      const { undo, gone } = await offered();

      fireEvent.click(barUndo()!);
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      expect(undo).toHaveBeenCalledTimes(1);
      expect(gone).not.toHaveBeenCalled();
    });

    it('says it has gone once another message takes its place', async () => {
      const { undo, gone } = await offered();

      act(() => sharedNow('ev_1').bridge!.refuse('This change was not saved.'));
      expect(barUndo()).toBeNull();
      expect(gone).toHaveBeenCalledTimes(1);

      act(() => vi.advanceTimersByTime(20_000));
      expect(gone).toHaveBeenCalledTimes(1);
      expect(undo).not.toHaveBeenCalled();
    });
  });

  describe('a room feature', () => {
    const STAGE = {
      id: 'f_stage',
      kind: 'stage',
      name: null,
      shape: 'rectangle',
      widthCm: 600,
      lengthCm: 300,
      rotation: 0,
      xCm: 1200,
      yCm: 900,
      version: 1,
      changedBy: null,
    };

    function featureRoom() {
      let features: (typeof STAGE)[] = [STAGE];
      const now = () => seating({ ...withTables(table()), features });

      return {
        get: now,
        patch: (body: unknown) => {
          const items = (body as { items: ({ id: string } & Record<string, unknown>)[] }).items;

          features = features.map((one) => {
            const to = items.find((item) => item.id === one.id);

            if (to == null) return one;
            const { kind: _kind, version: _version, ...spot } = to;

            return { ...one, ...spot, version: one.version + 1 };
          });
          return now();
        },
        remove: () => {
          features = [];
          return now();
        },
      };
    }

    async function chooseStage(): Promise<HTMLElement> {
      const stage = await screen.findByRole('button', { name: /^Stage, Stage/u });

      fireEvent.keyDown(stage, { key: 'Enter' });
      await screen.findByRole('heading', { level: 2, name: 'Stage' });
      return stage;
    }

    it('undoes and redoes its move, turn and resize from the buttons', async () => {
      signedIn();
      const live = featureRoom();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
      });
      const stage = await chooseStage();

      fireEvent.keyDown(stage, { key: 'ArrowLeft' });
      await waitFor(() => expect(furniture(sent)).toHaveLength(1));
      const body = document.querySelector('[data-feature="f_stage"] .rf-shape')!;
      const scale = Number(body.getAttribute('width')) / 600;
      const handle = document.querySelector<SVGRectElement>('.rf-handle')!;
      const corner = (side: 'x' | 'y', size: 'width' | 'height') =>
        Number(handle.getAttribute(side)) + Number(handle.getAttribute(size)) / 2;
      const at = { pointerId: 2, button: 0 };
      const to = {
        clientX: corner('x', 'width') + 100 * scale,
        clientY: corner('y', 'height') + 50 * scale,
      };

      Object.assign(handle, { setPointerCapture: () => {} });
      fireEvent.pointerDown(handle, {
        ...at,
        clientX: corner('x', 'width'),
        clientY: corner('y', 'height'),
      });
      fireEvent.pointerMove(handle, { ...at, ...to });
      fireEvent.pointerUp(handle, { ...at, ...to });
      await waitFor(() => expect(furniture(sent)).toHaveLength(2));
      expect(furniture(sent)[1]).toEqual([
        expect.objectContaining({ kind: 'feature', id: 'f_stage', widthCm: 800, lengthCm: 400 }),
      ]);
      fireEvent.keyDown(stage, { key: 'r' });
      await waitFor(() => expect(furniture(sent)).toHaveLength(3));

      fireEvent.click(historyButton('Undo'));
      await waitFor(() => expect(furniture(sent)).toHaveLength(4));
      expect(furniture(sent)[3]).toEqual([
        expect.objectContaining({ kind: 'feature', id: 'f_stage', rotation: 0, version: 4 }),
      ]);
      await screen.findByText('Undone. Everything is back as it was.');
      fireEvent.click(historyButton('Undo'));
      await waitFor(() => expect(furniture(sent)).toHaveLength(5));
      expect(furniture(sent)[4]).toEqual([
        expect.objectContaining({ id: 'f_stage', widthCm: 600, lengthCm: 300, version: 5 }),
      ]);
      fireEvent.click(historyButton('Undo'));
      await waitFor(() => expect(furniture(sent)).toHaveLength(6));
      expect(furniture(sent)[5]).toEqual([
        expect.objectContaining({ kind: 'feature', id: 'f_stage', xCm: 1200, version: 6 }),
      ]);
      await waitFor(() => expect(disabled('Undo')).toBe('true'));

      fireEvent.click(historyButton('Redo'));
      await waitFor(() => expect(furniture(sent)).toHaveLength(7));
      expect(furniture(sent)[6]).toEqual([
        expect.objectContaining({ kind: 'feature', id: 'f_stage', xCm: 1190, version: 7 }),
      ]);
      await screen.findByText('Redone.');
      fireEvent.click(historyButton('Redo'));
      await waitFor(() => expect(furniture(sent)).toHaveLength(8));
      expect(furniture(sent)[7]).toEqual([
        expect.objectContaining({ id: 'f_stage', widthCm: 800, lengthCm: 400, version: 8 }),
      ]);
      fireEvent.click(historyButton('Redo'));
      await waitFor(() => expect(furniture(sent)).toHaveLength(9));
      expect(furniture(sent)[8]).toEqual([
        expect.objectContaining({ kind: 'feature', id: 'f_stage', rotation: 15, version: 9 }),
      ]);
      await waitFor(() => expect(disabled('Redo')).toBe('true'));
    });

    it('says who moved it when its Undo comes back 412', async () => {
      signedIn();
      const live = featureRoom();
      let refuse = false;
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': (body) =>
          refuse
            ? problem('precondition_failed', 412, { stale: ['f_stage'], changedBy: 'Bola' })
            : live.patch(body),
      });
      const stage = await chooseStage();

      fireEvent.keyDown(stage, { key: 'ArrowLeft' });
      await waitFor(() => expect(furniture(sent)).toHaveLength(1));
      refuse = true;
      fireEvent.click(historyButton('Undo'));
      expect(
        await screen.findByText('Bola just moved Stage. Your change was not saved.'),
      ).toBeDefined();
    });

    it("presses its add's Undo by Ctrl+Z before the room's history, and never redoes the add", async () => {
      signedIn();
      const live = room([table()]);
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
        'POST /api/events/ev_1/seating-plan/features': () =>
          json(
            {
              seating: {
                measurementSystem: 'metric',
                plan: { ...withTables(table({ xCm: 1210, version: 2 })), features: [STAGE] },
              },
              featureId: 'f_stage',
              atCentre: true,
            },
            201,
          ),
        'DELETE /api/events/ev_1/seating-plan/features/f_stage': () =>
          seating(withTables(table({ xCm: 1210, version: 2 }))),
      });

      await chooseTable('Table 1, round, 0 of 10 seats taken');
      fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'ArrowRight' });
      await waitFor(() => expect(disabled('Undo')).toBe('false'));
      fireEvent.keyDown(document.querySelector('[data-table="t1"]')!, { key: 'Escape' });

      fireEvent.click(screen.getByRole('button', { name: 'Add to the room' }));
      fireEvent.click(screen.getByRole('menuitem', { name: /^Stage/u }));
      await screen.findByText('Stage added at the centre of the room.');

      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
      await waitFor(() =>
        expect(sent.filter((one) => one.line.startsWith('DELETE'))).toHaveLength(1),
      );
      await screen.findByText('Undone. Everything is back as it was.');
      expect(furniture(sent)).toHaveLength(1);
      expect(disabled('Redo')).toBe('true');

      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
      await waitFor(() => expect(furniture(sent)).toHaveLength(2));
      expect(furniture(sent)[1]).toEqual([
        expect.objectContaining({ id: 't1', xCm: 1200, version: 2 }),
      ]);
      await waitFor(() => expect(disabled('Redo')).toBe('false'));

      fireEvent.click(historyButton('Redo'));
      await waitFor(() => expect(furniture(sent)).toHaveLength(3));
      expect(furniture(sent)[2]).toEqual([expect.objectContaining({ id: 't1', xCm: 1210 })]);
      await waitFor(() => expect(disabled('Redo')).toBe('true'));
      expect(
        sent.filter((one) => one.line === 'POST /api/events/ev_1/seating-plan/features'),
      ).toHaveLength(1);
    });

    it('leaves no step when it is deleted', async () => {
      signedIn();
      const live = featureRoom();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'DELETE /api/events/ev_1/seating-plan/features/f_stage': live.remove,
      });

      await chooseStage();
      fireEvent.click(await screen.findByRole('button', { name: 'Delete…' }));
      fireEvent.click(
        within(screen.getByRole('alertdialog', { name: 'Delete the Stage?' })).getByRole('button', {
          name: 'Delete the Stage',
        }),
      );
      await screen.findByText(/^Stage deleted\./u);

      expect(disabled('Undo')).toBe('true');
      expect(disabled('Redo')).toBe('true');
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
      expect(sent.filter((one) => one.line.startsWith('POST'))).toEqual([]);
      expect(furniture(sent)).toEqual([]);
    });

    it("takes its add's Undo down once it is moved, so Ctrl+Z undoes the move and keeps it", async () => {
      signedIn();
      const live = featureRoom();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': () => seating(withTables(table())),
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
        'POST /api/events/ev_1/seating-plan/features': () =>
          json(
            {
              seating: {
                measurementSystem: 'metric',
                plan: { ...withTables(table()), features: [STAGE] },
              },
              featureId: 'f_stage',
              atCentre: true,
            },
            201,
          ),
      });

      await screen.findByRole('button', { name: 'Table 1, round, 0 of 10 seats taken' });
      fireEvent.click(screen.getByRole('button', { name: 'Add to the room' }));
      fireEvent.click(screen.getByRole('menuitem', { name: /^Stage/u }));
      await screen.findByText('Stage added at the centre of the room.');

      fireEvent.keyDown(await screen.findByRole('button', { name: /^Stage, Stage/u }), {
        key: 'ArrowLeft',
      });
      await waitFor(() => expect(furniture(sent)).toHaveLength(1));
      expect(screen.queryByText('Stage added at the centre of the room.')).toBeNull();

      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
      await waitFor(() => expect(furniture(sent)).toHaveLength(2));
      expect(furniture(sent)[1]).toEqual([
        expect.objectContaining({ kind: 'feature', id: 'f_stage', xCm: 1200 }),
      ]);
      expect(sent.filter((one) => one.line.startsWith('DELETE'))).toEqual([]);
    });

    it('makes a Width saved from its panel one step', async () => {
      signedIn();
      const live = featureRoom();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
      });

      await chooseStage();
      expect(disabled('Undo')).toBe('true');
      fireEvent.change(screen.getByLabelText('Width (cm)'), { target: { value: '700' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await screen.findByText('Changes saved.');
      expect(furniture(sent)).toEqual([
        [expect.objectContaining({ kind: 'feature', id: 'f_stage', widthCm: 700, version: 1 })],
      ]);
      expect(sent.some((one) => one.line.includes('/features/'))).toBe(false);
      await waitFor(() => expect(disabled('Undo')).toBe('false'));

      fireEvent.click(historyButton('Undo'));
      await waitFor(() => expect(furniture(sent)).toHaveLength(2));
      expect(furniture(sent)[1]).toEqual([
        expect.objectContaining({ kind: 'feature', id: 'f_stage', widthCm: 600, version: 2 }),
      ]);
    });

    it('saves a Width at the spot of a move that was not saved, not where the feature was', async () => {
      localStorage.clear();
      signedIn();
      let fails = 3;
      const live = featureRoom();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
          if (fails > 0) {
            fails -= 1;
            return problem('internal', 500);
          }
          return live.patch(body);
        },
      });
      const stage = await chooseStage();

      fireEvent.keyDown(stage, { key: 'ArrowLeft' });
      await screen.findByText('This change was not saved.', {}, { timeout: 6000 });
      fireEvent.keyDown(stage, { key: 'Enter' });
      await screen.findByRole('heading', { level: 2, name: 'Stage' });
      fireEvent.change(screen.getByLabelText('Width (cm)'), { target: { value: '700' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await screen.findByText('Changes saved.');
      expect(furniture(sent).at(-1)).toEqual([
        expect.objectContaining({ id: 'f_stage', xCm: 1190, widthCm: 700 }),
      ]);
    }, 15_000);

    it('keeps a Width from its panel that ran out of tries across a reload, and Restore saves it', async () => {
      localStorage.clear();
      signedIn();
      let fails = 3;
      const live = featureRoom();
      const first = await onSeatingMounted({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': (body) => {
          if (fails > 0) {
            fails -= 1;
            return problem('internal', 500);
          }
          return live.patch(body);
        },
      });

      await chooseStage();
      fireEvent.change(screen.getByLabelText('Width (cm)'), { target: { value: '700' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await screen.findByText('This change was not saved.', {}, { timeout: 6000 });
      expect(keptSteps('ev_1', 'u_folake').map((one) => one.items)).toEqual([
        [expect.objectContaining({ kind: 'feature', id: 'f_stage', widthCm: 700, version: 1 })],
      ]);
      first.unmount();
      vi.restoreAllMocks();

      signedIn();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
      expect(await screen.findByText('1 change restored.')).toBeDefined();
      expect(furniture(sent)).toEqual([
        [expect.objectContaining({ kind: 'feature', id: 'f_stage', widthCm: 700, version: 1 })],
      ]);
      expect(keptSteps('ev_1', 'u_folake')).toEqual([]);
      localStorage.clear();
    }, 15_000);

    it('saves a new name on its own path and the size by the furniture path', async () => {
      signedIn();
      const live = featureRoom();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
        'PATCH /api/events/ev_1/seating-plan/features/f_stage': () =>
          seating({ ...withTables(table()), features: [{ ...STAGE, name: 'Main', version: 2 }] }),
      });

      await chooseStage();
      fireEvent.change(screen.getByLabelText(/^Name/u), { target: { value: 'Main' } });
      fireEvent.change(screen.getByLabelText('Width (cm)'), { target: { value: '700' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await screen.findByText('Changes saved.');
      const named = sent.find((one) => one.line.includes('/features/f_stage'));

      expect(named?.body).toEqual({ name: 'Main', shape: 'rectangle' });
      expect(furniture(sent)).toEqual([
        [expect.objectContaining({ kind: 'feature', id: 'f_stage', widthCm: 700, version: 2 })],
      ]);
    });

    it('skips a move of one deleted since, and the step leaves the history', async () => {
      signedIn();
      const live = featureRoom();
      const sent = await onSeating({
        'GET /api/events/ev_1/seating-plan': live.get,
        'PATCH /api/events/ev_1/seating-plan/furniture': live.patch,
        'DELETE /api/events/ev_1/seating-plan/features/f_stage': live.remove,
      });
      const stage = await chooseStage();

      fireEvent.keyDown(stage, { key: 'ArrowLeft' });
      await waitFor(() => expect(disabled('Undo')).toBe('false'));
      fireEvent.click(await screen.findByRole('button', { name: 'Delete…' }));
      fireEvent.click(
        within(screen.getByRole('alertdialog', { name: 'Delete the Stage?' })).getByRole('button', {
          name: 'Delete the Stage',
        }),
      );
      await screen.findByText(/^Stage deleted\./u);

      fireEvent.click(historyButton('Undo'));
      await screen.findByText('Stage was deleted since. Undo skipped it.');
      expect(furniture(sent)).toHaveLength(1);
      expect(disabled('Undo')).toBe('true');
      expect(disabled('Redo')).toBe('true');
    });
  });
});
