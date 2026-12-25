import { realtimeTopic } from '@soirely/api-client';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setConfig, config } from '../../config.ts';
import { routes } from '../index.tsx';
import { cueLanguage } from './cuePage.ts';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const NAMED = { eventId: 'ev_1', name: 'Tunde', locale: 'en' };

function cue(time: string, title: string, place: string | null = null, note: string | null = null) {
  return { id: `it_${title}`, title, place, note, startsAt: `2027-03-06T${time}:00+01:00` };
}

function cues(
  at: string,
  on: ReturnType<typeof cue>,
  later: ReturnType<typeof cue>[],
  left: number,
) {
  return {
    kind: 'cues',
    ...NAMED,
    at: `2027-03-06T${at}:00+01:00`,
    role: 'MC',
    place: on.place,
    left,
    on,
    later,
  };
}

const ON = cues('19:40', cue('19:40', 'Welcome', 'Garden', 'Smile'), [cue('20:15', 'Toasts')], 2);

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

async function open(answers: (() => Response)[], path = '/c/tok_tunde'): Promise<string[]> {
  const asked: string[] = [];
  let next = 0;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    asked.push(`${line} ${String(init?.body ?? '')}`);
    if (line === 'POST /api/cue-links/subscriptions') {
      return json({ token: 'hub', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    }
    if (line !== 'POST /api/cue-links/page') return json({});
    const answer = answers[Math.min(next, answers.length - 1)]!;
    next += 1;

    return answer();
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

  return asked;
}

function lockWith(wakeLock: unknown) {
  Object.defineProperty(navigator, 'wakeLock', { value: wakeLock, configurable: true });
}

const pageAsks = (asked: string[]) => asked.filter((one) => one.includes('/page '));

describe('The cue page (sc-3896)', () => {
  const before = config();
  const request = vi.fn();

  beforeEach(() => {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    request.mockReset();
    request.mockResolvedValue({ addEventListener: () => {}, release: () => Promise.resolve() });
    lockWith({ request });
  });

  afterEach(() => {
    __setConfig(before);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'wakeLock');
  });

  it('shows the owner’s cues, You’re on first and Later after, asking with the token in the body', async () => {
    const asked = await open([() => json(ON)]);

    expect(await screen.findByRole('heading', { name: 'Your cues, Tunde' })).toBeDefined();
    expect(screen.getByText('MC · Garden · 2 left today')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'You’re on' })).toBeDefined();
    expect(screen.getByText('Welcome')).toBeDefined();
    expect(screen.getByText('Smile')).toBeDefined();
    expect(screen.getByText('about 19:40')).toBeDefined();
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      'about 20:15Toasts',
    ]);
    expect(pageAsks(asked)[0]).toBe('POST /api/cue-links/page {"token":"tok_tunde"}');
  });

  it('leaves a part the cue lacks out with its separator', async () => {
    await open([() => json({ ...ON, role: null, place: null, left: 1, later: [] })]);

    expect(await screen.findByText('1 left today')).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Later' })).toBeNull();
  });

  it('holds a screen wake lock while open and says so', async () => {
    await open([() => json(ON)]);

    await screen.findByText('Welcome');
    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
    expect(
      screen.getByText('Times move as the event moves. This screen stays on and stays bright.'),
    ).toBeDefined();
  });

  it('asks the owner to keep the screen on in a browser that cannot hold one', async () => {
    lockWith(undefined);
    await open([() => json(ON)]);

    expect(
      await screen.findByText(
        'Times move as the event moves. This browser cannot keep the screen on, so set your phone not to lock until your cues are done.',
      ),
    ).toBeDefined();
  });

  it('keeps the last cues offline with the time it last heard, and catches up at once on reconnecting', async () => {
    const asked = await open([
      () => json(ON),
      () => json(cues('19:50', cue('20:15', 'Toasts'), [], 1)),
    ]);
    await screen.findByText('Welcome');

    act(() => void window.dispatchEvent(new Event('offline')));

    expect(screen.getByRole('status').textContent).toBe('Times as of 19:40');
    expect(screen.getByText('Welcome')).toBeDefined();

    act(() => void window.dispatchEvent(new Event('online')));

    await screen.findByText('about 20:15');
    expect(screen.queryByText('Welcome')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(pageAsks(asked)).toHaveLength(2);
  });

  it('offers Text me again on reconnecting once the credits are back (sc-209954)', async () => {
    const texts = (refused: 'credits' | null) => ({
      ...ON,
      texts: { cues: [cue('20:15', 'Toasts')], host: 'Ìrè Events', country: 'NG', refused },
    });
    let lost = false;
    let answer = texts('credits');
    await open([
      () => {
        if (lost) throw new TypeError('offline');
        return json(answer);
      },
    ]);
    expect(
      await screen.findByText('Texts can’t be sent tonight. Keep this screen open.'),
    ).toBeDefined();
    lost = true;
    act(() => void window.dispatchEvent(new Event('offline')));
    answer = texts(null);
    expect(screen.queryByRole('button', { name: 'Text me' })).toBeNull();

    lost = false;
    act(() => void window.dispatchEvent(new Event('online')));

    expect(await screen.findByRole('button', { name: 'Text me' })).toBeDefined();
    expect(screen.queryByText('Texts can’t be sent tonight. Keep this screen open.')).toBeNull();
  });

  it('asks again when the event signals, so a press shows within seconds', async () => {
    const asked = await open([
      () => json(ON),
      () => json(cues('19:45', cue('20:15', 'Toasts'), [], 1)),
    ]);
    await screen.findByText('Welcome');
    await waitFor(() => expect(StubSource.made).toHaveLength(1));
    expect(StubSource.made[0]!.url).toContain(
      encodeURIComponent(realtimeTopic('EventScreens', 'ev_1')),
    );

    act(() => StubSource.made[0]!.onmessage?.({ data: '[]' }));

    await waitFor(() => expect(screen.queryByText('Welcome')).toBeNull());
    expect(pageAsks(asked).length).toBeGreaterThanOrEqual(2);
  });

  it('thanks the owner in the organisation’s name once every cue is done or skipped', async () => {
    await open([
      () =>
        json({
          kind: 'allDone',
          ...NAMED,
          at: '2027-03-06T22:00:00+01:00',
          organisation: 'Ire Events',
        }),
    ]);

    expect(await screen.findByRole('heading', { name: 'No more cues today.' })).toBeDefined();
    expect(screen.getByText('Thank you, Tunde.')).toBeDefined();
    expect(screen.getByText('Ire Events will message you if anything changes.')).toBeDefined();
  });

  it('says nothing else about the event once it is Finished or called off', async () => {
    await open([
      () => json({ kind: 'ended', name: 'Tunde', locale: 'en', at: '2027-03-07T04:00:00+01:00' }),
    ]);

    expect(await screen.findByRole('heading', { name: 'No more cues today.' })).toBeDefined();
    expect(screen.getByText('Thank you, Tunde.')).toBeDefined();
    expect(screen.queryByText(/will message you/)).toBeNull();
  });

  it('stops asking once the event has ended, since an ended page cannot come back', async () => {
    const stopsListening = vi.spyOn(window, 'removeEventListener');
    const asked = await open([
      () => json({ kind: 'ended', name: 'Tunde', locale: 'en', at: '2027-03-07T04:00:00+01:00' }),
    ]);
    await screen.findByRole('heading', { name: 'No more cues today.' });
    // The page shows before the effect that stops asking runs, and an online between the two may ask once more (sc-123580).
    await waitFor(() =>
      expect(stopsListening).toHaveBeenCalledWith('online', expect.any(Function)),
    );

    act(() => void window.dispatchEvent(new Event('online')));

    expect(pageAsks(asked)).toHaveLength(1);
    expect(StubSource.made).toHaveLength(0);
  });

  it('sits on a white page, as its demo does, whatever its length', async () => {
    await open([() => json({ kind: 'gone', at: '2027-03-06T19:40:00+01:00' })]);
    const heading = await screen.findByRole('heading', { name: 'This link does not work.' });

    expect(heading.closest('.cue-shell')).not.toBeNull();
  });

  it('shows the staff link’s ended page for a replaced link or a name no item carries', async () => {
    await open([() => json({ kind: 'gone', at: '2027-03-06T19:40:00+01:00' })]);

    expect(await screen.findByRole('heading', { name: 'This link does not work.' })).toBeDefined();
    expect(screen.getByText('It may have been replaced, or it is no longer in use.')).toBeDefined();
    expect(screen.queryByText('Tunde')).toBeNull();
  });

  it('is noindex and sends no referrer', async () => {
    await open([() => json(ON)]);
    await screen.findByText('Welcome');

    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe(
      'no-referrer',
    );
  });

  it('is in the browser’s language when it is one of the four, else the organisation’s', () => {
    expect(cueLanguage(['fr-FR', 'en'], 'pt')).toBe('fr');
    expect(cueLanguage(['de-DE', 'de'], 'pt')).toBe('pt');
    expect(cueLanguage([], 'es')).toBe('es');
  });
});
