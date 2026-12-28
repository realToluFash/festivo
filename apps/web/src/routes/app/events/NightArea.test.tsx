import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { connection } from '@soirely/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, forgetSession, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-15T17:00:00+00:00',
  endsAt: '2030-11-16T03:00:00+00:00',
  timeZone: 'Europe/London',
  dayCount: 1,
  currency: 'GBP',
  cover: null,
  venue: null,
  arrivalNote: null,
  hosts: [],
  madeLiveAt: '2026-10-26T15:00:00+00:00',
  pausedAt: null,
  phase: 'happening_now',
  concludedAt: null,
  createdAt: '2026-10-21T09:00:00+00:00',
  permissions: OWNER_PERMISSIONS,
};

const KEPT = 'soirely.nightPresses.ev_1';
const PRESS_SPEECHES = 'POST /api/events/ev_1/schedule/items/it_speeches/presses';
const PRESS_DANCE = 'POST /api/events/ev_1/schedule/items/it_dance/presses';

function signedIn(): void {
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
    organisation: IRE,
    organisations: [IRE],
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

let clock = '20:02';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ETag: '"1"',
      'Content-Type': 'application/json',
      Date: new Date(`2030-11-15T${clock}:00Z`).toUTCString(),
    },
  });
}

const at = (time: string) => `2030-11-15T${time}:00+00:00`;

function item(id: string, title: string, time: string, more: Record<string, unknown> = {}) {
  return {
    id,
    title,
    startsAt: at(time),
    startedAt: null,
    endedAt: null,
    skipped: false,
    day: '2030-11-15',
    lengthMinutes: null,
    place: 'Ballroom',
    ownerName: null,
    ownerRole: null,
    note: null,
    fixedTime: false,
    showToGuests: false,
    version: 1,
    ...more,
  };
}

function schedule(items: unknown[]) {
  return {
    timeZone: 'Europe/London',
    earliest: '2030-11-15T05:00:00+00:00',
    latest: '2030-11-16T03:00:00+00:00',
    itemsMaximum: 200,
    items,
  };
}

const ARRIVE = item('it_arrive', 'Guests arrive', '18:00', {
  lengthMinutes: 30,
  startedAt: at('18:02'),
  endedAt: at('18:31'),
});
const DINNER = item('it_dinner', 'Dinner is served', '18:30', {
  lengthMinutes: 75,
  startedAt: at('18:33'),
  endedAt: at('19:48'),
});
const SPEECHES = item('it_speeches', 'Speeches', '19:45', {
  lengthMinutes: 40,
  ownerName: 'Ifeoma Nduka',
  startedAt: at('19:50'),
});
const SPOKEN = { ...SPEECHES, endedAt: at('20:28') };
const DANCE = item('it_dance', 'First dance', '20:30', { lengthMinutes: 15 });
const CAKE = item('it_cake', 'Cake cutting', '20:45', {
  lengthMinutes: 20,
  ownerName: 'Ada Nnaji',
});
const NIGHT = [ARRIVE, DINNER, SPEECHES, DANCE, CAKE];
const GAP = [ARRIVE, DINNER, SPOKEN, DANCE, CAKE];

interface Sent {
  line: string;
  key: string | null;
  body: unknown;
}

type Answer = (init?: RequestInit) => Response | Promise<Response>;

async function onNight(
  items: unknown[],
  {
    permissions = OWNER_PERMISSIONS,
    answers = {},
    now = '20:02',
    phase = 'happening_now',
    url = '/app/events/ev_1/schedule',
  }: {
    permissions?: string[];
    answers?: Record<string, Answer>;
    now?: string;
    phase?: string;
    url?: string;
  } = {},
): Promise<Sent[]> {
  const sent: Sent[] = [];
  clock = now;
  signedIn();

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push({
      line,
      key: new Headers(init?.headers).get('Idempotency-Key'),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    });

    const answer = answers[line];
    if (answer != null) return answer(init);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, phase, permissions } });
    if (line === 'GET /api/events/ev_1/schedule') return json({ schedule: schedule(items) });

    return json({});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [url] })} />);
  await screen.findByRole('heading', { level: 1 });

  return sent;
}

function answered(items: unknown[]): Answer {
  return () => json({ schedule: schedule(items), itemId: 'it' });
}

