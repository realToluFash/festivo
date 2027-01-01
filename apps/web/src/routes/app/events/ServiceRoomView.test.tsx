import type {
  FloorRead,
  GuestRequestRead,
  ServiceGuestRead,
  ServiceTableRead,
} from '@soirely/domain';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../../api.ts';
import en from '../../../i18n/locales/en.json';
import { cssRule, mediaBlock } from '../../../test-styles.ts';
import { ServiceRoomView } from './ServiceRoomView.tsx';

const hub = vi.hoisted(() => ({ heard: new Set<(data: unknown) => void>() }));

vi.mock('./useHubTopics.ts', () => ({
  useHubTopics: (_topics: unknown, _subscribe: unknown, onData: (data: unknown) => void) => {
    hub.heard.add(onData);
  },
}));

const NO_FLAGS = { allergens: [], allergenOther: null, diet: [], dietOther: null };

function guest(id: string, name: string): ServiceGuestRead {
  return {
    id,
    seat: 1,
    name,
    flags: NO_FLAGS,
    noOrder: null,
    order: {
      id: `plate-${id}`,
      guestId: id,
      courseId: 'main',
      isOrder: true,
      stage: 'toServe',
      items: [{ key: 'curry', name: 'Goat curry', state: 'ready' }],
      trayId: null,
      owedReason: null,
      sentBack: [],
      held: false,
      holding: [],
      choice: null,
      owed: [],
    },
  };
}

function table(name: string, section: string): ServiceTableRead {
  return {
    key: name,
    kind: 'table',
    name,
    seats: [],
    section: { id: section, name: `Section ${section}` },
    people: [{ id: 'staff', name: 'Bisi Lawal' }],
    firedAt: '2026-11-27T19:00:00Z',
    guests: [guest(`g-${name}`, `Guest at ${name}`)],
  };
}

const REQUEST: GuestRequestRead = {
  id: 'r1',
  table: 'Table 2',
  seat: null,
  kind: 'other',
  words: 'More napkins, please.',
  openedAt: '2026-11-27T19:10:00Z',
  takenBy: null,
  takenAt: null,
  closed: null,
  plate: null,
  canTake: true,
  canDone: true,
  canDecline: true,
} as unknown as GuestRequestRead;

function floorRead(manage = true): FloorRead {
  return {
    event: 'Adaeze & Tunde',
    yours: [],
    floorLead: 'Ifeoma Nduka',
    manage,
    requests: [REQUEST],
    courses: [
      {
        phase: 'on',
        course: { id: 'main', name: 'Main' },
        items: [],
        trays: [],
        tables: [table('Table 10', 'B'), table('Table 2', 'B'), table('Table 1', 'A')],
      },
    ],
    room: {
      tables: [{ key: 'Table 10', wait: 22, behind: true }],
      sections: [{ id: 'B', behind: true }],
      behindAfter: 20,
      alerts: manage
        ? [
            {
              kind: 'behind',
              id: 'behind:B',
              table: 'Table 10',
              section: { id: 'B', name: 'Section B' },
              wait: 22,
              since: '2026-11-27T19:20:00Z',
            },
          ]
        : null,
    },
  } as FloorRead;
}

const floor = vi.hoisted(() => ({
  read: null as unknown,
  loading: false,
  online: true,
  takeRequest: vi.fn(),
  finishRequest: vi.fn(),
  declineRequest: vi.fn(),
}));

vi.mock('../../public/useFloor.ts', () => ({
  useFloor: () => ({
    seen: floor.loading ? { kind: 'loading' } : { kind: 'shown', floor: floor.read },
    freshness: floor.online
      ? { state: 'connected', asOf: new Date('2026-11-27T19:20:00Z') }
      : { state: 'noConnection', asOf: new Date('2026-11-27T19:30:00Z') },
    takeRequest: floor.takeRequest,
    finishRequest: floor.finishRequest,
    declineRequest: floor.declineRequest,
    retry: () => {},
  }),
}));

beforeEach(() => {
  floor.read = floorRead();
  floor.loading = false;
  floor.online = true;
  floor.takeRequest.mockReset();
  floor.finishRequest.mockReset();
  floor.declineRequest.mockReset();
  try {
    localStorage.clear();
    localStorage.setItem('soirely.serviceRoom.view', 'plan');
  } catch {
    // Storage is optional here.
  }
});

const tiles = () =>
  within(screen.getByRole('region', { name: 'Plan' }))
    .getAllByRole('button')
    .filter((one) => one.hasAttribute('aria-expanded'));

