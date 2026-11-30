import type {
  FloorRead,
  GuestRequestRead,
  ServiceGuestRead,
  ServiceTableRead,
} from '@soirely/domain';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ServiceRoomView } from './ServiceRoomView.tsx';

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
  online: true,
  takeRequest: vi.fn(),
  finishRequest: vi.fn(),
  declineRequest: vi.fn(),
}));

vi.mock('../../public/useFloor.ts', () => ({
  useFloor: () => ({
    seen: { kind: 'shown', floor: floor.read },
    freshness: floor.online
      ? { state: 'connected', asOf: null }
      : { state: 'noConnection', asOf: new Date('2026-11-27T19:30:00Z') },
    takeRequest: floor.takeRequest,
    finishRequest: floor.finishRequest,
    declineRequest: floor.declineRequest,
    retry: () => {},
  }),
}));

beforeEach(() => {
  floor.read = floorRead();
  floor.online = true;
  floor.takeRequest.mockReset();
  floor.finishRequest.mockReset();
  floor.declineRequest.mockReset();
  try {
    localStorage.clear();
  } catch {
    // Storage is optional here.
  }
});

const tiles = () =>
  within(screen.getByRole('region', { name: 'Plan' }))
    .getAllByRole('button')
    .filter((one) => one.hasAttribute('aria-expanded'));

describe('Service room', () => {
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

  it('goes to the table from an alert', () => {
    render(<ServiceRoomView eventId="e1" phase="on" />);

    fireEvent.click(screen.getByRole('button', { name: 'Go to table' }));

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 2, name: 'Table 10' }),
    );
  });

  it('opens on List with no plan to draw', () => {
    floor.read = { ...floorRead(), courses: [] };
    render(<ServiceRoomView eventId="e1" phase="on" />);

    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true');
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
    expect(localStorage.getItem('soirely.serviceRoom.view')).toBe('list');
  });

  it('shows no Alerts and no request buttons without service.manage', () => {
    floor.read = floorRead(false);
    render(<ServiceRoomView eventId="e1" phase="on" />);

    expect(screen.queryByRole('heading', { name: 'Alerts' })).toBeNull();
    fireEvent.click(tiles()[1]!);
    expect(screen.getByText('Handling requests on any table needs Run the service.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'I’ll do it' })).toBeNull();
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
