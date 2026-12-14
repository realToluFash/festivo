import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setConfig, config } from '../config.ts';
import { NotificationsBell } from './NotificationsBell.tsx';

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

  open(): void {
    this.readyState = 1;
    act(() => this.onopen?.());
  }

  publish(data: unknown): void {
    act(() => this.onmessage?.({ data: JSON.stringify(data) }));
  }

  drop(): void {
    this.readyState = StubSource.CLOSED;
    this.onerror?.();
  }
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function item(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    category: 'messages',
    title: `Item ${id}`,
    lines: [],
    eventId: null,
    eventName: null,
    eventAvailable: true,
    muted: false,
    place: null,
    read: false,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function page(items: ReturnType<typeof item>[]) {
  return { items, unreadCount: items.filter((shown) => !shown.read).length, next: null };
}

/** Each GET of the feed takes the next answer; the last one repeats. */
function feedAnswers(...answers: (() => Promise<Response>)[]): void {
  let asked = 0;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    if (line === 'POST /api/realtime/subscriptions') {
      return json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    }
    if (line === 'GET /api/notifications') {
      const answer = answers[Math.min(asked, answers.length - 1)];
      asked += 1;
      if (answer != null) return answer();
    }
    throw new TypeError('Failed to fetch');
  });
}

async function line(): Promise<StubSource> {
  await waitFor(() => expect(StubSource.made).toHaveLength(1));

  return StubSource.made[0] as StubSource;
}

function bell() {
  const router = createMemoryRouter(
    [{ path: '/app', element: <NotificationsBell userId="u1" /> }],
    { initialEntries: ['/app'] },
  );

  return render(<RouterProvider router={router} />);
}

const before = config();

beforeEach(() => {
  __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
  StubSource.made = [];
  vi.stubGlobal('EventSource', StubSource);
});

afterEach(() => {
  __setConfig(before);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the web bell's live line (sc-3980)", () => {
  it("follows the member's own topic, and an item published on it joins the feed and the badge", async () => {
    feedAnswers(async () => json(page([item('a')])));
    bell();
    const source = await line();
    expect(source.url).toContain('topic=users%2Fu1%2Fnotifications');
    expect(source.url).toContain('authorization=tok');
    source.open();
    await screen.findByRole('button', { name: 'Notifications, 1 unread' });

    source.publish({ ...item('b'), unreadCount: 2 });

    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
  });

  it('an item of a category it does not know arrives with the bell open, and a read elsewhere clears its Unread (sc-84143)', async () => {
    feedAnswers(async () => json(page([])));
    bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications' }));

    source.publish({ ...item('n', { category: 'venue_news' }), unreadCount: 1 });

    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Item n .* Unread$/ })).toBeTruthy();

    source.publish({ readId: 'n', unreadCount: 0 });

    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeTruthy();
    expect(screen.queryByText('Unread')).toBeNull();
  });

  it('a read made in another session reads the row, and Mark all read there clears the badge', async () => {
    feedAnswers(async () => json(page([item('b'), item('a')])));
    bell();
    const source = await line();
    source.open();
    await screen.findByRole('button', { name: 'Notifications, 2 unread' });

    source.publish({ readId: 'a', unreadCount: 1 });
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy();

    source.publish({ readAll: true, unreadCount: 0 });
    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeTruthy();
  });

  it("a member's own rewrite takes the item's place, keeps the count and announces nothing (sc-21643)", async () => {
    feedAnswers(async () =>
      json(
        page([
          item('b'),
          item('a', {
            lines: [
              'The date is now 13 Nov (was 12 Nov).',
              'The venue is now Hall B (was Hall A).',
            ],
          }),
        ]),
      ),
    );
    const { container } = bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    await screen.findByText('The date is now 13 Nov (was 12 Nov).');

    source.publish({
      updated: item('a', { lines: ['The venue is now Hall B (was Hall A).'] }),
      unreadCount: 2,
    });

    await waitFor(() =>
      expect(screen.queryByText('The date is now 13 Nov (was 12 Nov).')).toBeNull(),
    );
    expect(screen.getAllByText(/^Item /).map((title) => title.textContent)).toEqual([
      'Item b',
      'Item a',
    ]);
    expect(screen.getAllByText('Unread')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe('');
  });

  it("a member's own rewrite of an item not loaded adds nothing (sc-21643)", async () => {
    feedAnswers(async () => json(page([item('b')])));
    bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByText('Item b');

    source.publish({ updated: item('a'), unreadCount: 2 });

    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
    expect(screen.queryByText('Item a')).toBeNull();
  });

  it("somebody else's change raising an unread item not loaded leaves the count as the server has it (sc-21785)", async () => {
    feedAnswers(async () => json({ ...page([item('b')]), unreadCount: 91, next: 'b' }));
    const { container } = bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 91 unread' }));
    await screen.findByText('Item b');

    source.publish({ ...item('far'), unreadCount: 91 });

    expect(await screen.findByText('Item far')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Notifications, 91 unread' })).toBeTruthy();
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'New notification: Item far',
    );
  });

  it("somebody else's change raising an unread item shown leaves the count, and a new one adds one (sc-21785)", async () => {
    feedAnswers(async () => json(page([item('b'), item('a')])));
    bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    await screen.findByText('Item b');

    source.publish({ ...item('a', { title: 'Item a again' }), unreadCount: 2 });
    expect(await screen.findByText('Item a again')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();

    source.publish({ ...item('c'), unreadCount: 3 });
    expect(await screen.findByRole('button', { name: 'Notifications, 3 unread' })).toBeTruthy();
  });

  it('reads page one again when a line opens, and takes the rows read elsewhere meanwhile', async () => {
    feedAnswers(
      async () => json(page([item('a')])),
      async () => json(page([item('new'), item('a', { read: true })])),
    );
    bell();
    const source = await line();
    await screen.findByRole('button', { name: 'Notifications, 1 unread' });

    source.open();
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3));
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 1 unread' }));

    expect(await screen.findByText('Item new')).toBeTruthy();
    expect(screen.getAllByText('Unread')).toHaveLength(1);
  });

  it('an item that arrives while the page is read again is still counted', async () => {
    let stale: (response: Response) => void = () => undefined;
    feedAnswers(
      async () => json(page([item('a')])),
      () => new Promise<Response>((resolve) => (stale = resolve)),
      async () => json(page([item('b'), item('a')])),
    );
    bell();
    const source = await line();
    await screen.findByRole('button', { name: 'Notifications, 1 unread' });

    source.open();
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3));
    source.publish({ ...item('b'), unreadCount: 2 });
    await act(async () => stale(json(page([item('a')]))));

    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(4));
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
  });

  it('an item that arrives while the feed first loads is still counted', async () => {
    let stale: (response: Response) => void = () => undefined;
    feedAnswers(
      () => new Promise<Response>((resolve) => (stale = resolve)),
      async () => json(page([item('b'), item('a')])),
    );
    bell();
    const source = await line();

    source.publish({ ...item('b'), unreadCount: 2 });
    await act(async () => stale(json(page([item('a')]))));

    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
  });

  it('connects again after the line closes, and the new line reads page one again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    feedAnswers(async () => json(page([item('a')])));
    bell();
    const first = await line();
    first.open();

    first.drop();
    await act(async () => vi.advanceTimersByTimeAsync(5_000));

    await waitFor(() => expect(StubSource.made).toHaveLength(2));
    expect(first.readyState).toBe(StubSource.CLOSED);
  });

  it('closes the line when the bell goes', async () => {
    feedAnswers(async () => json(page([])));
    const { unmount } = bell();
    const source = await line();

    unmount();

    expect(source.readyState).toBe(StubSource.CLOSED);
  });
});

