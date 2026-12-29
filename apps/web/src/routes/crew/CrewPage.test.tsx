import { type CrewItem, realtimeTopic } from '@soirely/api-client';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setConfig, config } from '../../config.ts';
import { cssRule, stylesheet } from '../../test-styles.ts';
import { routes } from '../index.tsx';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function item(
  title: string,
  startsAt: string,
  state: CrewItem['state'],
  more: Partial<CrewItem> = {},
): CrewItem {
  return {
    id: `it_${title}`,
    title,
    place: null,
    role: null,
    lengthMinutes: null,
    startsAt: `${startsAt}:00+01:00`,
    state,
    ...more,
  };
}

const FRIDAY = {
  day: '2027-03-05',
  items: [item('Rehearsal', '2027-03-05T18:00', 'done', { lengthMinutes: 45, place: 'Hall' })],
};
const SATURDAY = {
  day: '2027-03-06',
  items: [
    item('Welcome', '2027-03-06T14:00', 'now', { lengthMinutes: 30, place: 'Garden', role: 'MC' }),
    item('Speeches', '2027-03-06T15:00', 'skipped', { role: 'Host' }),
    item('Last taxis', '2027-03-07T00:30', 'ahead'),
  ],
};
const ORDER = {
  kind: 'order',
  eventId: 'ev_1',
  locale: 'en',
  at: '2027-03-06T14:10:00+01:00',
  opensAt: '2027-03-06' as string | null,
  days: [FRIDAY, SATURDAY],
};
const GONE = 'This link does not work.';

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
}

async function open(answers: (() => Response)[]): Promise<string[]> {
  const asked: string[] = [];
  let next = 0;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    asked.push(`${line} ${String(init?.body ?? '')}`);
    if (line === 'POST /api/crew-links/subscriptions') {
      return json({ token: 'hub', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    }
    if (line !== 'POST /api/crew-links/page') return json({});
    const answer = answers[Math.min(next, answers.length - 1)]!;
    next += 1;

    return answer();
  });
  render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/crew/tok_crew'] })} />,
  );

  return asked;
}