describe('Service room', () => {
  it.each([true, false])(
    'discards the previous run-out when the item runs out again offline (saw it become available: %s)',
    async (sawAvailable) => {
      const course = { id: 'main', name: 'Main' };
      const station = { id: 'grill', name: 'Grill' };
      const item = { key: 'chicken', name: 'Chicken' };
      const first = '2026-11-27T19:20:00Z';
      const second = '2026-11-27T19:25:00Z';

      function runningOut(at: string): FloorRead {
        const read = floorRead();
        return {
          ...read,
          courses: read.courses.map((entry) => ({
            ...entry,
            items: [
              {
                ...item,
                station,
                state: 'runOut',
                readyIn: null,
                runOut: sawAvailable ? null : { at, by: 'chef' },
              },
            ],
          })),
          room: {
            tables: [],
            sections: [],
            behindAfter: 20,
            alerts: [
              {
                kind: 'runOut',
                id: at,
                course,
                item,
                station,
                since: at,
                waiting: at === first ? 9 : 1,
              },
            ],
          },
        };
      }

      const getChoices = vi.spyOn(api, 'runOutChoices').mockResolvedValue({
        item: { ...item, course, station },
        runOut: { at: first, by: { id: 'chef', name: 'Chef Ade' } },
        standing: null,
        choices: [{ key: 'beef', name: 'Beef', covers: 9 }],
        without: { covers: 9 },
        ask: { covers: 9 },
        asking: null,
        waiting: [],
        changed: [],
      });

      try {
        floor.read = runningOut(first);
        const { rerender } = render(<ServiceRoomView eventId="e1" phase="on" />);
        expect(getChoices).toHaveBeenCalledExactlyOnceWith('e1', 'main', 'chicken');
        fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
        await screen.findByRole('button', { name: 'Serve Beef' });
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));

        if (sawAvailable) {
          floor.read = floorRead();
          rerender(<ServiceRoomView eventId="e1" phase="on" />);
          expect(screen.queryByRole('button', { name: 'Choose' })).toBeNull();
        }

        floor.read = runningOut(second);
        floor.online = false;
        getChoices.mockClear();
        rerender(<ServiceRoomView eventId="e1" phase="on" />);
        fireEvent.click(screen.getByRole('button', { name: 'Choose' }));

        const dialog = within(screen.getByRole('dialog', { name: 'Chicken has run out' }));
        expect(dialog.getByRole('heading', { name: '1 waiting for a choice' })).toBeTruthy();
        expect(dialog.getByText(en.service.going.runOut.unloaded)).toBeTruthy();
        expect(dialog.queryByRole('button', { name: 'Serve Beef' })).toBeNull();
        expect(dialog.queryByText(/Chef Ade/u)).toBeNull();
        expect(getChoices).not.toHaveBeenCalled();
      } finally {
        getChoices.mockRestore();
      }
    },
  );

  it('lays tables out Table 1, then Table 2 before Table 10, with one Tab stop', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);

    const names = tiles().map((one) => one.getAttribute('aria-label')?.split(',')[0]);
    expect(names).toEqual(['Table 1', 'Table 2', 'Table 10']);
    expect(tiles().filter((one) => one.tabIndex === 0)).toHaveLength(1);
  });

  it('moves with the arrow keys, Home and End, and opens the panel on Enter', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);
    const [first] = tiles();
    act(() => first!.focus());

    fireEvent.keyDown(first!, { key: 'ArrowRight' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Table 2/u);
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Table 10/u);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Table 10/u);
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Table 1,/u);

    fireEvent.click(document.activeElement!);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Table 1' }));

    fireEvent.keyDown(screen.getByRole('heading', { level: 2, name: 'Table 1' }), {
      key: 'Escape',
    });
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^Table 1,/u);
  });

  it('says Behind with its minutes, and the section is Behind', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);

    expect(tiles()[2]?.getAttribute('aria-label')).toMatch(/^Table 10, Behind, 22 minutes/u);
    expect(screen.getByText('Section B is Behind')).toBeTruthy();
  });

  it('lists the people on a section with commas, and stacks an alert’s words as the demo does', () => {
    const read = floorRead();
    const [course] = read.courses;
    const people = [
      { id: 'funmi', name: 'Funmi Bakare' },
      { id: 'grace', name: 'Grace Udo' },
    ];
    floor.read = {
      ...read,
      courses: [
        {
          ...course!,
          tables: course!.tables.map((one) => (one.section?.id === 'B' ? { ...one, people } : one)),
        },
      ],
    } as FloorRead;
    render(<ServiceRoomView eventId="e1" phase="on" />);

    expect(screen.getByText('Section B · Funmi Bakare, Grace Udo')).toBeTruthy();
    expect(screen.getByText('Behind').closest('.rk-chip')).not.toBeNull();
    expect(ROOM_CSS).toMatch(/\.rk-chip \{[^}]*background: var\(--colorNeutralFill\)/u);
    expect(ROOM_CSS).toMatch(/\.rk-alert-words \{[^}]*flex-direction: column/u);
  });

  it('goes to the table from an alert', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);

    fireEvent.click(screen.getByRole('button', { name: 'Go to table' }));

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 2, name: 'Table 10' }),
    );
  });

  it.each(['Plan', 'List'])(
    'brings the panel opened from %s into view only where it stands under the room (sc-215199)',
    (view) => {
      const seen: string[] = [];
      const before = Element.prototype.scrollIntoView;
      const side = document.createElement('style');
      document.head.append(side);
      Element.prototype.scrollIntoView = function (this: Element) {
        seen.push(this.className);
      };
      try {
        render(<ServiceRoomView eventId="e1" phase="on" />);
        fireEvent.click(screen.getByRole('button', { name: view }));

        side.textContent = '.sr-side { position: sticky; }';
        fireEvent.click(screen.getByRole('button', { name: /^Table 10/u }));
        expect(seen).toEqual([]);
        expect(document.activeElement?.id).toBe('sr-panel-title');

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Table 10/u }));

        side.textContent = '.sr-side { position: static; }';
        fireEvent.click(screen.getByRole('button', { name: 'Go to table' }));
        expect(seen).toEqual(['rk-card sr-side sr-panel']);
        expect(document.activeElement?.id).toBe('sr-panel-title');
      } finally {
        Element.prototype.scrollIntoView = before;
        side.remove();
      }
    },
  );

  it('keeps List one table to a screen reader, each drawn column name hidden from it (sc-215199)', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(screen.getByRole('button', { name: 'List' }));

    const table = screen.getByRole('table');
    const roles = (selector: string) => [
      ...new Set([...table.querySelectorAll(selector)].map((one) => one.getAttribute('role'))),
    ];
    expect(table.getAttribute('role')).toBe('table');
    expect(roles('thead, tbody')).toEqual(['rowgroup']);
    expect(roles('tr')).toEqual(['row']);
    expect(roles('th')).toEqual(['columnheader']);
    expect(roles('td')).toEqual(['cell']);

    const row = within(table).getAllByRole('row')[1] as HTMLElement;
    expect(
      [...row.querySelectorAll('.sr-label')].map((one) => [
        one.textContent,
        one.getAttribute('aria-hidden'),
      ]),
    ).toEqual(['Section', 'Covers', 'State', 'Wait', 'On it'].map((word) => [word, 'true']));
  });

  it.each([
    [[], null],
    [[22], 'minutes'],
    [[22, 99], 'minutes'],
    [[100, 22], 'hundreds'],
  ])('tells List how long its longest behind table waits: %j is %s (sc-215199)', (waits, said) => {
    const read = floorRead();
    const keys = ['Table 10', 'Table 2'];
    floor.read = {
      ...read,
      room: {
        ...read.room,
        tables: [
          { key: 'Table 1', wait: 130, behind: false },
          ...waits.map((wait, at) => ({ key: keys[at], wait, behind: true })),
        ],
      },
    };
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(screen.getByRole('button', { name: 'List' }));

    expect(screen.getByRole('table').getAttribute('data-behind')).toBe(said);
  });

  it('opens on List with no plan to draw', () => {
    floor.read = { ...floorRead(), courses: [] };
    render(<ServiceRoomView eventId="e1" phase="on" />);

    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('lists no tables and no section card with no floor plan, only the one card (Decided, 6 Dec)', () => {
    floor.read = { ...floorRead(), courses: [] };
    render(<ServiceRoomView eventId="e1" phase="on" />);

    const card = screen.getByRole('region', { name: 'No floor plan for this venue' });
    expect(card.textContent).toContain(
      'Tables show here once they’re added to the event’s seating plan.',
    );
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Sections' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(screen.getByRole('button', { name: 'Show the list' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Sections' })).toBeNull();
  });

  it('keeps Plan and List while the first read is out', () => {
    floor.loading = true;
    localStorage.setItem('soirely.serviceRoom.view', 'list');
    render(<ServiceRoomView eventId="e1" phase="on" />);

    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('Loading the room').getAttribute('aria-busy')).toBe('true');
  });

  it('remembers List and sorts Wait longest first', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    fireEvent.click(screen.getByRole('button', { name: /^Wait/u }));

    const rows = within(screen.getByRole('table'))
      .getAllByRole('row')
      .slice(1)
      .map((one) => within(one).getAllByRole('cell')[0]?.textContent);
    expect(rows).toEqual(['Table 10', 'Table 1', 'Table 2']);
    expect(localStorage.getItem('soirely.serviceRoom.view')).toMatch(/^list@/u);
  });

  it('shows no Alerts and no request buttons without service.manage', () => {
    floor.read = floorRead(false);
    render(<ServiceRoomView eventId="e1" phase="on" />);

    expect(screen.queryByRole('heading', { name: 'Alerts' })).toBeNull();
    fireEvent.click(tiles()[1]!);
    expect(
      screen.getByText('Only someone who can run the floor handles requests on any table.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'I’ll do it' })).toBeNull();
  });

  it('draws each section’s Queue on How it’s going with service.manage (sc-36033)', async () => {
    localStorage.setItem('soirely.serviceRoom.view', 'going');
    vi.spyOn(api, 'howItsGoing').mockRejectedValue(new Error('not here'));
    const board = vi.spyOn(api, 'queueBoard').mockResolvedValue({
      phase: 'notStarted',
      sections: [
        { id: 'a', name: 'Section A', version: 1, ordered: false, places: [], people: [] },
      ],
    });
    render(<ServiceRoomView eventId="e1" phase="notStarted" />);

    expect(await screen.findByText('No tables in Section A yet.', { exact: false })).toBeTruthy();
    expect(board).toHaveBeenCalledWith('e1');
    vi.restoreAllMocks();
  });

  it('keeps the queue open on its section, and one being built, when Start service is pressed elsewhere (sc-215894)', async () => {
    localStorage.setItem('soirely.serviceRoom.view', 'going');
    vi.spyOn(api, 'howItsGoing').mockRejectedValue(new Error('not here'));
    const place = (n: number) => ({
      key: `table:${n}`,
      kind: 'table' as const,
      name: `Table ${n}`,
      seats: [],
      seated: 8,
      offered: false,
      toServe: 0,
      owed: 0,
      owedSince: null,
      served: false,
      trays: [],
      course: { due: 0, served: 0, choice: 0, onTray: 0, kitchen: 0 },
      flags: [],
    });
    const section = { version: 1, ordered: false, people: [] };
    vi.spyOn(api, 'queueBoard').mockResolvedValue({
      phase: 'notStarted',
      sections: [
        { ...section, id: 'a', name: 'Section A', places: [place(1), place(2)] },
        { ...section, id: 'b', name: 'Section B', places: [place(3), place(4)] },
      ],
    });
    const view = render(<ServiceRoomView eventId="e1" phase="notStarted" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Section B/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Build the queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Table 4, not placed yet' }));
    const placed = screen.getByRole('button', { name: 'Table 4, number 1 in the new queue' });

    vi.spyOn(api, 'howItsGoing').mockResolvedValue({
      phase: 'on',
      course: { id: 'main', name: 'Mains' },
      counts: { due: 0, served: 0, onTray: 0, kitchen: 0, choice: 0, toServe: 0, notHere: 0 },
      sections: [],
      kitchen: [],
      alerts: [],
      earlier: [],
      tables: [],
    });
    view.rerender(<ServiceRoomView eventId="e1" phase="on" />);
    expect(placed.isConnected).toBe(true);
    act(() => hub.heard.forEach((heard) => heard({ type: 'service' })));

    expect(
      await screen.findByRole('heading', { name: '0 of 0 guests have had Mains' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Section B/u })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Section B' })).toBeTruthy();
    expect(placed.isConnected).toBe(true);
    vi.restoreAllMocks();
  });

  it('marks the section the queue is on in the Sections card, one with no tables included (sc-215894)', async () => {
    localStorage.setItem('soirely.serviceRoom.view', 'going');
    const queued = { version: 1, ordered: false, people: [] };
    const table = {
      key: 'table:1',
      kind: 'table' as const,
      name: 'Table 1',
      seats: [],
      seated: 8,
      offered: false,
      toServe: 0,
      owed: 0,
      owedSince: null,
      served: false,
      trays: [],
      course: { due: 0, served: 0, choice: 0, onTray: 0, kitchen: 0 },
      flags: [],
    };
    vi.spyOn(api, 'queueBoard').mockResolvedValue({
      phase: 'on',
      sections: [
        { ...queued, id: 'e', name: 'Section E', places: [] },
        { ...queued, id: 'a', name: 'Section A', places: [table] },
      ],
    });
    const row = {
      people: 1,
      due: 0,
      served: 0,
      toServe: 0,
      behind: false,
      leftEach: 0,
      waiters: [],
    };
    vi.spyOn(api, 'howItsGoing').mockResolvedValue({
      phase: 'on',
      course: { id: 'main', name: 'Mains' },
      counts: { due: 0, served: 0, onTray: 0, kitchen: 0, choice: 0, toServe: 0, notHere: 0 },
      sections: [
        { ...row, id: 'a', name: 'Section A' },
        { ...row, id: 'e', name: 'Section E' },
      ],
      kitchen: [],
      alerts: [],
      earlier: [],
      tables: [],
    });
    render(<ServiceRoomView eventId="e1" phase="on" />);
    const inCard = (name: string) =>
      screen.getByRole('button', { name: `Show ${name} in Queue` }).getAttribute('aria-pressed');

    expect(await screen.findByRole('heading', { name: 'Section A' })).toBeTruthy();
    await screen.findByRole('button', { name: 'Show Section A in Queue', pressed: true });
    expect(inCard('Section E')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Show Section E in Queue' }));

    expect(screen.getByRole('heading', { name: 'Section E' })).toBeTruthy();
    expect(inCard('Section E')).toBe('true');
    expect(inCard('Section A')).toBe('false');
    vi.restoreAllMocks();
  });

  it('never reads the queues without service.manage (sc-36033)', async () => {
    floor.read = floorRead(false);
    localStorage.setItem('soirely.serviceRoom.view', 'going');
    const board = vi.spyOn(api, 'queueBoard');
    render(<ServiceRoomView eventId="e1" phase="on" />);
    await act(() => new Promise((done) => setTimeout(done, 10)));

    expect(board).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Queue' })).toBeNull();
    vi.restoreAllMocks();
  });

  it('refuses a take while offline and keeps nothing to send', async () => {
    floor.online = false;
    floor.takeRequest.mockResolvedValue('offline');
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(tiles()[1]!);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'I’ll do it' }));
    });

    expect(
      screen.getAllByText(
        'Taking, finishing and declining a request need a connection. Nothing is kept to send later.',
      ).length,
    ).toBeGreaterThan(0);
  });
});

