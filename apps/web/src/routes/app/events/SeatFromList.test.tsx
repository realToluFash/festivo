import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../i18n/locales/en.json';
import { PHONE_WIDTH } from '../../../phoneWidth.ts';
import { type Session, __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';
import { forgetSavedList } from './seatFromListArrival.ts';

const SEATING = '/app/events/ev_1/seating';
const PLAN = '/api/events/ev_1/seating-plan';
const SEAT = `POST ${PLAN}/guests/seat-list`;
const UNDO = `POST ${PLAN}/guests/undo`;

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  organisationCountry: 'GB',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-14T16:00:00+00:00',
  endsAt: '2030-11-15T02:00:00+00:00',
  timeZone: 'Europe/London',
  dayCount: 1,
  currency: 'GBP',
  cover: null,
  venue: null,
  arrivalNote: null,
  hosts: [],
  madeLiveAt: null,
  pausedAt: null,
  phase: 'live',
  concludedAt: null,
  createdAt: '2026-10-21T09:00:00+00:00',
};

const guest = (
  id: string,
  fullName: string | null,
  leadId: string | null = null,
  table: string | null = null,
  seat = 1,
) => ({
  id,
  fullName,
  leadId,
  position: leadId == null ? 1 : 2,
  reply: 'coming',
  groupId: null,
  groupName: null,
  seat: table == null ? null : { kind: 'table', id: table, seat },
});
const table = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id,
  name,
  sectionId: null,
  shape: 'round',
  seats: 8,
  widthCm: 180,
  lengthCm: 180,
  endSeats: 0,
  xCm: id === 't4' ? 400 : 900,
  yCm: 400,
  rotation: 0,
  unusableSeats: [],
  version: 1,
  changedBy: null,
  ...more,
});

const PARTY = [
  guest('ada', 'Ada Obi'),
  guest('ada2', null, 'ada'),
  guest('tunde1', 'Tunde Bello'),
  guest('aisha', 'Aisha Bello'),
  guest('tunde2', 'Tunde Bello', 'aisha'),
  guest('kemi', 'Kemi Ade'),
];
const TABLES = [table('t4', 'Table 4'), table('t5', 'Table 5')];
const EMPTY = { tables: 0, rows: 0, singleSeats: 0, seats: 0 };

const seating = (guests = PARTY, tables = TABLES, more: Record<string, unknown> = {}) => ({
  measurementSystem: 'metric',
  plan: {
    id: 'plan_1',
    roomName: 'Main hall',
    widthCm: 2400,
    lengthCm: 1800,
    version: 1,
    changedBy: null,
    sections: [],
    tables,
    rows: [],
    singleSeats: [],
    withoutSection: EMPTY,
    counts: { sections: 0, tables: tables.length, rows: 0, singleSeats: 0, seatedGuests: 0 },
    guests,
    ...more,
  },
});
const notes = (guests = PARTY, more: Record<string, unknown> = {}) => ({
  notes: [],
  guests: [
    ...guests.flatMap((one) =>
      one.fullName == null
        ? []
        : [{ id: one.id, fullName: one.fullName, leadId: one.leadId, access: [] }],
    ),
    { id: 'ngozi', fullName: 'Ngozi Eze', leadId: null, access: [] },
  ],
  ...more,
});

const LIST = 'Table 4\n1. ada obi\nTunde Bello\n\nMesa 5\nNgozi Eze\nKemi Ade\nUncle Segun';
const MOVES = [
  { guestId: 'ada', from: null, to: { kind: 'table', id: 't4', seat: 1 } },
  { guestId: 'ada2', from: null, to: { kind: 'table', id: 't4', seat: 2 } },
  { guestId: 'tunde1', from: null, to: { kind: 'table', id: 't4', seat: 3 } },
  { guestId: 'kemi', from: null, to: { kind: 'table', id: 't5', seat: 1 } },
];
const SEATED = [
  guest('ada', 'Ada Obi', null, 't4', 1),
  guest('ada2', null, 'ada', 't4', 2),
  guest('tunde1', 'Tunde Bello', null, 't4', 3),
  guest('aisha', 'Aisha Bello'),
  guest('tunde2', 'Tunde Bello', 'aisha'),
  guest('kemi', 'Kemi Ade', null, 't5', 1),
];

