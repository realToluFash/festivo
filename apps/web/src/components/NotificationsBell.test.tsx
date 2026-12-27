import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';

import { Glyph } from './Glyph.tsx';
import { MuteSwitch } from './MuteSwitch.tsx';
import { cssRule, stylesheet } from '../test-styles.ts';
import { NotificationsBell } from './NotificationsBell.tsx';
import { placeUnder } from './bellPlace.ts';
import { subscribeWebPush } from '../webPush.ts';

vi.mock('../webPush.ts', () => ({ subscribeWebPush: vi.fn(async () => undefined) }));

const BELL_CSS = stylesheet(import.meta.dirname, 'BellPanel.css');

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: 'n1',
    category: 'event_changes',
    title: 'Ada Obi changed the event',
    lines: ['The date is now Saturday, Nov 14 (was Friday, Nov 13).'],
    eventId: 'e1',
    eventName: 'Ada & Tomi',
    eventAvailable: true,
    muted: false,
    place: '/app/events/e1',
    read: false,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function answering(answers: Record<string, () => Response | Promise<Response>>) {
  const sent: string[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push(line);

    const answer = answers[line];
    if (answer == null) throw new TypeError('Failed to fetch');

    return answer();
  });

  return sent;
}

function renderedBell(
  look: 'band' | 'desk' | 'banner' = 'band',
  accountZone: string | null = null,
) {
  const router = createMemoryRouter(
    [
      {
        path: '/app',
        element: <NotificationsBell userId="u1" accountZone={accountZone} look={look} />,
      },
      { path: '/app/events/:id', element: <p>Event page</p> },
      { path: '/app/due/:id', element: <p>Due now</p> },
    ],
    { initialEntries: ['/app'] },
  );

  return { router, ...render(<RouterProvider router={router} />) };
}

function bell() {
  return renderedBell().router;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each([
  ['in the band', 'band'],
  ['in the title row at a desk (sc-39471)', 'desk'],
  ["on Today's banner at a desk (sc-39509)", 'banner'],
] as const)('the bell %s', (_where, look) => {
  it('carries the unread count in its name, and none at 0', async () => {
    let unread = 3;
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: unread, next: null }),
      'POST /api/notifications/read-all': () => {
        unread = 0;
        return json({ unreadCount: 0 });
      },
    });
    renderedBell(look);

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 3 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));

    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeTruthy();
  });

  it('says it is open, and Escape closes the panel and puts focus back on it', async () => {
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
    });
    renderedBell(look);

    const bellButton = await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    expect(bellButton.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(bellButton);
    expect(bellButton.getAttribute('aria-expanded')).toBe('true');
    (await screen.findByRole('button', { name: 'Mark all read' })).focus();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(bellButton.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
    expect(document.activeElement).toBe(bellButton);
  });
});

