import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { realtimeTopic } from '@soirely/api-client';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../../session.ts';
import { __setConfig, config } from '../../../config.ts';
import es from '../../../i18n/locales/es.json';
import fr from '../../../i18n/locales/fr.json';
import pt from '../../../i18n/locales/pt.json';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { STYLES, cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';
import { atDeskWidth } from '../../../test-widths.ts';

const tablesOf = (count: number) =>
  Array.from({ length: count }, (_, n) => ({ id: `t${n + 1}`, name: `T${n + 1}` }));

const ROSTER_CSS = stylesheet(import.meta.dirname, 'roster.css');

const WEB_SRC = join(import.meta.dirname, '../../..');

function sheetsLeadingWithRs(): string[] {
  return readdirSync(WEB_SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.css') && !file.startsWith('demo/'))
    .map((file) => join(WEB_SRC, file))
    .filter((path) => path !== join(import.meta.dirname, 'roster.css'))
    .filter((path) =>
      /\.rs(?![\w])/u.test(readFileSync(path, 'utf8').replaceAll(/\/\*[\s\S]*?\*\//gu, '')),
    )
    .map((path) => relative(WEB_SRC, path));
}

/** Every rule in the web's own sheets, outside `@media (width >= 80rem)`, that takes a cell or column of the Roster's table away. */
function rulesHidingRosterCells(): string[] {
  return readdirSync(WEB_SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.css') && !file.startsWith('demo/'))
    .flatMap((file) => {
      const sheet = readFileSync(join(WEB_SRC, file), 'utf8').replaceAll(/\/\*[\s\S]*?\*\//gu, '');
      const docked = sheet
        .split('@media (width >= 80rem) {')
        .slice(1)
        .map((rest) => mediaBlock('(width >= 80rem)', `@media (width >= 80rem) {${rest}`));
      const rest = docked.reduce((left, block) => left.replace(block, ''), sheet);

      return [...rest.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
        .filter(
          ([, selector = '', body = '']) =>
            /\.(?:rs-table|bf-table|rs-gives|rs-beside|rs-link-col)(?![\w-])/u.test(selector) &&
            /display: none|visibility: (?:hidden|collapse)/u.test(body),
        )
        .map(([, selector = '']) => `${file}: ${selector.trim()}`);
    });
}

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

function signedIn(permissions: readonly string[] = OWNER_PERMISSIONS): void {
  const organisation = membership({
    id: 'org_1',
    name: 'Ìrè Events',
    permissions: [...permissions],
  });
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
    organisation,
    organisations: [organisation],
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

const NO_STATIONS = { places: [], sections: [], floorLead: null, courses: [], walk: [] };

type Answer = (body: unknown) => Response | Promise<Response>;

function entry(id: string, fullName: string, more: Record<string, unknown> = {}) {
  return {
    id,
    fullName,
    mobile: null,
    email: null,
    job: null,
    station: null,
    stations: [],
    stationRemoved: null,
    leads: false,
    floorLead: false,
    shifts: [],
    link: 'no_mobile',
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
    ...more,
  };
}

async function onRoster(
  answers: Record<string, Answer>,
  permissions: string[] = OWNER_PERMISSIONS,
  phase = 'live',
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
      router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/staff/roster'] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Staff' });

  return sent;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('The Roster on the Staff page (sc-3906)', () => {
  it('ends its crumb row with the one bell at a desk (sc-39509)', async () => {
    signedIn();
    await onRoster({});

    const bell = await screen.findByRole('button', { name: /^Notifications/ });
    expect(bell.closest('.ev-crumb-row')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: /^Notifications/ })).toHaveLength(1);
  });

  it('answers an area an event does not have as a page that does not exist, under the crumb row and its one bell (sc-39509)', async () => {
    signedIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({}));
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/bogus'] })}
      />,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page does not exist' }),
    ).toBeDefined();
    const bell = await screen.findByRole('button', { name: /^Notifications/ });
    expect(bell.closest('.ev-crumb-row')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: /^Notifications/ })).toHaveLength(1);
  });

  it('opens from Staff at its own address, its tab marked in the Staff tab row', async () => {
    signedIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      new URL(String(input)).pathname === '/api/events/ev_1'
        ? json({ event: { ...EVENT, permissions: OWNER_PERMISSIONS, phase: 'live' } })
        : json({ staff: [], jobs: [], shifts: [], stations: NO_STATIONS, rules: null }),
    );
    const router = createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/staff'] });
    render(<RouterProvider router={router} />);

    expect(await screen.findByText('Nobody on the staff yet')).toBeDefined();
    expect(router.state.location.pathname).toBe('/app/events/ev_1/staff/roster');
    expect(router.state.historyAction).toBe('REPLACE');
    const tabs = screen.getByRole('navigation', { name: 'Staff' });
    expect(tabs.querySelector('[aria-current="page"]')?.textContent).toBe('Roster');
    expect(screen.getByRole('link', { name: 'Jobs and shifts' }).getAttribute('href')).toBe(
      '/app/events/ev_1/staff/jobs',
    );
  });

  it("sits inside the desk's button and field resets, and wraps its card's header when narrow", async () => {
    signedIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      new URL(String(input)).pathname === '/api/events/ev_1'
        ? json({ event: { ...EVENT, permissions: OWNER_PERMISSIONS, phase: 'live' } })
        : json({ staff: [], jobs: [], shifts: [], stations: NO_STATIONS, rules: null }),
    );
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/staff/roster'] })}
      />,
    );

    const add = await screen.findByRole('button', { name: 'Add a person' });
    expect(add.closest('.desk.ev')).not.toBeNull();
    expect(
      cssRule(
        '.rs .sn-card-top > .sn-card-names',
        ROSTER_CSS.slice(ROSTER_CSS.indexOf('(width <= 720px)')),
      ),
    ).toContain('flex-basis: 12rem;');
  });

  it("starts where the event's other pages do at a desk, inside the card's one padding", async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({ staff: [], jobs: [], shifts: [], stations: NO_STATIONS, rules: null }),
    });

    const add = await screen.findByRole('button', { name: 'Add a person' });
    expect(add.closest('.shell-content .ev-page.desk-page')).not.toBeNull();
  });

  it('adds no side padding to the shell’s 16 px on a narrow Staff page (sc-216601)', () => {
    expect(cssRule('.rs.desk-page', mediaBlock('(width <= 720px)', ROSTER_CSS))).toMatch(
      /^\s*padding: var\(--spaceXl\) 0 var\(--space3xl\);\s*$/u,
    );
    expect(STYLES).toContain('--shellInline: var(--spaceXl);');
  });

  it('adds a person by name alone, refusing a blank name beside its field', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({ staff: [], jobs: [], shifts: [], stations: NO_STATIONS, rules: null }),
      'POST /api/events/ev_1/staff': () =>
        json({ staff: entry('st_1', 'Chidi Okafor'), member: null }, 201),
    });

    expect(await screen.findByText('Nobody on the staff yet')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Add a person' }));
    expect(await screen.findByText('Only add and invite staff aged 18 or older.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('Enter their name.')).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/staff')).toBe(false);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Chidi Okafor ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findAllByText('Chidi Okafor added to the roster.')).toHaveLength(2);
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/staff')?.body).toEqual({
      fullName: 'Chidi Okafor',
      mobile: null,
      email: null,
      job: null,
      allowShared: false,
    });
    expect(screen.getByRole('button', { name: 'Chidi Okafor' })).toBeDefined();
    expect(screen.getByText('Add a mobile number to send a link')).toBeDefined();
  });

  it('warns that a number is shared, then adds anyway, and names the member it linked', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [entry('st_1', 'Amaka Eze', { mobile: '+2348031234567', link: 'none' })],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
      'POST /api/events/ev_1/staff': (body) =>
        (body as { allowShared: boolean }).allowShared
          ? json(
              {
                staff: entry('st_2', 'Bola Ade', { mobile: '+2348031234567', link: 'none' }),
                member: 'Bola Adeyemi',
              },
              201,
            )
          : problem('staff_number_shared', 409, { sharedWith: 'Amaka Eze' }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Add a person' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Bola Ade' } });
    fireEvent.change(screen.getByLabelText(/^Mobile number/), {
      target: { value: '803 123 4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('Amaka Eze already uses this number')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Add anyway' }));

    expect(await screen.findByText('Bola Ade added to the roster.')).toBeDefined();
    expect(
      screen.getByText(
        'Bola Adeyemi is a member of Ìrè Events. Their shift will appear in their app.',
      ),
    ).toBeDefined();
    const posts = sent.filter((one) => one.line === 'POST /api/events/ev_1/staff');
    expect(posts.map((one) => (one.body as { allowShared: boolean }).allowShared)).toEqual([
      false,
      true,
    ]);
  });

  it('writes the earliest shift, then how many more, in the Shift column', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [
            entry('st_1', 'Amaka Eze', {
              shifts: [
                {
                  id: 'sh_1',
                  startsAt: '2030-11-14T16:30:00+01:00',
                  endsAt: '2030-11-14T21:00:00+01:00',
                  cantMakeIt: false,
                },
                {
                  id: 'sh_2',
                  startsAt: '2030-11-14T22:00:00+01:00',
                  endsAt: '2030-11-15T01:00:00+01:00',
                  cantMakeIt: false,
                },
              ],
            }),
          ],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });

    await screen.findByRole('button', { name: 'Amaka Eze' });
    const more = document.querySelector('.rs-more');
    expect(more?.textContent).toBe('+1 more');
    expect(more?.parentElement?.textContent).toBe('16:30\u00a0to 21:00 +1 more');
  });

  it('writes one line under the name per shift they can’t make (sc-112434)', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [
            entry('st_1', 'Amaka Eze', {
              job: { id: 'j_door', name: 'Door' },
              shifts: [
                {
                  id: 'sh_1',
                  startsAt: '2030-11-14T16:30:00+01:00',
                  endsAt: '2030-11-14T21:00:00+01:00',
                  cantMakeIt: true,
                },
                {
                  id: 'sh_2',
                  startsAt: '2030-11-14T22:00:00+01:00',
                  endsAt: '2030-11-15T01:00:00+01:00',
                  cantMakeIt: false,
                },
              ],
            }),
          ],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });

    const name = await screen.findByRole('button', { name: 'Amaka Eze' });
    const lines = [...(name.closest('th')?.querySelectorAll('.rs-cant') ?? [])];
    expect(lines.map((one) => one.textContent)).toEqual([
      'Can’t make their Door shift, Thursday 16:30 to 21:00.',
    ]);
  });

  it('keeps a Shift cell with no shift on one line below 720 px only, in the paler grey, beside one with a shift (sc-71607)', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [
            entry('st_1', 'Amaka Eze', {
              shifts: [
                {
                  id: 'sh_1',
                  startsAt: '2030-11-14T16:30:00+01:00',
                  endsAt: '2030-11-14T21:00:00+01:00',
                  cantMakeIt: false,
                },
              ],
            }),
            entry('st_2', 'Bayo Ade'),
          ],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });

    await screen.findByRole('button', { name: 'Bayo Ade' });
    const cells = within(screen.getByRole('table', { name: 'Roster' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.querySelectorAll('td')[2] as HTMLElement);
    expect(cells.map((cell) => [cell.textContent, [...cell.classList]])).toEqual([
      ['16:30\u00a0to 21:00', ['rs-shift', 'rs-beside']],
      ['Not on a shift yet', ['rs-no-shift', 'rs-quiet', 'rs-beside']],
    ]);
    expect(cssRule('.rs-table td.rs-shift', ROSTER_CSS)).toContain('white-space: nowrap;');
    const narrow = mediaBlock('(width <= 720px)', ROSTER_CSS);
    expect(ROSTER_CSS.replace(narrow, '')).not.toContain('rs-no-shift');
    expect(cssRule('.rs-frame > .rs-table td.rs-no-shift', narrow)).toContain(
      'white-space: nowrap;',
    );
    expect(cssRule('.rs-table tbody td.rs-quiet', ROSTER_CSS)).toContain(
      'color: var(--colorInkSecondary);',
    );
  });

  it('lets the card scroll the Roster, so the bar stays in view on a long roster (sc-3912)', () => {
    expect(cssRule('.shell-content .desk-page')).toContain('overflow: visible;');
    expect(cssRule('.rs-bar', ROSTER_CSS)).toContain('position: sticky;');
  });

  it('fits the Link column beside an open person: a 360 px panel, a shift that breaks only after its day and before its end, closer cells (sc-3912)', () => {
    expect(cssRule('.rs .mn-panel', ROSTER_CSS)).toContain('width: 360px;');
    expect(cssRule('.rs .mn-split:has(> .mn-panel) .rs-table td.rs-shift', ROSTER_CSS)).toContain(
      'white-space: normal;',
    );
    expect(
      cssRule(
        '.rs .mn-split:has(> .mn-panel) .rs-frame > .rs-table :is(thead th, tbody th, tbody td)',
        ROSTER_CSS,
      ),
    ).toContain('padding-right: var(--spaceSm);');
    expect(
      cssRule(
        '.rs .mn-split:has(> .mn-panel) .rs-frame > .rs-table :is(th, td):last-child',
        ROSTER_CSS,
      ),
    ).toContain('padding-right: 0;');
    expect(cssRule('.rs-more', ROSTER_CSS)).toContain('white-space: nowrap;');
  });

  it.each([
    ['with Add', OWNER_PERMISSIONS],
    ['without Add', OWNER_PERMISSIONS.filter((one) => one !== 'staff.manage')],
  ])(
    'lets the keyboard reach the table frame, the one region named Roster, just before the first name, %s (sc-70540)',
    async (_, permissions) => {
      signedIn();
      await onRoster(
        {
          'GET /api/events/ev_1/staff': () =>
            json({
              staff: [entry('st_1', 'Amaka Eze')],
              jobs: [],
              shifts: [],
              stations: NO_STATIONS,
              rules: null,
            }),
        },
        permissions,
      );

      const first = await screen.findByRole('button', { name: 'Amaka Eze' });
      const frame = screen.getByRole('region', { name: 'Roster' });
      expect(frame.tabIndex).toBe(0);
      expect(frame.classList.contains('rs-frame')).toBe(true);
      expect(frame.contains(screen.getByRole('table', { name: 'Roster' }))).toBe(true);
      expect(screen.getByRole('heading', { level: 2, name: 'Roster' }).tabIndex).toBe(-1);
      const reachable = [...document.querySelectorAll<HTMLElement>('button, [tabindex="0"]')];
      expect(reachable[reachable.indexOf(frame) + 1]).toBe(first);
      if (permissions === OWNER_PERMISSIONS) {
        expect(reachable.slice(reachable.indexOf(frame) - 2, reachable.indexOf(frame))).toEqual([
          screen.getByRole('button', { name: 'Add a person' }),
          screen.getByRole('button', { name: 'Paste a list' }),
        ]);
      }
    },
  );

  it("draws the Coverage frame's focus ring on the Roster frame (sc-70540)", () => {
    const ring = cssRule('.rs-frame:focus-visible', ROSTER_CSS);
    expect(ring).toContain('outline: 2px solid var(--colorAccent);');
    expect(ring).toContain('outline-offset: 2px;');
  });

  it('keeps whole words in the Roster table at every width, Link at 168 px, the frame scrolling instead (sc-70540, sc-75033)', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [entry('st_1', 'Amaka Eze')],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });
    const link = await screen.findByRole('columnheader', { name: 'Link' });
    expect(link.matches('.rs-frame > .rs-table thead th.rs-link-col')).toBe(true);
    const narrow = mediaBlock('(width <= 720px)', ROSTER_CSS);
    const everyWidth = ROSTER_CSS.replace(narrow, '');
    expect(
      cssRule(
        '.rs-frame > .rs-table :is(th, td),\n.rs-frame > .rs-table :is(th, td) *',
        everyWidth,
      ),
    ).toContain('overflow-wrap: normal;');
    expect(cssRule('.rs-frame > .rs-table thead th.rs-link-col', everyWidth)).toContain(
      'min-width: 168px;',
    );
    expect(everyWidth).not.toContain('min-width: 128px;');
    expect(
      cssRule(
        '.rs-frame > .rs-table thead th:nth-child(2),\n  .rs-frame > .rs-table thead th:nth-child(3)',
        narrow,
      ),
    ).toContain('min-width: 128px;');
    expect(ROSTER_CSS).not.toMatch(/^\.rs-table :is\(th, td\)/m);
  });

  it('hides no Roster column below 1280 px, so scrolling the frame reaches them all (sc-222948)', () => {
    expect(rulesHidingRosterCells()).toEqual([]);
  });

  it('removes a person after asking', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [entry('st_1', 'Amaka Eze')],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
      'DELETE /api/events/ev_1/staff/st_1': () => new Response(null, { status: 204 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Amaka Eze' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from the event' }));
    expect(screen.getByRole('heading', { name: 'Remove Amaka Eze from the event?' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Remove from the event' }));

    await waitFor(() =>
      expect(sent.some((one) => one.line === 'DELETE /api/events/ev_1/staff/st_1')).toBe(true),
    );
    expect(await screen.findByText('Nobody on the staff yet')).toBeDefined();
  });

  it('keeps everyone once the event has finished: no Remove, but Edit stays', async () => {
    signedIn();
    await onRoster(
      {
        'GET /api/events/ev_1/staff': () =>
          json({
            staff: [entry('st_1', 'Amaka Eze')],
            jobs: [],
            shifts: [],
            stations: NO_STATIONS,
            rules: null,
          }),
      },
      OWNER_PERMISSIONS,
      'finished',
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Amaka Eze' }));
    expect(screen.queryByRole('button', { name: 'Remove from the event' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDefined();
  });

  it('shows the roster read-only without permission to manage staff', async () => {
    signedIn();
    await onRoster(
      {
        'GET /api/events/ev_1/staff': () =>
          json({
            staff: [entry('st_1', 'Amaka Eze')],
            jobs: [],
            shifts: [],
            stations: NO_STATIONS,
            rules: null,
          }),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'staff.manage'),
    );

    expect(
      await screen.findByText(
        'You can see the roster. Changing it needs permission to manage staff.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Add a person' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Amaka Eze' }));
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it("owns the rs- classes: no other product stylesheet leads with one, so the roster's names keep their ink", () => {
    expect(sheetsLeadingWithRs()).toEqual([]);
  });

  it('puts an open person or form before the Roster, at the card’s width, from 961 to 1279 px (sc-73291)', () => {
    const mid = mediaBlock('(60rem < width < 80rem)', ROSTER_CSS);

    expect(cssRule('.rs .mn-split:has(> .mn-panel)', mid)).toContain('flex-direction: column;');
    expect(cssRule('.rs .mn-split > .mn-panel', mid)).toMatch(
      /position: static;\s+order: -1;\s+width: auto;\s+max-height: none;/u,
    );
    expect(cssRule('.rs .mn-split > .mn-panel .mn-panel-body', mid)).toContain(
      'overflow: visible;',
    );
  });

  it('writes each station in the Station column, a section by its plain name and a lead in words (sc-3910)', async () => {
    signedIn();
    const grill = { id: 'grill', name: 'Grill', kind: 'place', tables: [] };
    const sectionA = { id: 'sa', name: 'Section A', kind: 'section', tables: tablesOf(6) };
    await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [
            entry('st_1', 'Tayo Bamidele', { station: grill, stations: [grill], leads: true }),
            entry('st_2', 'Grace Udo', { station: sectionA, stations: [sectionA] }),
            entry('st_3', 'Emeka Obi'),
            entry('st_4', 'Kunle Ajayi', { stationRemoved: 'Section D' }),
          ],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });

    const rows = (await screen.findByRole('table')).querySelectorAll('tbody tr');
    expect(rows[0]?.querySelectorAll('td')[1]?.textContent).toBe('Grill Lead');
    expect(rows[1]?.querySelectorAll('td')[1]?.textContent).toBe('Section A');
    expect(rows[2]?.querySelectorAll('td')[1]?.textContent).toBe('No station yet');
    const gone = rows[3]?.querySelectorAll('td')[1] as HTMLElement;
    expect(within(gone).getByText('No station')).toBeTruthy();
    expect(within(gone).getByText('Section D was removed from the seating plan.')).toBeTruthy();
    expect(gone.querySelector('.rs-gone-why svg')).not.toBeNull();
  });

  it("says in the details that a person's section was removed from the seating plan (sc-3910)", async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [entry('st_1', 'Grace Udo', { stationRemoved: 'Section D' })],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Grace Udo' }));
    const select = screen.getByRole('combobox', { name: 'Change station, Grace Udo' });
    expect(select.parentElement?.querySelector('[aria-hidden]')?.textContent).toBe('No station');
    expect(select.getAttribute('aria-describedby')).toBe('rs-gone');
    expect(document.getElementById('rs-gone')?.textContent).toBe(
      'Section D was removed from the seating plan.',
    );
  });

  it("changes a person's station from their details, places then sections (sc-3910)", async () => {
    signedIn();
    const sectionB = { id: 'sb', name: 'Section B', kind: 'section', tables: tablesOf(1) };
    const stations = {
      ...NO_STATIONS,
      places: [
        { id: 'pass', name: 'Pass', pass: true, people: [], lead: null, dishes: 0 },
        { id: 'bar', name: 'Bar', pass: false, people: [], lead: null, dishes: 0 },
      ],
      sections: [{ id: 'sb', name: 'Section B', tables: tablesOf(1), people: [], lead: null }],
    };
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [entry('st_1', 'Funmi Bakare')],
          jobs: [],
          shifts: [],
          stations,
          rules: null,
        }),
      'PUT /api/events/ev_1/stations/people/st_1': () =>
        json({
          staff: [entry('st_1', 'Funmi Bakare', { station: sectionB, stations: [sectionB] })],
          jobs: [],
          shifts: [],
          stations: {
            ...stations,
            sections: [{ ...stations.sections[0], people: ['st_1'] }],
          },
          rules: null,
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Funmi Bakare' }));
    const select = screen.getByRole('combobox', { name: 'Change station, Funmi Bakare' });
    expect([...select.querySelectorAll('option')].map((one) => one.textContent)).toEqual([
      'No station yet',
      'Pass',
      'Bar',
      'Section B',
    ]);
    expect(
      [...select.querySelectorAll('optgroup')].map((group) => [
        group.label,
        [...group.querySelectorAll('option')].map((one) => one.textContent),
      ]),
    ).toEqual([
      ['Places', ['Pass', 'Bar']],
      ['Seating sections', ['Section B']],
    ]);
    fireEvent.change(select, { target: { value: 'sb' } });

    expect(await screen.findAllByText('Funmi Bakare is on Section B.')).not.toHaveLength(0);
    expect(
      sent.find((one) => one.line === 'PUT /api/events/ev_1/stations/people/st_1')?.body,
    ).toEqual({ station: 'sb' });
  });

  it('shows the station as words, with no select, without permission to manage staff (sc-3910)', async () => {
    signedIn();
    const bar = { id: 'bar', name: 'Bar', kind: 'place', tables: [] };
    await onRoster(
      {
        'GET /api/events/ev_1/staff': () =>
          json({
            staff: [entry('st_1', 'Sade Lawal', { station: bar, stations: [bar] })],
            jobs: [],
            shifts: [],
            stations: NO_STATIONS,
            rules: null,
          }),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'staff.manage'),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Sade Lawal' }));
    expect(screen.queryByRole('combobox', { name: 'Change station, Sade Lawal' })).toBeNull();
    expect(document.querySelector('.rs-facts')?.textContent).toContain('StationBar');
  });
});

describe('Each person’s own link on the Roster (sc-3912)', () => {
  const URL_ISSUED = 'https://soirely.com/w/7Gk2pQ9xVb4mT1sR8nLw3c';
  const AMAKA = { mobile: '+2348031234567' };
  const COPIED = {
    ...AMAKA,
    link: 'copied',
    linkBy: 'Folake Adeyemi',
    linkAt: '2030-11-14T19:12:00+01:00',
  };
  const SENT = {
    ...AMAKA,
    link: 'sent',
    linkBy: 'Tobi Ade',
    linkAt: '2030-11-14T18:44:00+01:00',
  };

  function clipboard(writeText: () => Promise<void>): ReturnType<typeof vi.fn> {
    const spy = vi.fn(writeText);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: spy },
      configurable: true,
    });

    return spy;
  }

  function plan(more: Record<string, unknown>) {
    return () =>
      json({
        staff: [entry('st_1', 'Amaka Eze', more)],
        jobs: [],
        shifts: [],
        stations: NO_STATIONS,
        rules: null,
      });
  }

  function row(): HTMLElement {
    const name = screen.getByRole('button', { name: 'Amaka Eze' });
    const tr = name.closest('tr');
    if (tr == null) throw new Error('No row for Amaka Eze');

    return tr;
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('copies a link on a row reading No link yet, then says who copied it and offers Mark as sent', async () => {
    signedIn();
    const writeText = clipboard(() => Promise.resolve());
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': plan({ ...AMAKA, link: 'none' }),
      'POST /api/events/ev_1/staff/st_1/link': () =>
        json({ url: URL_ISSUED, staff: entry('st_1', 'Amaka Eze', COPIED) }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Copy link: Amaka Eze' }));

    expect(await within(row()).findByText('Copied')).toBeDefined();
    expect(writeText).toHaveBeenCalledWith(URL_ISSUED);
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/staff/st_1/link')).toBe(true);
    expect(
      within(row()).getByText('Copied by Folake Adeyemi · 19:12 · not marked as sent'),
    ).toBeDefined();
    expect(within(row()).getByRole('button', { name: 'Mark as sent: Amaka Eze' })).toBeDefined();
    expect(screen.getAllByRole('status').some((one) => one.textContent === 'Link copied.')).toBe(
      true,
    );
  });

  it('marks a copied link as sent', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': plan(COPIED),
      'POST /api/events/ev_1/staff/st_1/link/sent': () =>
        json({ staff: entry('st_1', 'Amaka Eze', { ...SENT, linkBy: 'Folake Adeyemi' }) }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent: Amaka Eze' }));

    expect(await within(row()).findByText('Link sent')).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/staff/st_1/link/sent')).toBe(
      true,
    );
    expect(within(row()).queryByRole('button', { name: 'Mark as sent: Amaka Eze' })).toBeNull();
  });

  it('reads Shared for a person shared in the app, with Copied’s ring, and marks it as sent (sc-77903)', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': plan({ ...COPIED, link: 'shared' }),
      'POST /api/events/ev_1/staff/st_1/link/sent': () =>
        json({ staff: entry('st_1', 'Amaka Eze', { ...SENT, linkBy: 'Folake Adeyemi' }) }),
    });

    expect(await within(row()).findByText('Shared')).toBeDefined();
    expect(
      within(row()).getByText('Shared by Folake Adeyemi · 19:12 · not marked as sent'),
    ).toBeDefined();
    expect(row().querySelector('.rs-mark.is-shared')).not.toBeNull();
    expect(
      screen.getByText('Next: send a link to everyone who has not been sent one yet.'),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent: Amaka Eze' }));

    expect(await within(row()).findByText('Link sent')).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/staff/st_1/link/sent')).toBe(
      true,
    );
  });

  it('says Sent by, not Marked as sent by, on a row a text made Link sent (sc-77904)', async () => {
    signedIn();
    await onRoster({ 'GET /api/events/ev_1/staff': plan({ ...SENT, linkVia: 'text' }) });

    await screen.findByRole('button', { name: 'Amaka Eze' });
    expect(within(row()).getByText('Sent by Tobi Ade · 18:44')).toBeDefined();
    expect(within(row()).queryByText('Marked as sent by Tobi Ade · 18:44')).toBeNull();
  });

  it('leaves a row reading Link sent as it was after another copy, with no Mark as sent', async () => {
    signedIn();
    clipboard(() => Promise.resolve());
    await onRoster({
      'GET /api/events/ev_1/staff': plan(SENT),
      'POST /api/events/ev_1/staff/st_1/link': () =>
        json({ url: URL_ISSUED, staff: entry('st_1', 'Amaka Eze', SENT) }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Copy link: Amaka Eze' }));

    await waitFor(() =>
      expect(screen.getAllByRole('status').some((one) => one.textContent === 'Link copied.')).toBe(
        true,
      ),
    );
    expect(within(row()).getByText('Link sent')).toBeDefined();
    expect(within(row()).getByText('Marked as sent by Tobi Ade · 18:44')).toBeDefined();
    expect(within(row()).queryByRole('button', { name: 'Mark as sent: Amaka Eze' })).toBeNull();
  });

  it('shows the link to copy by hand when the browser refuses the clipboard, and still records the copy', async () => {
    signedIn();
    clipboard(() => Promise.reject(new Error('NotAllowedError')));
    await onRoster({
      'GET /api/events/ev_1/staff': plan({ ...AMAKA, link: 'none' }),
      'POST /api/events/ev_1/staff/st_1/link': () =>
        json({ url: URL_ISSUED, staff: entry('st_1', 'Amaka Eze', COPIED) }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Copy link: Amaka Eze' }));

    const field = await screen.findByRole<HTMLInputElement>('textbox', {
      name: 'Link for Amaka Eze',
    });
    expect(field.value).toBe(URL_ISSUED);
    expect(field.readOnly).toBe(true);
    expect(within(row()).getByText('Copied')).toBeDefined();
    expect(
      screen
        .getAllByRole('status')
        .some(
          (one) => one.textContent === 'The link could not be copied. Copy it from the link field.',
        ),
    ).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('spans a hand-held link row across the four columns in view while a panel is docked, and six when it closes (sc-102333)', async () => {
    signedIn();
    atDeskWidth();
    clipboard(() => Promise.reject(new Error('NotAllowedError')));
    await onRoster({
      'GET /api/events/ev_1/staff': plan({ ...AMAKA, link: 'none' }),
      'POST /api/events/ev_1/staff/st_1/link': () =>
        json({ url: URL_ISSUED, staff: entry('st_1', 'Amaka Eze', COPIED) }),
    });
    const span = () => document.querySelector('.rs-held-row td')?.getAttribute('colspan');

    fireEvent.click(await screen.findByRole('button', { name: 'Copy link: Amaka Eze' }));
    await screen.findByRole('textbox', { name: 'Link for Amaka Eze' });
    expect(span()).toBe('6');

    fireEvent.click(screen.getByRole('button', { name: 'Amaka Eze' }));
    await waitFor(() => expect(span()).toBe('4'));

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(span()).toBe('6'));
  });

  it('gives Job, Station and Shift way beside a Briefing panel, and spans a hand-held link across the three columns left (sc-102774)', async () => {
    signedIn();
    atDeskWidth();
    clipboard(() => Promise.reject(new Error('NotAllowedError')));
    await onRoster({
      'GET /api/events/ev_1/staff': plan({ ...AMAKA, link: 'none' }),
      'POST /api/events/ev_1/staff/st_1/link': () =>
        json({ url: URL_ISSUED, staff: entry('st_1', 'Amaka Eze', COPIED) }),
    });
    const span = () => document.querySelector('.rs-held-row td')?.getAttribute('colspan');

    fireEvent.click(await screen.findByRole('button', { name: 'Copy link: Amaka Eze' }));
    await screen.findByRole('textbox', { name: 'Link for Amaka Eze' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit the rules' }));
    await waitFor(() => expect(span()).toBe('3'));

    const heads = within(screen.getByRole('table', { name: 'Roster' })).getAllByRole(
      'columnheader',
    );
    expect(
      heads.filter((one) => !one.classList.contains('rs-beside')).map((one) => one.textContent),
    ).toEqual(['Name', 'Briefing', 'Link']);
    expect(document.querySelectorAll('.rs-table tbody tr:first-child .rs-beside')).toHaveLength(3);
    expect(
      cssRule(
        '.rs .mn-split:has(> .bf-panel) .rs-frame > .rs-table .rs-beside',
        ROSTER_CSS.slice(ROSTER_CSS.lastIndexOf('@media (width >= 80rem)')),
      ),
    ).toContain('display: none;');

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(span()).toBe('6'));
  });

  it('moves focus to the details’ Copy link after Mark as sent when the row’s column has given way (sc-102333)', async () => {
    signedIn();
    atDeskWidth();
    Object.defineProperty(HTMLElement.prototype, 'checkVisibility', {
      value(this: HTMLElement) {
        return !this.closest('.rs-table');
      },
      configurable: true,
    });
    const copy = { by: 'Folake Adeyemi', at: '2030-11-14T19:12:00+01:00', marked: false };
    const shift = {
      id: 'sh_1',
      startsAt: '2030-11-14T16:30:00+01:00',
      endsAt: '2030-11-14T21:00:00+01:00',
      cantMakeIt: false,
    };
    const changed = { ...AMAKA, link: 'none', shifts: [shift], briefing: 'changed' };
    await onRoster({
      'GET /api/events/ev_1/staff': plan({ ...changed, briefingCopy: copy }),
      'POST /api/events/ev_1/staff/st_1/briefing/sent': () =>
        json({
          staff: entry('st_1', 'Amaka Eze', {
            ...changed,
            briefingCopy: { ...copy, marked: true },
          }),
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Amaka Eze' }));
    fireEvent.click(
      within(row()).getByRole('button', { name: 'Mark as sent for the briefing: Amaka Eze' }),
    );

    await waitFor(() => expect(document.activeElement?.id).toBe('bf-fact-copy-st_1'));
    Reflect.deleteProperty(HTMLElement.prototype, 'checkVisibility');
  });

  it('copies nothing and keeps the status when no link can be issued', async () => {
    signedIn();
    const writeText = clipboard(() => Promise.resolve());
    await onRoster({
      'GET /api/events/ev_1/staff': plan({ ...AMAKA, link: 'none' }),
      'POST /api/events/ev_1/staff/st_1/link': () => problem('internal', 503),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Copy link: Amaka Eze' }));

    expect(
      await within(row()).findByText('That did not work. Try again in a moment.'),
    ).toBeDefined();
    expect(within(row()).getByText('No link yet')).toBeDefined();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('offers no Copy link to a person with no mobile number', async () => {
    signedIn();
    await onRoster({ 'GET /api/events/ev_1/staff': plan({}) });

    expect(await within(row()).findByText('Add a mobile number to send a link')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Copy link: Amaka Eze' })).toBeNull();
  });

  it('replaces a link after asking, Keep this link first, and the row reads No link yet', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': plan(SENT),
      'POST /api/events/ev_1/staff/st_1/link/replace': () =>
        json({ staff: entry('st_1', 'Amaka Eze', { ...AMAKA, link: 'none' }) }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Amaka Eze' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace link…' }));

    const dialog = screen.getByRole('alertdialog', { name: 'Replace Amaka’s link?' });
    expect(within(dialog).getByText('Their current link stops working now.')).toBeDefined();
    const [keep, replace] = within(dialog).getAllByRole('button');
    expect(keep?.textContent).toBe('Keep this link');
    expect(replace?.textContent).toBe('Replace link');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace link' }));

    await waitFor(() =>
      expect(sent.some((one) => one.line === 'POST /api/events/ev_1/staff/st_1/link/replace')).toBe(
        true,
      ),
    );
    expect(await within(row()).findByText('No link yet')).toBeDefined();
    expect(
      screen.getAllByText(
        'Amaka Eze’s link has been replaced. Copy link gives them a new one to send.',
      ),
    ).not.toHaveLength(0);
  });

  it('keeps the link when Keep this link is chosen, and returns focus to Replace link…', async () => {
    signedIn();
    const sent = await onRoster({ 'GET /api/events/ev_1/staff': plan(SENT) });

    fireEvent.click(await screen.findByRole('button', { name: 'Amaka Eze' }));
    const opener = screen.getByRole('button', { name: 'Replace link…' });
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Keep this link' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent.some((one) => one.line.endsWith('/link/replace'))).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe('The briefing on the Roster (sc-3917)', () => {
  const URL_ISSUED = 'https://soirely.com/w/7Gk2pQ9xVb4mT1sR8nLw3c';
  const SHIFT = {
    id: 'sh_1',
    startsAt: '2030-11-14T16:30:00+01:00',
    endsAt: '2030-11-14T21:00:00+01:00',
    cantMakeIt: false,
  };
  const ON = { mobile: '+2348031234567', link: 'none', shifts: [SHIFT] };
  const NIGHT = {
    pastAccess: false,
    clock: null,
    event: { id: 'ev_1', name: 'Adaeze and Tunde', timeZone: 'Africa/Lagos' },
    endsAt: '2030-11-15T02:00:00+01:00',
    station: 'Bar',
    job: 'Bartender',
    shift: {
      id: SHIFT.id,
      job: 'Bartender',
      startsAt: SHIFT.startsAt,
      endsAt: SHIFT.endsAt,
      cantMakeIt: false,
      changeable: true,
    },
    later: [],
    longEvent: false,
    organisation: 'Lumen Feiras',
    lead: null,
    timing: [],
    doorsAt: '2030-11-14T18:00:00+01:00',
    tables: null,
    checksIn: false,
    dishes: false,
    floor: false,
    whosHere: false,
    rules: 'Black shirts. Phones away on the floor.',
  };

  function plan(staff: unknown[], rules: string | null = null) {
    return () => json({ staff, jobs: [], shifts: [], stations: NO_STATIONS, rules });
  }

  function rowOf(name: string): HTMLElement {
    const tr = screen.getByRole('button', { name }).closest('tr');
    if (tr == null) throw new Error(`No row for ${name}`);

    return tr;
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('counts where everyone is, says who has nothing to send, and offers a send only to whom it can text (sc-95657)', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': plan([
        entry('st_1', 'Amaka Eze', { ...ON, briefing: 'read' }),
        entry('st_2', 'Bayo Ojo', { ...ON, briefing: 'changed' }),
        entry('st_3', 'Chidi Obi', { shifts: [SHIFT] }),
        entry('st_4', 'Dayo Ade'),
      ]),
    });

    const tally = await screen.findByRole('list', { name: 'Where the briefing is' });

    expect(
      within(tally)
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual(['Read1', 'Sent, not read0', 'Changed since sent1', 'Not sent2']);
    expect(within(rowOf('Chidi Obi')).getByText('No mobile number')).toBeDefined();
    expect(within(rowOf('Dayo Ade')).getByText('No shift, so nothing to send')).toBeDefined();
    expect(
      within(rowOf('Bayo Ojo')).getByRole('button', {
        name: 'Copy link for the briefing: Bayo Ojo',
      }),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Send the briefing/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Send to 1 changed' })).toBeDefined();
    expect(
      within(rowOf('Bayo Ojo')).getByRole('button', { name: 'Send again: Bayo Ojo' }),
    ).toBeDefined();
  });

  it('checks Send the briefing to {n}, sends it, and lists who is held for credits (sc-95657)', async () => {
    signedIn();
    const held = { ...ON, linkText: { state: 'held', until: null, briefing: true } };
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': plan([
        entry('st_1', 'Amaka Eze', ON),
        entry('st_2', 'Bayo Ojo', ON),
      ]),
      'POST /api/events/ev_1/briefing/texts/check': () =>
        json({
          people: 2,
          noMobile: 0,
          stopped: 0,
          messages: 1,
          credits: { used: 62, after: 0 },
          waitForCredits: 1,
          quiet: null,
          rates: 'sealed',
        }),
      'POST /api/events/ev_1/briefing/texts': () =>
        json({
          result: { sending: 1, held: 1, waits: 0, until: null, noMobile: 0, stopped: 0 },
          heldPeople: [{ id: 'st_2', fullName: 'Bayo Ojo' }],
          staff: [
            entry('st_1', 'Amaka Eze', {
              ...ON,
              linkText: { state: 'sending', until: null, briefing: true },
            }),
            entry('st_2', 'Bayo Ojo', held),
          ],
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Send the briefing to 2' }));
    const dialog = await screen.findByRole('dialog', { name: 'Check it before it goes' });
    expect(await within(dialog).findByText('2 people')).toBeDefined();
    expect(within(dialog).getByText('1 SMS message · 62 credits')).toBeDefined();
    expect(within(dialog).getByText('In total · 62 credits')).toBeDefined();
    expect(within(dialog).getByText('Credits after sending: 0.')).toBeDefined();
    expect(within(dialog).getByText('1 SMS message will wait for credits.')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send the briefing to 2' }));

    expect(await screen.findByText('Sent to 1.')).toBeDefined();
    expect(sent).toContainEqual({
      line: 'POST /api/events/ev_1/briefing/texts',
      body: { scope: 'unsent', rates: 'sealed' },
    });
    expect(screen.getByText('1 held: no credits.')).toBeDefined();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(rowOf('Bayo Ojo')).getAllByText('Held: no credits').length).toBeGreaterThan(0);
  });

  it('opens no check when nobody is left to text, and reads the roster again (sc-95657)', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': plan([entry('st_1', 'Amaka Eze', ON)]),
      'POST /api/events/ev_1/briefing/texts/check': () =>
        json({
          people: 0,
          noMobile: 0,
          stopped: 0,
          messages: 0,
          credits: { used: 0, after: 100 },
          waitForCredits: 0,
          quiet: null,
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Send the briefing to 1' }));

    const reads = () => sent.filter(({ line }) => line === 'GET /api/events/ev_1/staff').length;
    await waitFor(() => expect(reads()).toBe(2));
    expect(screen.queryByRole('dialog', { name: 'Check it before it goes' })).toBeNull();
  });

  it.each([
    ['Send the briefing to 1', 'none', '/briefing/texts', { scope: 'unsent', unpricedOnly: true }],
    ['Send again: Yoel Cruz', 'changed', '/staff/st_1/briefing/text', { unpricedOnly: true }],
  ])(
    'records why on the row when a check finds only people with no price: %s (sc-148721)',
    async (button, briefing, path, body) => {
      signedIn();
      const before = entry('st_1', 'Yoel Cruz', { ...ON, briefing });
      const after = {
        ...before,
        linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00',
        linkTextNotDeliveredReason: 'no_country_price',
      };
      const sent = await onRoster({
        'GET /api/events/ev_1/staff': plan([before]),
        [`POST /api/events/ev_1${path}/check`]: () =>
          json({
            people: 0,
            noMobile: 0,
            stopped: 0,
            messages: 0,
            credits: { used: 0, after: 100 },
            waitForCredits: 0,
            quiet: null,
            unpriced: 1,
            rates: null,
          }),
        [`POST /api/events/ev_1${path}`]: () =>
          json({
            result: { sending: 0, held: 0, waits: 0, until: null, noMobile: 0, stopped: 0 },
            heldPeople: [],
            staff: path === '/briefing/texts' ? [after] : after,
          }),
      });

      fireEvent.click(await screen.findByRole('button', { name: button }));

      expect(
        await within(rowOf('Yoel Cruz')).findByText(
          'Not delivered: texts cannot be sent to this country.',
        ),
      ).toBeDefined();
      expect(sent).toContainEqual({ line: `POST /api/events/ev_1${path}`, body });
      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: 'Check it before it goes' })).toBeNull(),
      );
    },
  );

  it('copies a person’s link from the briefing, then marks it as sent', async () => {
    signedIn();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const copy = { by: 'Folake Adeyemi', at: '2030-11-14T19:12:00+01:00', marked: false };
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': plan([
        entry('st_1', 'Amaka Eze', ON),
        entry('st_2', 'Bayo Ojo'),
      ]),
      'POST /api/events/ev_1/staff/st_1/briefing/link': () =>
        json({
          url: URL_ISSUED,
          staff: entry('st_1', 'Amaka Eze', { ...ON, link: 'copied', briefingCopy: copy }),
        }),
      'POST /api/events/ev_1/staff/st_1/briefing/sent': () =>
        json({
          staff: entry('st_1', 'Amaka Eze', {
            ...ON,
            link: 'sent',
            briefing: 'sent',
            briefingCopy: { ...copy, marked: true },
          }),
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Copy link' }));
    const panel = await screen.findByRole('complementary', { name: 'Copy a person’s link' });

    expect(within(panel).queryByText('Bayo Ojo')).toBeNull();
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Copy link for the briefing: Amaka Eze' }),
    );

    expect(
      await within(panel).findByText('Copied by Folake Adeyemi · 19:12 · not marked as sent'),
    ).toBeDefined();
    expect(writeText).toHaveBeenCalledWith(URL_ISSUED);
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Mark as sent for the briefing: Amaka Eze' }),
    );

    expect(await within(rowOf('Amaka Eze')).findByText('Sent, not read')).toBeDefined();
    expect(within(panel).getByText('Marked as sent by Folake Adeyemi · 19:12')).toBeDefined();
    expect(sent.map((one) => one.line)).toContain('POST /api/events/ev_1/staff/st_1/briefing/sent');
  });

  it('saves the house rules, counting from 1,800 characters and cutting a paste at 2,000', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': plan([entry('st_1', 'Amaka Eze', ON)]),
      'PUT /api/events/ev_1/briefing/rules': (body) =>
        json({ rules: (body as { rules: string }).rules.trim() }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Edit the rules' }));
    const panel = await screen.findByRole('complementary', { name: 'House rules' });

    expect(within(panel).getByText('No house rules yet.')).toBeDefined();
    fireEvent.click(within(panel).getByRole('button', { name: 'Edit the rules' }));
    const box = screen.getByRole('textbox', { name: 'House rules' });

    fireEvent.change(box, { target: { value: 'Ọ̀'.repeat(900) } });
    expect(screen.getByText('1,800 of 2,000 characters')).toBeDefined();
    fireEvent.change(box, { target: { value: 'Ọ̀'.repeat(1200) } });
    expect(screen.getByText('2,000 of 2,000 characters. That is the limit.')).toBeDefined();
    expect(box.getAttribute('aria-describedby')).toContain('bf-rules-cut');
    expect(document.getElementById('bf-rules-cut')?.textContent).toBe(
      'That was longer than 2,000 characters, so the end was left out.',
    );
    fireEvent.change(box, { target: { value: ' Black shirts. ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await within(panel).findByText('Saved. The rules are on everyone’s shift page now.'),
    ).toBeDefined();
    expect(screen.getByText('Black shirts.')).toBeDefined();
    expect(sent.find((one) => one.line.endsWith('/briefing/rules'))?.body).toEqual({
      rules: ' Black shirts. ',
    });
  });

  it('previews a person’s page with the rules, and lets anyone who can see the staff read but not edit them', async () => {
    signedIn();
    const sent = await onRoster(
      {
        'GET /api/events/ev_1/staff': plan(
          [entry('st_1', 'Amaka Eze', ON)],
          'Black shirts. Phones away on the floor.',
        ),
        'GET /api/events/ev_1/staff/st_1/preview': () => json(NIGHT),
      },
      ['events.read', 'staff.read'],
    );

    expect(
      await screen.findByText(
        'You can see the briefing. Sending it needs permission to manage staff.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Edit the rules' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Preview as' }));
    const page = await screen.findByRole('group', { name: 'Amaka Eze’s page' });

    expect(within(page).getByText('Before you start')).toBeDefined();
    expect(within(page).getByText('Black shirts. Phones away on the floor.')).toBeDefined();
    expect(sent.map((one) => one.line)).toContain('GET /api/events/ev_1/staff/st_1/preview');
  });

  it('previews their lead with no Call, since a preview offers nothing to do', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': plan([entry('st_1', 'Amaka Eze', ON)]),
      'GET /api/events/ev_1/staff/st_1/preview': () =>
        json({ ...NIGHT, lead: { name: 'Ifeoma Nduka', phone: '+2348031110001', floor: true } }),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Preview as' }));
    const page = await screen.findByRole('group', { name: 'Amaka Eze’s page' });

    expect(within(page).getByText('Ifeoma Nduka')).toBeDefined();
    expect(within(page).queryByRole('link')).toBeNull();
  });

  it('refuses the Roster without staff.read, with a way back to the event, under the crumb row and its one bell (sc-39509)', async () => {
    signedIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      new URL(String(input)).pathname === '/api/events/ev_1'
        ? json({ event: { ...EVENT, permissions: ['events.read'], phase: 'live' } })
        : json({}),
    );
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/staff/roster'] })}
      />,
    );

    const refusal = await screen.findByRole('alert');
    expect(within(refusal).getByText('You cannot see this event’s staff.')).toBeDefined();
    expect(
      within(refusal).getByRole('link', { name: 'Back to the event' }).getAttribute('href'),
    ).toBe('/app/events/ev_1');
    const bell = await screen.findByRole('button', { name: /^Notifications/ });
    expect(bell.closest('.ev-crumb-row')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: /^Notifications/ })).toHaveLength(1);
  });
});

describe('Shift notices and the reminder on the Roster (sc-4333)', () => {
  const SHIFT = {
    id: 'sh_1',
    startsAt: '2026-11-07T15:00:00+01:00',
    endsAt: '2026-11-07T23:00:00+01:00',
    cantMakeIt: false,
  };
  const REMINDER = {
    on: true,
    time: '10:00',
    next: { date: '2026-11-06', count: 2 },
    notBriefed: 1,
    unreachable: 1,
    sent: null,
    concluded: null,
    clockOutTexts: 0,
  };
  const roster = (staff: unknown[]) => () =>
    json({ staff, jobs: [], shifts: [], stations: NO_STATIONS, rules: null });

  it('takes send controls away when the staff topic delivers an End update', async () => {
    signedIn();
    const before = config();
    const sources = new Map<string, EndSource>();
    class EndSource {
      onmessage?: (event: MessageEvent<string>) => void;
      close = vi.fn();

      constructor(url: URL) {
        sources.set(url.searchParams.get('topic') ?? '', this);
      }
    }
    const plan = {
      staff: [
        entry('st_1', 'Amaka Eze', {
          mobile: '+2348031234567',
          briefing: 'changed',
          shifts: [SHIFT],
        }),
      ],
      jobs: [],
      shifts: [],
      stations: NO_STATIONS,
      rules: null,
    };
    let ended = false;
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    vi.stubGlobal('EventSource', EndSource);

    try {
      await onRoster({
        'GET /api/events/ev_1': () =>
          json({
            event: { ...EVENT, permissions: OWNER_PERMISSIONS, phase: ended ? 'finished' : 'live' },
          }),
        'GET /api/events/ev_1/staff': () => json(plan),
        'GET /api/events/ev_1/staff/reminder': () =>
          json({ ...REMINDER, concluded: ended ? 'ended' : null }),
        'POST /api/events/ev_1/staff/subscriptions': () =>
          json({ token: 'staff', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
      });
      const sendChanged = { name: 'Send to 1 changed' };
      const sendAgain = { name: 'Send again: Amaka Eze' };
      expect(await screen.findByRole('button', sendChanged)).toBeDefined();
      expect(screen.getByRole('button', sendAgain)).toBeDefined();
      const topic = realtimeTopic('EventStaff', 'ev_1');
      await waitFor(() => expect(sources.get(topic)?.onmessage).toBeTypeOf('function'));

      ended = true;
      act(() =>
        sources
          .get(topic)
          ?.onmessage?.(new MessageEvent('message', { data: JSON.stringify(plan) })),
      );

      expect(
        await screen.findByText('No reminder will be sent: the event has ended.'),
      ).toBeDefined();
      await waitFor(() => expect(screen.queryByRole('button', sendChanged)).toBeNull());
      expect(screen.queryByRole('button', sendAgain)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      __setConfig(before);
    }
  });

  it('adds the last-message line to the removal question once their briefing went and a push reaches them', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster([
        entry('st_1', 'Amaka Eze', { briefing: 'sent', inApp: true }),
        entry('st_2', 'Bayo Ade', { briefing: 'sent', inApp: false }),
      ]),
    });
    const line = 'gets one last message within 15 minutes to say so, and nothing after that.';

    fireEvent.click(await screen.findByRole('button', { name: 'Amaka Eze' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from the event' }));
    expect(screen.getByText(`Amaka Eze ${line}`)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Keep them' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bayo Ade' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from the event' }));
    expect(screen.queryByText(`Bayo Ade ${line}`)).toBeNull();
  });

  it('shows a waiting change under Briefing, and Told once it went', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster([
        entry('st_1', 'Amaka Eze', {
          briefing: 'changed',
          inApp: true,
          shifts: [SHIFT],
          notice: {
            state: 'waiting',
            goesAt: '2026-11-01T11:15:00+01:00',
            changes: [
              {
                kind: 'start_time',
                start: '2026-11-07T15:00:00+01:00',
                end: null,
                oldStart: '2026-11-07T17:00:00+01:00',
                oldEnd: null,
                new: null,
                old: null,
                count: 0,
                on: '2026-11-07T15:00:00+01:00',
                dated: false,
              },
            ],
          },
        }),
        entry('st_2', 'Bayo Ade', {
          briefing: 'sent',
          inApp: true,
          shifts: [SHIFT],
          notice: { state: 'told', at: '2026-11-01T11:15:00+01:00', channel: 'push', ending: null },
        }),
      ]),
    });

    expect(await screen.findByText('Goes at 11:15')).toBeDefined();
    expect(screen.getByText('Start 15:00 (was 17:00)')).toBeDefined();
    expect(screen.getByText('Edits before then go in the same message.')).toBeDefined();
    expect(screen.getByText(/^Told on .* at 11:15, by push\.$/)).toBeDefined();
  });

  it.each([
    ['Mark as sent', 'Mark as sent for the briefing: Amaka Eze', 'briefing/sent'],
    ['Copy link', 'Copy link for the briefing: Amaka Eze', 'briefing/link'],
  ])(
    'says the event is already over and reloads into the Finished state when %s is pressed on a page opened before it finished',
    async (_, pressed, path) => {
      signedIn();
      const copy = { by: 'Folake Adeyemi', at: '2026-11-01T10:12:00+01:00', marked: false };
      let staffReads = 0;
      let phase = 'live';
      const sent = await onRoster({
        'GET /api/events/ev_1': () =>
          json({ event: { ...EVENT, permissions: OWNER_PERMISSIONS, phase } }),
        'GET /api/events/ev_1/staff': () => {
          staffReads += 1;
          return roster([
            entry('st_1', 'Amaka Eze', {
              mobile: '+2348031110009',
              link: 'copied',
              briefing: 'changed',
              briefingCopy: copy,
              shifts: [SHIFT],
            }),
          ])();
        },
        [`POST /api/events/ev_1/staff/st_1/${path}`]: () => {
          phase = 'finished';
          return problem('event_concluded', 409);
        },
      });
      const readsBefore = staffReads;

      fireEvent.click(await screen.findByRole('button', { name: pressed }));

      await waitFor(() =>
        expect(document.getElementById('sv-over')?.textContent).toBe('This event is already over.'),
      );
      expect(screen.queryByText('That did not work. Try again in a moment.')).toBeNull();
      await waitFor(() => expect(staffReads).toBeGreaterThan(readsBefore));
      expect(sent.map((one) => one.line)).toContain(`POST /api/events/ev_1/staff/st_1/${path}`);
      await waitFor(() => expect(screen.queryByRole('button', { name: pressed })).toBeNull());
      expect(screen.queryByRole('button', { name: 'Edit the rules' })).toBeNull();
    },
  );

  it('shows the reminder card, and says the switch was not saved when it fails', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': roster([entry('st_1', 'Amaka Eze', { shifts: [SHIFT] })]),
      'GET /api/events/ev_1/staff/reminder': () => json(REMINDER),
      'PUT /api/events/ev_1/staff/reminder': () => problem('internal_error', 500),
    });

    expect(await screen.findByRole('heading', { name: 'Reminder the day before' })).toBeDefined();
    expect(screen.getByText(/^Next on .*, to 2 people as things stand\.$/)).toBeDefined();
    expect(
      screen.getByText('1 person has not had their briefing, so will not be reminded.'),
    ).toBeDefined();
    expect(screen.getByText('1 person can’t be reached.')).toBeDefined();

    fireEvent.click(
      screen.getByRole('switch', {
        name: 'Remind each person the day before their shift, and at the end of it if they are still clocked in',
      }),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Couldn’t save. The reminder is still on.',
    );
    expect(sent.find((one) => one.line === 'PUT /api/events/ev_1/staff/reminder')?.body).toEqual({
      on: false,
    });
  });

  it('shows only why no reminder goes once the event is called off', async () => {
    signedIn();
    await onRoster(
      {
        'GET /api/events/ev_1/staff': roster([entry('st_1', 'Amaka Eze', { shifts: [SHIFT] })]),
        'GET /api/events/ev_1/staff/reminder': () =>
          json({ ...REMINDER, next: null, concluded: 'called_off' }),
      },
      OWNER_PERMISSIONS,
      'finished',
    );

    expect(
      await screen.findByText('No reminder will be sent: the event has been called off.'),
    ).toBeDefined();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it("gives Station and Briefing way while a panel is docked, and shows the open person's Briefing in their details (sc-102333)", async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          staff: [entry('st_1', 'Sade Lawal')],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Sade Lawal' }));
    expect(document.querySelectorAll('.rs-table th.rs-gives')).toHaveLength(2);
    expect(document.querySelector('.rs-facts .bf-fact')).not.toBeNull();

    const docked = mediaBlock('(width >= 80rem)', ROSTER_CSS);
    expect(
      cssRule(
        '.rs .mn-split:has(> .mn-panel:not(.bf-panel)) .rs-frame > .rs-table .rs-gives',
        docked,
      ),
    ).toContain('display: none;');
    expect(cssRule('.rs .bf-fact .rs-link-acts', docked)).toContain('display: flex;');
  });
});

describe('Shift notices by text on the Roster (sc-96965)', () => {
  const SHIFT = {
    id: 'sh_1',
    startsAt: '2026-11-07T15:00:00+01:00',
    endsAt: '2026-11-07T23:00:00+01:00',
    cantMakeIt: false,
  };
  const REMINDER = {
    on: true,
    time: '10:00',
    next: { date: '2026-11-06', count: 3 },
    notBriefed: 0,
    unreachable: 1,
    sent: null,
    concluded: null,
    texts: { count: 2, credits: 124, short: 0 },
    clockOutTexts: 0,
  };
  const roster = (staff: unknown[]) => () =>
    json({ staff, jobs: [], shifts: [], stations: NO_STATIONS, rules: null });
  const text = { inApp: false, noticeReach: 'text', mobile: '+2348031110009', shifts: [SHIFT] };

  it('shows held for quiet hours, told by text, not delivered, Can’t be reached and the footnote', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster([
        entry('st_1', 'Amaka Eze', {
          ...text,
          briefing: 'changed',
          notice: { state: 'quiet', goesAt: '2026-11-02T09:00:00+01:00' },
        }),
        entry('st_2', 'Bayo Ade', {
          ...text,
          briefing: 'sent',
          notice: { state: 'told', at: '2026-11-01T11:15:00+01:00', channel: 'text', ending: null },
        }),
        entry('st_3', 'Chidi Obi', {
          ...text,
          briefing: 'changed',
          notice: { state: 'failed', reason: 'no_credits', code: null },
        }),
        entry('st_4', 'Dayo Bello', {
          inApp: false,
          noticeReach: 'none',
          briefing: 'sent',
          shifts: [SHIFT],
        }),
      ]),
      'GET /api/events/ev_1/staff/reminder': () => json(REMINDER),
    });

    expect(await screen.findByText('Held for quiet hours. Goes Monday at 09:00.')).toBeDefined();
    expect(screen.getByText(/^Told on .* at 11:15, by text\.$/)).toBeDefined();
    expect(screen.getByText('Not delivered: no credits left.')).toBeDefined();
    expect(
      within(screen.getByRole('list', { name: 'Where the briefing is' }))
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual([
      'Read0',
      'Sent, not read1',
      'Changed since sent2',
      'Not sent0',
      'Can’t be reached1',
    ]);
    expect(
      within(screen.getByRole('table', { name: 'Roster' })).getByText('Can’t be reached'),
    ).toBeDefined();
    expect(
      screen.getByText('Can’t be reached: no push notifications and no mobile number.'),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Once a person’s briefing has gone, changes to their shifts are sent to them automatically.',
      ),
    ).toBeDefined();
    expect(
      await screen.findByText('2 by text or WhatsApp, using 124 of your credits.'),
    ).toBeDefined();
  });

  it('warns of a shortfall in place of the cost line, with Add credits for billing.manage', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster([entry('st_1', 'Amaka Eze', { ...text })]),
      'GET /api/events/ev_1/staff/reminder': () =>
        json({ ...REMINDER, texts: { count: 2, credits: 62, short: 1 } }),
    });

    expect(
      await screen.findByText(
        '1 person will not get the reminder by text or WhatsApp: not enough credits. If they have the app, they still get it by push.',
      ),
    ).toBeDefined();
    expect(screen.queryByText(/using .* of your credits/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Add credits' }).getAttribute('href')).toBe(
      '/app/settings/plan-and-billing',
    );
    expect(screen.queryByRole('button', { name: 'Ask an owner' })).toBeNull();
  });

  it('offers Ask an owner to anyone without billing.manage, and says the owners were asked', async () => {
    signedIn(OWNER_PERMISSIONS.filter((one) => one !== 'billing.manage'));
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': roster([entry('st_1', 'Amaka Eze', { ...text })]),
      'GET /api/events/ev_1/staff/reminder': () =>
        json({ ...REMINDER, texts: { count: 2, credits: 0, short: 2 } }),
      'POST /api/orgs/org_1/credit-asks': () => json({ owners: 2 }),
    });

    expect(
      await screen.findByText(
        '2 people will not get the reminder by text or WhatsApp: not enough credits. If they have the app, they still get it by push.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Add credits' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));
    await waitFor(() =>
      expect(sent.map((one) => one.line)).toContain('POST /api/orgs/org_1/credit-asks'),
    );
  });

  it('says the end-of-shift reminder rides on the switch, and counts its texts under the shortfall, never once Finished (sc-12923)', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster([entry('st_1', 'Amaka Eze', { ...text })]),
      'GET /api/events/ev_1/staff/reminder': () =>
        json({ ...REMINDER, texts: { count: 2, credits: 62, short: 1 }, clockOutTexts: 3 }),
    });

    const ceiling = await screen.findByText(
      'Up to 3 reminders by text or WhatsApp at the end of shifts, only to people still clocked in.',
    );
    const shortfall = screen.getByText(/not enough credits/);
    expect(
      shortfall.compareDocumentPosition(ceiling) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByText(
        /Anyone still clocked in 15 minutes after their shift ends is also reminded once to clock out/,
      ),
    ).toBeDefined();
    expect(
      screen.getByRole('switch', {
        name: 'Remind each person the day before their shift, and at the end of it if they are still clocked in',
      }),
    ).toBeDefined();
  });

  it('leaves out the end-of-shift lines once the event is Finished (sc-12923)', async () => {
    signedIn();
    await onRoster(
      {
        'GET /api/events/ev_1/staff': roster([entry('st_1', 'Amaka Eze', { ...text })]),
        'GET /api/events/ev_1/staff/reminder': () =>
          json({ ...REMINDER, next: null, concluded: 'ended', clockOutTexts: 3 }),
      },
      OWNER_PERMISSIONS,
      'finished',
    );

    expect(await screen.findByText('No reminder will be sent: the event has ended.')).toBeDefined();
    expect(screen.queryByText(/reminders? by text or WhatsApp at the end of/)).toBeNull();
    expect(screen.queryByText(/Anyone still clocked in/)).toBeNull();
  });

  it('shows no footnote once the event is Finished', async () => {
    signedIn();
    await onRoster(
      {
        'GET /api/events/ev_1/staff': roster([entry('st_1', 'Amaka Eze', { ...text })]),
        'GET /api/events/ev_1/staff/reminder': () =>
          json({ ...REMINDER, next: null, concluded: 'ended' }),
      },
      OWNER_PERMISSIONS,
      'finished',
    );

    expect(await screen.findByText('No reminder will be sent: the event has ended.')).toBeDefined();
    expect(screen.queryByText(/changes to their shifts are sent to them automatically/)).toBeNull();
  });
});