function refused(code: string, more: Record<string, unknown> = {}): Answer {
  return () =>
    new Response(
      JSON.stringify({
        type: `https://soirely.com/errors/${code}`,
        title: code,
        status: 409,
        ...more,
      }),
      { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
    );
}

function kept(): { key: string; kind: string; pressedAt: string }[] {
  return JSON.parse(localStorage.getItem(KEPT) ?? '[]') as {
    key: string;
    kind: string;
    pressedAt: string;
  }[];
}

const liveRegion = () => document.querySelector('.mn-page > [aria-live="polite"]');

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Run of show on the night (sc-3895)', () => {
  it('shows Now, Next and Later for the track, on the 24-hour clock', async () => {
    await onNight(NIGHT);

    const now = await screen.findByRole('region', { name: 'Now' });
    expect(within(now).getByText('Now · since 19:50')).toBeDefined();
    expect(within(now).getByRole('heading', { name: 'Speeches' })).toBeDefined();
    expect(within(now).getByText('Ifeoma Nduka · Ballroom')).toBeDefined();
    expect(within(now).getByText('12 min')).toBeDefined();
    expect(within(now).getByText('Lasts 40 min')).toBeDefined();
    expect(within(now).getByRole('button', { name: 'Done: Speeches' })).toBeDefined();
    expect(within(now).getByRole('button', { name: 'Skip: Speeches' })).toBeDefined();

    const next = screen.getByRole('region', { name: 'Next' });
    expect(within(next).getByRole('heading', { name: 'First dance' })).toBeDefined();
    expect(within(next).getByText('No owner · Lasts 15 min')).toBeDefined();
    expect(within(next).getByText('Finish the current item first')).toBeDefined();
    expect(within(next).queryByRole('button')).toBeNull();

    const later = screen.getByRole('region', { name: 'Later' });
    expect(within(later).getByText('Times are expected, not planned')).toBeDefined();
    expect(within(later).getByRole('button', { name: /Cake cutting/ }).textContent).toContain(
      'Not started · 20:45',
    );
    expect(screen.getByText('On time')).toBeDefined();
    expect(screen.getByText('2 of 5 done · ends about 21:05')).toBeDefined();
    expect(screen.getByText('Ballroom')).toBeDefined();
    expect(screen.getByText('Live · updated just now')).toBeDefined();
  });

  it('names a linked item’s course beside its title on Now, Next and Later (sc-3898)', async () => {
    const course = (name: string) => ({ course: { id: `k_${name}`, name } });
    await onNight([
      ARRIVE,
      DINNER,
      { ...SPEECHES, ...course('Toasts') },
      { ...DANCE, ...course('Main course') },
      { ...CAKE, ...course('Dessert') },
    ]);

    const now = await screen.findByRole('region', { name: 'Now' });
    expect(within(now).getByText('Course · Toasts')).toBeDefined();
    expect(
      within(screen.getByRole('region', { name: 'Next' })).getByText('Course · Main course'),
    ).toBeDefined();
    expect(
      within(screen.getByRole('region', { name: 'Later' })).getByText('Course · Dessert'),
    ).toBeDefined();
  });

  it('says how far over the item that is on runs, in words', async () => {
    await onNight(NIGHT, { now: '20:34' });

    expect(await screen.findByText('+4 min over')).toBeDefined();
  });

  it('sends Done with an Idempotency-Key, saved before the screen changes, and announces it', async () => {
    const sent = await onNight(NIGHT, { answers: { [PRESS_SPEECHES]: answered(GAP) } });

    fireEvent.click(await screen.findByRole('button', { name: 'Done: Speeches' }));

    expect(await screen.findByRole('button', { name: 'Start now: First dance' })).toBeDefined();
    const press = sent.find((one) => one.line === PRESS_SPEECHES);
    expect(press?.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(press?.body).toEqual({
      kind: 'done',
      pressedAt: expect.stringMatching(/^2030-11-15T20:02:\d{2}\.\d{3}Z$/),
    });
    expect(screen.getByText('Nothing is on')).toBeDefined();
    expect(screen.getByText('Speeches finished at 20:28.')).toBeDefined();
    expect(liveRegion()?.textContent).toBe('Speeches done. Next: First dance.');
    await waitFor(() => expect(kept()).toEqual([]));
  });

  it('starts the Next item with Start now once nothing is on', async () => {
    const started = { ...DANCE, startedAt: at('20:29') };
    const sent = await onNight(GAP, {
      now: '20:29',
      answers: { [PRESS_DANCE]: answered([ARRIVE, DINNER, SPOKEN, started, CAKE]) },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Start now: First dance' }));

    expect(await screen.findByRole('button', { name: 'Done: First dance' })).toBeDefined();
    expect(sent.find((one) => one.line === PRESS_DANCE)?.body).toMatchObject({ kind: 'start' });
    expect(liveRegion()?.textContent).toBe('First dance started.');
  });

  it('keeps focus on the night after a press replaces the pressed button', async () => {
    await onNight(NIGHT, { answers: { [PRESS_SPEECHES]: answered(GAP) } });
    const done = await screen.findByRole('button', { name: 'Done: Speeches' });

    done.focus();
    fireEvent.click(done);

    const start = await screen.findByRole('button', { name: 'Start now: First dance' });
    await waitFor(() => expect(document.activeElement).toBe(start));
  });

  it('docks a chosen Later row with Start now, Skip and Move, and Move offers Leave it', async () => {
    await onNight(GAP, { now: '20:29' });

    fireEvent.click(await screen.findByRole('button', { name: /Cake cutting/ }));
    const panel = screen.getByRole('complementary', { name: 'Cake cutting' });

    expect(within(panel).getByText('20:45 · Ada Nnaji · Lasts 20 min')).toBeDefined();
    expect(within(panel).getByRole('button', { name: 'Start now: Cake cutting' })).toBeDefined();
    expect(within(panel).getByRole('button', { name: 'Skip: Cake cutting' })).toBeDefined();
    fireEvent.click(within(panel).getByRole('button', { name: 'Move: Cake cutting' }));
    expect(within(panel).getByRole('heading', { name: 'Move: Cake cutting' })).toBeDefined();
    fireEvent.click(within(panel).getByRole('button', { name: 'Leave it' }));
    expect(within(panel).getByRole('button', { name: 'Skip: Cake cutting' })).toBeDefined();
  });

  it('asks to finish the current item first on a chosen row while something is on', async () => {
    await onNight(NIGHT);

    fireEvent.click(await screen.findByRole('button', { name: /Cake cutting/ }));
    const panel = screen.getByRole('complementary', { name: 'Cake cutting' });

    expect(within(panel).getByText('Finish the current item first')).toBeDefined();
    expect(within(panel).queryByRole('button', { name: /^Start now/ })).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Skip: Cake cutting' })).toBeDefined();
  });

  it('skips a Later item and reads it out', async () => {
    const sent = await onNight(NIGHT, {
      answers: {
        'POST /api/events/ev_1/schedule/items/it_cake/presses': answered([
          ARRIVE,
          DINNER,
          SPEECHES,
          DANCE,
          { ...CAKE, skipped: true },
        ]),
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: /Cake cutting/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip: Cake cutting' }));

    await waitFor(() => expect(screen.getByText('Skipped')).toBeDefined());
    expect(
      sent.find((one) => one.line === 'POST /api/events/ev_1/schedule/items/it_cake/presses')?.body,
    ).toMatchObject({ kind: 'skip' });
    expect(liveRegion()?.textContent).toBe('Cake cutting skipped.');
  });

  it('gives somebody who can only read the night no buttons', async () => {
    await onNight(NIGHT, { permissions: ['run_of_show.read', 'events.read'] });

    expect(await screen.findByText('View only')).toBeDefined();
    expect(
      screen.getByText('You can follow the run of show here, but not change it.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: /^(Done|Skip|Start now|Move):/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Cake cutting/ })).toBeNull();
    expect(screen.getByText('Cake cutting')).toBeDefined();
  });

  it('keeps a press made offline, counts it, and sends it with the same key on Try now', async () => {
    let online = false;
    await onNight(NIGHT, {
      answers: {
        [PRESS_SPEECHES]: () => {
          if (!online) throw new TypeError('Failed to fetch');
          return json({ schedule: schedule(GAP) });
        },
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Done: Speeches' }));

    expect(await screen.findByText('Reconnecting · 1 min old')).toBeDefined();
    expect(screen.getByText('1 press waiting to send.')).toBeDefined();
    expect(screen.queryByText(/^Offline · as of/)).toBeNull();
    expect(screen.getByText('Nothing is on')).toBeDefined();
    const [press] = kept();
    expect(press?.kind).toBe('done');

    online = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try now' }));

    expect(await screen.findByText('Live · updated just now')).toBeDefined();
    expect(liveRegion()?.textContent).toBe('Connected. Presses sent.');
    expect(kept()).toEqual([]);
  });

  it('says it is offline once, in the strip, and its Try now asks for the event again', async () => {
    const sent = await onNight(NIGHT);
    await screen.findByRole('button', { name: 'Done: Speeches' });

    act(() => connection.deviceOffline());

    expect(await screen.findByText('Reconnecting · 1 min old')).toBeDefined();
    expect(screen.queryByText(/^Offline · as of/)).toBeNull();
    const asked = sent.filter(({ line }) => line === 'GET /api/events/ev_1').length;

    fireEvent.click(screen.getByRole('button', { name: 'Try now' }));

    expect(await screen.findByText('Live · updated just now')).toBeDefined();
    expect(sent.filter(({ line }) => line === 'GET /api/events/ev_1').length).toBe(asked + 1);
  });

  it('shows and sends what was pressed before the page was closed', async () => {
    localStorage.setItem(
      KEPT,
      JSON.stringify([
        {
          eventId: 'ev_1',
          itemId: 'it_speeches',
          kind: 'done',
          title: 'Speeches',
          key: 'k-1',
          pressedAt: '2030-11-15T20:01:00+00:00',
        },
      ]),
    );
    const sent = await onNight(NIGHT, {
      answers: {
        [PRESS_SPEECHES]: () => {
          throw new TypeError('Failed to fetch');
        },
      },
    });

    expect(await screen.findByText('1 press waiting to send.')).toBeDefined();
    expect(screen.getByText('Nothing is on')).toBeDefined();
    expect(sent.find((one) => one.line === PRESS_SPEECHES)?.key).toBe('k-1');
  });

  it('drops a losing replay from the queue and says who started it first', async () => {
    const theirs = [ARRIVE, DINNER, SPOKEN, { ...DANCE, startedAt: at('20:31') }, CAKE];
    let lost = false;
    await onNight(GAP, {
      now: '20:33',
      answers: {
        [PRESS_DANCE]: (init) => {
          lost = true;
          return refused('item_started', {
            superseded_by: { name: 'Ifeoma Nduka', at: at('20:31') },
          })(init);
        },
        'GET /api/events/ev_1/schedule': () => json({ schedule: schedule(lost ? theirs : GAP) }),
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Start now: First dance' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('First dance')).toBeDefined();
    expect(within(alert).getByText('Already started by Ifeoma Nduka at 20:31.')).toBeDefined();
    expect(kept()).toEqual([]);
    expect(await screen.findByRole('button', { name: 'Done: First dance' })).toBeDefined();
    fireEvent.click(within(alert).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says the refusal’s own title for a losing replay that names nobody', async () => {
    await onNight(NIGHT, {
      now: '20:20',
      answers: {
        [PRESS_SPEECHES]: refused('item_not_started', {
          title: 'This item has not started yet, so it cannot be done.',
        }),
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Done: Speeches' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Speeches')).toBeDefined();
    expect(
      within(alert).getByText('This item has not started yet, so it cannot be done.'),
    ).toBeDefined();
    expect(kept()).toEqual([]);
  });

  describe('the end of the night', () => {
    const last = (ended: string) => [{ ...ARRIVE, startedAt: at('18:02'), endedAt: at(ended) }];

    it('reads behind plan with the line it was worked out from, and links to End now', async () => {
      await onNight(last('18:42'), { now: '19:00' });

      expect(await screen.findByText('That’s everything.')).toBeDefined();
      expect(screen.getByText('Finished 12 min behind plan.')).toBeDefined();
      expect(
        screen.getByText('Last item finished at 18:42, planned to finish at 18:30.'),
      ).toBeDefined();
      expect(screen.getByRole('link', { name: 'End now' }).getAttribute('href')).toBe(
        '/app/events/ev_1',
      );
    });

    it('reads ahead of plan and on plan', async () => {
      await onNight(last('18:24'), { now: '19:00' });
      expect(await screen.findByText('Finished 6 min ahead of plan.')).toBeDefined();
    });

    it('reads on plan', async () => {
      await onNight(last('18:30'), { now: '19:00' });
      expect(await screen.findByText('Finished on plan.')).toBeDefined();
    });

    it('has no End now without events.manage', async () => {
      await onNight(last('18:42'), {
        now: '19:00',
        permissions: OWNER_PERMISSIONS.filter((one) => one !== 'events.manage'),
      });

      expect(await screen.findByText('Finished 12 min behind plan.')).toBeDefined();
      expect(screen.queryByRole('link', { name: 'End now' })).toBeNull();
    });

    it('gives a track whose items were all skipped the tick and the heading alone, End now kept', async () => {
      await onNight([{ ...ARRIVE, startedAt: null, endedAt: null, skipped: true }], {
        now: '19:00',
      });

      expect(await screen.findByText('That’s everything.')).toBeDefined();
      expect(screen.queryByText(/^Finished/)).toBeNull();
      expect(screen.queryByText(/^Last item finished/)).toBeNull();
      expect(screen.getByRole('link', { name: 'End now' })).toBeDefined();
    });

    it('has no End now while another track is still running', async () => {
      const foyer = item('it_bar', 'Late bar', '18:10', {
        place: 'Foyer',
        lengthMinutes: 60,
        startedAt: at('18:10'),
      });
      await onNight([...last('18:42'), foyer], { now: '19:00' });

      expect(await screen.findByText('Finished 12 min behind plan.')).toBeDefined();
      expect(screen.queryByRole('link', { name: 'End now' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Track: Ballroom' })).toBeDefined();
    });
  });

  it('opens on the track Today followed, named by ?track= (sc-61017)', async () => {
    const foyer = item('it_bar', 'Late bar', '19:30', {
      place: 'Foyer',
      lengthMinutes: 60,
      startedAt: at('19:30'),
    });
    await onNight([...NIGHT, foyer], {
      url: `/app/events/ev_1/schedule?${new URLSearchParams({ track: '2030-11-15|Foyer' }).toString()}`,
    });

    expect(await screen.findByRole('button', { name: 'Track: Foyer' })).toBeDefined();
    const now = screen.getByRole('region', { name: 'Now' });
    expect(within(now).getByRole('heading', { name: 'Late bar' })).toBeDefined();
  });

  it('says a day with nothing on it has nothing planned, and links to the Schedule', async () => {
    await onNight([{ ...DANCE, startsAt: '2030-11-17T20:30:00+00:00', day: '2030-11-17' }]);

    expect(await screen.findByText('Nothing is planned for today.')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open the schedule' }).getAttribute('href')).toBe(
      '/app/events/ev_1/schedule?view=schedule',
    );
  });

  describe('the switch in the header bar', () => {
    it('shows Run of show at the Schedule’s address while the event is happening', async () => {
      await onNight(NIGHT);

      const switcher = screen.getByRole('navigation', { name: 'Schedule or run of show' });
      expect(within(switcher).getByText('Run of show').getAttribute('aria-current')).toBe('page');
      expect(within(switcher).getByRole('link', { name: 'Schedule' }).getAttribute('href')).toBe(
        '/app/events/ev_1/schedule?view=schedule',
      );
    });

    it('opens the Schedule from it, with Run of show to go back to', async () => {
      await onNight(NIGHT, { url: '/app/events/ev_1/schedule?view=schedule' });

      const switcher = await screen.findByRole('navigation', { name: 'Schedule or run of show' });
      expect(within(switcher).getByText('Schedule').getAttribute('aria-current')).toBe('page');
      expect(within(switcher).getByRole('link', { name: 'Run of show' }).getAttribute('href')).toBe(
        '/app/events/ev_1/schedule',
      );
      expect(screen.queryByRole('region', { name: 'Now' })).toBeNull();
    });

    it('is not there, and the Schedule is, before the event is happening', async () => {
      await onNight(NIGHT, { phase: 'live', now: '16:00' });

      expect(screen.queryByRole('navigation', { name: 'Schedule or run of show' })).toBeNull();
      expect(screen.queryByRole('region', { name: 'Now' })).toBeNull();
    });
  });
});

describe('Move on the night (sc-3894)', () => {
  const MOVES = 'POST /api/events/ev_1/schedule/items/it_cake/moves';
  const UNDOES = 'POST /api/events/ev_1/schedule/moves/undo';
  const MOVED = [
    ARRIVE,
    DINNER,
    SPOKEN,
    { ...DANCE, startsAt: at('20:50'), version: 2 },
    { ...CAKE, startsAt: at('20:25'), version: 2 },
  ];
  const UNDO = [
    { id: 'it_cake', version: 2, startsAt: '2030-11-15T20:45', tieOrder: 0 },
    { id: 'it_dance', version: 2, startsAt: '2030-11-15T20:30', tieOrder: 0 },
  ];
  const panel = () => screen.getByRole('complementary', { name: 'Cake cutting' });
  const movedAnswer: Answer = () => json({ schedule: schedule(MOVED), moved: 2, undo: UNDO });

  async function cakeAfterSpeeches(answers: Record<string, Answer> = {}) {
    const sent = await onNight(GAP, { now: '20:29', answers });
    fireEvent.click(await screen.findByRole('button', { name: /Cake cutting/ }));
    fireEvent.click(within(panel()).getByRole('button', { name: 'Move: Cake cutting' }));
    fireEvent.click(within(panel()).getByRole('button', { name: 'After Speeches' }));

    return sent;
  }

  it('offers Move only on a Later item that has a place to go', async () => {
    const toast = item('it_toast', 'Toast', '20:40', { lengthMinutes: 5 });
    await onNight([ARRIVE, DINNER, SPOKEN, DANCE, toast, { ...CAKE, startedAt: at('20:28') }], {
      now: '20:29',
    });

    fireEvent.click(await screen.findByRole('button', { name: /Toast/ }));
    const chosen = screen.getByRole('complementary', { name: 'Toast' });
    expect(within(chosen).getByRole('button', { name: 'Skip: Toast' })).toBeDefined();
    expect(within(chosen).queryByRole('button', { name: 'Move: Toast' })).toBeNull();
  });

  it('opens the night’s Move with its lead line, the places, and Leave it', async () => {
    await onNight(GAP, { now: '20:29' });
    fireEvent.click(await screen.findByRole('button', { name: /Cake cutting/ }));
    fireEvent.click(within(panel()).getByRole('button', { name: 'Move: Cake cutting' }));

    expect(
      within(panel()).getByText(
        'Move ‘Cake cutting’. Everything after it shifts with it. Nothing starts on its own.',
      ),
    ).toBeDefined();
    expect(
      within(panel())
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual(['After Speeches']);
    expect(within(panel()).getByRole('button', { name: 'Leave it' })).toBeDefined();
  });

  it('lists the changed times, and Escape leaves it, back on Move', async () => {
    await cakeAfterSpeeches();

    expect(within(panel()).getByText('Moves 2 items:')).toBeDefined();
    expect(within(panel()).getByText('Cake cutting, 20:45 to 20:25')).toBeDefined();
    expect(within(panel()).getByText('First dance, 20:30 to 20:50')).toBeDefined();
    fireEvent.keyDown(document, { key: 'Escape' });
    const back = within(panel()).getByRole('button', { name: 'Move: Cake cutting' });
    await waitFor(() => expect(document.activeElement).toBe(back));
  });

  it('applies the move, then offers Undo for 10 seconds, and Undo puts the times back', async () => {
    const sent = await cakeAfterSpeeches({
      [MOVES]: movedAnswer,
      [UNDOES]: () => json({ schedule: schedule(GAP) }),
    });
    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Move' }));
    });

    expect(sent.find(({ line }) => line === MOVES)?.body).toMatchObject({
      to: 'after',
      after: 'it_speeches',
    });
    expect(await screen.findByText('2 items moved.')).toBeDefined();
    expect(screen.getByText('10 s')).toBeDefined();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });
    expect(sent.find(({ line }) => line === UNDOES)?.body).toEqual({ undo: UNDO });
    await waitFor(() =>
      expect(liveRegion()?.textContent).toBe('Move undone. Every time is back as it was.'),
    );
  });

  it('keeps focus on the night when the move makes the item Next', async () => {
    await cakeAfterSpeeches({ [MOVES]: movedAnswer });
    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Move' }));
    });

    await waitFor(() =>
      expect(screen.queryByRole('complementary', { name: 'Cake cutting' })).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
  });

  it('lands focus on the moved item’s row under Later after an Undo that goes through', async () => {
    await cakeAfterSpeeches({
      [MOVES]: movedAnswer,
      [UNDOES]: () => json({ schedule: schedule(GAP) }),
    });
    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Move' }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    });

    const row = await screen.findByRole('button', { name: /Cake cutting/ });
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it('says Undo restored nothing once an item changed after the move', async () => {
    await cakeAfterSpeeches({
      [MOVES]: movedAnswer,
      [UNDOES]: refused('move_undo_stale', { changedItem: 'it_dance' }),
    });
    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Move' }));
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    });

    expect(
      await screen.findByText(
        'Not undone. First dance changed after the move, so the move stands.',
      ),
    ).toBeDefined();
  });

  const changedUnder =
    (items: unknown[]): Answer =>
    () =>
      new Response(
        JSON.stringify({
          type: 'https://soirely.com/errors/schedule_changed',
          title: 'schedule_changed',
          status: 412,
          schedule: schedule(items),
        }),
        { status: 412, headers: { 'Content-Type': 'application/problem+json' } },
      );

  it('keeps Move open on the amber line with Leave it only when a 412 has its item deleted', async () => {
    await cakeAfterSpeeches({ [MOVES]: changedUnder([ARRIVE, DINNER, SPOKEN, DANCE]) });
    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Move' }));
    });

    const line = within(panel()).getByRole('alert');
    expect(line.textContent).toBe(
      'Cake cutting was deleted after Move was opened. Nothing was moved.',
    );
    await waitFor(() => expect(document.activeElement).toBe(line));
    expect(
      within(panel())
        .getAllByRole('button')
        .map((one) => one.getAttribute('aria-label') ?? one.textContent),
    ).toEqual(['Close', 'Leave it']);

    fireEvent.click(within(panel()).getByRole('button', { name: 'Leave it' }));

    expect(screen.queryByRole('complementary', { name: 'Cake cutting' })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Later' })),
    );
  });

  it('says the item was deleted when the API answers its Move with a 404', async () => {
    let gone = false;
    await cakeAfterSpeeches({
      [MOVES]: () => {
        gone = true;
        return new Response(
          JSON.stringify({
            type: 'https://soirely.com/errors/not_found',
            title: 'not_found',
            status: 404,
          }),
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        );
      },
      'GET /api/events/ev_1/schedule': () =>
        json({ schedule: schedule(gone ? [ARRIVE, DINNER, SPOKEN, DANCE] : GAP) }),
    });
    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Move' }));
    });

    expect((await within(panel()).findByRole('alert')).textContent).toBe(
      'Cake cutting was deleted after Move was opened. Nothing was moved.',
    );
  });

  it.each([
    [
      'the item before it starts, so it is Next',
      [ARRIVE, DINNER, SPOKEN, { ...DANCE, startedAt: at('20:29'), version: 2 }, CAKE],
    ],
    [
      'a colleague starts it',
      [ARRIVE, DINNER, SPOKEN, DANCE, { ...CAKE, startedAt: at('20:29'), version: 2 }],
    ],
    [
      'a colleague skips it',
      [ARRIVE, DINNER, SPOKEN, DANCE, { ...CAKE, skipped: true, version: 2 }],
    ],
    [
      'a colleague changes its place',
      [ARRIVE, DINNER, SPOKEN, DANCE, { ...CAKE, place: 'Garden', version: 2 }],
    ],
  ])('keeps Move open and says so when %s, and Leave it lands on the night', async (_, now) => {
    await cakeAfterSpeeches({ [MOVES]: changedUnder(now) });
    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Move' }));
    });

    expect(within(panel()).getByRole('heading', { name: 'Move: Cake cutting' })).toBeDefined();
    expect(within(panel()).getByRole('alert')).toBeDefined();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Leave it' }));
    await waitFor(() =>
      expect(screen.queryByRole('complementary', { name: 'Cake cutting' })).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
  });

  it('judges the move at the time its place was chosen while Dinner runs past its length', async () => {
    const late = [
      item('it_dinner', 'Dinner', '19:00', { lengthMinutes: 30, startedAt: at('19:00') }),
      item('it_speeches', 'Speeches', '19:30', { lengthMinutes: 10 }),
      item('it_dance', 'First dance', '20:00', { lengthMinutes: 15, fixedTime: true }),
      item('it_cake', 'Cake cutting', '20:15', { lengthMinutes: 10 }),
    ];
    const flags = () =>
      [...panel().querySelectorAll('.mv-collision')].map((one) => one.textContent);
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date(at('19:40')));
    await onNight(late, { now: '19:40' });
    fireEvent.click(await screen.findByRole('button', { name: /Cake cutting/ }));
    fireEvent.click(within(panel()).getByRole('button', { name: 'Move: Cake cutting' }));
    fireEvent.click(within(panel()).getByRole('button', { name: 'After Dinner' }));

    expect(flags()).toEqual([]);

    vi.setSystemTime(new Date(at('19:50')));
    clock = '19:50';
    act(() => connection.deviceOffline());
    act(() => connection.deviceOnline());

    expect(flags()).toEqual([]);

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(within(panel()).getByRole('button', { name: 'Move: Cake cutting' }));
    fireEvent.click(within(panel()).getByRole('button', { name: 'After Dinner' }));

    expect(flags()).toEqual(['Speeches would run into First dance at 20:00']);
  });

  it('names only the 05:00 limit when the API refuses a start outside the day', async () => {
    await cakeAfterSpeeches({
      [MOVES]: () =>
        new Response(
          JSON.stringify({
            type: 'https://soirely.com/errors/move_outside',
            title: 'move_outside',
            status: 422,
            movedOutside: [{ id: 'it_dance', title: 'First dance', startsAt: '2030-11-16T05:10' }],
          }),
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
    });
    await act(async () => {
      fireEvent.click(within(panel()).getByRole('button', { name: 'Move' }));
    });

    const refusal = within(panel()).getByRole('alert');
    expect(refusal.textContent).toContain(
      'A day’s items start before 05:00 the next morning. Nothing was moved.',
    );
    expect(within(refusal).getByText('First dance, 20:30 to 05:10')).toBeDefined();
  });
});

describe('moving to another area of an event while offline (sc-65646)', () => {
  const HEADCOUNT = {
    counts: {
      onList: 20,
      notYetInvited: 0,
      invited: 20,
      accepted: 12,
      maybe: 2,
      awaitingReply: 4,
      held: 0,
      declined: 2,
      heldBy: { hostNoReply: 0, hostMaybe: 0, hostNotComing: 0 },
      walkIns: 0,
      attended: 0,
      expected: 12,
    },
    byGroup: [],
    byDietaryNeed: { addsUp: false, needs: [] },
  };

  async function loadedThenOffline() {
    let online = true;
    const sent: string[] = [];
    clock = '20:02';
    signedIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
      sent.push(line);
      if (!online) throw new TypeError('Failed to fetch');
      if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
      if (line === 'GET /api/events/ev_1/schedule') return json({ schedule: schedule(NIGHT) });
      if (line === PRESS_SPEECHES) return json({ schedule: schedule(GAP) });
      if (line === 'GET /api/events/ev_1/headcount') return json({ headcount: HEADCOUNT });

      return json({});
    });
    const router = createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1'] });
    render(<RouterProvider router={router} />);
    await screen.findByText('12 coming of 20 invited. Each number opens the guests it counts.');
    await act(() => router.navigate('/app/events/ev_1/schedule'));
    await screen.findByRole('button', { name: 'Done: Speeches' });

    online = false;
    act(() => connection.deviceOffline());
    fireEvent.click(screen.getByRole('button', { name: 'Done: Speeches' }));
    expect(await screen.findByText('1 press waiting to send.')).toBeDefined();

    return {
      sent,
      go: (to: string) => act(() => router.navigate(to)),
      reconnect: () => {
        online = true;
      },
    };
  }

  it('keeps the event over an area whose own list never loaded, under the box, with its own failure line', async () => {
    const { go } = await loadedThenOffline();

    await go('/app/events/ev_1/guests');

    expect(await screen.findByText('We could not load the guests.')).toBeDefined();
    expect(
      screen.getByText(/^Offline · as of \d\d:\d\d$/, { selector: '.ev-offline-words' }),
    ).toBeDefined();
    expect(screen.getAllByText('Adaeze and Tunde').length).toBeGreaterThan(0);
    expect(screen.queryByText('The event did not load. Try again in a moment.')).toBeNull();
  });

  it('shows Overview as last loaded, under the box', async () => {
    const { go } = await loadedThenOffline();

    await go('/app/events/ev_1');

    expect(
      await screen.findByText(/^Offline · as of \d\d:\d\d$/, { selector: '.ev-offline-words' }),
    ).toBeDefined();
    expect(screen.getAllByText('Adaeze and Tunde').length).toBeGreaterThan(0);
    expect(
      await screen.findByText('12 coming of 20 invited. Each number opens the guests it counts.'),
    ).toBeDefined();
    expect(screen.queryByText('Guest numbers did not load.')).toBeNull();
    expect(screen.queryByText('The event did not load. Try again in a moment.')).toBeNull();
  });

  it('comes back to the night as last loaded, with its count and its presses applied, and no box', async () => {
    const { go } = await loadedThenOffline();

    await go('/app/events/ev_1/guests');
    await screen.findByText('We could not load the guests.');
    await go('/app/events/ev_1/schedule');

    expect(await screen.findByText('1 press waiting to send.')).toBeDefined();
    expect(screen.getByText('Nothing is on')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Try now' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Start now: First dance' })).toBeDefined();
    expect(screen.queryByText('The run of show did not load.')).toBeNull();
    expect(screen.queryByText(/^Offline · as of/)).toBeNull();
  });

  it('loads the event and the night afresh and sends the press when Try now answers', async () => {
    const { go, sent, reconnect } = await loadedThenOffline();

    await go('/app/events/ev_1/guests');
    await screen.findByText('We could not load the guests.');
    await go('/app/events/ev_1/schedule');
    await screen.findByText('1 press waiting to send.');
    const before = sent.length;

    reconnect();
    fireEvent.click(screen.getByRole('button', { name: 'Try now' }));

    expect(await screen.findByText('Live · updated just now')).toBeDefined();
    await waitFor(() =>
      expect(sent.slice(before)).toEqual(
        expect.arrayContaining([
          'GET /api/events/ev_1',
          PRESS_SPEECHES,
          'GET /api/events/ev_1/schedule',
        ]),
      ),
    );
    expect(kept()).toEqual([]);
  });

  it('shows nothing the last account kept once another signs in on the same tab', async () => {
    const { go } = await loadedThenOffline();

    await go('/app/events/ev_1/guests');
    await screen.findByText('We could not load the guests.');
    act(() => forgetSession());
    signedIn();
    await go('/app/events/ev_1');

    expect(await screen.findByText('The event did not load. Try again in a moment.')).toBeDefined();
    expect(screen.queryByText('Adaeze and Tunde')).toBeNull();
    await go('/app/events/ev_1/guests');
    expect(await screen.findByText('The event did not load. Try again in a moment.')).toBeDefined();
    expect(screen.queryByText('Adaeze and Tunde')).toBeNull();
  });

  it('shows no event kept for another organisation than the one the tab is in', async () => {
    const { go } = await loadedThenOffline();
    const other = membership({ id: 'org_2', name: 'Other Events' });

    await go('/app/events/ev_1/guests');
    await screen.findByText('We could not load the guests.');
    act(() =>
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
          organisation: other,
          organisations: [IRE, other],
          organisationCountry: null,
          timezone: null,
          waitingFor: null,
        },
      }),
    );
    await go('/app/events/ev_1');

    expect(await screen.findByText('The event did not load. Try again in a moment.')).toBeDefined();
    expect(screen.queryByText('Adaeze and Tunde')).toBeNull();
  });

  it('keeps the box on an area with no load of its own after the Menu, whose load also failed', async () => {
    const { go } = await loadedThenOffline();

    await go('/app/events/ev_1/menu');
    await screen.findByText(/^The menu did not load\./);
    await go('/app/events/ev_1/messages');

    await waitFor(() => expect(screen.queryByText(/^The menu did not load\./)).toBeNull());
    expect(
      screen.getByText(/^Offline · as of \d\d:\d\d$/, { selector: '.ev-offline-words' }),
    ).toBeDefined();
  });

  it("still says the event did not load for one this tab never loaded, under the organisation's sidebar", async () => {
    const { go } = await loadedThenOffline();

    await go('/app/events/ev_2');

    expect(await screen.findByText('The event did not load. Try again in a moment.')).toBeDefined();
    expect(screen.getAllByRole('link', { name: 'Calendar' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Overview' })).toBeNull();
  });

  it('says when the event last loaded, not when the Menu it moves to did', async () => {
    const LATE = {
      id: 'c_late',
      name: 'Late-night bites',
      servedAt: null,
      answer: 'choose',
      skippable: false,
      dishes: [],
      ownItems: [],
      items: [],
    };
    let online = true;
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date(2030, 10, 15, 20, 2));
    signedIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
      if (!online) throw new TypeError('Failed to fetch');
      if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
      if (line === 'GET /api/events/ev_1/menu') return json({ menu: { courses: [LATE] } });
      if (line === 'GET /api/events/ev_1/headcount') return json({ headcount: HEADCOUNT });

      return json({});
    });
    const router = createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/menu'] });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 2, name: 'Late-night bites' });

    vi.setSystemTime(new Date(2030, 10, 15, 20, 10));
    await act(() => router.navigate('/app/events/ev_1'));
    await screen.findByText('12 coming of 20 invited. Each number opens the guests it counts.');

    online = false;
    act(() => connection.deviceOffline());
    await act(() => router.navigate('/app/events/ev_1/menu'));

    await screen.findByRole('heading', { level: 2, name: 'Late-night bites' });
    expect(
      await screen.findByText('Offline · as of 20:10', { selector: '.ev-offline-words' }),
    ).toBeDefined();
  });
});
