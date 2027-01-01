import type { HowServiceWentRead } from '@soirely/domain';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { cssRule, stylesheet } from '../../../test-styles.ts';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2026-11-28T17:00:00+01:00',
  endsAt: '2026-11-29T02:00:00+01:00',
  timeZone: 'Africa/Lagos',
  dayCount: 1,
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

const figures = { tables: 5, served: 38, trays: 31, done: 4, declined: 1 };

const idle = { tables: 1, served: 0, trays: 0, done: 0, declined: 0 };

const READ: HowServiceWentRead = {
  startedAt: '2026-11-28T19:32:00+01:00',
  endedAt: '2026-11-28T22:05:00+01:00',
  staffErased: false,
  guestsErased: false,
  firstDay: '2026-11-28',
  courses: [
    {
      id: 'c1',
      name: 'Mains',
      firedAt: '2026-11-28T20:10:00+01:00',
      firstServedAt: '2026-11-28T20:24:00+01:00',
      lastServedAt: '2026-11-28T21:02:00+01:00',
      served: 107,
      due: 109,
      medianWait: 1370,
      longestWait: 3090,
      tablesBehind: 5,
    },
    {
      id: 'c2',
      name: 'Coffee',
      firedAt: null,
      firstServedAt: null,
      lastServedAt: null,
      served: 0,
      due: 0,
      medianWait: null,
      longestWait: null,
      tablesBehind: 0,
    },
  ],
  sentBack: [
    {
      course: { id: 'c1', name: 'Mains' },
      bringAfter: 4,
      toFollow: 3,
      wrongDish: 2,
      notRight: 1,
      dropped: 0,
      allergyConcern: 1,
    },
  ],
  kitchen: [
    {
      course: { id: 'c1', name: 'Mains' },
      items: [{ name: null, station: 'Pass', times: 2, longest: 860, held: 11 }],
    },
    { course: { id: 'c2', name: 'Coffee' }, items: [] },
  ],
  ranOut: [
    {
      item: 'Chicken',
      course: 'Mains',
      station: 'Grill',
      at: '2026-11-28T20:31:00+01:00',
      by: 'Tayo Bamidele',
      availableAt: null,
      availableBy: null,
      instead: [
        { with: 'Grilled fish', count: 6 },
        { with: null, count: 3 },
      ],
      chosen: 4,
    },
  ],
  flags: [
    { kind: 'allergen', code: 'peanuts', guests: 4, served: 4, ruledOut: 0 },
    { kind: 'allergen', code: 'other', guests: 1, served: 1, ruledOut: null },
    { kind: 'diet', code: 'halal', guests: 9, served: 9, ruledOut: null },
  ],
  sections: [
    {
      id: 's1',
      name: 'Section A',
      ...figures,
      medianWait: 1030,
      people: [{ name: 'Mei Chen', ...figures }],
    },
    { id: null, name: null, ...figures, medianWait: null, people: [] },
    { id: 's2', name: 'Terrace', ...idle, medianWait: null, people: [] },
  ],
  requests: [
    { kind: 'table', done: 8, declined: 1, open: 1 },
    { kind: 'moment', done: 3, declined: 0, open: 0 },
    { kind: 'other', done: 3, declined: 0, open: 0 },
    { kind: 'plate', done: 2, declined: 0, open: 0 },
  ],
  declined: [
    {
      reason: 'No more bread rolls.',
      kind: 'table',
      table: { kind: 'table', name: 'Table 7', seats: [] },
      at: '2026-11-28T20:48:00+01:00',
      by: 'Tomi Ade',
    },
  ],
};

const PAGE = '/app/events/ev_1/how-service-went';
const SERVICE = 'GET /api/events/ev_1/service';

type Answers = Record<string, () => Response | Promise<Response>>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function problem(code: string, status: number): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

function open(at: string, answers: Answers, permissions: readonly string[] = OWNER_PERMISSIONS) {
  const sent: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push(line);
    const answer = answers[line];
    if (answer != null) return answer();
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });

    return json({});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);

  return sent;
}