const ROOM_CSS = readFileSync(join(import.meta.dirname, 'room.css'), 'utf8');

function seated(
  id: string,
  seat: number,
  name: string | null,
  change: Partial<ServiceGuestRead> = {},
): ServiceGuestRead {
  return { ...guest(id, name ?? ''), seat, name, ...change };
}

function withGuests(guests: ServiceGuestRead[]): FloorRead {
  const read = floorRead();
  const [course] = read.courses;
  const room = { ...table('Table 1', 'A'), guests };

  return {
    ...read,
    courses: [
      {
        ...course!,
        items: [{ key: 'plantain', name: 'Plantain', readyIn: 5 }],
        tables: [room],
      },
    ],
  } as unknown as FloorRead;
}

function withRequest(change: Partial<GuestRequestRead>): FloorRead {
  return { ...floorRead(), requests: [{ ...REQUEST, ...change }] } as FloorRead;
}

const panel = () => screen.getByRole('complementary');

function openTable2(): () => void {
  const { rerender } = render(<ServiceRoomView eventId="e1" phase="on" />);
  fireEvent.click(tiles()[1]!);

  return () => rerender(<ServiceRoomView eventId="e1" phase="on" />);
}

describe('Service room, the panel’s foot (sc-215199)', () => {
  it.each([
    ['en', 'On it'],
    ['es', 'Personal de la mesa'],
    ['fr', 'Équipe de la table'],
    ['pt', 'Equipa da mesa'],
  ])('sets who is on it apart in bold, its line unchanged, in %s', async (lng, word) => {
    await i18next.changeLanguage(lng);
    try {
      render(<ServiceRoomView eventId="e1" phase="on" />);
      fireEvent.click(document.querySelectorAll('.sr-tile')[1]!);
      const foot = panel().querySelector('.sr-on-it')!;
      expect(foot.querySelector('strong')?.textContent).toBe(word);
      expect(foot.textContent).toBe(
        i18next.t('service.floor.onIt', { section: 'Section B', people: 'Bisi Lawal' }),
      );
    } finally {
      await i18next.changeLanguage('en');
    }
  });
});