describe('the bell (sc-3980)', () => {
  it('names the exact count and shows 99+ above 99', async () => {
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 100, next: null }),
    });
    bell();

    const button = await screen.findByRole('button', { name: 'Notifications, 100 unread' });
    expect(within(button).getByText('99+')).toBeTruthy();
  });

  it('shows no badge at 0', async () => {
    answering({
      'GET /api/notifications': () => json({ items: [], unreadCount: 0, next: null }),
    });
    bell();

    const button = await screen.findByRole('button', { name: 'Notifications' });
    expect(button.querySelector('.notifications-badge')).toBeNull();
    fireEvent.click(button);

    expect(await screen.findByText(/Nothing yet/)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Mark all read' }).getAttribute('aria-disabled'),
    ).toBe('true');
    expect(screen.getByRole('link', { name: 'Notification settings' })).toBeTruthy();
  });

  it('draws each change line as its own row, and the word Unread', async () => {
    answering({
      'GET /api/notifications': () =>
        json({
          items: [item({ lines: ['First line.', 'Second line.'], muted: true })],
          unreadCount: 1,
          next: null,
        }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));

    expect(await screen.findByText('First line.')).toBeTruthy();
    expect(screen.getByText('Second line.')).toBeTruthy();
    expect(screen.getByText('Unread')).toBeTruthy();
    expect(screen.getByText('Muted')).toBeTruthy();
    expect(screen.getByText(/^Ada & Tomi · at \d\d:\d\d$/)).toBeTruthy();
  });

  it('shows the scheduled send as the only detail line on a credits warning', async () => {
    const title = 'Not enough credits for Reminders to answer';
    const line = 'Ada & Tomi · sends on Wednesday 16 Dec at 10:00';
    answering({
      'GET /api/notifications': () =>
        json({
          items: [item({ category: 'messages', title, lines: [line], hideCreatedAt: true })],
          unreadCount: 1,
          next: null,
        }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));

    const warning = await screen.findByRole('button', { name: (name) => name.startsWith(title) });
    expect(Array.from(warning.querySelectorAll('.bell-line'), (row) => row.textContent)).toEqual([
      line,
    ]);
  });

  it("gives an item's time in the account's zone, not the browser's (sc-82298)", async () => {
    const createdAt = '2026-11-22T05:15:00Z';
    vi.useFakeTimers({ now: new Date('2026-11-22T12:00:00Z'), toFake: ['Date'] });
    answering({
      'GET /api/notifications': () =>
        json({ items: [item({ createdAt })], unreadCount: 1, next: null }),
    });
    renderedBell('band', 'Asia/Tokyo');

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));

    expect(await screen.findByText('Ada & Tomi · at 14:15')).toBeTruthy();
  });

  it('opening an item marks it read and goes to its place', async () => {
    const sent = answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
      'POST /api/notifications/n1/read': () => json({ item: item({ read: true }), unreadCount: 0 }),
    });
    const router = bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Ada Obi changed the event/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/events/e1'));
    expect(sent).toContain('POST /api/notifications/n1/read');
  });

  it('a payment reminder opens Due now with the page that was open under it (sc-1331)', async () => {
    answering({
      'GET /api/notifications': () =>
        json({ items: [item({ place: '/app/due/r1' })], unreadCount: 1, next: null }),
      'POST /api/notifications/n1/read': () => json({ item: item({ read: true }), unreadCount: 0 }),
    });
    const router = bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Ada Obi changed the event/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/due/r1'));
    expect(router.state.location.state).toMatchObject({ under: { pathname: '/app' } });
  });

  it('an item whose event is gone says so instead of navigating', async () => {
    answering({
      'GET /api/notifications': () =>
        json({ items: [item({ eventAvailable: false })], unreadCount: 1, next: null }),
      'POST /api/notifications/n1/read': () =>
        json({ item: item({ read: true, eventAvailable: false }), unreadCount: 0 }),
    });
    const router = bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Ada Obi changed the event/ }));

    expect((await screen.findByRole('status')).textContent).toBe(
      'This event is no longer available.',
    );
    expect(router.state.location.pathname).toBe('/app');
  });

  it('Mark all read clears the count and keeps focus on the button', async () => {
    const sent = answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
      'POST /api/notifications/read-all': () => json({ unreadCount: 0 }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const markAll = await screen.findByRole('button', { name: 'Mark all read' });
    markAll.focus();
    fireEvent.click(markAll);

    expect(await screen.findByText('All read.')).toBeTruthy();
    expect(markAll.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(markAll);
    expect(sent).toContain('POST /api/notifications/read-all');
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  });
  it('Mark all read says All read only once the answer is in', async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
      init?.method === 'POST' && new URL(String(input)).pathname === '/api/notifications/read-all'
        ? new Promise<Response>((resolve) => (answer = resolve))
        : json({ items: [item()], unreadCount: 1, next: null }),
    );
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));
    await waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        expect.stringContaining('/api/notifications/read-all'),
        expect.anything(),
      ),
    );
    expect(screen.queryByText('All read.')).toBeNull();

    answer(json({ unreadCount: 0 }));

    expect(await screen.findByText('All read.')).toBeTruthy();
  });

  it('Mark all read that does not save says so and puts the unread back', async () => {
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));

    expect(await screen.findByText('Could not mark them all read. Try again.')).toBeTruthy();
    expect(screen.queryByText('All read.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy();
    expect(screen.getByText('Unread')).toBeTruthy();
  });

  it('shows Mark all read that does not save with a mark, heard once as an alert, not in the polite region (sc-23233)', async () => {
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
    });
    const { container } = renderedBell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));

    const line = await screen.findByRole('alert');
    expect(line.textContent).toBe('Could not mark them all read. Try again.');
    expect(line.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe('');
  });

  it('keeps that line until the next action in the bell (sc-23233)', async () => {
    answering({
      'GET /api/notifications': () =>
        json({
          items: [item(), item({ id: 'n2', eventId: null, eventName: null, place: null })],
          unreadCount: 2,
          next: null,
        }),
      'POST /api/notifications/n2/read': () => json({ unreadCount: 1 }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));
    await screen.findByRole('alert');

    fireEvent.click(document.querySelector('[data-notification="n2"]') as Element);

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps that line until the bell closes, and opening again does not bring it back (sc-23233)', async () => {
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
    });
    bell();

    const bellButton = await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    fireEvent.click(bellButton);
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));
    await screen.findByRole('alert');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(bellButton);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says a Mark all read that fails after the bell has closed in the polite region, as no line can show (sc-23233)', async () => {
    let refuse: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
      init?.method === 'POST' && new URL(String(input)).pathname === '/api/notifications/read-all'
        ? new Promise<Response>((resolve) => (refuse = resolve))
        : json({ items: [item()], unreadCount: 1, next: null }),
    );
    const { container } = renderedBell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));
    await waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        expect.stringContaining('/api/notifications/read-all'),
        expect.anything(),
      ),
    );
    fireEvent.keyDown(document, { key: 'Escape' });

    refuse(new Response('{}', { status: 500 }));

    await waitFor(() =>
      expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(
        'Could not mark them all read. Try again.',
      ),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a feed that did not load is its line in ink with Try again under it (sc-83081)', async () => {
    let attempts = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) return new Response('{}', { status: 500 });

      return json({ items: [item()], unreadCount: 1, next: null });
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }));

    const notice = await screen.findByRole('alert');
    expect(notice.className).toBe('bell-failed');
    expect(within(notice).getByText('Your notifications did not load.').className).toBe(
      'desk-line is-ink',
    );

    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Ada Obi changed the event')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('More mutes the event, leaves the items already delivered unmarked, and Escape goes back to More', async () => {
    const sent = answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
      'GET /api/events/e1/mute': () => json({ muted: false }),
      'PUT /api/events/e1/mute': () => json({ muted: true }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const more = await screen.findByRole('button', {
      name: 'More for Ada Obi changed the event, Ada & Tomi',
    });
    fireEvent.click(more);

    const mute = await screen.findByRole('switch', { name: 'Mute this event' });
    await waitFor(() => expect(mute.getAttribute('aria-busy')).toBe('false'));
    fireEvent.click(mute);

    await waitFor(() => expect(sent).toContain('PUT /api/events/e1/mute'));
    await waitFor(() => expect(mute.getAttribute('aria-checked')).toBe('true'));
    expect(screen.queryByText('Muted')).toBeNull();

    mute.focus();
    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(document.activeElement).toBe(more));
    expect(screen.queryByRole('switch', { name: 'Mute this event' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Notifications' })).toBeTruthy();
  });

  it("a mute from More shows on the event page's own switch, which is the same switch", async () => {
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
      'GET /api/events/e1/mute': () => json({ muted: false }),
      'PUT /api/events/e1/mute': () => json({ muted: true }),
    });
    const router = createMemoryRouter(
      [
        {
          path: '/app',
          element: (
            <>
              <NotificationsBell userId="u1" />
              <section aria-label="Just for you">
                <MuteSwitch eventId="e1" />
              </section>
            </>
          ),
        },
      ],
      { initialEntries: ['/app'] },
    );
    render(<RouterProvider router={router} />);

    const page = within(screen.getByRole('region', { name: 'Just for you' }));
    const pageSwitch = await page.findByRole('switch');
    await waitFor(() => expect(pageSwitch.getAttribute('aria-busy')).toBe('false'));
    expect(pageSwitch.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'More for Ada Obi changed the event, Ada & Tomi' }),
    );
    const more = (await screen.findAllByRole('switch', { name: 'Mute this event' })).find(
      (shown) => shown !== pageSwitch,
    ) as HTMLElement;
    await waitFor(() => expect(more.getAttribute('aria-busy')).toBe('false'));
    fireEvent.click(more);

    await waitFor(() => expect(pageSwitch.getAttribute('aria-checked')).toBe('true'));
  });

  it('More says when the mute state did not load, and Try again reads it again', async () => {
    let reads = 0;
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
      'GET /api/events/e1/mute': () => {
        reads += 1;
        if (reads === 1) throw new TypeError('Failed to fetch');
        return json({ muted: true });
      },
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'More for Ada Obi changed the event, Ada & Tomi',
      }),
    );

    expect(await screen.findByText('Could not check whether this event is muted.')).toBeTruthy();
    const mute = screen.getByRole('switch', { name: 'Mute this event' });
    expect(mute.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText('Not saved. Try again.')).toBeNull();

    fireEvent.click(
      within(
        screen.getByRole('dialog', { name: 'More for Ada Obi changed the event, Ada & Tomi' }),
      ).getByRole('button', { name: 'Try again' }),
    );

    await waitFor(() => expect(mute.getAttribute('aria-checked')).toBe('true'));
    expect(mute.getAttribute('aria-busy')).toBe('false');
    expect(screen.queryByText('Could not check whether this event is muted.')).toBeNull();
  });

  it('an item whose event is gone has no More', async () => {
    answering({
      'GET /api/notifications': () =>
        json({ items: [item({ eventAvailable: false })], unreadCount: 1, next: null }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByRole('button', { name: /^Ada Obi changed the event/ });

    expect(screen.queryByRole('button', { name: /^More for/ })).toBeNull();
  });

  it('Show more adds the next page under the first and says how many it added', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const after = new URL(String(input)).searchParams.get('after');

      return after == null
        ? json({ items: [item()], unreadCount: 1, next: 'n1' })
        : json({
            items: [item({ id: 'n2', title: 'Briefing from Bola', read: true })],
            unreadCount: 1,
            next: null,
          });
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));

    expect(await screen.findByRole('button', { name: /^Briefing from Bola/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Ada Obi changed the event/ })).toBeTruthy();
    expect(screen.getByText('1 more notification shown.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('Show more stays in place and busy while the page loads, and keeps focus', async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (!new URL(String(input)).searchParams.has('after')) {
        return json({ items: [item()], unreadCount: 1, next: 'n1' });
      }

      return new Promise<Response>((resolve) => {
        answer = resolve;
      });
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const more = await screen.findByRole('button', { name: 'Show more' });
    more.focus();
    fireEvent.click(more);

    await waitFor(() => expect(more.getAttribute('aria-busy')).toBe('true'));
    expect(more.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(more);

    answer(
      json({
        items: [item({ id: 'n2', title: 'Briefing from Bola' })],
        unreadCount: 1,
        next: 'n2',
      }),
    );

    await screen.findByRole('button', { name: /^Briefing from Bola/ });
    expect(more.getAttribute('aria-busy')).toBe('false');
    expect(document.activeElement).toBe(more);
  });

  it('Show more moves focus to the first new item when the last page takes the button away', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      new URL(String(input)).searchParams.has('after')
        ? json({
            items: [item({ id: 'n2', title: 'Briefing from Bola' })],
            unreadCount: 1,
            next: null,
          })
        : json({ items: [item()], unreadCount: 1, next: 'n1' }),
    );
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const more = await screen.findByRole('button', { name: 'Show more' });
    more.focus();
    fireEvent.click(more);

    const added = await screen.findByRole('button', { name: /^Briefing from Bola/ });
    await waitFor(() => expect(document.activeElement).toBe(added));
  });

  it('Show more says when the next page did not load, and keeps the button', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (new URL(String(input)).searchParams.has('after')) throw new TypeError('Failed to fetch');

      return json({ items: [item()], unreadCount: 1, next: 'n1' });
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'More notifications did not load. Try again in a moment.',
    );
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
  });
});

