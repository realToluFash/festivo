import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { forgetEventsTab } from '@soirely/domain';
import { useContext, useLayoutEffect, useState } from 'react';

import { __setSessionState } from '../session.ts';
import { OWNER_PERMISSIONS, membership } from '../test-memberships.ts';
import { routes } from '../routes/index.tsx';
import { type Stale, StaleScreen } from '../offline.ts';
import { OfflineBox, OfflineProvider, StaleBand } from './OfflineBand.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

function signedIn(): void {
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Folake Adeyemi',
      email: 'folake@ire.events',
      verified: true,
      complete: true,
      awaiting: null,
      providers: [],
      userId: 'u1',
      needsOrganisation: false,
      hasPassword: true,
      organisation: IRE,
      organisations: [IRE],
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
    },
  });
}

function draft(name: string) {
  return {
    id: 'ev_1',
    organisationId: 'org_1',
    name,
    type: 'wedding',
    status: 'draft',
    startsAt: '2026-11-14T16:00:00+01:00',
    endsAt: '2026-11-15T02:00:00+01:00',
    timeZone: 'Africa/Lagos',
    dayCount: 2,
    currency: 'NGN',
    cover: null,
    venue: null,
    arrivalNote: null,
    hosts: [],
    madeLiveAt: null,
    pausedAt: null,
    phase: 'draft',
    concludedAt: null,
    createdAt: '2026-10-21T09:00:00+00:00',
    permissions: OWNER_PERMISSIONS,
    milestones: [],
  };
}

type Soirely = 'answers' | 'unreachable' | 'broken' | 'refresh503';

/** Events' two requests, answered with whatever the event is called by then, or not answered at all. */
function serving(state: { soirely: Soirely; name: string }) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input));

    if (state.soirely === 'unreachable') throw new TypeError('Failed to fetch');
    if (state.soirely === 'broken') return new Response('{}', { status: 503 });
    if (state.soirely === 'refresh503')
      return new Response('{}', { status: url.pathname === '/api/auth/refresh' ? 503 : 401 });
    if (url.pathname !== '/api/orgs/org_1/events') return new Response('{}', { status: 200 });

    const finished = url.searchParams.get('finished') === 'true';
    const events = finished ? [] : [draft(state.name)];

    return new Response(JSON.stringify({ events, total: events.length }), { status: 200 });
  });
}

function band(): HTMLElement | null {
  return document.querySelector('.offline-band, .ev-offline');
}

function goOffline(): void {
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
}

function comeBack(): void {
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
}

async function onEvents(): Promise<void> {
  render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/events'] })} />,
  );
  fireEvent.click(await screen.findByRole('tab', { name: /^Drafts/ }));
  await screen.findByText('Adaeze and Tunde', { selector: '#content *' });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  forgetEventsTab();
});