describe('Service room, each state’s shape', () => {
  it('gives each word in the Key its own shape, and room.css draws every one', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);

    const key = screen.getByRole('heading', { name: 'Key' }).parentElement!;
    const shapes = [...key.querySelectorAll('.sr-shape')].map((one) =>
      one.getAttribute('data-shape'),
    );
    expect(shapes).toHaveLength(6);
    expect(new Set(shapes).size).toBe(6);
    for (const shape of shapes) expect(ROOM_CSS).toContain(`.sr-shape[data-shape='${shape}'] {`);
  });

  it.each(['en', 'es', 'fr', 'pt'])(
    'says Behind and Flagged in words with no placeholder, in %s (sc-119118)',
    async (lng) => {
      await i18next.changeLanguage(lng);
      try {
        render(<ServiceRoomView eventId="e1" phase="on" />);

        const key = document.querySelector('.sr-key')!;
        const lines = [...key.querySelectorAll('li')].map((one) => one.textContent ?? '');
        expect(lines).toHaveLength(9);
        for (const line of lines) expect(line).not.toMatch(/[{}]|service\./u);
        expect(key.querySelector("[data-word='behind']")?.textContent).toBe(
          i18next.t('service.room.key.behindMeans', { count: 20 }),
        );
        expect(key.querySelector('.sr-flagged')?.textContent).toBe(
          i18next.t('service.room.key.flaggedMeans'),
        );
      } finally {
        await i18next.changeLanguage('en');
      }
    },
  );

  it('reads the Key’s Behind and Flagged lines in English as [en] settled them', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);

    const key = screen.getByRole('heading', { name: 'Key' }).parentElement!;
    expect(
      within(key).getByText('Behind: waiting 20 min or more, nothing on its way'),
    ).toBeTruthy();
    expect(
      within(key).getByText('Flagged: the number of guests with a flag still to serve'),
    ).toBeTruthy();
  });

  it('keeps every mark in the Key on the first line of a word that wraps', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);

    const key = screen.getByRole('heading', { name: 'Key' }).parentElement!;
    const lines = [...key.querySelectorAll('.sr-state, .sr-extra')];
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.querySelector(':scope > :is(.sr-shape, svg)')).not.toBeNull();
    }
    const line = cssRule('.sr-state,\n.sr-extra', ROOM_CSS);
    expect(line).toContain('flex-wrap: nowrap;');
    expect(line).toContain('align-items: flex-start;');
    const mark = cssRule(':is(.sr-state, .sr-extra) > :is(.sr-shape, svg)', ROOM_CSS);
    expect(mark).toContain('flex: none;');
    expect(mark).toContain('margin-top: calc((1lh - 14px) / 2);');
  });

  it('draws each seat around the table by its stage, the hatch included', () => {
    floor.read = withGuests([
      seated('a', 1, 'Adaeze Obi'),
      seated('b', 2, 'Bola Ade', {
        order: { ...guest('b', 'Bola Ade').order!, held: true, holding: ['plantain'] },
      }),
      seated('c', 3, 'Chidi Eze', { order: null, noOrder: 'notHereYet' }),
    ]);
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(tiles()[0]!);

    const ring = panel().querySelector('svg.sr-ring')!;
    const seats = [...ring.querySelectorAll('.sr-ring-seat')].map((one) =>
      one.getAttribute('data-shape'),
    );
    expect(seats).toEqual(['ring', 'hatched', 'dashed']);
    for (const shape of seats) expect(ROOM_CSS).toContain(`.sr-ring-seat[data-shape='${shape}'] {`);
    expect(ring.querySelector('pattern#sr-hatch')).not.toBeNull();
  });
});