describe('Texting each person their own link (sc-77904)', () => {
  const NUMBER = { mobile: '+2348031234567' };
  const CHECK = {
    people: 1,
    noMobile: 0,
    stopped: 0,
    messages: 1,
    credits: { used: 62, after: 1438 },
    waitForCredits: 0,
    quiet: null,
  };
  const RESULT = { sending: 1, held: 0, waits: 0, until: null, noMobile: 0, stopped: 0 };

  function roster(...staff: ReturnType<typeof entry>[]) {
    return () => json({ staff, jobs: [], shifts: [], stations: NO_STATIONS, rules: null });
  }

  function rowOf(name: string): HTMLElement {
    const tr = screen.getByRole('button', { name }).closest('tr');
    if (tr == null) throw new Error(`No row for ${name}`);

    return tr;
  }

  const said = (words: string) =>
    screen.getAllByRole('status').some((one) => one.textContent?.includes(words) === true);

  const PENDING_SUMMARY = 'Staff link texts are pending.';
  const SENT_SUMMARY = 'Next: nothing. Everyone with a number has been sent a link.';
  const BRIEFING_WAIT = { state: 'waits', until: '09:00', briefing: true };

  it.each([
    [
      'with a first Briefing text waiting',
      [entry('st_1', 'Amina Yusuf', { ...NUMBER, link: 'copied', linkText: BRIEFING_WAIT })],
      PENDING_SUMMARY,
    ],
    [
      'with a Briefing resend waiting',
      [entry('st_1', 'Amina Yusuf', { ...NUMBER, link: 'sent', linkText: BRIEFING_WAIT })],
      SENT_SUMMARY,
    ],
    [
      'with every numbered link sent or opened',
      [
        entry('st_1', 'Amina Yusuf', { ...NUMBER, link: 'opened' }),
        entry('st_2', 'Sade Lawal', { ...NUMBER, link: 'sent' }),
        entry('st_3', 'Chidi Obi'),
      ],
      SENT_SUMMARY,
    ],
    [
      'with a stopped number still owed a link',
      [
        entry('st_1', 'Amina Yusuf', { ...NUMBER, link: 'sent' }),
        entry('st_2', 'Sade Lawal', { ...NUMBER, link: 'shared', textsStopped: true }),
      ],
      null,
    ],
    ['without mobile numbers', [entry('st_1', 'Amina Yusuf')], null],
    ['when empty', [], null],
  ] as const)('shows the right zero-count summary %s', async (_case, people, summary) => {
    signedIn();
    await onRoster({ 'GET /api/events/ev_1/staff': roster(...people) });

    await screen.findByRole('heading', { level: 2, name: 'Roster' });
    expect(screen.queryByRole('button', { name: /^Text links to/ })).toBeNull();
    const shown = screen.queryAllByText(
      (text) => text === PENDING_SUMMARY || text === SENT_SUMMARY,
    );
    expect(shown.map((line) => line.textContent)).toEqual(summary == null ? [] : [summary]);
    expect(shown.every((line) => line.matches('.rs #rs-roster + .mn-sub'))).toBe(true);
    expect(cssRule('.rs #rs-roster + .mn-sub', ROSTER_CSS)).toContain('max-width: 35rem;');
  });

  it('counts only eligible people alongside a first Briefing text waiting', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster(
        entry('st_1', 'Amina Yusuf', { ...NUMBER, link: 'copied', linkText: BRIEFING_WAIT }),
        entry('st_2', 'Sade Lawal', { ...NUMBER, link: 'none' }),
      ),
    });
    expect(await screen.findByRole('button', { name: 'Text links to 1' })).toBeDefined();
    expect(screen.queryByText(PENDING_SUMMARY)).toBeNull();
    expect(screen.queryByText(SENT_SUMMARY)).toBeNull();
  });

  it('keeps the ordinary next step and hides texting controls with staff.read alone', async () => {
    const permissions = ['staff.read'];
    signedIn(permissions);
    await onRoster(
      {
        'GET /api/events/ev_1/staff': roster(
          entry('st_1', 'Amina Yusuf', { ...NUMBER, link: 'copied', linkText: BRIEFING_WAIT }),
          entry('st_2', 'Sade Lawal', { ...NUMBER, link: 'none' }),
        ),
      },
      permissions,
    );
    expect(
      await screen.findByText('Next: send a link to everyone who has not been sent one yet.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Text links to/ })).toBeNull();
    expect(screen.queryByText(PENDING_SUMMARY)).toBeNull();
    expect(screen.queryByText(SENT_SUMMARY)).toBeNull();
  });

  it('recomputes the header after a pending first link sends, fails or is withdrawn', async () => {
    signedIn();
    const before = config();
    const sources = new Map<string, StubSource>();
    class StubSource {
      onmessage?: (event: MessageEvent<string>) => void;

      constructor(url: URL) {
        sources.set(url.searchParams.get('topic') ?? '', this);
      }

      close = vi.fn();
    }
    const staffEntry = (more: Record<string, unknown>) =>
      entry('st_1', 'Amina Yusuf', { ...NUMBER, link: 'copied', ...more });
    const waiting = staffEntry({ linkText: BRIEFING_WAIT });
    const plan = (person: ReturnType<typeof entry>) => ({
      staff: [person],
      jobs: [],
      shifts: [],
      stations: NO_STATIONS,
      rules: null,
    });
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    vi.stubGlobal('EventSource', StubSource);

    try {
      await onRoster({
        'GET /api/events/ev_1/staff': () => json(plan(waiting)),
        'POST /api/events/ev_1/staff/subscriptions': () =>
          json({ token: 'staff', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
      });
      expect(await screen.findByText(PENDING_SUMMARY)).toBeDefined();
      const source = sources.get(realtimeTopic('EventStaff', 'ev_1'));
      expect(source?.onmessage).toBeTypeOf('function');
      const publish = (person: ReturnType<typeof entry>) =>
        act(() =>
          source?.onmessage?.(new MessageEvent('message', { data: JSON.stringify(plan(person)) })),
        );

      publish(staffEntry({ link: 'sent' }));
      expect(screen.getByText(SENT_SUMMARY)).toBeDefined();
      expect(screen.queryByText(PENDING_SUMMARY)).toBeNull();

      for (const outcome of [
        staffEntry({}),
        staffEntry({ linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00' }),
      ]) {
        publish(waiting);
        expect(screen.getByText(PENDING_SUMMARY)).toBeDefined();
        publish(outcome);
        expect(screen.getByRole('button', { name: 'Text links to 1' })).toBeDefined();
        expect(screen.queryByText(PENDING_SUMMARY)).toBeNull();
        expect(screen.queryByText(SENT_SUMMARY)).toBeNull();
      }
    } finally {
      vi.unstubAllGlobals();
      __setConfig(before);
    }
  });

  it('offers Text the link only with a number, texts not stopped and no text waiting', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster(
        entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' }),
        entry('st_2', 'Bayo Ojo'),
        entry('st_3', 'Chidi Obi', { ...NUMBER, link: 'none', textsStopped: true }),
        entry('st_4', 'Dupe Ade', {
          ...NUMBER,
          link: 'none',
          linkText: { state: 'held', until: null, briefing: false },
        }),
      ),
    });

    expect(await screen.findByRole('button', { name: 'Text the link: Amaka Eze' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Text the link: Bayo Ojo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Text the link: Chidi Obi' })).toBeNull();
    expect(within(rowOf('Chidi Obi')).getByText('Stopped texts')).toBeDefined();
    expect(
      within(rowOf('Chidi Obi')).getByRole('button', { name: 'Copy link: Chidi Obi' }),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Text the link: Dupe Ade' })).toBeNull();
    expect(within(rowOf('Dupe Ade')).getByText('Text held: no credits')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Text links to 1' })).toBeDefined();
  });

  it('shows neither button without staff.manage, nor once the event is finished', async () => {
    signedIn();
    await onRoster(
      {
        'GET /api/events/ev_1/staff': roster(
          entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' }),
        ),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'staff.manage'),
    );

    await screen.findByRole('button', { name: 'Amaka Eze' });
    expect(screen.queryByRole('button', { name: /^Text the link/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Text links to/ })).toBeNull();
  });

  it('counts Text links to {n} over No link yet, Copied and Shared, never Link sent', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster(
        entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' }),
        entry('st_2', 'Bayo Ojo', { ...NUMBER, link: 'copied' }),
        entry('st_3', 'Chidi Obi', { ...NUMBER, link: 'shared' }),
        entry('st_4', 'Dupe Ade', { ...NUMBER, link: 'sent' }),
        entry('st_5', 'Efe Ola', {
          ...NUMBER,
          link: 'none',
          linkText: { state: 'sending', until: null, briefing: false },
        }),
      ),
    });

    expect(await screen.findByRole('button', { name: 'Text links to 3' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Text the link: Dupe Ade' })).toBeDefined();
  });

  it('checks one text with its credits, Cancel beside the button’s own label, and Cancel sends nothing', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': roster(entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' })),
      'POST /api/events/ev_1/staff/st_1/link/text/check': () => json(CHECK),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Text the link: Amaka Eze' }));

    const dialog = await screen.findByRole('dialog', { name: 'Text the link to Amaka Eze?' });
    expect(within(dialog).getByText(/This text uses 62 credits\./)).toBeDefined();
    expect(within(dialog).getByText(/Credits after sending: 1,438\./)).toBeDefined();
    expect(within(dialog).getByRole('button', { name: 'Text the link' })).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/staff/st_1/link/text')).toBe(
      false,
    );
  });

  it('texts one link: Sending the link to {name}, the row reads Sending text…, and Text the link goes', async () => {
    signedIn();
    const sending = {
      ...NUMBER,
      link: 'none',
      linkText: { state: 'sending', until: null, briefing: false },
    };
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': roster(entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' })),
      'POST /api/events/ev_1/staff/st_1/link/text/check': () => json(CHECK),
      'POST /api/events/ev_1/staff/st_1/link/text': () =>
        json({ result: RESULT, staff: entry('st_1', 'Amaka Eze', sending) }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Text the link: Amaka Eze' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Text the link' }));

    expect(await within(rowOf('Amaka Eze')).findByText('Sending text…')).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/staff/st_1/link/text')).toBe(
      true,
    );
    expect(said('Sending the link to Amaka Eze.')).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Text the link: Amaka Eze' })).toBeNull();
  });

  it('never says it is sending a link that has no price: it says the row’s line (sc-148721)', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster(entry('st_1', 'Yoel Cruz', { ...NUMBER, link: 'none' })),
      'POST /api/events/ev_1/staff/st_1/link/text/check': () =>
        json({ ...CHECK, people: 0, messages: 0, unpriced: 1 }),
      'POST /api/events/ev_1/staff/st_1/link/text': () =>
        json({
          result: { ...RESULT, sending: 0 },
          staff: entry('st_1', 'Yoel Cruz', {
            ...NUMBER,
            link: 'none',
            linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00',
            linkTextNotDeliveredReason: 'no_country_price',
          }),
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Text the link: Yoel Cruz' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Text the link' }));

    await waitFor(() =>
      expect(said('Not delivered: texts cannot be sent to this country.')).toBe(true),
    );
    expect(said('Sending the link to Yoel Cruz.')).toBe(false);
  });

  it('opens no check for Text links to {n} when only people with no price are owed one, and their rows say why (sc-148721)', async () => {
    signedIn();
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': roster(entry('st_1', 'Yoel Cruz', { ...NUMBER, link: 'none' })),
      'POST /api/events/ev_1/staff/link-texts/check': () =>
        json({ ...CHECK, people: 0, messages: 0, unpriced: 1 }),
      'POST /api/events/ev_1/staff/link-texts': () =>
        json({
          result: { ...RESULT, sending: 0 },
          staff: [
            entry('st_1', 'Yoel Cruz', {
              ...NUMBER,
              link: 'none',
              linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00',
              linkTextNotDeliveredReason: 'no_country_price',
            }),
          ],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Text links to 1' }));

    expect(
      await within(rowOf('Yoel Cruz')).findByText(
        'Not delivered: texts cannot be sent to this country.',
      ),
    ).toBeDefined();
    expect(sent).toContainEqual({
      line: 'POST /api/events/ev_1/staff/link-texts',
      body: { unpricedOnly: true },
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByText('Next: send a link to everyone who has not been sent one yet.'),
    ).toBeDefined();
    expect(screen.queryByText(SENT_SUMMARY)).toBeNull();
  });

  it('says a held or waiting text with its own line, full stop and all', async () => {
    signedIn();
    const waits = {
      ...NUMBER,
      link: 'none',
      linkText: { state: 'waits', until: '09:00', briefing: false },
    };
    await onRoster({
      'GET /api/events/ev_1/staff': roster(entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' })),
      'POST /api/events/ev_1/staff/st_1/link/text/check': () => json(CHECK),
      'POST /api/events/ev_1/staff/st_1/link/text': () =>
        json({
          result: { ...RESULT, sending: 0, waits: 1, until: '09:00' },
          staff: entry('st_1', 'Amaka Eze', waits),
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Text the link: Amaka Eze' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Text the link' }),
    );

    expect(
      await within(rowOf('Amaka Eze')).findByText('Text waits until 09:00, their time'),
    ).toBeDefined();
    expect(said('Text waits until 09:00, their time.')).toBe(true);
  });

  it('keeps the check open when the press is refused, and says so', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster(entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' })),
      'POST /api/events/ev_1/staff/st_1/link/text/check': () => json(CHECK),
      'POST /api/events/ev_1/staff/st_1/link/text': () => problem('conflict', 409),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Text the link: Amaka Eze' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Text the link' }));

    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'That did not work. Try again in a moment.',
    );
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(within(rowOf('Amaka Eze')).queryByText('Sending text…')).toBeNull();
  });

  it('checks Text links to {n} with who is passed by, the credits, and the wait lines', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster(
        entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' }),
        entry('st_2', 'Bayo Ojo', { ...NUMBER, link: 'copied' }),
      ),
      'POST /api/events/ev_1/staff/link-texts/check': () =>
        json({
          ...CHECK,
          people: 2,
          noMobile: 1,
          stopped: 2,
          credits: { used: 62, after: 0 },
          waitForCredits: 1,
          quiet: { people: 2, until: '09:00' },
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Text links to 2' }));

    const dialog = await screen.findByRole('dialog', { name: 'Text links to 2 people?' });
    expect(
      within(dialog).getByText(
        'Each gets a text with their own link. Links sent before keep working.',
      ),
    ).toBeDefined();
    expect(within(dialog).getByText('1 has no mobile number.')).toBeDefined();
    expect(within(dialog).getByText('2 have stopped texts.')).toBeDefined();
    expect(within(dialog).getByText('Texts use 62 credits.')).toBeDefined();
    expect(within(dialog).queryByText(/Credits after sending/)).toBeNull();
    expect(within(dialog).getByText('1 SMS message will wait for credits.')).toBeDefined();
    expect(within(dialog).getByRole('link', { name: 'Add credits' })).toBeDefined();
    expect(
      within(dialog).getByText('Texts to 2 people wait until 09:00, their time.'),
    ).toBeDefined();
    const [cancel, go] = within(dialog)
      .getAllByRole('button')
      .filter((one) => ['Cancel', 'Text links to 2'].includes(one.textContent ?? ''));
    expect(cancel?.textContent).toBe('Cancel');
    expect(go?.textContent).toBe('Text links to 2');
  });

  it('texts everyone owed: the result counts each person once and the roster says the texts are pending', async () => {
    signedIn();
    const sending = {
      ...NUMBER,
      link: 'none',
      linkText: { state: 'sending', until: null, briefing: false },
    };
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': roster(
        entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' }),
        entry('st_2', 'Bayo Ojo', { ...NUMBER, link: 'copied' }),
        entry('st_3', 'Chidi Obi', { ...NUMBER, link: 'none' }),
        entry('st_4', 'Dupe Ade', { ...NUMBER, link: 'none' }),
      ),
      'POST /api/events/ev_1/staff/link-texts/check': () =>
        json({ ...CHECK, people: 4, rates: 'sealed' }),
      'POST /api/events/ev_1/staff/link-texts': () =>
        json({
          result: { sending: 2, held: 1, waits: 1, until: '09:00', noMobile: 1, stopped: 1 },
          staff: [
            entry('st_1', 'Amaka Eze', sending),
            entry('st_2', 'Bayo Ojo', { ...sending, link: 'copied' }),
            entry('st_3', 'Chidi Obi', {
              ...NUMBER,
              link: 'none',
              linkText: { state: 'held', until: null, briefing: false },
            }),
            entry('st_4', 'Dupe Ade', {
              ...NUMBER,
              link: 'none',
              linkText: { state: 'waits', until: '09:00', briefing: false },
            }),
          ],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Text links to 4' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Text links to 4' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toContainEqual({
      line: 'POST /api/events/ev_1/staff/link-texts',
      body: { rates: 'sealed' },
    });
    expect(
      said(
        'Sending to 2 people. 1 has no mobile number. 1 has stopped texts. 1 held: no credits. 1 waits until 09:00, their time.',
      ),
    ).toBe(true);
    expect(screen.getAllByText('Sending text…')).toHaveLength(2);
    expect(within(rowOf('Chidi Obi')).getByText('Text held: no credits')).toBeDefined();
    expect(within(rowOf('Dupe Ade')).getByText('Text waits until 09:00, their time')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Text links to/ })).toBeNull();
    expect(screen.getByText(PENDING_SUMMARY)).toBeDefined();
    expect(screen.queryByText(SENT_SUMMARY)).toBeNull();
  });

  it('reads Text not delivered with its time, and offers Text the link again', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster(
        entry('st_1', 'Amaka Eze', {
          ...NUMBER,
          link: 'none',
          linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00',
        }),
      ),
    });

    const line = await within(rowOf('Amaka Eze')).findByText('Text not delivered · 19:12');
    expect(line.classList.contains('is-broken')).toBe(true);
    expect(screen.getByRole('button', { name: 'Text the link: Amaka Eze' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Text links to 1' })).toBeDefined();
  });

  it.each([
    ['no_country_price', 'Not delivered: texts cannot be sent to this country.', false],
    ['no_reason_given', 'Not delivered: no reason given.', true],
  ])('says why a text with no price never went, with Copy link: %s', async (reason, said, owed) => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': roster(
        entry('st_1', 'Amaka Eze', {
          ...NUMBER,
          link: 'none',
          linkTextNotDeliveredAt: '2030-11-14T19:12:00+01:00',
          linkTextNotDeliveredReason: reason,
        }),
      ),
    });

    const line = await within(rowOf('Amaka Eze')).findByText(said);
    expect(line.classList.contains('is-broken')).toBe(true);
    expect(screen.getByRole('button', { name: 'Copy link: Amaka Eze' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Text links to 1' }) != null).toBe(owed);
  });

  it('keeps Copy link, Mark as sent and Replace link working beside Text the link', async () => {
    signedIn();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(() => Promise.resolve()) },
      configurable: true,
    });
    const copied = {
      ...NUMBER,
      link: 'copied',
      linkBy: 'Folake Adeyemi',
      linkAt: '2030-11-14T19:12:00+01:00',
    };
    const sent = await onRoster({
      'GET /api/events/ev_1/staff': roster(entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' })),
      'POST /api/events/ev_1/staff/st_1/link': () =>
        json({ url: 'https://soirely.com/w/abc', staff: entry('st_1', 'Amaka Eze', copied) }),
      'POST /api/events/ev_1/staff/st_1/link/sent': () =>
        json({ staff: entry('st_1', 'Amaka Eze', { ...copied, link: 'sent' }) }),
      'POST /api/events/ev_1/staff/st_1/link/replace': () =>
        json({ staff: entry('st_1', 'Amaka Eze', { ...NUMBER, link: 'none' }) }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Copy link: Amaka Eze' }));
    expect(await within(rowOf('Amaka Eze')).findByText('Copied')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Text the link: Amaka Eze' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent: Amaka Eze' }));
    expect(await within(rowOf('Amaka Eze')).findByText('Link sent')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Amaka Eze' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace link…' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Replace link' }),
    );
    expect(await within(rowOf('Amaka Eze')).findByText('No link yet')).toBeDefined();
    expect(
      ['/link', '/link/sent', '/link/replace'].every((path) =>
        sent.some((one) => one.line === `POST /api/events/ev_1/staff/st_1${path}`),
      ),
    ).toBe(true);
    Reflect.deleteProperty(navigator, 'clipboard');
  });
});