type Sent = { line: string; body: unknown; key: string | null };
type Answer = (body: unknown) => Response | Promise<Response>;

const answered = (type: string, body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ETag: '"1"', 'Content-Type': type } });
const json = (body: unknown, status = 200) => answered('application/json', body, status);
const problem = (code: string, status: number, more: Record<string, unknown> = {}) =>
  answered(
    'application/problem+json',
    { type: `https://soirely.com/errors/${code}`, title: code, status, ...more },
    status,
  );

async function open(
  answers: Record<string, Answer> = {},
  { at = `${SEATING}/list`, permissions = OWNER_PERMISSIONS as readonly string[] } = {},
) {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body, key: new Headers(init?.headers).get('Idempotency-Key') });
    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });
    if (line === `GET ${PLAN}`) return json({ seating: seating() });
    if (line === `GET ${PLAN}/notes`) return json(notes());

    return json({});
  });
  const router = createMemoryRouter(routes, { initialEntries: [at] });
  render(<RouterProvider router={router} />);

  return { sent, router, posts: () => sent.filter((one) => one.line === SEAT) };
}

const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name) as HTMLElement);
const box = () => screen.findByLabelText<HTMLTextAreaElement>('The table list');
const title = () => screen.getByRole('heading', { level: 1 }).textContent;

async function paste(text = LIST) {
  fireEvent.change(await box(), { target: { value: text } });
  press('Read the list');
}
async function settleExample() {
  await paste();
  fireEvent.click(screen.getByRole('radio', { name: /On their own/u }));
  fireEvent.change(screen.getByLabelText('Table for all 3 people'), { target: { value: 't5' } });
  press('Leave out: Uncle Segun');
}