describe('the offline band (sc-22586)', () => {
  it('shows the minute Events last loaded once the browser goes offline, and keeps the list', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 26, 20, 9, 30));
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    serving(state);
    await onEvents();

    state.soirely = 'unreachable';
    goOffline();

    await waitFor(() => expect(band()?.textContent).toContain('Offline · as of 20:09'));
    expect(screen.getByText('Adaeze and Tunde', { selector: '#content *' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();
    await waitFor(() =>
      expect(
        document.querySelector(':is(.offline-band, .offline-box) > [aria-live="polite"]')
          ?.textContent,
      ).toBe('Offline · as of 20:09'),
    );
  });

  it('is the amber box above the title at a desk, where Events has no band (sc-39471)', async () => {
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    serving(state);
    await onEvents();

    state.soirely = 'unreachable';
    goOffline();

    const box = await waitFor(() => {
      const found = document.querySelector('.ev-offline');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    const title = screen.getByRole('heading', { level: 1, name: 'Events' });

    expect(document.querySelector('.offline-band')).toBeNull();
    expect(box.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(box).getByRole('button', { name: 'Try again' })).toBeDefined();
  });

  it('loads again when the network returns, goes once Soirely answers, and shows what changed meanwhile', async () => {
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    serving(state);
    await onEvents();

    state.soirely = 'unreachable';
    goOffline();
    await waitFor(() => expect(band()).not.toBeNull());

    comeBack();
    await waitFor(() => expect(band()).not.toBeNull());

    goOffline();
    state.soirely = 'answers';
    state.name = 'Adaeze and Tunde, renamed';
    comeBack();

    await screen.findByText('Adaeze and Tunde, renamed');
    expect(band()).toBeNull();
  });

  it('shows when a refresh fails to reach Soirely, and Try again brings the screen back to its title', async () => {
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    serving(state);
    await onEvents();

    state.soirely = 'unreachable';
    comeBack();
    goOffline();
    await waitFor(() => expect(band()).not.toBeNull());

    state.soirely = 'answers';
    act(() => screen.getByRole('button', { name: 'Try again' }).click());

    await waitFor(() => expect(band()).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Events' })),
    );
  });

  it('joins a second press to the load already out, and gives that load up 20 s after the first press', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    const fetched = serving(state);
    await onEvents();

    goOffline();
    await waitFor(() => expect(band()).not.toBeNull());
    fetched.mockImplementation(() => new Promise<Response>(() => {}));
    const asked = fetched.mock.calls.length;
    const said = document.querySelector(':is(.offline-band, .offline-box) [aria-live]');

    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    await screen.findByText('Refreshing…');
    const askedByFirstPress = fetched.mock.calls.length - asked;
    expect(askedByFirstPress).toBeGreaterThan(0);

    await act(() => vi.advanceTimersByTimeAsync(5_000));
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    await act(() => vi.advanceTimersByTimeAsync(14_000));
    expect(fetched.mock.calls.length - asked).toBe(askedByFirstPress);
    expect(screen.getByText('Refreshing…')).toBeDefined();

    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(screen.queryByText('Refreshing…')).toBeNull();
    expect(band()).not.toBeNull();
    expect(document.activeElement).not.toBe(screen.getByRole('heading', { name: 'Events' }));
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(said?.textContent).toMatch(/^Offline · as of /);
  });

  it('never shows for an answer, a 5xx included: the screen keeps its own words', async () => {
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    serving(state);
    await onEvents();

    state.soirely = 'broken';
    goOffline();
    await waitFor(() => expect(band()).not.toBeNull());
    comeBack();

    await screen.findByText('The events did not load. Try again in a moment.');
    expect(band()).toBeNull();
  });

  it('goes when the token refresh answers 503, and asks no more: that is an answer too', async () => {
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    const fetched = serving(state);
    await onEvents();

    state.soirely = 'unreachable';
    goOffline();
    await waitFor(() => expect(band()).not.toBeNull());
    state.soirely = 'refresh503';
    fetched.mockClear();
    comeBack();

    await screen.findByText('The events did not load. Try again in a moment.');
    expect(band()).toBeNull();
    const refreshes = () =>
      fetched.mock.calls.filter(([input]) => String(input).endsWith('/api/auth/refresh')).length;
    const asked = refreshes();
    expect(asked).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(refreshes()).toBe(asked);
  });

  it('shows nothing on a screen that has loaded nothing', async () => {
    signedIn();
    serving({ soirely: 'unreachable', name: '' });
    render(
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/events'] })} />,
    );

    await screen.findByText('The events did not load. Try again in a moment.');
    goOffline();

    expect(band()).toBeNull();
  });

  it('names the day once midnight passes, without a press', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(2026, 9, 26, 23, 58, 10));
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    serving(state);
    await onEvents();

    state.soirely = 'unreachable';
    goOffline();
    await waitFor(() => expect(band()?.textContent).toContain('Offline · as of 23:58'));

    await act(() => vi.advanceTimersByTimeAsync(3 * 60_000));

    expect(band()?.textContent).toContain('Offline · as of Monday, Oct 26 at 23:58');
  });

  it("shows on an event's page, with Refreshing… beside Back while it loads again", async () => {
    signedIn();
    let soirely: 'answers' | 'unreachable' | 'silent' = 'answers';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input));

      if (soirely === 'unreachable') throw new TypeError('Failed to fetch');
      if (soirely === 'silent') return new Promise<Response>(() => {});
      if (url.pathname !== '/api/events/ev_1') return new Response('{}', { status: 200 });

      return new Response(JSON.stringify({ event: draft('Adaeze and Tunde') }), {
        status: 200,
        headers: { ETag: '"1"' },
      });
    });
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1'] })}
      />,
    );
    await screen.findByRole('heading', { level: 1, name: 'Adaeze and Tunde' });

    soirely = 'unreachable';
    goOffline();
    await waitFor(() => expect(band()?.textContent).toMatch(/^Offline · as of /));

    soirely = 'silent';
    comeBack();

    await screen.findByText('Refreshing…');
    expect(band()).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Adaeze and Tunde' })).toBeDefined();
  });

  describe("beside the bell's own band (sc-27096)", () => {
    function servingWithFeed(state: { soirely: Soirely; name: string }) {
      const events = serving(state);
      const answer = events.getMockImplementation()!;
      events.mockImplementation(async (input, init) => {
        if (state.soirely !== 'answers' || new URL(String(input)).pathname !== '/api/notifications')
          return answer(input, init);

        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'n1',
                category: 'messages',
                title: 'Kemi replied',
                lines: [],
                eventId: null,
                eventName: null,
                eventAvailable: true,
                muted: false,
                place: null,
                read: false,
                createdAt: new Date().toISOString(),
              },
            ],
            unreadCount: 1,
            next: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      });

      return events;
    }

    const eventsBand = () => document.querySelector('.offline-band:not(.bell-band), .ev-offline');
    const feedBand = () => document.querySelector('.bell-band');
    const panel = () => document.querySelector<HTMLElement>('.bell-pop')!;
    const asked = (fetched: ReturnType<typeof serving>, path: string) =>
      fetched.mock.calls.filter(([input]) => new URL(String(input)).pathname === path).length;

    async function bothOffline(state: { soirely: Soirely }): Promise<void> {
      state.soirely = 'unreachable';
      goOffline();
      await waitFor(() => expect(eventsBand()).not.toBeNull());
      await waitFor(() => expect(feedBand()?.textContent).toMatch(/^Offline · as of /));
    }

    it('each Try again reloads only its own load, and the other band stays', async () => {
      signedIn();
      const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
      const fetched = servingWithFeed(state);
      await onEvents();
      fireEvent.click(screen.getByRole('button', { name: /^Notifications, 1 unread/ }));
      await within(panel()).findByText('Kemi replied');

      await bothOffline(state);
      state.soirely = 'answers';
      fetched.mockClear();
      act(() => within(panel()).getByRole('button', { name: 'Try again' }).click());

      await waitFor(() => expect(feedBand()?.textContent ?? '').toBe(''));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(asked(fetched, '/api/notifications')).toBe(1);
      expect(asked(fetched, '/api/orgs/org_1/events')).toBe(0);
      expect(eventsBand()).not.toBeNull();

      await bothOffline(state);
      state.soirely = 'answers';
      fetched.mockClear();
      const eventsTryAgain = screen
        .getAllByRole('button', { name: 'Try again' })
        .find((button) => !panel().contains(button))!;
      act(() => eventsTryAgain.click());

      await waitFor(() => expect(eventsBand()).toBeNull());
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(asked(fetched, '/api/orgs/org_1/events')).toBeGreaterThan(0);
      expect(asked(fetched, '/api/notifications')).toBe(0);
      expect(feedBand()?.textContent).toMatch(/^Offline · as of /);
    });

    it("an event's Try again whose dates answer after the event reloads no feed (sc-146314)", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 9, 26, 20, 9, 30));
      signedIn();
      const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
      let dates = 'Save the date sent';
      let held: Promise<void> | null = null;
      const fetched = servingWithFeed(state);
      const answer = fetched.getMockImplementation()!;
      fetched.mockImplementation(async (input, init) => {
        const path = new URL(String(input)).pathname;

        if (state.soirely !== 'answers') return answer(input, init);
        if (path === '/api/events/ev_1')
          return new Response(JSON.stringify({ event: draft(state.name) }), {
            status: 200,
            headers: { ETag: '"1"' },
          });
        if (path !== '/api/events/ev_1/timeline') return answer(input, init);

        await held;
        const at = '2027-10-10T12:00:00+02:00';
        const milestones = [
          {
            at,
            title: dates,
            note: null,
            owner: 'event',
            area: 'events',
            action: null,
            done: false,
          },
        ];

        return new Response(JSON.stringify({ timeZone: 'Europe/Madrid', milestones }), {
          status: 200,
        });
      });
      render(
        <RouterProvider
          router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1'] })}
        />,
      );
      const comingUp = await screen.findByRole('region', { name: 'Coming up' });
      await within(comingUp).findByText('Save the date sent');
      fireEvent.click(screen.getByRole('button', { name: /^Notifications, 1 unread/ }));
      await within(panel()).findByText('Kemi replied');

      await bothOffline(state);
      state.soirely = 'answers';
      dates = 'Balance due';
      let release = () => {};
      held = new Promise((resolve) => {
        release = resolve;
      });
      fetched.mockClear();
      act(() =>
        within(eventsBand()! as HTMLElement)
          .getByRole('button', { name: 'Try again' })
          .click(),
      );

      await waitFor(() => expect(eventsBand()).toBeNull());
      act(() => release());
      await within(comingUp).findByText('Balance due');
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(asked(fetched, '/api/events/ev_1')).toBe(1);
      expect(asked(fetched, '/api/events/ev_1/timeline')).toBe(1);
      expect(asked(fetched, '/api/notifications')).toBe(0);
      expect(feedBand()?.textContent).toMatch(/^Offline · as of /);
    });

    it("an event's Try again whose guest numbers answer after the event, held until its dates answered, reloads no feed (sc-146314)", async () => {
      signedIn();
      const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
      let held: Promise<void> | null = null;
      const fetched = servingWithFeed(state);
      const answer = fetched.getMockImplementation()!;
      fetched.mockImplementation(async (input, init) => {
        const path = new URL(String(input)).pathname;

        if (state.soirely !== 'answers') return answer(input, init);
        if (path === '/api/events/ev_1/headcount')
          await new Promise((resolve) => setTimeout(resolve, 20));
        if (path === '/api/events/ev_1') {
          await held;
          return new Response(JSON.stringify({ event: draft(state.name) }), {
            status: 200,
            headers: { ETag: '"1"' },
          });
        }
        if (path !== '/api/events/ev_1/timeline') return answer(input, init);

        return new Response(JSON.stringify({ timeZone: 'Europe/Madrid', milestones: [] }), {
          status: 200,
        });
      });
      render(
        <RouterProvider
          router={createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1'] })}
        />,
      );
      await waitFor(() => expect(asked(fetched, '/api/events/ev_1/headcount')).toBe(1));
      fireEvent.click(await screen.findByRole('button', { name: /^Notifications, 1 unread/ }));
      await within(panel()).findByText('Kemi replied');

      await bothOffline(state);
      fetched.mockClear();
      comeBack();
      await waitFor(() => expect(asked(fetched, '/api/events/ev_1')).toBe(1));
      await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
      state.soirely = 'answers';
      let release = () => {};
      held = new Promise((resolve) => {
        release = resolve;
      });
      fetched.mockClear();
      act(() =>
        within(eventsBand()! as HTMLElement)
          .getByRole('button', { name: 'Try again' })
          .click(),
      );

      await waitFor(() => expect(asked(fetched, '/api/events/ev_1/timeline')).toBe(1));
      await new Promise((resolve) => setTimeout(resolve, 20));
      act(() => release());
      await waitFor(() => expect(eventsBand()).toBeNull());
      await waitFor(() => expect(asked(fetched, '/api/events/ev_1/headcount')).toBe(1));
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(asked(fetched, '/api/events/ev_1')).toBe(1);
      expect(asked(fetched, '/api/notifications')).toBe(0);
      expect(feedBand()?.textContent).toMatch(/^Offline · as of /);
    });
  });
});