/** Read as the next focus lands: jsdom, unlike a browser, moves the selection to whatever takes focus. */
function caretsLeftIn(from: Node | null): () => number[] {
  const seen: number[] = [];
  window.getSelection()?.collapse(from);
  document.addEventListener('focusin', () => seen.push(window.getSelection()?.rangeCount ?? 0), {
    once: true,
  });

  return () => seen;
}

/** The heading Close reveals, there before Close is pressed: Orca drops the focus of one added as it takes focus (sc-222947). */
function waitingHeading(): HTMLElement {
  const heading = screen.getByRole('heading', { name: 'Staff details were erased' });
  expect(heading.closest('.visually-hidden')?.querySelector('a, button')).toBeNull();

  return heading;
}

describe('The Roster once the event’s staffing is erased (sc-206777)', () => {
  it('says who worked was erased, never that nobody is on the staff, and adds nobody', async () => {
    signedIn();
    await onRoster({
      'GET /api/events/ev_1/staff': () =>
        json({
          erased: true,
          staff: [],
          jobs: [],
          shifts: [],
          stations: NO_STATIONS,
          rules: null,
        }),
    });

    expect(await screen.findByRole('heading', { name: 'Staff details were erased' })).toBeDefined();
    expect(screen.queryByText('Nobody on the staff yet')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Add/u })).toBeNull();
  });

  it.each(['Add', 'Edit'])(
    '%s from a stale page is refused, then Close shows the roster erased (sc-210538)',
    async (way) => {
      signedIn();
      let gone = false;
      const refuse = () => {
        gone = true;

        return problem('staffing_erased', 409);
      };
      const plan = { jobs: [], shifts: [], stations: NO_STATIONS, rules: null };
      const sent = await onRoster(
        {
          'GET /api/events/ev_1/staff': () =>
            json(
              gone
                ? { ...plan, erased: true, staff: [] }
                : { ...plan, staff: [entry('kunle', 'Kunle Ajayi')] },
            ),
          'POST /api/events/ev_1/staff': refuse,
          'PUT /api/events/ev_1/staff/kunle': refuse,
          'PATCH /api/events/ev_1/staff/kunle': refuse,
        },
        OWNER_PERMISSIONS,
        'finished',
      );

      if (way === 'Add')
        fireEvent.click(await screen.findByRole('button', { name: 'Add a person' }));
      else {
        fireEvent.click(await screen.findByRole('button', { name: 'Kunle Ajayi' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
      }
      const name = document.getElementById('rs-f-name') as HTMLInputElement;
      fireEvent.change(name, { target: { value: 'Funmi Bakare' } });
      const form = name.closest('aside') as HTMLElement;
      fireEvent.click(form.querySelector('.mn-panel-foot .is-primary') as HTMLElement);

      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe('Not saved. This event’s staff details were erased.');
      expect(document.activeElement).toBe(alert);
      const refused = screen.getByRole('complementary', {
        name: way === 'Add' ? 'Add a person' : 'Edit',
      });
      expect(refused.querySelectorAll('input, select')).toHaveLength(0);
      expect(refused.textContent).not.toMatch(/Funmi|Kunle/u);
      const live = [
        ...document.querySelectorAll<HTMLButtonElement>('.mn-list button:not(:disabled)'),
      ];
      expect(live.map((one) => one.textContent)).toEqual([]);
      const closes = within(refused).getAllByRole('button', { name: 'Close' });
      expect(within(refused).getAllByRole('button')).toEqual(closes);
      const waiting = waitingHeading();
      const carets = caretsLeftIn(refused.parentElement);
      fireEvent.click(closes.at(-1) as HTMLElement);

      await waitFor(() => expect(document.activeElement).toBe(waiting));
      expect(waiting.closest('.visually-hidden')).toBeNull();
      expect(waiting.closest('section')?.querySelector('a')?.textContent).toBe('Hours worked');
      expect(carets()).toEqual([0]);
      expect(document.body.textContent).not.toMatch(/Kunle Ajayi|Funmi Bakare/u);
      expect(sent.filter((one) => /^(POST|PUT|PATCH) .*\/staff/u.test(one.line))).toHaveLength(1);
    },
  );
});

describe('The staffing erased while the Roster is open (sc-213640)', () => {
  const NOTICE = 'Not saved. This event’s staff details were erased.';
  const ERASED = 'Staff details were erased';
  const NOTHING = { jobs: [], shifts: [], stations: NO_STATIONS, rules: null };
  const KUNLE = entry('kunle', 'Kunle Ajayi', { mobile: '+447700900123', link: 'none' });
  const OPEN = { ...NOTHING, staff: [KUNLE] };
  const GONE = { ...NOTHING, erased: true, staff: [] };
  const before = config();

  class Hub {
    static topics = new Map<string, Hub>();
    onopen?: () => void;
    onmessage?: (event: MessageEvent<string>) => void;
    close = vi.fn();

    constructor(url: URL) {
      Hub.topics.set(url.searchParams.get('topic') ?? '', this);
    }
  }

  const hub = () => Hub.topics.get(realtimeTopic('EventStaff', 'ev_1'));

  afterEach(async () => {
    Hub.topics.clear();
    vi.unstubAllGlobals();
    __setConfig(before);
    await i18next.changeLanguage('en');
  });

  async function opened(answers: Record<string, Answer> = {}) {
    signedIn();
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    vi.stubGlobal('EventSource', Hub);
    let plan: object = OPEN;
    const sent = await onRoster(
      {
        'GET /api/events/ev_1/staff': () => json(plan),
        'POST /api/events/ev_1/staff/subscriptions': () =>
          json({ token: 'staff', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
        ...answers,
      },
      OWNER_PERMISSIONS,
      'finished',
    );
    await screen.findByRole('button', { name: 'Kunle Ajayi' });
    await waitFor(() => expect(hub()?.onmessage).toBeTypeOf('function'));

    return {
      saves: () => sent.filter((one) => /^(POST|PUT|PATCH) .*\/staff(\/kunle)?$/u.test(one.line)),
      push: (next: object) => {
        plan = next;
        act(() => hub()?.onmessage?.(new MessageEvent('message', { data: JSON.stringify(next) })));
      },
      reconnect: async (next: object) => {
        plan = next;
        await act(async () => hub()?.onopen?.());
      },
    };
  }

  const field = (name = 'name') => document.getElementById(`rs-f-${name}`) as HTMLInputElement;
  const type = (value: string, name = 'name') =>
    fireEvent.change(field(name), { target: { value } });
  const panel = (name: string) => screen.getByRole('complementary', { name });

  async function openForm(way: string) {
    if (way === 'Add a person') fireEvent.click(screen.getByRole('button', { name: way }));
    else {
      fireEvent.click(screen.getByRole('button', { name: 'Kunle Ajayi' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    }
    field().focus();
  }

  async function erasedWithFocus() {
    const heading = await screen.findByRole('heading', { name: ERASED });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(heading.closest('.visually-hidden')).toBeNull();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(document.body.textContent).not.toMatch(/Kunle|Funmi/u);
  }

  it.each([
    ['Add a person', 'push'],
    ['Add a person', 'reconnect'],
    ['Edit', 'push'],
    ['Edit', 'reconnect'],
  ] as const)('says a changed %s draft was lost on a %s, until Close', async (way, trigger) => {
    const roster = await opened();
    await openForm(way);
    type('Funmi Bakare');
    type('funmi@example.com', 'email');
    await roster[trigger](GONE);

    const notice = await within(panel(way)).findByRole('alert');
    expect(notice.textContent).toBe(NOTICE);
    expect(document.activeElement).toBe(notice);
    expect(notice.getAttribute('aria-live')).toBe('off');
    expect(panel(way).querySelectorAll('input, select')).toHaveLength(0);
    expect(screen.queryByRole('table')).toBeNull();
    const waiting = waitingHeading();
    expect(document.body.textContent).not.toMatch(/Kunle|Funmi|funmi/u);

    await roster.reconnect(GONE);
    expect(document.activeElement).toBe(within(panel(way)).getByRole('alert'));

    fireEvent.click(within(panel(way)).getAllByRole('button', { name: 'Close' }).at(-1)!);
    await erasedWithFocus();
    expect(document.activeElement).toBe(waiting);
    expect(roster.saves()).toEqual([]);
  });

  it('counts a changed country as a change', async () => {
    const roster = await opened();
    await openForm('Add a person');
    const country = panel('Add a person').querySelector('select') as HTMLSelectElement;
    const other = [...country.options].find((one) => one.value !== country.value)!;
    fireEvent.change(country, { target: { value: other.value } });
    roster.push(GONE);

    expect(within(panel('Add a person')).getByRole('alert').textContent).toBe(NOTICE);
  });

  it.each(['Add a person', 'Edit'])('says nothing of an untouched %s', async (way) => {
    const roster = await opened();
    await openForm(way);
    roster.push(GONE);

    await erasedWithFocus();
  });

  it.each(['Add a person', 'Edit'])('says nothing of a %s changed and put back', async (way) => {
    const roster = await opened();
    await openForm(way);
    const was = field().value;
    type('Funmi Bakare');
    type(was);
    roster.push(GONE);

    await erasedWithFocus();
  });

  it('says nothing with no form open, or once a changed form was cancelled', async () => {
    const roster = await opened();
    await openForm('Add a person');
    type('Funmi Bakare');
    fireEvent.click(within(panel('Add a person')).getByRole('button', { name: 'Cancel' }));
    screen.getByRole('button', { name: 'Kunle Ajayi' }).focus();
    roster.push(GONE);

    await erasedWithFocus();
  });

  it.each([
    ['Add a person', 'Funmi Bakare', NOTICE],
    ['Edit', 'Funmi Bakare', NOTICE],
    ['Add a person', '', ERASED],
  ])('leaves the focus on a Staff tab the update keeps (%s, %s)', async (way, typed, shown) => {
    const roster = await opened();
    await openForm(way);
    type(typed);
    const tab = screen.getByRole('link', { name: 'Jobs and shifts' });
    tab.focus();
    roster.push(GONE);

    expect(await screen.findByText(shown)).toBeDefined();
    await new Promise((done) => window.setTimeout(done, 150));
    expect(document.activeElement).toBe(tab);
    expect(screen.queryByRole('alert')?.hasAttribute('aria-live') ?? false).toBe(false);
  });

  it.each(
    ['Add a person', 'Edit'].flatMap((way) =>
      ['notice', 'Close', 'Stations'].flatMap((held) =>
        (['push', 'reconnect'] as const).map((trigger) => [way, held, trigger] as const),
      ),
    ),
  )(
    'keeps the same refused %s until Close, the focus on %s, over a %s (sc-219329)',
    async (way, held, trigger) => {
      const roster = await opened({
        'POST /api/events/ev_1/staff': () => problem('staffing_erased', 409),
        'PUT /api/events/ev_1/staff/kunle': () => problem('staffing_erased', 409),
      });
      await openForm(way);
      type('Funmi Bakare');
      fireEvent.click(document.querySelector('.mn-panel-foot .is-primary') as HTMLElement);
      const notice = await screen.findByRole('alert');
      expect(notice.textContent).toBe(NOTICE);
      await waitFor(() => expect(document.activeElement).toBe(notice));
      expect(screen.getByRole('table')).toBeDefined();

      const closeButton = within(panel(way)).getAllByRole('button', { name: 'Close' }).at(-1)!;
      const holder = {
        notice,
        Close: closeButton,
        Stations: screen.getByRole('link', { name: 'Stations' }),
      }[held]!;
      holder.focus();
      const focused = vi.fn();
      document.addEventListener('focusin', focused);
      await roster[trigger](GONE);
      await waitFor(() => expect(screen.queryByRole('table')).toBeNull());
      await new Promise((done) => window.setTimeout(done, 150));
      document.removeEventListener('focusin', focused);

      expect(focused).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(holder);
      expect(within(panel(way)).getByRole('alert')).toBe(notice);
      expect(notice.getAttribute('aria-live')).toBe('off');
      const waiting = waitingHeading();
      expect(document.body.textContent).not.toMatch(/Kunle|Funmi/u);

      await roster.reconnect(GONE);
      expect(within(panel(way)).getByRole('alert')).toBe(notice);
      const carets = caretsLeftIn(panel(way).parentElement);
      fireEvent.click(closeButton);
      await erasedWithFocus();
      expect(document.activeElement).toBe(waiting);
      expect(carets()).toEqual([0]);
      expect(roster.saves()).toHaveLength(1);
    },
  );

  it('keeps one notice when the save is refused after the update has taken the form', async () => {
    let answer: (response: Response) => void = () => undefined;
    const roster = await opened({
      'POST /api/events/ev_1/staff': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    await openForm('Add a person');
    type('Funmi Bakare');
    fireEvent.click(within(panel('Add a person')).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(roster.saves()).toHaveLength(1));
    roster.push(GONE);
    const notice = within(panel('Add a person')).getByRole('alert');
    await act(async () => answer(problem('staffing_erased', 409)));

    expect(within(panel('Add a person')).getByRole('alert')).toBe(notice);
  });

  it.each(['Add a person', 'Edit'])(
    'puts away a refused %s and shows the Roster when Close reads a plan that is not erased (sc-222947)',
    async (way) => {
      const refuse = () => problem('staffing_erased', 409);
      const roster = await opened({
        'POST /api/events/ev_1/staff': refuse,
        'PUT /api/events/ev_1/staff/kunle': refuse,
      });
      await openForm(way);
      type('Funmi Bakare');
      const form = document.getElementById('rs-f-name')?.closest('aside') as HTMLElement;
      fireEvent.click(form.querySelector('.mn-panel-foot .is-primary') as HTMLElement);
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe(NOTICE);
      waitingHeading();

      const refused = alert.closest('aside') as HTMLElement;
      fireEvent.click(within(refused).getAllByRole('button', { name: 'Close' }).at(-1)!);

      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
      );
      expect(screen.queryByText(NOTICE)).toBeNull();
      expect(screen.queryByRole('heading', { name: ERASED })).toBeNull();
      expect(document.getElementById('rs-f-name')).toBeNull();
      expect(screen.getByRole('button', { name: 'Kunle Ajayi' })).toBeDefined();
      expect(roster.saves()).toHaveLength(1);
    },
  );

  it('never draws the people back when an earlier press is answered after the erasure', async () => {
    let answer: (response: Response) => void = () => undefined;
    let reread: () => Response | Promise<Response> = () => json(OPEN);
    const roster = await opened({
      'GET /api/events/ev_1/staff': () => reread(),
      'PUT /api/events/ev_1/staff/kunle': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    await openForm('Edit');
    type('Kunle Bakare');
    fireEvent.click(
      panel('Edit Kunle Ajayi').querySelector('.mn-panel-foot .is-primary') as HTMLElement,
    );
    await waitFor(() => expect(roster.saves()).toHaveLength(1));
    reread = () => new Promise<Response>(() => undefined);
    roster.push(GONE);
    await act(async () =>
      answer(json({ staff: { ...KUNLE, fullName: 'Kunle Bakare' }, member: null })),
    );

    expect(within(panel('Edit')).getByRole('alert').textContent).toBe(NOTICE);
    expect(document.body.textContent).not.toMatch(/Kunle/u);
  });

  it('keeps the draft over an ordinary update, and still adds the person', async () => {
    const roster = await opened({
      'POST /api/events/ev_1/staff': () =>
        json({ staff: entry('st_2', 'Funmi Bakare'), member: null }, 201),
    });
    await openForm('Add a person');
    type('Funmi Bakare');
    roster.push({ ...OPEN, staff: [KUNLE, entry('st_3', 'Amina Yusuf')] });
    expect(screen.getByRole('button', { name: 'Amina Yusuf' })).toBeDefined();
    expect(field().value).toBe('Funmi Bakare');
    fireEvent.click(within(panel('Add a person')).getByRole('button', { name: 'Add' }));

    expect(await screen.findAllByText('Funmi Bakare added to the roster.')).toHaveLength(2);
    expect(roster.saves()).toHaveLength(1);
  });

  it.each([
    ['es', es],
    ['fr', fr],
    ['pt', pt],
  ])('says it in %s', async (locale, words) => {
    const roster = await opened();
    await openForm('Edit');
    type('Funmi Bakare');
    await act(async () => {
      await i18next.changeLanguage(locale);
    });
    roster.push(GONE);

    const lost = panel(words.roster.edit);
    expect(within(lost).getByRole('alert').textContent).toBe(words.staffErased.notSaved);
    fireEvent.click(within(lost).getAllByRole('button', { name: words.jobs.close }).at(-1)!);
    expect(await screen.findByRole('heading', { name: words.staffErased.title })).toBeDefined();
  });
});