describe('The crew page (sc-212706)', () => {
  const before = config();
  const scrolled = vi.fn();

  beforeEach(() => {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    scrolled.mockReset();
    Element.prototype.scrollIntoView = scrolled;
  });

  afterEach(() => {
    __setConfig(before);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows every item under its event day, with its mark in words, asking with the token in the body', async () => {
    const asked = await open([() => json(ORDER)]);

    expect(await screen.findByRole('heading', { level: 1, name: 'Event schedule' })).toBeDefined();
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual([
      'Friday, March 5',
      'Saturday, March 6',
    ]);
    expect(screen.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      '18:00\u00a045 min\u00a0Done\u00a0Rehearsal\u00a0Hall',
      '14:00\u00a030 min\u00a0Now\u00a0Welcome\u00a0Garden · MC',
      '15:00\u00a0Skipped\u00a0Speeches\u00a0Host',
      'Sun 00:30\u00a0Last taxis',
    ]);
    expect(asked[0]).toBe('POST /api/crew-links/page {"token":"tok_crew"}');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each(['es', 'fr', 'pt'])('keeps the length and the status apart in %s', async (language) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([language]);
    await open([() => json(ORDER)]);
    const row = (await screen.findByText('Rehearsal')).closest('li')!;

    const parts = [...row.querySelectorAll('.crew-when > span, .crew-state')];
    expect(parts).toHaveLength(2);
    for (const part of parts) expect(part.textContent).toMatch(/\S\u00a0$/u);
  });

  it('gives the gap between two parts no width', () => {
    expect(cssRule('.crew-gap', stylesheet(import.meta.dirname, 'crewPage.css'))).toMatch(
      /display: inline-block;\s+width: 0;/u,
    );
  });

  it('opens at the current event day once, and a refresh or a reconnect leaves the reader there', async () => {
    const later = { ...ORDER, days: [FRIDAY, { ...SATURDAY, items: SATURDAY.items.slice(1) }] };
    await open([() => json(ORDER), () => json(later)]);
    const saturday = await screen.findByRole('heading', { name: 'Saturday, March 6' });
    expect(scrolled.mock.contexts).toEqual([saturday]);

    act(() => void window.dispatchEvent(new Event('offline')));
    act(() => void window.dispatchEvent(new Event('online')));

    await waitFor(() => expect(screen.queryByText('Welcome')).toBeNull());
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('opens at the top when the answer names no day', async () => {
    await open([() => json({ ...ORDER, opensAt: null })]);
    await screen.findByText('Welcome');

    expect(scrolled).not.toHaveBeenCalled();
  });

  it('keeps the last order offline with the time it last heard, and catches up on reconnecting', async () => {
    const asked = await open([() => json(ORDER)]);
    await screen.findByText('Welcome');

    act(() => void window.dispatchEvent(new Event('offline')));

    expect(screen.getByRole('status').textContent).toBe('Times as of 14:10');
    expect(screen.getByText('Welcome')).toBeDefined();
    const asks = asked.length;

    act(() => void window.dispatchEvent(new Event('online')));

    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(asked.length).toBeGreaterThan(asks);
  });

  it('asks again when the event signals, so a press shows within seconds', async () => {
    const done = {
      ...ORDER,
      days: [{ ...SATURDAY, items: [{ ...SATURDAY.items[0]!, state: 'done' }] }],
    };
    await open([() => json(ORDER), () => json(done)]);
    await screen.findByText('Now');
    await waitFor(() => expect(StubSource.made).toHaveLength(1));
    expect(StubSource.made[0]!.url).toContain(
      encodeURIComponent(realtimeTopic('EventScreens', 'ev_1')),
    );

    act(() => StubSource.made[0]!.onmessage?.({ data: '[]' }));

    await waitFor(() => expect(screen.queryByText('Now')).toBeNull());
    expect(screen.getByText('Welcome').closest('li')?.textContent).toContain('Done');
  });

  it('says a cleared schedule is empty, and shows what is added later on the same link', async () => {
    await open([() => json({ ...ORDER, opensAt: null, days: [] }), () => json(ORDER)]);
    expect(await screen.findByText('Nothing is on the schedule yet.')).toBeDefined();

    act(() => void window.dispatchEvent(new Event('online')));

    expect(await screen.findByText('Welcome')).toBeDefined();
  });

  it.each([
    ['replaced, Finished or called off', () => json({ kind: 'gone' })],
    ['never issued', () => json({ title: 'access.not_found', status: 404 }, 404)],
  ])('shows the generic unavailable page for a link %s', async (_, answer) => {
    await open([answer]);

    expect(await screen.findByRole('heading', { name: GONE })).toBeDefined();
    expect(screen.getByText('It may have been replaced, or it is no longer in use.')).toBeDefined();
    expect(StubSource.made).toHaveLength(0);
  });

  it('turns an open page into the unavailable one when the link stops', async () => {
    await open([() => json(ORDER), () => json({ kind: 'gone' })]);
    await screen.findByText('Welcome');

    act(() => void window.dispatchEvent(new Event('online')));

    expect(await screen.findByRole('heading', { name: GONE })).toBeDefined();
    expect(screen.queryByText('Welcome')).toBeNull();
  });

  it('reads in the browser’s language', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
    await open([() => json(ORDER)]);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Programme de l’événement' }),
    ).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Vendredi 5 mars' })).toBeDefined();
    expect(
      ['Maintenant', 'Terminé', 'Sauté'].map((one) => screen.queryAllByText(one).length),
    ).toEqual([1, 1, 1]);
  });

  it('is noindex and sends no referrer', async () => {
    await open([() => json(ORDER)]);
    await screen.findByText('Welcome');

    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe(
      'no-referrer',
    );
  });
});