function card(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

function cellsOf(row: HTMLElement): string[] {
  return [...row.querySelectorAll('th, td')].map((cell) => {
    const read = cell.cloneNode(true) as HTMLElement;
    for (const hidden of read.querySelectorAll('[aria-hidden]')) hidden.remove();

    return read.textContent;
  });
}

function rowsOf(name: string): string[][] {
  return within(card(name)).getAllByRole('row').map(cellsOf);
}

beforeEach(() => {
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
  URL.createObjectURL = vi.fn(() => 'blob:zip');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('How service went (sc-4029)', () => {
  it('shows every card with its rows, in the event’s own time', async () => {
    open(PAGE, { [`${SERVICE}/how-it-went`]: () => json(READ) });

    expect(
      await screen.findByText('Started 19:32 · ended 22:05 · 1 of 2 courses fired'),
    ).toBeTruthy();
    expect(screen.getByText('Adaeze and Tunde · Saturday, Nov 28')).toBeTruthy();
    expect(
      rowsOf('Courses')
        .slice(1)
        .map((row) => row.slice(4)),
    ).toEqual([
      ['107 of 109', '23 min', '52 min', '5'],
      ['None', 'None', 'None', 'None'],
    ]);
    expect(rowsOf('Courses')[2]?.[1]).toBe('Not fired');
    expect(rowsOf('Sent back and owed')[1]).toEqual(['Mains', '4', '3', '2', '1', '0', '1']);
    expect(rowsOf('The kitchen')[1]).toEqual(['Chef’s choice', 'Pass', '2', '14 min', '11']);
    expect(within(card('The kitchen')).getByText('No item was preparing.')).toBeTruthy();
    const ranOut = rowsOf('What ran out')[1] ?? [];
    expect(ranOut[3]).toBe('20:31 · Tayo Bamidele');
    expect(ranOut.slice(4)).toEqual(['Not again', 'Grilled fish · 6Without Chicken · 3', '4']);
    expect(rowsOf('Flagged guests').slice(1)).toEqual([
      ['Peanut allergy', '4', '4', '0'],
      ['Other allergy', '1', '1', 'None'],
      ['Halal meal', '9', '9', 'None'],
    ]);
  });

  it('lists a section’s people under it, each named with the section, with no median of their own', async () => {
    open(PAGE, { [`${SERVICE}/how-it-went`]: () => json(READ) });
    await screen.findByRole('region', { name: 'Courses' });

    expect(rowsOf('Sections and waiters').slice(1)).toEqual([
      ['Section A', '5', '38', '17 min', '31', '4', '1'],
      ['Section A · Mei Chen', '5', '38', '', '31', '4', '1'],
      ['No section', '5', '38', 'None', '31', '4', '1'],
      ['Terrace', '1', '0', 'None', '0', '0', '0'],
      ['Nobody worked this section.'],
    ]);
  });

  it('keeps every figure and names nobody once staff names are erased (sc-207713)', async () => {
    const erased: HowServiceWentRead = {
      ...READ,
      staffErased: true,
      ranOut: READ.ranOut.map((one) => ({ ...one, by: null })),
      sections: READ.sections.map((one) => ({ ...one, people: [] })),
      declined: READ.declined.map((one) => ({ ...one, by: null })),
    };
    open(PAGE, { [`${SERVICE}/how-it-went`]: () => json(erased) });

    expect(await screen.findByText('Staff names were permanently erased.')).toBeTruthy();
    expect(rowsOf('Sections and waiters').slice(1)).toEqual([
      ['Section A', '5', '38', '17 min', '31', '4', '1'],
      ['No section', '5', '38', 'None', '31', '4', '1'],
      ['Terrace', '1', '0', 'None', '0', '0', '0'],
    ]);
    expect(card('Sections and waiters').querySelector('.went-note')).toBeNull();
    expect(rowsOf('What ran out')[1]?.[3]).toBe('20:31');
    expect(rowsOf('Requests')[7]).toEqual([
      '“No more bread rolls.”',
      'Something for the table',
      'Table 7',
      '20:48',
    ]);
    expect(screen.queryByText('Declined by')).toBeNull();
  });

  it.each([false, true])(
    'says guest details were erased in place of the flags, staff names erased too: %s (sc-210687)',
    async (staffErased) => {
      const erased: HowServiceWentRead = { ...READ, staffErased, guestsErased: true, flags: [] };
      open(PAGE, { [`${SERVICE}/how-it-went`]: () => json(erased) });
      await screen.findByRole('region', { name: 'Flagged guests' });

      expect(card('Flagged guests').textContent).toBe('Flagged guestsGuest details were erased.');
      expect(screen.queryByText('Staff names were permanently erased.') != null).toBe(staffErased);
    },
  );

  it('keeps the ordinary empty line and its note while guest details are intact', async () => {
    open(PAGE, { [`${SERVICE}/how-it-went`]: () => json({ ...READ, flags: [] }) });
    await screen.findByRole('region', { name: 'Flagged guests' });

    expect(card('Flagged guests').textContent).toBe(
      'Flagged guestsNo flagged guest was due an order.Counts only. A diet rules nothing out.',
    );
  });

  it('totals the requests and gives the reason each was declined', async () => {
    open(PAGE, { [`${SERVICE}/how-it-went`]: () => json(READ) });
    await screen.findByRole('region', { name: 'Courses' });
    const rows = rowsOf('Requests');

    expect(rows[5]).toEqual(['All requests', '16', '1', '1', '18']);
    expect(rows[7]?.slice(0, 3)).toEqual([
      '“No more bread rolls.”',
      'Something for the table',
      'Table 7',
    ]);
    expect(rows[7]?.[4]).toBe('Tomi Ade');
  });

  it.each([
    ['Courses', 'Mains'],
    ['Sections and waiters', 'Section A · Mei Chen'],
    ['Requests', 'All requests'],
  ])(
    'pairs every figure in %s’s %s row with its column heading, said once to a screen reader (sc-211473)',
    async (name, rowName) => {
      open(PAGE, { [`${SERVICE}/how-it-went`]: () => json(READ) });
      await screen.findByRole('region', { name: 'Courses' });
      const table = within(card(name)).getAllByRole('table')[0] as HTMLElement;
      const heads = within(table)
        .getAllByRole('columnheader')
        .map((head) => head.textContent);
      const row = within(table).getByRole('rowheader', { name: rowName }).closest('tr');
      const cells = within(row as HTMLElement).getAllByRole('cell');

      expect(cells).toHaveLength(heads.length - 1);
      cells.forEach((cell, at) => {
        const label = cell.querySelector('.went-label');
        if (cell.childNodes.length === 0) return;
        expect(label?.textContent).toBe(heads[at + 1]);
        expect(label?.getAttribute('aria-hidden')).toBe('true');
      });
    },
  );

  it('keeps a person’s blank median as an empty cell, so Trays stays under Trays (sc-211473)', async () => {
    open(PAGE, { [`${SERVICE}/how-it-went`]: () => json(READ) });
    await screen.findByRole('region', { name: 'Courses' });
    const row = within(card('Sections and waiters')).getByRole('row', { name: /Mei Chen/ });
    const cells = within(row).getAllByRole('cell');

    expect(cells[2]?.childNodes).toHaveLength(0);
    expect(cells[3]?.textContent).toBe('Trays31');
  });

  it('writes out every table role, which stacked rows would otherwise lose (sc-211473)', async () => {
    open(PAGE, { [`${SERVICE}/how-it-went`]: () => json(READ) });
    await screen.findByRole('region', { name: 'Courses' });

    for (const part of document.querySelectorAll('table, thead, tbody, tfoot, tr, th, td'))
      expect(part.getAttribute('role'), part.outerHTML).not.toBeNull();
  });

  it('is the page whose desk padding the narrow sheet drops, so the cards fill the width (sc-211473)', async () => {
    open(PAGE, { [`${SERVICE}/how-it-went`]: () => json(READ) });
    const courses = await screen.findByRole('region', { name: 'Courses' });

    expect(courses.closest('.desk-page')?.classList.contains('went')).toBe(true);
  });

  it('says what there was none of', async () => {
    open(PAGE, {
      [`${SERVICE}/how-it-went`]: () =>
        json({
          ...READ,
          sentBack: [],
          ranOut: [],
          flags: [],
          sections: [],
          requests: [],
          declined: [],
        }),
    });
    await screen.findByRole('region', { name: 'Courses' });

    for (const line of [
      'No course was fired.',
      'Nothing ran out.',
      'No flagged guest was due an order.',
      'This event had no tables.',
      'No requests were raised.',
    ])
      expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByText('Why requests were declined')).toBeNull();
  });

  it('says it is working it out, then that it did not load, and tries again', async () => {
    let answer: (response: Response) => void = () => undefined;
    let tries = 0;
    open(PAGE, {
      [`${SERVICE}/how-it-went`]: () => {
        tries += 1;

        return tries === 1 ? new Promise<Response>((resolve) => (answer = resolve)) : json(READ);
      },
    });

    const waiting = await screen.findByText('Working out how service went…');
    expect(waiting.getAttribute('role')).toBe('status');
    expect(screen.getByRole('button', { name: 'Download CSV' }).getAttribute('aria-disabled')).toBe(
      'true',
    );

    answer(problem('internal_error', 500));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('How service went did not load.');

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Courses' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('saves the zip under the server’s name, and says so', async () => {
    const saved = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('how-service-went-2026-11-28.zip');
    });
    let tries = 0;
    open(PAGE, {
      [`${SERVICE}/how-it-went`]: () => json(READ),
      [`${SERVICE}/how-it-went/csv`]: () => {
        tries += 1;

        return tries === 1
          ? problem('internal_error', 500)
          : new Response('zip', {
              headers: {
                'Content-Disposition': 'attachment; filename=how-service-went-2026-11-28.zip',
              },
            });
      },
    });
    await screen.findByRole('region', { name: 'Courses' });

    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByText('Not downloaded.')).toBeTruthy();
    expect(saved).not.toHaveBeenCalled();
    expect(card('Courses')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('Downloaded how-service-went-2026-11-28.zip · 8 CSV files'),
    ).toBeTruthy();
    expect(saved).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Download CSV' }));
  });

  it('is not there before service has ended, nor without either permission', async () => {
    open(PAGE, { [`${SERVICE}/how-it-went`]: () => problem('service_not_ended', 409) });
    await waitFor(() => expect(screen.queryByText('Download CSV')).toBeNull());
    expect(screen.queryByText('How service went did not load.')).toBeNull();
    cleanup();

    const sent = open(
      PAGE,
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'service.manage' && one !== 'reports.read'),
    );
    await waitFor(() => expect(sent).toContain('GET /api/events/ev_1'));
    await screen.findByRole('heading', { level: 1 });
    expect(sent).not.toContain(`${SERVICE}/how-it-went`);
  });

  it('breaks the table’s cells at spaces only, never inside a word', () => {
    const sheet = stylesheet(import.meta.dirname, 'howServiceWent.css');

    expect(cssRule('.went-table th,\n.went-table td', sheet)).toContain(
      'overflow-wrap: break-word;',
    );
  });

  it('gives a span in a table the cell’s own wrapping, not the page’s, so Not fired stays whole', () => {
    const sheet = stylesheet(import.meta.dirname, 'howServiceWent.css');

    expect(cssRule('.went-table span', sheet)).toContain('overflow-wrap: inherit;');
    expect(cssRule('.went-ring', sheet)).toContain('flex: none;');
  });
});