describe('the push ask', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  function permission(state: NotificationPermission) {
    const requestPermission = vi.fn(async () => 'granted' as NotificationPermission);
    vi.stubGlobal('Notification', { permission: state, requestPermission });

    return requestPermission;
  }

  const noFeed = () => json({ items: [], unreadCount: 0, next: null });

  function openedAfterLoad() {
    cleanup();
    bell();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
  }

  it('shows on each opening until it is answered, never on page load, and after a reload too (sc-113226)', async () => {
    permission('default');
    answering({ 'GET /api/notifications': noFeed });
    bell();

    expect(screen.queryByText('Turn on push?')).toBeNull();

    const bellButton = screen.getByRole('button', { name: 'Notifications' });
    fireEvent.click(bellButton);
    expect(await screen.findByRole('heading', { name: 'Turn on push?' })).toBeTruthy();

    fireEvent.click(bellButton);
    expect(screen.queryByText('Turn on push?')).toBeNull();
    fireEvent.click(bellButton);
    expect(screen.getByRole('heading', { name: 'Turn on push?' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    openedAfterLoad();
    expect(screen.getByRole('heading', { name: 'Turn on push?' })).toBeTruthy();
  });

  it('shows in a browser holding the old mark, which recorded a showing and not an answer (sc-113226)', () => {
    permission('default');
    window.localStorage.setItem('soirely.pushAsked', '2026-11-20T10:00:00.000Z');
    answering({ 'GET /api/notifications': noFeed });
    bell();

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.getByRole('heading', { name: 'Turn on push?' })).toBeTruthy();
  });

  it('Not now spends it in this browser, after a reload too (sc-113226)', () => {
    permission('default');
    answering({ 'GET /api/notifications': noFeed });
    bell();

    const bellButton = screen.getByRole('button', { name: 'Notifications' });
    fireEvent.click(bellButton);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    fireEvent.click(bellButton);
    fireEvent.click(bellButton);
    expect(screen.queryByText('Turn on push?')).toBeNull();

    openedAfterLoad();
    expect(screen.queryByText('Turn on push?')).toBeNull();
  });

  it('Turn on spends it the moment it is pressed, whatever the prompt then does (sc-113226)', () => {
    const requestPermission = permission('default');
    requestPermission.mockImplementation(() => new Promise<NotificationPermission>(() => {}));
    answering({ 'GET /api/notifications': noFeed });
    bell();

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(requestPermission).toHaveBeenCalledOnce();

    openedAfterLoad();
    expect(screen.queryByText('Turn on push?')).toBeNull();
  });

  it('Turn on takes the card away while the browser prompt is unanswered, focus on the heading (sc-115252)', async () => {
    const requestPermission = permission('default');
    requestPermission.mockImplementation(() => new Promise<NotificationPermission>(() => {}));
    answering({ 'GET /api/notifications': () => json({ items: [], unreadCount: 0, next: null }) });
    bell();

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));

    expect(requestPermission).toHaveBeenCalledOnce();
    expect(screen.queryByText('Turn on push?')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Notifications' }));
  });

  it('shows no card in a tab already open once another tab has answered (sc-113226)', () => {
    permission('default');
    answering({ 'GET /api/notifications': noFeed });
    bell();
    window.localStorage.setItem('soirely.pushAnswered', '2026-11-30T10:00:00.000Z');

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.queryByText('Turn on push?')).toBeNull();
  });

  it('registers this browser for push once Allow is pressed on the browser prompt (sc-115252)', async () => {
    const requestPermission = permission('default');
    requestPermission.mockResolvedValue('granted');
    vi.mocked(subscribeWebPush).mockClear();
    answering({ 'GET /api/notifications': noFeed });
    bell();

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    vi.mocked(subscribeWebPush).mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));

    await waitFor(() => expect(subscribeWebPush).toHaveBeenCalledOnce());
  });

  it('goes on Not now without asking the browser, and the feed is unchanged', async () => {
    const requestPermission = permission('default');
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));

    expect(screen.queryByText('Turn on push?')).toBeNull();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(screen.getByText('Ada Obi changed the event')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Notifications' }));
  });

  it.each(['granted', 'denied'] as const)('does not show once the browser says %s', (state) => {
    permission(state);
    answering({ 'GET /api/notifications': () => json({ items: [], unreadCount: 0, next: null }) });
    bell();

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.queryByText('Turn on push?')).toBeNull();
  });
});