describe('Service room, the panel’s seats', () => {
  it('reads an arrived guest’s seat Not fired yet beside a guest not here yet', () => {
    floor.read = withGuests([
      seated('a', 1, 'Adaeze Obi', { order: null, noOrder: null }),
      seated('b', 2, 'Bola Ade', { order: null, noOrder: 'notHereYet' }),
    ]);
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(tiles()[0]!);

    const rows = within(panel()).getAllByRole('listitem');
    const row = (name: string) => rows.find((one) => one.textContent?.includes(name))!;
    expect(within(row('Seat 1 · Adaeze Obi')).getByText('Not fired yet')).toBeTruthy();
    expect(within(row('Seat 2 · Bola Ade')).getByText('Not here yet')).toBeTruthy();
  });

  it('names a guest only where the read gives a name', () => {
    floor.read = withGuests([seated('a', 1, null), seated('b', 2, 'Bola Ade')]);
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(tiles()[0]!);

    expect(within(panel()).getByText('Seat 1')).toBeTruthy();
    expect(within(panel()).getByText('Seat 2 · Bola Ade')).toBeTruthy();
  });

  it('shows a held guest’s choice, and each owed plate with its reason', () => {
    const order = guest('a', 'Adaeze Obi').order!;
    floor.read = withGuests([
      seated('a', 1, 'Adaeze Obi', {
        order: { ...order, held: true, holding: ['plantain'], choice: 'waitForAll' },
      }),
      seated('b', 2, 'Bola Ade', {
        order: {
          ...order,
          id: 'plate-b',
          stage: 'served',
          owed: [
            {
              ...order,
              id: 'owed-b',
              isOrder: false,
              owedReason: 'sentBack',
              sentBack: [{ reason: 'dropped', at: '2026-11-27T19:12:00Z', by: null }],
            },
          ],
        },
      }),
    ]);
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(tiles()[0]!);

    expect(
      within(panel()).getByText('Plantain · Ready in about 5 min · Wait for all'),
    ).toBeTruthy();
    expect(within(panel()).getByText('Sent back · Dropped · Goat curry')).toBeTruthy();
  });

  it('names a chef’s choice holding a guest, never its key', () => {
    const order = guest('a', 'Adaeze Obi').order!;
    const read = withGuests([
      seated('a', 1, 'Adaeze Obi', {
        order: { ...order, held: true, holding: ['~chefs-choice'], choice: 'waitForAll' },
      }),
    ]);
    const [course] = read.courses;
    floor.read = {
      ...read,
      courses: [{ ...course!, items: [{ key: '~chefs-choice', name: null, readyIn: 10 }] }],
    } as unknown as FloorRead;
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(tiles()[0]!);

    expect(
      within(panel()).getByText('Chef’s choice · Ready in about 10 min · Wait for all'),
    ).toBeTruthy();
  });

  it('lists a flagged guest whose order is served with the owed plate that keeps them listed', () => {
    const order = guest('a', 'Adaeze Obi').order!;
    floor.read = withGuests([
      seated('a', 1, 'Adaeze Obi', {
        flags: { ...NO_FLAGS, allergens: ['peanuts'] },
        order: {
          ...order,
          stage: 'served',
          owed: [{ ...order, id: 'owed-a', isOrder: false, owedReason: 'toFollow' }],
        },
      }),
    ]);
    render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(tiles()[0]!);

    const flagged = screen.getByRole('region', { name: 'Flagged guests' });
    expect(within(flagged).getByText('To follow · Goat curry')).toBeTruthy();
  });
});