describe('the offline band on the planning screens (sc-27086)', () => {
  function servingEvents(state: { soirely: Soirely; name: string; finished?: number }) {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input));

      if (state.soirely === 'unreachable') throw new TypeError('Failed to fetch');
      if (url.pathname !== '/api/orgs/org_1/events') return new Response('{}', { status: 200 });

      const finished = url.searchParams.get('finished') === 'true';
      const events = finished
        ? Array.from({ length: state.finished ?? 0 }, (_, i) => ({
            ...draft(state.name),
            id: `ev_f${i}`,
          }))
        : [draft(state.name)];

      return new Response(JSON.stringify({ events, total: events.length }), { status: 200 });
    });
  }

  function open(path: string): void {
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  }

  /** Try again pressed with Soirely still down: the press reaches fetch, and its rejection settles. */
  async function tryAgainUnanswered(fetched: { mock: { calls: unknown[] } }): Promise<void> {
    const asked = fetched.mock.calls.length;
    act(() => screen.getByRole('button', { name: 'Try again' }).click());
    await waitFor(() => expect(fetched.mock.calls.length).toBeGreaterThan(asked));
    await waitFor(() => expect(screen.queryByText('Refreshing…')).toBeNull());
  }

  it("shows the minute Calendar loaded, and Try again shows the event's new name and lands on Calendar", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 10, 9, 41, 5));
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    servingEvents(state);
    open('/app/calendar');
    expect(
      await screen.findAllByRole('link', { name: /^Adaeze and Tunde, Draft, / }),
    ).not.toHaveLength(0);

    vi.setSystemTime(new Date(2026, 10, 10, 9, 47, 0));
    state.soirely = 'unreachable';
    goOffline();
    await waitFor(() => expect(band()?.textContent).toContain('Offline · as of 09:41'));
    expect(screen.getAllByRole('link', { name: /^Adaeze and Tunde, Draft, / })).not.toHaveLength(0);

    state.soirely = 'answers';
    state.name = 'Adaeze and Tunde, renamed';
    act(() => screen.getByRole('button', { name: 'Try again' }).click());

    expect(
      await screen.findAllByRole('link', { name: /^Adaeze and Tunde, renamed, Draft, / }),
    ).not.toHaveLength(0);
    expect(band()).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Calendar' })),
    );
  });

  it('keeps the calendar and the band, its time unchanged, when Try again does not reach Soirely', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 10, 9, 41, 5));
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    const fetched = servingEvents(state);
    open('/app/calendar');
    expect(
      await screen.findAllByRole('link', { name: /^Adaeze and Tunde, Draft, / }),
    ).not.toHaveLength(0);

    vi.setSystemTime(new Date(2026, 10, 10, 9, 47, 0));
    state.soirely = 'unreachable';
    goOffline();
    await waitFor(() => expect(band()?.textContent).toContain('Offline · as of 09:41'));

    vi.setSystemTime(new Date(2026, 10, 10, 9, 52, 0));
    await tryAgainUnanswered(fetched);

    expect(band()?.textContent).toContain('Offline · as of 09:41');
    expect(screen.getAllByRole('link', { name: /^Adaeze and Tunde, Draft, / })).not.toHaveLength(0);
  });

  it('shows no band on a Calendar that loaded nothing', async () => {
    signedIn();
    servingEvents({ soirely: 'unreachable', name: '' });
    open('/app/calendar');

    await screen.findByRole('button', { name: 'Try again' });
    goOffline();

    expect(band()).toBeNull();
  });

  it('shows on Today, keeps its events, and says Refreshing… under its banner while it loads again', async () => {
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    const fetched = servingEvents(state);
    open('/app');
    await screen.findByText('Adaeze and Tunde', { selector: '#content *' });

    state.soirely = 'unreachable';
    goOffline();
    await waitFor(() => expect(band()?.textContent).toMatch(/^Offline · as of /));
    expect(screen.getByText('Adaeze and Tunde', { selector: '#content *' })).toBeDefined();

    fetched.mockImplementation(() => new Promise<Response>(() => {}));
    act(() => screen.getByRole('button', { name: 'Try again' }).click());

    await screen.findByText('Refreshing…');
    expect(screen.getByText('Adaeze and Tunde', { selector: '#content *' })).toBeDefined();
  });

  it('shows the new events once Try again on Today is answered, and lands on its greeting', async () => {
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    servingEvents(state);
    open('/app');
    await screen.findByText('Adaeze and Tunde', { selector: '#content *' });

    state.soirely = 'unreachable';
    goOffline();
    await waitFor(() => expect(band()?.textContent).toMatch(/^Offline · as of /));

    state.soirely = 'answers';
    state.name = 'Adaeze and Tunde, renamed';
    act(() => screen.getByRole('button', { name: 'Try again' }).click());

    await screen.findByText('Adaeze and Tunde, renamed');
    expect(band()).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
    );
  });

  it('keeps the events and the band, its time unchanged, when Try again on Today does not reach Soirely', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 10, 9, 41, 5));
    signedIn();
    const state = { soirely: 'answers' as Soirely, name: 'Adaeze and Tunde' };
    const fetched = servingEvents(state);
    open('/app');
    await screen.findByText('Adaeze and Tunde', { selector: '#content *' });

    vi.setSystemTime(new Date(2026, 10, 10, 9, 47, 0));
    state.soirely = 'unreachable';
    goOffline();
    await waitFor(() => expect(band()?.textContent).toContain('Offline · as of 09:41'));

    vi.setSystemTime(new Date(2026, 10, 10, 9, 52, 0));
    await tryAgainUnanswered(fetched);

    expect(band()?.textContent).toContain('Offline · as of 09:41');
    expect(screen.getByText('Adaeze and Tunde', { selector: '#content *' })).toBeDefined();
  });
});