beforeEach(() => {
  const organisation = membership({
    id: 'org_1',
    name: 'Ìrè Events',
    permissions: [...OWNER_PERMISSIONS],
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
});
afterEach(() => {
  forgetSavedList();
  vi.restoreAllMocks();
});

describe('Seat from a list (sc-214481)', () => {
  it('opens from Seating, and Close comes back to its button', async () => {
    const { router } = await open({}, { at: SEATING });
    fireEvent.click(await screen.findByRole('tab', { name: 'Seat' }));
    press('Seat from a list');
    const list = await box();
    await waitFor(() => expect(document.activeElement).toBe(list));
    press('Close');
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));
    await waitFor(() => expect(document.activeElement).toBe(button('Seat from a list')));
  });

  it('is not offered without a table, and its page goes back to Seating', async () => {
    const { router } = await open({ [`GET ${PLAN}`]: () => json({ seating: seating(PARTY, []) }) });
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));
    const tab = await screen.findByRole('tab', { name: 'Seat' });
    fireEvent.click(tab);
    expect(button('Seat from a list')).toBeNull();
  });

  it('is closed to someone who cannot seat guests', async () => {
    const { sent } = await open(
      {},
      { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage') },
    );
    await waitFor(() => expect(sent.some((one) => one.line === 'GET /api/events/ev_1')).toBe(true));
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByLabelText('The table list')).toBeNull();
    expect(sent.some((one) => one.line === `GET ${PLAN}`)).toBe(false);
  });

  it('seats the worked example in one request, says so on Seating, and undoes it', async () => {
    const undone = vi.fn((_: unknown) =>
      json({ seating: seating(), moves: MOVES, stayed: [], changed: [] }),
    );
    let saved = false;
    const { posts, router } = await open({
      [`GET ${PLAN}`]: () => json({ seating: seating(saved ? SEATED : PARTY) }),
      [SEAT]: () => {
        saved = true;
        return json({ seating: seating(SEATED), moves: MOVES, apart: false });
      },
      [UNDO]: undone,
    });
    await settleExample();
    expect(title()).toBe('Check the tables');
    await act(async () => press('Seat 4 guests'));
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));

    expect(posts()).toHaveLength(1);
    expect(posts()[0]?.key).toBeTruthy();
    expect(posts()[0]?.body).toEqual({
      tables: [
        {
          tableId: 't4',
          name: 'Table 4',
          people: expect.arrayContaining([
            { guestId: 'ada', at: null },
            { guestId: 'ada2', at: null },
            { guestId: 'tunde1', at: null },
          ]),
        },
        { tableId: 't5', name: 'Table 5', people: [{ guestId: 'kemi', at: null }] },
      ],
    });
    expect(JSON.stringify(posts()[0]?.body)).not.toContain('Segun');

    const said = await screen.findByText('Seated 4 guests at 2 tables. 2 lines left out.');
    await waitFor(() => expect(document.activeElement).toBe(said));
    await act(async () =>
      fireEvent.click(
        within(said.closest('.st-bar') as HTMLElement).getByRole('button', { name: 'Undo' }),
      ),
    );
    expect(undone.mock.calls[0]?.[0]).toEqual({ moves: MOVES, keepTaken: true });
    expect(await screen.findByText('Undone. 4 people are back where they were.')).toBeTruthy();
  });

  it('names whoever Undo leaves, and why', async () => {
    const after = SEATED.map((one) =>
      one.id === 'kemi' ? guest('kemi', 'Kemi Ade', null, 't4', 6) : one,
    );
    const from = { kind: 'table', id: 't5', seat: 4 };
    const { router } = await open({
      [SEAT]: () =>
        json({
          seating: seating(SEATED),
          moves: MOVES.map((one) => (one.guestId === 'tunde1' ? { ...one, from } : one)),
          apart: false,
        }),
      [UNDO]: () =>
        json({
          seating: seating(after),
          moves: MOVES.slice(0, 2),
          stayed: ['tunde1'],
          changed: ['kemi'],
        }),
    });
    await settleExample();
    await act(async () => press('Seat 4 guests'));
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));
    const said = await screen.findByText(/^Seated 4 guests/u);
    await act(async () =>
      fireEvent.click(
        within(said.closest('.st-bar') as HTMLElement).getByRole('button', { name: 'Undo' }),
      ),
    );
    expect(
      await screen.findByText(
        'Undone. 2 people are back where they were. Tunde Bello stays at Table 4. Someone has taken the chair at Table 5 since. Kemi Ade stays at Table 4. Someone has changed their seat since.',
      ),
    ).toBeTruthy();
  });

  it('checks again when the plan changed, keeping the choices and seating nobody', async () => {
    let changed = false;
    const { posts, router } = await open({
      [`GET ${PLAN}`]: () =>
        json({
          seating: changed
            ? seating(PARTY, [table('t4', 'Garden table'), table('t5', 'Table 5')])
            : seating(),
        }),
      [SEAT]: () => {
        changed = true;
        return problem('seating_list_changed', 409, {
          changes: [{ kind: 'renamed', tableId: 't4', to: 'Garden table' }],
        });
      },
    });
    await settleExample();
    await act(async () => press('Seat 4 guests'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Table 4 is now called Garden table.');
    expect(router.state.location.pathname).toBe(`${SEATING}/list`);
    expect(document.activeElement?.textContent).toBe('“Table 4”');
    expect(button('Undo: Uncle Segun')).toBeTruthy();
    const firstKey = posts()[0]?.key;
    fireEvent.change(screen.getByLabelText('Table for all 2 people'), { target: { value: 't4' } });
    await act(async () => press('Seat 4 guests'));
    expect(posts()).toHaveLength(2);
    expect(posts()[1]?.key).not.toBe(firstKey);
  });

  it('tries again with the same key when no answer came back', async () => {
    let tries = 0;
    const { posts, router } = await open({
      [SEAT]: () => {
        tries += 1;
        if (tries === 1) throw new TypeError('Failed to fetch');
        return json({ seating: seating(SEATED), moves: MOVES, apart: false });
      },
    });
    await settleExample();
    await act(async () => press('Seat 4 guests'));
    const again = document.getElementById('sl-seat') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(again));
    expect(again.textContent).toBe(en.seatFromList.again);
    const alert = screen.getByRole('alert').textContent;
    expect(alert).toContain(en.seatFromList.failedTitle);
    expect(alert).toContain(en.seatFromList.failedLine);
    await act(async () => fireEvent.click(again));
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));
    expect(posts()[1]?.key).toBe(posts()[0]?.key);
  });

  it('keeps the text and the choices on Back', async () => {
    await open();
    await paste();
    press('Leave out: Uncle Segun');
    press('Back');
    expect((await box()).value).toBe(LIST);
    press('Read the list');
    expect(button('Undo: Uncle Segun')).toBeTruthy();
  });

  it('asks before leaving once a choice was made, starting on Keep checking', async () => {
    const { router } = await open();
    await paste();
    press('Leave out: Uncle Segun');
    press('Close');
    await waitFor(() => expect(document.activeElement).toBe(button('Keep checking')));
    press('Keep checking');
    await waitFor(() => expect(button('Keep checking')).toBeNull());
    expect(router.state.location.pathname).toBe(`${SEATING}/list`);
    press('Close');
    await waitFor(() => expect(button('Close without seating')).toBeTruthy());
    press('Close without seating');
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));
  });

  it('says which Together and Apart notes the list breaks, and not one it leaves as it was', async () => {
    const guests = PARTY.map((one) =>
      one.id === 'aisha' || one.id === 'tunde2'
        ? { ...one, seat: { kind: 'table', id: 't5', seat: one.id === 'aisha' ? 1 : 2 } }
        : one,
    );
    const note = (id: string, kind: string, guestId: string, otherGuestId: string) => ({
      id,
      kind,
      guestId,
      otherGuestId,
    });
    await open({
      [`GET ${PLAN}`]: () => json({ seating: seating(guests) }),
      [`GET ${PLAN}/notes`]: () =>
        json(
          notes(guests, {
            notes: [
              note('n1', 'apart', 'ada', 'kemi'),
              note('n2', 'together', 'aisha', 'ada'),
              note('n3', 'apart', 'aisha', 'tunde2'),
            ],
          }),
        ),
    });
    await paste('Table 4\nAda Obi\nKemi Ade');
    const words = en.seating;
    const said = (text: string, values: Record<string, string>) =>
      screen.queryByText(text.replace(/\{\{(\w+)\}\}/gu, (_, key: string) => values[key] ?? ''));

    expect(
      said(words.noteBrokenApart, { a: 'Ada Obi', b: 'Kemi Ade', table: 'Table 4' }),
    ).toBeTruthy();
    expect(
      said(words.noteBrokenTogether, {
        a: 'Aisha Bello',
        b: 'Ada Obi',
        tableA: 'Table 5',
        tableB: 'Table 4',
      }),
    ).toBeTruthy();
    expect(
      said(words.noteBrokenApart, { a: 'Aisha Bello', b: 'Tunde Bello', table: 'Table 5' }),
    ).toBeNull();
  });

  it('says which access needs the list would break, only to someone who manages the guests', async () => {
    const needs = {
      [`GET ${PLAN}/notes`]: () =>
        json({
          ...notes(),
          guests: notes().guests.map((one) =>
            one.id === 'kemi' ? { ...one, access: ['wheelchair_space'] } : one,
          ),
        }),
    };
    await open(needs);
    await paste('Table 5\nKemi Ade');
    expect(screen.getByText(/^Kemi Ade: /u)).toBeTruthy();
  });

  it('keeps access needs from someone who cannot manage the guests', async () => {
    await open(
      {
        [`GET ${PLAN}/notes`]: () =>
          json({
            ...notes(),
            guests: notes().guests.map((one) =>
              one.id === 'kemi' ? { ...one, access: ['wheelchair_space'] } : one,
            ),
          }),
      },
      { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage') },
    );
    await paste('Table 5\nKemi Ade');
    expect(screen.queryByText(/^Kemi Ade: /u)).toBeNull();
    expect(title()).toBe('Check the tables');
  });
});