describe('Service room, each request action from the panel', () => {
  it('offers I’ll do it, Done and Decline on a request nobody has taken', () => {
    openTable2();

    expect(within(panel()).getByRole('button', { name: 'I’ll do it' })).toBeTruthy();
    expect(within(panel()).getByRole('button', { name: 'Done' })).toBeTruthy();
    expect(within(panel()).getByRole('button', { name: 'Decline' })).toBeTruthy();
  });

  it('offers Done and Decline on a moment where the API does: the floor lead, or service.manage with no floor lead', () => {
    floor.read = withRequest({ kind: 'moment', canTake: false });
    openTable2();

    expect(within(panel()).queryByRole('button', { name: 'I’ll do it' })).toBeNull();
    expect(within(panel()).getByRole('button', { name: 'Done' })).toBeTruthy();
    expect(within(panel()).getByRole('button', { name: 'Decline' })).toBeTruthy();
  });

  it('says who has a moment: the floor lead by name, or whoever manages service while nobody leads', () => {
    floor.read = withRequest({ kind: 'moment', canTake: false });
    const rerender = openTable2();
    expect(within(panel()).getByText(/^With Ifeoma Nduka, floor lead · open/)).toBeTruthy();

    floor.read = {
      ...withRequest({ kind: 'moment', canTake: false }),
      floorLead: null,
    } as FloorRead;
    rerender();
    expect(within(panel()).getByText(/^With whoever manages service · open/)).toBeTruthy();
    expect(within(panel()).queryByText(/^With , floor lead/)).toBeNull();
  });

  it('offers no button on a moment while somebody else leads the floor', () => {
    floor.read = withRequest({
      kind: 'moment',
      canTake: false,
      canDone: false,
      canDecline: false,
    });
    openTable2();

    expect(within(panel()).getByText('More napkins, please.')).toBeTruthy();
    for (const name of ['I’ll do it', 'Done', 'Decline'])
      expect(within(panel()).queryByRole('button', { name })).toBeNull();
  });

  it('offers Done and Decline on a request somebody else has taken', () => {
    floor.read = withRequest({
      takenBy: { name: 'Kemi Bello', you: false },
      takenAt: '2026-11-27T19:11:00Z',
      canTake: false,
    });
    openTable2();

    expect(within(panel()).queryByRole('button', { name: 'I’ll do it' })).toBeNull();
    expect(within(panel()).getByRole('button', { name: 'Done' })).toBeTruthy();
    expect(within(panel()).getByRole('button', { name: 'Decline' })).toBeTruthy();
  });

  it('reads out You’re on it, Done and Declined', async () => {
    floor.takeRequest.mockResolvedValue('taken');
    floor.finishRequest.mockResolvedValue('closed');
    floor.declineRequest.mockResolvedValue('closed');
    openTable2();
    const live = () => document.querySelector('[aria-live="polite"]')?.textContent;

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'I’ll do it' }));
    });
    expect(live()).toBe('You’re on it. More napkins, please.');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    });
    expect(live()).toBe('Done. More napkins, please.');

    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Out of napkins' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Decline request' }));
    });
    expect(live()).toBe('Declined. More napkins, please.');
  });

  it.each([
    ['stage', /^Not changed\. Seat 2’s Main became Dishing before Done/u],
    ['flag', /^Not changed\. A flag added since rules out Jollof rice for seat 2/u],
  ] as const)(
    'keeps a Change a plate open with Decline when Done is refused for %s',
    async (refused, said) => {
      floor.read = withRequest({
        kind: 'plate',
        seat: '2',
        words: 'Jollof instead',
        plate: {
          course: { id: 'main', name: 'Main' },
          now: { name: 'Goat curry', variant: null },
          next: { name: 'Jollof rice', variant: null },
          flags: NO_FLAGS,
          blocked: null,
        },
      } as Partial<GuestRequestRead>);
      floor.finishRequest.mockResolvedValue(refused);
      openTable2();

      await act(async () => {
        fireEvent.click(within(panel()).getByRole('button', { name: 'Done' }));
      });

      const requests = screen.getByRole('heading', { name: 'Requests · 1' }).parentElement!;
      expect(within(requests).getByText(said)).toBeTruthy();
      expect(within(requests).queryByRole('button', { name: 'Done' })).toBeNull();
      expect(within(requests).getByRole('button', { name: 'Decline' })).toBeTruthy();
    },
  );

  it('says why Done is gone when the read already has the plate blocked (sc-4026)', () => {
    floor.read = withRequest({
      kind: 'plate',
      seat: '1',
      words: 'Jollof instead',
      canDone: false,
      plate: {
        course: { id: 'main', name: 'Mains' },
        now: { name: 'Goat curry', variant: null },
        next: { name: 'Jollof rice', variant: null },
        flags: NO_FLAGS,
        blocked: 'stage',
      },
    } as Partial<GuestRequestRead>);
    openTable2();

    const requests = screen.getByRole('heading', { name: 'Requests · 1' }).parentElement!;
    expect(
      within(requests).getByText(/^Not changed\. Seat 1’s Mains became Dishing before Done/u),
    ).toBeTruthy();
    expect(within(requests).queryByRole('button', { name: 'Done' })).toBeNull();
    expect(within(requests).getByRole('button', { name: 'Decline' })).toBeTruthy();
  });

  it('marks a tray its waiter paused as Paused (sc-4026)', () => {
    const read = floorRead();
    read.courses[0]!.tables[1]!.guests[0]!.order!.trayId = 'tray-1';
    read.courses[0]!.trays = [
      {
        id: 'tray-1',
        courseId: 'main',
        table: 'Table 2',
        waiter: { id: 'staff', name: 'Ifeoma Owner' },
        plates: ['plate-g-Table 2'],
        done: false,
        paused: { at: '2026-11-27T19:20:00Z', by: { id: 'staff', name: 'Ifeoma Owner' } },
      },
    ];
    floor.read = read;
    openTable2();

    const trays = screen.getByRole('heading', { name: 'Trays' }).parentElement!;
    expect(within(trays).getByText('Paused')).toBeTruthy();
  });

  it('moves a request somebody closed first to Closed at this table, and keeps why over a close and reopen', async () => {
    floor.finishRequest.mockImplementation(async () => {
      floor.read = withRequest({
        closed: {
          outcome: 'done',
          by: { name: 'Kemi Bello', you: false },
          at: '2026-11-27T19:14:00Z',
          reason: null,
        },
        canTake: false,
        canDone: false,
        canDecline: false,
      });
      return 'notClosed';
    });
    const reread = openTable2();

    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Done' }));
    });
    reread();

    const notice = /^Not closed\. Kemi Bello closed this request at /u;
    const closedPart = () => screen.getByRole('region', { name: 'Closed at this table' });
    expect(screen.getByRole('heading', { name: 'Requests · 0' })).toBeTruthy();
    expect(within(closedPart()).getByText(notice)).toBeTruthy();
    expect(within(closedPart()).getByText(/^Done · Kemi Bello · \S/u)).toBeTruthy();

    fireEvent.click(within(panel()).getByRole('button', { name: 'Close' }));
    fireEvent.click(tiles()[1]!);
    expect(within(closedPart()).getByText(notice)).toBeTruthy();
  });

  it.each([
    ['done', 'Done', null],
    ['declined', 'Declined', 'No high chair left.'],
  ] as const)(
    'says Someone in the row and the notice of a %s request whose closer’s name was erased (sc-211459)',
    async (outcome, word, reason) => {
      floor.finishRequest.mockImplementation(async () => {
        floor.read = withRequest({
          closed: { outcome, by: null, at: '2026-11-27T19:14:00Z', reason },
          canTake: false,
          canDone: false,
          canDecline: false,
        });
        return 'notClosed';
      });
      const reread = openTable2();

      await act(async () => {
        fireEvent.click(within(panel()).getByRole('button', { name: 'Done' }));
      });
      reread();

      const closed = within(screen.getByRole('region', { name: 'Closed at this table' }));
      expect(closed.getByText(/^Not closed\. Someone closed this request at \S/u)).toBeTruthy();
      expect(closed.getByText(new RegExp(`^${word} · Someone · \\S`, 'u'))).toBeTruthy();
      if (reason != null) expect(closed.getByText(`Why: ${reason}`)).toBeTruthy();
    },
  );

  it.each(['Done', 'Decline'])(
    'refuses %s while offline and keeps nothing to send',
    async (name) => {
      floor.online = false;
      floor.finishRequest.mockResolvedValue('offline');
      openTable2();

      await act(async () => {
        fireEvent.click(within(panel()).getByRole('button', { name }));
      });

      expect(
        screen.getAllByText(
          'Taking, finishing and declining a request need a connection. Nothing is kept to send later.',
        ).length,
      ).toBeGreaterThan(0);
      expect(screen.queryByRole('textbox')).toBeNull();
    },
  );
});