describe("an event's area under the box (sc-65646)", () => {
  function Load({ stale }: { stale: Stale }) {
    const { show } = useContext(StaleScreen);
    const [id] = useState(() => Symbol('load'));

    useLayoutEffect(() => show(id, stale), [show, id, stale]);

    return null;
  }

  it("says when the event last loaded, though its area's list is older", () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 18, 10, 6, 0));
    const retry = () => {};
    render(
      <OfflineProvider>
        <Load stale={{ at: new Date(2026, 10, 18, 10, 0), retry, unanswered: 0 }} />
        <Load stale={{ at: new Date(2026, 10, 18, 10, 5), retry, unanswered: 0, event: true }} />
        <OfflineBox />
      </OfflineProvider>,
    );

    expect(
      screen.getByText('Offline · as of 10:05', { selector: '.ev-offline-words' }),
    ).toBeDefined();
  });
});

describe("the band on an event's clock (sc-28230)", () => {
  const stale = (at: string): Stale => ({ at: new Date(at), retry: () => {}, unanswered: 0 });

  it('reads the time in the event’s zone, as the rows under it do', () => {
    vi.useFakeTimers({ now: new Date('2030-11-14T10:00:00Z'), toFake: ['Date'] });
    render(<StaleBand stale={stale('2030-11-14T09:10:00Z')} timeZone="Asia/Tokyo" />);

    expect(
      screen.getByText('Offline · as of 18:10', { selector: '.offline-band-words span' }),
    ).toBeDefined();
  });

  it('names the day when that was an earlier day in the event’s zone', () => {
    vi.useFakeTimers({ now: new Date('2030-11-14T16:00:00Z'), toFake: ['Date'] });
    render(<StaleBand stale={stale('2030-11-14T14:00:00Z')} timeZone="Asia/Tokyo" />);

    expect(
      screen.getByText('Offline · as of Thursday, Nov 14 at 23:00', {
        selector: '.offline-band-words span',
      }),
    ).toBeDefined();
  });
});