describe('the bell in the B frame (sc-83081)', () => {
  it('opens a popover 380 wide under the bell, its right edge in line with it', () => {
    const pop = cssRule('.bell-pop', BELL_CSS);
    expect(pop).toMatch(/right: 0;/u);
    expect(pop).toMatch(/width: 380px;/u);
    expect(pop).toMatch(/max-width: calc\(100vw - 48px\);/u);
    expect(pop).toMatch(/max-height: calc\(100vh - 96px\);/u);
  });

  function bellAt(bottom: number, right: number): HTMLElement {
    const bell = document.createElement('button');
    bell.getBoundingClientRect = () =>
      ({ top: bottom - 44, bottom, left: right - 44, right, width: 44, height: 44 }) as DOMRect;
    return bell;
  }

  it('is fixed under the bell, so a hero that clips its overflow cannot cut it off (#84360)', () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280);

    const pop = document.createElement('div');
    placeUnder(bellAt(78, 1240), pop);

    expect(pop.style.position).toBe('fixed');
    expect(pop.style.top).toBe('86px');
    expect(pop.style.right).toBe('40px');
    expect(pop.style.maxHeight).toBe('704px');
  });

  it("stays inside a 320 window when the bell sits left of the popover's width (sc-3931)", () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(320);

    const pop = document.createElement('div');
    vi.spyOn(pop, 'offsetWidth', 'get').mockReturnValue(272);

    placeUnder(bellAt(78, 92), pop);
    expect(pop.style.right).toBe('24px');
    placeUnder(bellAt(78, 300), pop);
    expect(pop.style.right).toBe('20px');
  });

  it('keeps its foot in the window when a band above moves the bell down (#84360)', () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);

    const pop = document.createElement('div');

    placeUnder(bellAt(144, 1240), pop);
    expect(pop.style.maxHeight).toBe(`${800 - 152 - 10}px`);
    placeUnder(bellAt(40, 1240), pop);
    expect(pop.style.maxHeight).toBe(`${800 - 96}px`);
  });

  it('places the open popover under the bell, and again on a scroll outside it but not inside it (#84360)', async () => {
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
    });
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280);
    let bottom = 78;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () =>
        ({ top: bottom - 44, bottom, left: 1196, right: 1240, width: 44, height: 44 }) as DOMRect,
    );
    const { container } = renderedBell('banner');

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const pop = container.querySelector<HTMLElement>('.bell-pop');

    expect(pop?.style.position).toBe('fixed');
    expect(pop?.style.top).toBe('86px');
    expect(pop?.style.right).toBe('40px');

    bottom = 144;
    fireEvent.scroll(container.querySelector('.bell-body') ?? document);
    expect(pop?.style.top).toBe('86px');

    fireEvent.scroll(document);
    expect(pop?.style.top).toBe('152px');
  });

  it('follows the bell when the offline band of the page arrives above it and leaves (#84630)', async () => {
    answering({
      'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
    });
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280);
    let bottom = 78;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () =>
        ({ top: bottom - 44, bottom, left: 1196, right: 1240, width: 44, height: 44 }) as DOMRect,
    );
    const { container } = renderedBell('banner');

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const pop = container.querySelector<HTMLElement>('.bell-pop');
    expect(pop?.style.top).toBe('86px');

    const band = document.createElement('div');
    bottom = 144;
    document.body.prepend(band);
    await waitFor(() => expect(pop?.style.top).toBe('152px'));

    bottom = 78;
    band.remove();
    await waitFor(() => expect(pop?.style.top).toBe('86px'));
  });

  it('scrolls only the items', () => {
    expect(cssRule('.bell-body', BELL_CSS)).toMatch(/overflow-y: auto;/u);
    expect(cssRule('.bell-pop', BELL_CSS)).not.toMatch(/overflow-y/u);
  });

  it('draws each mark in a tinted 40 square', () => {
    const glyph = cssRule('.bell-glyph', BELL_CSS);
    expect(glyph).toMatch(/width: 40px;/u);
    expect(glyph).toMatch(/height: 40px;/u);
    expect(glyph).toMatch(/background: var\(--colorInset\);/u);
  });

  it('keeps the gone line inset under its item, over the popover reset of p margins', () => {
    expect(cssRule('.bell-pop p', BELL_CSS)).toMatch(/margin: 0;/u);
    expect(cssRule('.bell-gone', BELL_CSS)).toBe('');
    expect(cssRule('.bell-row > .bell-gone', BELL_CSS)).toMatch(
      /margin: calc\(-1 \* var\(--spaceSm\)\) 0 var\(--spaceLg\) 56px;/u,
    );
  });

  it('holds the popover still under Reduce Motion', () => {
    expect(BELL_CSS).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.bell-pop \{\s*animation: none;\s*\}\s*\}/u,
    );
  });
});