describe('Service room, focus on a refusal whose re-read is slow (sc-213366)', () => {
  const AT = '2026-11-27T19:14:00Z';
  const GONE = { canTake: false, canDone: false, canDecline: false };
  const kemi = { name: 'Kemi Bello', you: false };
  const closedBy = (by: typeof kemi | null, reason: string | null = null) =>
    withRequest({
      ...GONE,
      closed: { outcome: reason == null ? 'done' : 'declined', by, at: AT, reason },
    } as Partial<GuestRequestRead>);
  const takenByKemi = () => withRequest({ takenBy: kemi, takenAt: AT, canTake: false });
  const opener = () => document.querySelector<HTMLElement>('#sr-t-Table-2')!;
  const NOT_CLOSED = /^Not closed\. Kemi Bello closed this request at \S/u;
  const NOT_TAKEN = /^Not taken\. Kemi Bello took this request at \S/u;
  const TAKE_CLOSED = /^Not taken\. Kemi Bello closed this request at \S/u;
  const takenThenClosed = () => {
    const read = closedBy(kemi);
    const requests = read.requests?.map((one) => ({ ...one, takenBy: kemi, takenAt: AT }));

    return { ...read, requests } as typeof read;
  };

  function openIn(view: 'Plan' | 'List'): () => void {
    const { rerender } = render(<ServiceRoomView eventId="e1" phase="on" />);
    fireEvent.click(screen.getByRole('button', { name: view }));
    fireEvent.click(opener());

    return () => rerender(<ServiceRoomView eventId="e1" phase="on" />);
  }

  async function press(name: string): Promise<void> {
    const button = within(panel()).getByRole('button', { name });
    button.focus();
    await act(async () => {
      fireEvent.click(button);
    });
  }

  async function refused(action: string, take = 'notTaken'): Promise<void> {
    floor.takeRequest.mockResolvedValue(take);
    floor.finishRequest.mockResolvedValue('notClosed');
    floor.declineRequest.mockResolvedValue('notClosed');
    await press(action);
    if (action !== 'Decline') return;
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'None left' } });
    await press('Decline request');
  }

  const REFUSALS = [
    ['Done', 'Plan', () => closedBy(kemi), NOT_CLOSED],
    ['Done', 'List', () => closedBy(null), /^Not closed\. Someone closed this request at \S/u],
    ['Decline', 'List', () => closedBy(kemi, 'No high chair left.'), NOT_CLOSED],
    ['I’ll do it', 'Plan', takenByKemi, NOT_TAKEN],
    ['I’ll do it', 'Plan', () => closedBy(kemi), TAKE_CLOSED, 'takeClosed'],
    ['I’ll do it', 'List', () => closedBy(kemi, 'No high chair left.'), TAKE_CLOSED, 'takeClosed'],
    ['I’ll do it', 'List', takenThenClosed, TAKE_CLOSED, 'takeClosed'],
    [
      'I’ll do it',
      'Plan',
      () => closedBy(null),
      /^Not taken\. Someone closed this request at \S/u,
      'takeClosed',
    ],
    [
      'I’ll do it',
      'Plan',
      () => closedBy({ name: 'Ifeoma Owner', you: true }),
      /^Not taken\. Ifeoma Owner closed this request at \S/u,
      'takeClosed',
    ],
  ] as const;

  it.each(REFUSALS)(
    'focuses the notice of a refused %s in %s once, when the late re-read brings it',
    async (action, view, after, notice, take?) => {
      const reread = openIn(view);
      await refused(action, take);
      reread();
      expect(screen.queryByText(notice)).toBeNull();

      floor.read = after();
      reread();
      const shown = screen.getByText(notice).closest<HTMLElement>('.sr-notice');
      expect(shown).not.toBeNull();
      expect(document.activeElement).toBe(shown);

      const close = within(panel()).getByRole('button', { name: 'Close' });
      close.focus();
      reread();
      expect(document.activeElement).toBe(close);
    },
  );

  it.each(REFUSALS)(
    'leaves focus where the person moved it after a refused %s in %s',
    async (action, view, after, notice, take?) => {
      const reread = openIn(view);
      await refused(action, take);
      const close = within(panel()).getByRole('button', { name: 'Close' });
      close.focus();

      floor.read = after();
      reread();
      expect(screen.getByText(notice)).toBeTruthy();
      expect(document.activeElement).toBe(close);

      close.blur();
      reread();
      expect(document.activeElement).toBe(document.body);
    },
  );

  it.each(REFUSALS)(
    'keeps the panel closed and focus on its table after a refused %s in %s',
    async (action, view, after, _notice, take?) => {
      const reread = openIn(view);
      await refused(action, take);
      await press('Close');
      expect(document.activeElement).toBe(opener());

      floor.read = after();
      reread();
      expect(screen.queryByRole('heading', { level: 2, name: 'Table 2' })).toBeNull();
      expect(document.activeElement).toBe(opener());
    },
  );

  it.each([
    ['Done', () => closedBy(kemi), NOT_CLOSED],
    ['I’ll do it', takenByKemi, NOT_TAKEN],
  ] as const)(
    'focuses the notice of a refused %s when the re-read is already back',
    async (action, after, notice) => {
      const reread = openIn('Plan');
      const answer = action === 'Done' ? 'notClosed' : 'notTaken';
      const mock = action === 'Done' ? floor.finishRequest : floor.takeRequest;
      let refuse = (_: string) => {};
      mock.mockReturnValue(
        new Promise<string>((resolve) => {
          refuse = resolve;
        }),
      );
      await press(action);
      floor.read = after();
      reread();
      await act(async () => refuse(answer));

      expect(document.activeElement).toBe(screen.getByText(notice).closest('.sr-notice'));
    },
  );

  it('shows a take refused by a close under Closed at this table, with no button left', async () => {
    const reread = openIn('Plan');
    await refused('I’ll do it', 'takeClosed');
    floor.read = closedBy(kemi);
    reread();

    const part = screen.getByRole('region', { name: 'Closed at this table' });
    expect(within(part).getByText(TAKE_CLOSED)).toBeTruthy();
    expect(within(panel()).queryByRole('button', { name: 'I’ll do it' })).toBeNull();
  });

  it('brings no notice back when a request somebody took first is closed later', async () => {
    const reread = openIn('Plan');
    await refused('I’ll do it');
    floor.read = takenByKemi();
    reread();
    expect(screen.getByText(NOT_TAKEN)).toBeTruthy();

    floor.read = takenThenClosed();
    reread();
    expect(document.querySelector('.sr-notice')).toBeNull();
  });

  it.each(['Done', 'I’ll do it'])('focuses the notice of a failed %s at once', async (action) => {
    floor.finishRequest.mockResolvedValue('failed');
    floor.takeRequest.mockResolvedValue('failed');
    openIn('Plan');
    await press(action);

    expect(document.activeElement?.id).toBe('sr-notice-r1');
  });

  it('keeps the notice’s warning icon its own size, however long the words beside it (sc-215200)', () => {
    expect(cssRule('.sr-notice > svg', ROOM_CSS)).toContain('flex: none;');
  });

  it('keeps the offline banner’s icon its own size too (sc-215200)', () => {
    expect(cssRule('.rk-refused > svg', ROOM_CSS)).toContain('flex: none;');
  });
});

describe('Service room, the Show switch in a narrow desk window (sc-159873, sc-160540)', () => {
  it('at every width goes onto more lines between buttons, never shrinking one below its words', () => {
    expect(cssRule('.rk-views', ROOM_CSS)).toContain('flex-wrap: wrap');
    expect(cssRule('.rk-view', ROOM_CSS)).toContain('flex: none');
    expect(cssRule('.rk-view', ROOM_CSS)).toContain('max-width: 100%');
    expect(cssRule('.rk-view', ROOM_CSS)).toContain('overflow-wrap: normal');
    expect(ROOM_CSS).not.toContain('@media (width > 40rem)');
  });

  it('up to 640 px takes Service’s gutter as its edge', () => {
    expect(cssRule('.sf .rk-views', mediaBlock('(width <= 40rem)', ROOM_CSS))).toContain(
      'padding-inline: 0;',
    );
  });
});