describe('the web bell when two counts reach it out of order (sc-21805)', () => {
  function counted(unreadCount: number, unreadVersion: number) {
    return { unreadCount, unreadVersion };
  }

  it.each([
    [
      'two arrivals',
      { ...item('c'), ...counted(3, 11) },
      { ...item('d'), ...counted(4, 12) },
      'Notifications, 4 unread',
    ],
    [
      'an arrival and a read',
      { ...item('c'), ...counted(3, 11) },
      { readId: 'a', ...counted(2, 12) },
      'Notifications, 2 unread',
    ],
    [
      'a read and a removal',
      { readId: 'a', ...counted(1, 11) },
      { removedId: 'b', ...counted(0, 12) },
      'Notifications',
    ],
    [
      'Mark all read and an arrival',
      { readAll: true, ...counted(0, 11) },
      { ...item('c'), ...counted(1, 12) },
      'Notifications, 1 unread',
    ],
  ])(
    'ends on the newer count when %s are delivered in the reverse of the order they were published',
    async (_pair, older, newer, badge) => {
      feedAnswers(async () => json({ ...page([item('b'), item('a')]), unreadVersion: 10 }));
      bell();
      const source = await line();
      source.open();
      await screen.findByRole('button', { name: 'Notifications, 2 unread' });

      source.publish(newer);
      source.publish(older);

      expect(await screen.findByRole('button', { name: badge })).toBeTruthy();
    },
  );

  it('a late arrival still shows, with only its count set aside', async () => {
    feedAnswers(async () => json({ ...page([item('a')]), unreadVersion: 10 }));
    bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));

    source.publish({ readAll: true, ...counted(0, 12) });
    source.publish({ ...item('c'), ...counted(2, 11) });

    expect(await screen.findByRole('button', { name: /^Item c / })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  });

  function readHeld(path = 'POST /api/notifications/a/read'): {
    answer: (response: Response) => void;
  } {
    const held = { answer: (_response: Response): void => undefined };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const asked = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
      if (asked === 'POST /api/realtime/subscriptions') {
        return json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
      }
      if (asked === 'GET /api/notifications') {
        return json({ ...page([item('b'), item('a')]), unreadVersion: 10 });
      }
      if (asked === path) {
        return new Promise<Response>((resolve) => (held.answer = resolve));
      }
      throw new TypeError('Failed to fetch');
    });

    return held;
  }

  it("sets aside the answer to the member's own read when it was worked out before an arrival that reached the bell first", async () => {
    const held = readHeld();
    bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));

    fireEvent.click(await screen.findByRole('button', { name: /^Item a .* Unread$/ }));
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy();
    source.publish({ ...item('c'), ...counted(2, 12) });
    await screen.findByRole('button', { name: /^Item c / });
    await act(async () =>
      held.answer(json({ item: { ...item('a'), read: true }, ...counted(1, 11) })),
    );
    source.publish({ readId: 'a', ...counted(1, 11) });

    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
  });

  it('does not count the item the member read again for an arrival worked out before the read landed', async () => {
    const held = readHeld();
    bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));

    fireEvent.click(await screen.findByRole('button', { name: /^Item a .* Unread$/ }));
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy();
    source.publish({ ...item('c'), ...counted(3, 11) });
    await screen.findByRole('button', { name: /^Item c / });

    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
    await act(async () =>
      held.answer(json({ item: { ...item('a'), read: true }, ...counted(2, 12) })),
    );
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
  });

  it("holds the badge at none while the member's own Mark all read is unanswered, for an arrival worked out before it landed", async () => {
    const held = readHeld('POST /api/notifications/read-all');
    bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));
    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeTruthy();
    source.publish({ ...item('c'), ...counted(3, 11) });
    await screen.findByRole('button', { name: /^Item c / });

    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
    await act(async () => held.answer(json(counted(0, 12))));
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  });

  it("counts an arrival worked out after the member's own Mark all read landed, once its answer comes", async () => {
    const held = readHeld('POST /api/notifications/read-all');
    bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));
    source.publish({ ...item('c'), ...counted(1, 13) });
    await screen.findByRole('button', { name: /^Item c / });
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();

    await act(async () => held.answer(json(counted(0, 12))));
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy();
  });
});