describe('the row on Overview', () => {
  const ENDED = { at: '2026-11-28T22:05:00+01:00', fired: 3, courses: 4 };

  it('opens How service went with the day service ended', async () => {
    open('/app/events/ev_1', { [`${SERVICE}/ended`]: () => json({ ended: ENDED }) });

    const row = await screen.findByRole('link', { name: /How service went/ });
    expect(row.getAttribute('href')).toBe(PAGE);
    expect(row.textContent).toContain('3 of 4 courses fired');
  });

  it.each(['reports.read', 'service.manage'])('shows on %s alone', async (permission) => {
    open('/app/events/ev_1', { [`${SERVICE}/ended`]: () => json({ ended: ENDED }) }, [
      'events.read',
      permission,
    ]);

    expect(await screen.findByRole('link', { name: /How service went/ })).toBeTruthy();
  });

  it('is not there until service has ended, and is not asked for without a permission that opens it', async () => {
    const sent = open('/app/events/ev_1', { [`${SERVICE}/ended`]: () => json({ ended: null }) });
    await waitFor(() => expect(sent).toContain(`${SERVICE}/ended`));
    expect(screen.queryByRole('link', { name: /How service went/ })).toBeNull();
    cleanup();

    const without = open('/app/events/ev_1', {}, ['events.read']);
    await screen.findByRole('heading', { level: 1 });
    expect(without).not.toContain(`${SERVICE}/ended`);
  });
});
