import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { routes } from '../index.tsx';

const NAMED = { eventId: 'ev_1', name: 'Tunde', locale: 'en' };

function crew(time: string) {
  const startsAt = `2027-03-06T${time}:00+01:00`;
  const item = { id: 'it_1', title: 'Toasts', place: null, role: null, lengthMinutes: null };

  return {
    kind: 'order',
    ...NAMED,
    at: '2027-03-06T14:10:00+01:00',
    opensAt: null,
    days: [{ day: '2027-03-06', items: [{ ...item, startsAt, state: 'ahead' }] }],
  };
}

function cue(time: string) {
  const startsAt = `2027-03-06T${time}:00+01:00`;

  return {
    kind: 'cues',
    ...NAMED,
    at: '2027-03-06T14:10:00+01:00',
    role: null,
    place: null,
    left: 1,
    on: { id: 'it_1', title: 'Toasts', place: null, note: null, startsAt },
    later: [],
  };
}

const LINKS = [
  ['crew link', '/crew/tok', '/api/crew-links/page', crew],
  ['cue link', '/c/tok', '/api/cue-links/page', cue],
] as const;

describe.each(LINKS)('A late answer on the %s (sc-218582)', (_, path, endpoint, page) => {
  let held: { resolve: (answer: Response) => void; reject: (error: Error) => void }[];

  beforeEach(() => {
    held = [];
    vi.stubGlobal(
      'EventSource',
      class {
        close(): void {}
      },
    );
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) =>
      new URL(String(input)).pathname === endpoint
        ? new Promise((resolve, reject) => held.push({ resolve, reject }))
        : Promise.resolve(new Response('{}')),
    );
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));
  const browser = (event: 'online' | 'offline') =>
    act(() => void window.dispatchEvent(new Event(event)));
  const answer = async (ask: number, body: unknown, status = 200) => {
    held[ask]!.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await settle();
  };
  const fail = async (ask: number) => {
    held[ask]!.reject(new TypeError('Failed to fetch'));
    await settle();
  };
  const expectShown = (time: string, warning: string | null) => {
    expect(document.querySelector('main time')?.textContent).toContain(time);
    expect(screen.queryByRole('status')?.textContent ?? null).toBe(warning);
  };
  const AS_OF = 'Times as of 14:10';

  async function goOfflineWithOneHeld() {
    await answer(0, page('15:00'));
    browser('online');
    expect(held).toHaveLength(2);
    expectShown('15:00', null);
    browser('offline');
    expectShown('15:00', AS_OF);
  }

  it('keeps the times and the warning when the held answer lands offline', async () => {
    await goOfflineWithOneHeld();

    await answer(1, page('15:30'));

    expectShown('15:00', AS_OF);
  });

  it('keeps them when the link’s end lands offline', async () => {
    await goOfflineWithOneHeld();

    await answer(1, { title: 'access.not_found', status: 404 }, 404);

    expectShown('15:00', AS_OF);
  });

  it('changes the time and clears the warning together once the reconnect answer lands', async () => {
    await goOfflineWithOneHeld();
    browser('online');
    expectShown('15:00', AS_OF);

    await answer(1, page('15:30'));
    expectShown('15:00', AS_OF);

    await answer(2, page('15:45'));
    expectShown('15:45', null);
  });

  it('keeps the old time and the warning through a failed first reconnect', async () => {
    await goOfflineWithOneHeld();
    browser('online');

    await fail(2);
    expectShown('15:00', AS_OF);

    browser('online');
    await answer(3, page('15:45'));
    expectShown('15:45', null);
  });

  it('shows a first answer that lands offline, with the warning', async () => {
    browser('offline');

    await answer(0, page('15:00'));

    expectShown('15:00', AS_OF);
  });
});