describe('the live line beside the offline band (sc-27096)', () => {
  type Soirely = 'answers' | 'unreachable' | 'broken';

  function serving(): { soirely: Soirely; items: ReturnType<typeof item>[] } {
    const state = { soirely: 'answers' as Soirely, items: [item('a')] };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
      if (state.soirely === 'unreachable') throw new TypeError('Failed to fetch');
      if (state.soirely === 'broken') return new Response('{}', { status: 503 });
      if (line === 'POST /api/realtime/subscriptions') {
        return json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
      }
      if (line === 'GET /api/notifications') return json(page(state.items));
      throw new TypeError('Failed to fetch');
    });

    return state;
  }

  const band = () => document.querySelector('.bell-band');

  async function offlineWithBand() {
    const state = serving();
    const { container } = bell();
    const source = await line();
    source.open();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByText('Item a');

    state.soirely = 'unreachable';
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    await waitFor(() => expect(band()?.textContent).toMatch(/^Offline · as of /));
    const words = band()?.querySelector('.offline-band-words')?.textContent;

    return { state, source, container, words };
  }

  it('an item published while the band shows joins the top and is announced, and the band keeps its words', async () => {
    const { source, container, words } = await offlineWithBand();

    source.publish({ ...item('b'), unreadCount: 2 });

    expect(await screen.findByText('Item b')).toBeTruthy();
    expect(screen.getAllByText(/^Item /).map((title) => title.textContent)).toEqual([
      'Item b',
      'Item a',
    ]);
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'New notification: Item b',
    );
    expect(band()?.querySelector('.offline-band-words')?.textContent).toBe(words);
  });

  it('the line reopening keeps the band while its read fails, and takes it down once the read answers', async () => {
    const { state, source, words } = await offlineWithBand();

    source.open();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(band()?.querySelector('.offline-band-words')?.textContent).toBe(words);

    state.soirely = 'answers';
    state.items = [item('b'), item('a')];
    source.open();

    await waitFor(() => expect(band()).toBeNull());
    expect(await screen.findByText('Item b')).toBeTruthy();
  });

  it('a read at a reopened line that Soirely answers with an error says the feed did not load, and the band goes', async () => {
    const { state, source } = await offlineWithBand();

    state.soirely = 'broken';
    source.open();

    expect(await screen.findByText('Your notifications did not load.')).toBeTruthy();
    expect(band()).toBeNull();
    expect(screen.queryByText('Item a')).toBeNull();
  });
});