describe('the marks (sc-83081)', () => {
  it.each([
    ['guest_replies', 'users'],
    ['messages', 'message'],
    ['event_changes', 'calendar'],
    ['event_day', 'day'],
    ['enquiries', 'inbox'],
    ['money', 'wallet'],
    ['account_security', 'shield'],
  ])('gives %s its category mark, hidden from a screen reader', async (category) => {
    answering({
      'GET /api/notifications': () =>
        json({ items: [item({ category })], unreadCount: 1, next: null }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const shown = await screen.findByRole('button', { name: /^Ada Obi changed the event/ });

    expect(shown.querySelector('.bell-glyph svg')).not.toBeNull();
    expect(shown.querySelector('.bell-glyph')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps an item of a category it does not know, with the plain bell for its mark, and counts it (sc-84143)', async () => {
    answering({
      'GET /api/notifications': () =>
        json({
          items: [
            item({
              id: 'n9',
              category: 'venue_news',
              title: 'Ana Souza added a note to the event',
              lines: [],
            }),
          ],
          unreadCount: 1,
          next: null,
        }),
      'POST /api/notifications/read-all': () => json({ unreadCount: 0 }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    const shown = await screen.findByRole('button', {
      name: /^Ana Souza added a note to the event/,
    });
    const { container: plain } = render(<Glyph name="bell" size={20} />);

    expect(shown.querySelector('.bell-glyph')?.getAttribute('aria-hidden')).toBe('true');
    expect(shown.querySelector('.bell-glyph')?.innerHTML).toBe(plain.innerHTML);
    expect(shown.textContent).toContain('Unread');

    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));

    expect(await screen.findByText('All read.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /^Ana Souza added a note to the event/ }).textContent,
    ).not.toContain('Unread');
  });
});

describe('offline (sc-27096)', () => {
  function reachableFeed(answers: Record<string, () => Response> = {}) {
    const net = { reachable: true, silent: false };
    const guarded = Object.fromEntries(
      Object.entries({
        'GET /api/notifications': () => json({ items: [item()], unreadCount: 1, next: null }),
        ...answers,
      }).map(([line, answer]) => [
        line,
        () => {
          if (net.silent) return new Promise<Response>(() => {});
          if (!net.reachable) throw new TypeError('Failed to fetch');
          return answer();
        },
      ]),
    );
    const sent = answering(guarded);

    return { net, sent };
  }

  function goOffline(net: { reachable: boolean }): void {
    net.reachable = false;
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
  }

  const band = () => document.querySelector('.bell-band');

  it('shows its own band under the header, keeps the feed, and Try again reloads only the feed with what arrived meanwhile', async () => {
    let unseen = false;
    const { net, sent } = reachableFeed({
      'GET /api/notifications': () =>
        unseen
          ? json({
              items: [
                item({ id: 'n2', title: 'Kemi replied', eventId: null, eventName: null }),
                item(),
              ],
              unreadCount: 2,
              next: null,
            })
          : json({ items: [item()], unreadCount: 1, next: null }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByText('Ada Obi changed the event');
    goOffline(net);

    expect(band()?.textContent).toMatch(/^Offline · as of /);
    expect(band()?.previousElementSibling?.classList.contains('bell-head')).toBe(true);
    expect(screen.getByText('Ada Obi changed the event')).toBeTruthy();

    net.reachable = true;
    unseen = true;
    sent.length = 0;
    fireEvent.click(within(band() as HTMLElement).getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(band()).toBeNull());
    expect(sent).toEqual(['GET /api/notifications']);
    const rows = screen.getAllByRole('button', {
      name: /^(Kemi replied|Ada Obi changed the event)/,
    });
    expect(rows[0]?.textContent).toMatch(/^Kemi replied.*Unread/);
    expect(rows[0]?.querySelector('.bell-title.is-unread')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Notifications' })),
    );
  });

  it('opened again while offline shows the band and the same feed, and sends nothing', async () => {
    const { net, sent } = reachableFeed();
    bell();

    const opener = await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    fireEvent.click(opener);
    await screen.findByText('Ada Obi changed the event');
    goOffline(net);
    fireEvent.click(opener);
    sent.length = 0;
    fireEvent.click(opener);

    expect(band()?.classList.contains('still')).toBe(true);
    expect(screen.getByText('Ada Obi changed the event')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('keeps the feed when Try again cannot reach Soirely, and announces the band again', async () => {
    const { net } = reachableFeed();
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByText('Ada Obi changed the event');
    goOffline(net);
    const said = band()?.querySelector('[aria-live]') as HTMLElement;
    await waitFor(() => expect(said.textContent).toMatch(/^Offline · as of /));
    const heard: string[] = [];
    const listening = new MutationObserver(() => heard.push(said.textContent ?? ''));
    listening.observe(said, { childList: true, characterData: true, subtree: true });
    fireEvent.click(within(band() as HTMLElement).getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(heard.at(-1)).toMatch(/^Offline · as of /));
    listening.disconnect();
    expect(heard.slice(0, -1)).toContain('');
    expect(screen.getByText('Ada Obi changed the event')).toBeTruthy();
    expect(screen.queryByText('Your notifications did not load.')).toBeNull();
  });

  it('a refused Mark all read puts the rows and the number back, and keeps the feed', async () => {
    const { net } = reachableFeed({ 'POST /api/notifications/read-all': () => json({}) });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByText('Ada Obi changed the event');
    goOffline(net);
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));

    expect(await screen.findByText('Could not mark them all read. Try again.')).toBeTruthy();
    expect(screen.getByText('Unread')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy();
    expect(screen.queryByText('Your notifications did not load.')).toBeNull();
  });

  it('an unread notification opened offline opens its place and is unread again', async () => {
    const { net } = reachableFeed();
    const router = createMemoryRouter(
      [
        {
          path: '/app',
          element: (
            <>
              <NotificationsBell userId="u1" />
              <Outlet />
            </>
          ),
          children: [{ path: 'events/:id', element: <p>Event page</p> }],
        },
      ],
      { initialEntries: ['/app'] },
    );
    render(<RouterProvider router={router} />);

    const opener = await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    fireEvent.click(opener);
    goOffline(net);
    fireEvent.click(await screen.findByRole('button', { name: /^Ada Obi changed the event/ }));

    expect(await screen.findByText('Event page')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/app/events/e1');
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 1 unread' }));
    expect(screen.getByText('Unread')).toBeTruthy();
  });

  it('shows no band over a feed that never loaded', async () => {
    const { net } = reachableFeed();
    net.reachable = false;
    bell();

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));

    expect(await screen.findByText('Your notifications did not load.')).toBeTruthy();
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(band()).toBeNull();
  });

  it('shows Refreshing… beside the heading, outside it, while a reload is out', async () => {
    const { net } = reachableFeed();
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByText('Ada Obi changed the event');
    goOffline(net);
    net.silent = true;
    fireEvent.click(within(band() as HTMLElement).getByRole('button', { name: 'Try again' }));

    const refreshing = await screen.findByText('Refreshing…');
    const heading = screen.getByRole('heading', { name: 'Notifications' });
    expect(heading.textContent).toBe('Notifications');
    expect(heading.contains(refreshing)).toBe(false);
    expect(refreshing.closest('.bell-heading')).toBe(heading.parentElement);
    expect(band()?.textContent).toMatch(/^Offline · as of /);
    expect(cssRule('.bell-heading', BELL_CSS)).toMatch(/flex-wrap: wrap;/u);
  });

  it('shows the band above an empty feed, and Try again reloads it', async () => {
    let arrived = false;
    const { net, sent } = reachableFeed({
      'GET /api/notifications': () =>
        arrived
          ? json({ items: [item()], unreadCount: 1, next: null })
          : json({ items: [], unreadCount: 0, next: null }),
    });
    bell();

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    const empty = await screen.findByText(/Nothing yet/);
    goOffline(net);

    expect(band()?.textContent).toMatch(/^Offline · as of /);
    expect(band()!.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    net.reachable = true;
    arrived = true;
    sent.length = 0;
    fireEvent.click(within(band() as HTMLElement).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Ada Obi changed the event')).toBeTruthy();
    expect(band()).toBeNull();
    expect(sent).toEqual(['GET /api/notifications']);
    expect(screen.queryByText(/Nothing yet/)).toBeNull();
  });
});

describe('once unmounted (sc-128637)', () => {
  /** React reads `window.event` to schedule every state update, which is what threw once a torn-down file's jsdom had no window. */
  function updatesAsked(): { count: number; stop: () => void } {
    const asked = { count: 0, stop: () => undefined };
    const jsdoms = Object.getOwnPropertyDescriptor(window, 'event');
    Object.defineProperty(window, 'event', {
      configurable: true,
      get: () => {
        asked.count += 1;
        return undefined;
      },
    });
    asked.stop = () => {
      Reflect.deleteProperty(window, 'event');
      if (jsdoms !== undefined) {
        Object.defineProperty(window, 'event', jsdoms);
      }
    };

    return asked;
  }

  it.each([
    [
      'an answer',
      (settle: { resolve: (answer: Response) => void }) =>
        settle.resolve(json({ items: [item()], unreadCount: 1, next: null })),
    ],
    [
      'an error',
      (settle: { reject: (error: Error) => void }) =>
        settle.reject(new TypeError('Failed to fetch')),
    ],
  ] as const)('drops its page-one load that settles with %s', async (_with, settleIt) => {
    const settle = {
      resolve: (_answer: Response): void => undefined,
      reject: (_error: Error): void => undefined,
    };
    const held = new Promise<Response>((resolve, reject) => {
      settle.resolve = resolve;
      settle.reject = reject;
    });
    const sent = answering({ 'GET /api/notifications': () => held });
    const { unmount } = renderedBell();
    await waitFor(() => expect(sent).toContain('GET /api/notifications'));

    unmount();
    const asked = updatesAsked();
    try {
      settleIt(settle);
      await new Promise((settled) => setTimeout(settled, 50));

      expect(asked.count).toBe(0);
    } finally {
      asked.stop();
    }
  });
});