describe('Seat from a list in a narrow window (sc-218868)', () => {
  const SAID = 'Seated 4 guests at 2 tables. 2 lines left out.';
  const ANYWAY = 'Show this page anyway';
  let phone = true;
  const widthChanged = new Set<() => void>();

  function resize(toPhone: boolean): void {
    phone = toPhone;
    act(() => widthChanged.forEach((listener) => listener()));
  }

  const saving = (): Record<string, Answer> => {
    let saved = false;

    return {
      [`GET ${PLAN}`]: () => json({ seating: seating(saved ? SEATED : PARTY) }),
      [SEAT]: () => {
        saved = true;
        return json({ seating: seating(SEATED), moves: MOVES, apart: false });
      },
      [UNDO]: () => json({ seating: seating(), moves: MOVES, stayed: [], changed: [] }),
    };
  };

  async function resultAndUndo() {
    const said = await screen.findByText(SAID);
    await waitFor(() => expect(document.activeElement).toBe(said));
    expect(button(ANYWAY)).toBeNull();
    await act(async () =>
      fireEvent.click(
        within(said.closest('.st-bar') as HTMLElement).getByRole('button', { name: 'Undo' }),
      ),
    );
    expect(await screen.findByText('Undone. 4 people are back where they were.')).toBeTruthy();
  }

  beforeEach(() => {
    phone = true;
    widthChanged.clear();
    window.sessionStorage.clear();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          get matches() {
            return query === PHONE_WIDTH && phone;
          },
          media: query,
          addEventListener: (_: string, listener: () => void) => widthChanged.add(listener),
          removeEventListener: (_: string, listener: () => void) => widthChanged.delete(listener),
        }) as never,
    );
  });
  afterEach(() => window.sessionStorage.clear());

  it('hands over as Seating does, with none of the list on the page or read', async () => {
    const { sent } = await open();
    const heading = await screen.findByRole('heading', { level: 1, name: EVENT.name });

    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(heading.id).toBe('content');
    expect(document.querySelector('.ho-area')?.textContent).toBe('Seating');
    expect(within(screen.getByRole('main')).getAllByRole('button')).toEqual([button(ANYWAY)]);
    expect(screen.queryByLabelText('The table list')).toBeNull();
    expect(sent.some((one) => one.line === `GET ${PLAN}`)).toBe(false);
  });

  it('opens the list in a window that widens', async () => {
    await open();
    await screen.findByRole('button', { name: ANYWAY });
    resize(false);

    expect(await box()).toBeTruthy();
  });

  it('shows the result and Undo after Show this page anyway', async () => {
    const { router } = await open(saving());
    await screen.findByRole('button', { name: ANYWAY });
    press(ANYWAY);
    await settleExample();
    await act(async () => press('Seat 4 guests'));
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));

    await resultAndUndo();
  });

  it('keeps the review when narrowed, returns to the result, and hands over the next page', async () => {
    phone = false;
    const { router } = await open(saving());
    await settleExample();
    resize(true);
    expect(title()).toBe('Check the tables');
    await act(async () => press('Seat 4 guests'));
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));

    await resultAndUndo();
    expect(window.sessionStorage.getItem('soirely.showPageAnyway')).toBeNull();

    await act(() => router.navigate('/app/events/ev_1'));
    expect(await screen.findByRole('button', { name: ANYWAY })).toBeTruthy();

    await act(() => router.navigate(SEATING));
    expect(await screen.findByRole('button', { name: ANYWAY })).toBeTruthy();
    expect(document.querySelector('.ho-area')?.textContent).toBe('Seating');
  });

  it('hands over at Seating when closed without saving', async () => {
    phone = false;
    const { router, posts } = await open();
    await box();
    resize(true);
    press('Close');
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));

    expect(await screen.findByRole('button', { name: ANYWAY })).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('refuses whoever cannot seat guests, with no handoff', async () => {
    const { sent } = await open(
      {},
      { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage') },
    );

    expect(await screen.findByRole('heading', { name: 'This page does not exist' })).toBeTruthy();
    expect(button(ANYWAY)).toBeNull();
    expect(sent.some((one) => one.line === `GET ${PLAN}`)).toBe(false);
  });
});
