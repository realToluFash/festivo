import { connection } from '@soirely/domain';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../session.ts';
import { cssRule, stylesheet } from '../../test-styles.ts';
import { tokens } from '../../tokens.ts';
import { routes } from '../index.tsx';

/** As CheckInSerialiser answers GET /api/events/{id}/check-in. */
function list(arrived = false): Record<string, unknown> {
  return {
    checkIn: { state: 'open', opensAt: '2030-11-14T18:00:00+00:00', timeZone: 'Europe/Lisbon' },
    count: { attended: arrived ? 1 : 0, expected: 2 },
    guests: [
      {
        id: 'g_amara',
        fullName: 'Amara Eze',
        reply: 'coming',
        arrival: arrived ? { at: '2030-11-14T19:05:00+00:00', by: 'Kemi Okafor' } : null,
        companions: [],
      },
      { id: 'g_bisi', fullName: 'Bísí Adé', reply: 'coming', arrival: null, companions: [] },
    ],
  };
}

const NIGHT = {
  pastAccess: false,
  clock: null,
  event: { id: 'ev_1', name: 'Joana & Rui’s wedding', timeZone: 'Europe/Lisbon' },
  endsAt: '2030-11-14T23:30:00+00:00',
  station: null,
  job: 'Door',
  shift: null,
  later: [],
  longEvent: false,
  organisation: 'Lumen Feiras',
  lead: null,
  timing: [],
  doorsAt: '2030-11-14T18:00:00+00:00',
  tables: null,
  checksIn: true,
  dishes: false,
  floor: false,
  whosHere: false,
  rules: null,
};

/** A door code's grant on the event, as /api/me's outsideEvents lists it. */
const HELD = {
  id: 'ev_1',
  name: 'Joana & Rui’s wedding',
  organisationName: 'Lumen Feiras',
  role: 'can_check_in',
  jobLabel: 'Bar and drinks',
  startsAt: '2030-11-14T15:00:00+00:00',
  endsAt: '2030-11-14T23:30:00+00:00',
  timeZone: 'Europe/Lisbon',
};

const REFUSED = (status: number) => ({
  type: 'https://soirely.com/errors/access_denied',
  title: 'No',
  status,
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function signedIn(outsideEvents: unknown[] = []): void {
  tokens.save({ accessToken: 'live', refreshExpiresAt: '', sessionId: 's' });
  __setSessionState({
    status: 'signedIn',
    session: {
      name: 'Kemi Okafor',
      email: 'kemi@example.com',
      verified: true,
      complete: true,
      awaiting: null,
      providers: [],
      userId: 'u_kemi',
      needsOrganisation: true,
      hasPassword: true,
      organisation: null,
      organisations: [],
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
      outsideEvents,
    },
  } as never);
}

let router: ReturnType<typeof createMemoryRouter>;

function at(path: string, answers: Record<string, () => Response>): string[] {
  const sent: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push(line);

    return answers[line]?.() ?? json({}, 404);
  });
  router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return sent;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('check-in in the browser (sc-28230)', () => {
  it('lists the guests, leads back to Your shift, and announces an arrival', async () => {
    signedIn();
    let arrived = false;
    const sent = at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(list(arrived)),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/events/ev_1/check-in/arrivals': () => {
        arrived = true;
        return json(list(true));
      },
    });

    expect(await screen.findByText('Amara Eze')).toBeTruthy();
    expect((await screen.findByRole('link', { name: /Your shift/ })).getAttribute('href')).toBe(
      '/night/ev_1',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Arrived: Amara Eze' }));

    await waitFor(() => expect(sent).toContain('POST /api/events/ev_1/check-in/arrivals'));
    expect(await screen.findByRole('button', { name: /Amara Eze/ })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Amara Eze');
  });

  it('gives an arrival its time alone once who recorded it was erased (sc-210692)', async () => {
    signedIn();
    const read = list(true);
    const [amara, ...others] = read.guests as Record<string, unknown>[];
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () =>
        json({
          ...read,
          guests: [{ ...amara, arrival: { at: '2030-11-14T19:05:00+00:00', by: null } }, ...others],
        }),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
    });

    expect((await screen.findByText(/^Arrived at/)).textContent).toMatch(/^Arrived at [\d:]+$/);
  });

  it('shows the erased as Erased guest with no arrival action, and still adds a walk-in (sc-212911)', async () => {
    signedIn();
    const gone = { fullName: 'Erased guest', erased: true, reply: 'coming' };
    const arrival = { at: '2030-11-14T19:05:00+00:00', by: null };
    const read = list();
    const erased = [
      {
        id: 'g_gone',
        ...gone,
        arrival,
        companions: [{ id: 'c_gone', ...gone, state: 'coming', arrival: null }],
      },
      { id: 'g_walked', ...gone, walkIn: true, arrival, companions: [] },
    ];
    const guests = [...(read.guests as unknown[]), ...erased];
    const zainab = {
      id: 'g_new',
      fullName: 'Zainab Bello',
      reply: 'noReply',
      walkIn: true,
      arrival: { at: '2030-11-14T19:10:00+00:00', by: 'Kemi Okafor' },
      companions: [],
    };
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json({ ...read, guests }),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/events/ev_1/check-in/walk-ins': () =>
        json({ ...read, guests: [...guests, zainab], walkIn: { id: 'g_new' } }, 201),
    });

    expect(await screen.findAllByText('Erased guest')).toHaveLength(3);
    expect(screen.getAllByText(/^Arrived at [\d:]+$/)).toHaveLength(2);
    expect(screen.getByText('Walk-in')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Erased guest/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Undo arrival/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Arrived: Amara Eze' })).toBeTruthy();

    const search = screen.getByLabelText('Search by name');
    fireEvent.change(search, { target: { value: 'erased' } });
    expect(screen.queryByText('Erased guest')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getAllByText('Erased guest')).toHaveLength(3);

    fireEvent.change(search, { target: { value: 'Zainab Bello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add walk-in' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add and mark arrived' }));
    expect(await screen.findByRole('button', { name: 'Undo arrival: Zainab Bello' })).toBeTruthy();
  });

  it('drops the retry message once the read after a refused arrival shows the guest erased (sc-212911)', async () => {
    signedIn();
    const read = list();
    const [amara, ...others] = read.guests as Record<string, unknown>[];
    const gone = { ...amara, fullName: 'Erased guest', erased: true };
    let erased = false;
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () =>
        json(erased ? { ...read, guests: [gone, ...others] } : read),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/events/ev_1/check-in/arrivals': () => json(REFUSED(409), 409),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Arrived: Amara Eze' }));
    expect(await screen.findAllByText('Not recorded. Try again.')).toHaveLength(2);
    expect(screen.getByRole('status').textContent).toBe('Not recorded. Try again.');

    erased = true;

    expect(await screen.findByText('Erased guest', {}, { timeout: 7_000 })).toBeTruthy();
    expect(screen.queryByText('Not recorded. Try again.')).toBeNull();
  }, 10_000);

  it('announces a refused arrival whose row a search has hidden (sc-212911)', async () => {
    signedIn();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(list()),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/events/ev_1/check-in/arrivals': () => json(REFUSED(409), 409),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Arrived: Amara Eze' }));
    fireEvent.change(screen.getByLabelText('Search by name'), { target: { value: 'bisi' } });

    expect(screen.queryByText('Amara Eze')).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('Not recorded. Try again.'),
    );
  });

  it('drops an arrival’s announcement once the guest is erased (sc-212911)', async () => {
    signedIn();
    const read = list(true);
    const [amara, ...others] = read.guests as Record<string, unknown>[];
    const gone = { ...amara, fullName: 'Erased guest', erased: true };
    let answer = list();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(answer),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/events/ev_1/check-in/arrivals': () => json((answer = read)),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Arrived: Amara Eze' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toMatch(/^Amara Eze arrived at/),
    );

    answer = { ...read, guests: [gone, ...others] };

    expect(await screen.findByText('Erased guest', {}, { timeout: 7_000 })).toBeTruthy();
    expect(document.body.textContent).not.toContain('Amara Eze');
  }, 10_000);

  it('drops a walk-in’s announcement once they are erased (sc-212911)', async () => {
    signedIn();
    const read = list();
    const zainab = {
      id: 'g_new',
      fullName: 'Zainab Bello',
      reply: 'noReply',
      walkIn: true,
      arrival: { at: '2030-11-14T19:10:00+00:00', by: 'Kemi Okafor' },
      companions: [],
    };
    const guests = read.guests as unknown[];
    const added = { ...read, guests: [...guests, zainab] };
    let answer = read;
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(answer),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/events/ev_1/check-in/walk-ins': () =>
        json({ ...(answer = added), walkIn: { id: 'g_new' } }, 201),
    });

    const search = await screen.findByLabelText('Search by name');
    fireEvent.change(search, { target: { value: 'Zainab Bello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add walk-in' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add and mark arrived' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Zainab Bello'));

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    answer = {
      ...read,
      guests: [...guests, { ...zainab, fullName: 'Erased guest', erased: true }],
    };

    expect(await screen.findByText('Erased guest', {}, { timeout: 7_000 })).toBeTruthy();
    expect(document.body.textContent).not.toContain('Zainab Bello');
  }, 10_000);

  it('finds a guest by a name typed without its accents', async () => {
    signedIn();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(list()),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
    });

    fireEvent.change(await screen.findByLabelText('Search by name'), { target: { value: 'bisi' } });

    expect(screen.getByText('Bísí Adé')).toBeTruthy();
    expect(screen.queryByText('Amara Eze')).toBeNull();
  });

  it('keeps no guest’s name in the browser after a search, an arrival and a walk-in', async () => {
    signedIn();
    const opened = { indexedDB: vi.fn(), caches: vi.fn() };
    vi.stubGlobal('indexedDB', { open: opened.indexedDB });
    vi.stubGlobal('caches', { open: opened.caches });
    let arrived = false;
    const walkIn = {
      id: 'g_ze',
      fullName: 'Zé Novo',
      reply: 'coming',
      arrival: { at: '2030-11-14T19:10:00+00:00', by: 'Kemi Okafor' },
      companions: [],
    };
    const sent = at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(list(arrived)),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/events/ev_1/check-in/arrivals': () => {
        arrived = true;
        return json(list(true));
      },
      'POST /api/events/ev_1/check-in/walk-ins': () => {
        const now = list(true);

        return json({
          ...now,
          guests: [...(now.guests as unknown[]), walkIn],
          walkIn: { id: 'g_ze' },
        });
      },
    });

    const search = await screen.findByLabelText('Search by name');
    fireEvent.change(search, { target: { value: 'amara' } });
    fireEvent.click(screen.getByRole('button', { name: 'Arrived: Amara Eze' }));
    await waitFor(() => expect(sent).toContain('POST /api/events/ev_1/check-in/arrivals'));

    fireEvent.change(search, { target: { value: 'Zé Novo' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Add walk-in' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add and mark arrived' }));
    await waitFor(() => expect(sent).toContain('POST /api/events/ev_1/check-in/walk-ins'));

    router.dispose();
    const kept = [localStorage, sessionStorage].flatMap((store) =>
      Object.keys(store).map((key) => `${key}=${store.getItem(key) ?? ''}`),
    );
    expect([...kept, document.cookie].join('\n')).not.toMatch(/Amara|Bísí|Zé|amara/);
    expect(opened.indexedDB).not.toHaveBeenCalled();
    expect(opened.caches).not.toHaveBeenCalled();
  });

  it('tells the offline band the time in the event’s zone, not the browser’s', async () => {
    vi.useFakeTimers({ now: new Date('2030-11-14T09:10:00Z'), toFake: ['Date'] });
    signedIn([{ ...HELD, timeZone: 'Asia/Tokyo' }]);
    const tokyo = list();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () =>
        json({ ...tokyo, checkIn: { ...(tokyo.checkIn as object), timeZone: 'Asia/Tokyo' } }),
      'GET /api/events/ev_1/my-night': () =>
        json({ ...NIGHT, event: { ...NIGHT.event, timeZone: 'Asia/Tokyo' } }),
    });
    await screen.findByText('Amara Eze');

    act(() => connection.deviceOffline());

    expect(
      await screen.findByText('Offline · as of 18:10', { selector: '.offline-band-words span' }),
    ).toBeTruthy();
  });

  it('keeps the list and its update time through a Try again still offline, and clears once the list loads (sc-222104)', async () => {
    vi.useFakeTimers({ now: new Date('2030-11-14T19:10:00Z'), toFake: ['Date'] });
    signedIn();
    let reaches = true;
    let arrived = false;
    const sent = at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => {
        if (!reaches) throw new TypeError('Failed to fetch');

        return json(list(arrived));
      },
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
    });
    await screen.findByText('Amara Eze');
    const words = { selector: '.offline-band-words span' };

    reaches = false;
    act(() => connection.deviceOffline());
    const said = await screen.findByText('Offline · as of 19:10', words);
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(said.compareDocumentPosition(retry)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    vi.setSystemTime(new Date('2030-11-14T19:25:00Z'));
    const before = sent.length;
    fireEvent.click(retry);
    await waitFor(() => expect(sent.length).toBeGreaterThan(before));
    await act(() => new Promise((settled) => setTimeout(settled, 20)));
    expect(screen.getByText('Offline · as of 19:10', words)).toBeTruthy();
    expect(screen.getByText('Amara Eze')).toBeTruthy();

    reaches = true;
    arrived = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(document.querySelector('.offline-band')).toBeNull());
    expect(await screen.findByRole('button', { name: 'Undo arrival: Amara Eze' })).toBeTruthy();
  });

  it('shows the link page in the list’s place once the grant has ended', async () => {
    signedIn();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(REFUSED(404), 404),
    });

    expect(await screen.findByText('This link does not work.')).toBeTruthy();
    expect(screen.queryByText('Amara Eze')).toBeNull();
  });

  it('shows a door code’s holder the not-signed-in page once the grant has ended, by any route', async () => {
    signedIn([HELD]);
    let ended = false;
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => (ended ? json(REFUSED(404), 404) : json(list())),
      'GET /api/events/ev_1/my-night': () => json(REFUSED(404), 404),
    });
    await screen.findByRole('link', { name: /Joana & Rui’s wedding/ });

    ended = true;
    expect(
      await screen.findByRole(
        'heading',
        { name: 'Sign in from your link or code' },
        { timeout: 7_000 },
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Amara Eze')).toBeNull();
    expect(screen.queryByText('This link does not work.')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  }, 10_000);

  it('keeps the link page for a staff link once the grant has ended', async () => {
    signedIn([HELD]);
    let ended = false;
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => (ended ? json(REFUSED(404), 404) : json(list())),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
    });
    await screen.findByRole('link', { name: /Your shift/ });

    ended = true;
    expect(
      await screen.findByText('This link does not work.', {}, { timeout: 7_000 }),
    ).toBeTruthy();
    expect(screen.queryByText('Amara Eze')).toBeNull();
  }, 10_000);

  it('goes back to the shift page once the job is moved to Can view', async () => {
    signedIn();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(REFUSED(403), 403),
      'GET /api/events/ev_1/my-night': () => json({ ...NIGHT, checksIn: false }),
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/night/ev_1'));
  });

  it('names nobody to a browser that is not signed in', async () => {
    tokens.clear();
    __setSessionState({ status: 'signedOut', ended: false });
    const sent = at('/door/ev_1', {});

    expect(await screen.findByRole('link', { name: /door code/i })).toBeTruthy();
    expect(sent.filter((line) => line.includes('check-in'))).toEqual([]);
  });

  it('leads a door code’s holder back to "You’re in for…" when they hold no shift here', async () => {
    signedIn([HELD]);
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(list()),
      'GET /api/events/ev_1/my-night': () => json(REFUSED(404), 404),
    });

    const back = await screen.findByRole('link', { name: /Joana & Rui’s wedding/ });
    expect(back.getAttribute('href')).toBe('/d/in/ev_1');
    expect(screen.queryByRole('link', { name: /Your shift/ })).toBeNull();
  });

  it('asks the shift page again when it did not answer, rather than taking the door code’s way', async () => {
    signedIn([HELD]);
    let fails = true;
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(list()),
      'GET /api/events/ev_1/my-night': () => (fails ? json(REFUSED(500), 500) : json(NIGHT)),
    });
    await screen.findByText('Amara Eze');
    expect(screen.queryByRole('link', { name: /Joana & Rui’s wedding/ })).toBeNull();

    fails = false;
    expect(
      (await screen.findByRole('link', { name: /Your shift/ }, { timeout: 7_000 })).getAttribute(
        'href',
      ),
    ).toBe('/night/ev_1');
  }, 10_000);
});

describe('Sign out on the shift page check-in leads back to (sc-28230)', () => {
  it('stays at its address and shows the not-signed-in page with Signed out. as a status', async () => {
    signedIn();
    at('/night/ev_1', {
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/auth/logout': () => json({}),
    });

    const [signOut] = await screen.findAllByRole('button', { name: 'Sign out' });
    fireEvent.click(signOut ?? document.body);

    const heading = await screen.findByRole('heading', { name: 'Sign in from your link or code' });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole('status').textContent).toBe('Signed out.');
    expect(screen.getByRole('link', { name: 'Enter a door code' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/night/ev_1');
  });

  it('reads no Signed out. when opened signed out', async () => {
    tokens.clear();
    __setSessionState({ status: 'signedOut', ended: false });
    at('/night/ev_1', {});

    const heading = await screen.findByRole('heading', { name: 'Sign in from your link or code' });
    expect(document.activeElement).not.toBe(heading);
    expect(screen.queryByText('Signed out.')).toBeNull();
  });

  it('stays signed in and says so when the sign-out does not reach Soirely', async () => {
    signedIn();
    at('/night/ev_1', {
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/auth/logout': () => {
        throw new TypeError('Failed to fetch');
      },
    });

    const [signOut] = await screen.findAllByRole('button', { name: 'Sign out' });
    fireEvent.click(signOut ?? document.body);

    const [alert] = await screen.findAllByRole('alert');
    expect(alert?.textContent).toMatch(/You are still signed in/);
    expect(screen.getAllByText('Signed in as Kemi Okafor')).not.toHaveLength(0);
    expect(screen.queryByText('Signed out.')).toBeNull();
  });
});

describe('the web shift page leads to check-in (sc-28230)', () => {
  it('shows Check-in to a job that checks guests in', async () => {
    signedIn();
    at('/night/ev_1', { 'GET /api/events/ev_1/my-night': () => json(NIGHT) });

    expect((await screen.findByRole('link', { name: 'Check-in' })).getAttribute('href')).toBe(
      '/door/ev_1',
    );
  });

  it('shows no Check-in to a job that cannot', async () => {
    signedIn();
    at('/night/ev_1', {
      'GET /api/events/ev_1/my-night': () => json({ ...NIGHT, checksIn: false }),
    });

    expect(await screen.findByText(/Joana & Rui’s wedding/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Check-in' })).toBeNull();
  });
});

describe('the web shift page leads to Floor (sc-98893)', () => {
  it('shows Open Floor, primary, to a section station whose access opens the floor, before doors too', async () => {
    signedIn();
    at('/night/ev_1', {
      'GET /api/events/ev_1/my-night': () =>
        json({ ...NIGHT, checksIn: false, floor: true, doorsAt: '2099-03-06T19:00:00+00:00' }),
    });

    const open = await screen.findByRole('link', { name: 'Open Floor' });
    expect(open.getAttribute('href')).toBe('/floor/ev_1?from=night');
    expect(open.className).toContain('button-primary');
    expect(screen.queryByRole('link', { name: 'Check-in' })).toBeNull();
  });

  it('keeps Check-in first and makes Open Floor the secondary under it when the job checks in too', async () => {
    signedIn();
    at('/night/ev_1', { 'GET /api/events/ev_1/my-night': () => json({ ...NIGHT, floor: true }) });

    const checkIn = await screen.findByRole('link', { name: 'Check-in' });
    const open = screen.getByRole('link', { name: 'Open Floor' });
    expect(checkIn.className).toContain('button-primary');
    expect(open.className).toContain('myn-secondary');
    expect(open.className).not.toContain('button-primary');
    expect(checkIn.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows no Open Floor when the night says the floor is not theirs: a kitchen station, no station, or a level that does not open it', async () => {
    signedIn();
    at('/night/ev_1', {
      'GET /api/events/ev_1/my-night': () => json({ ...NIGHT, floor: false }),
    });

    expect(await screen.findByRole('link', { name: 'Check-in' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open Floor' })).toBeNull();
  });
});

describe('the seat under each name in the browser (sc-60684)', () => {
  const seated = (section: string | null, chair?: number): Record<string, unknown> => {
    const read = list();
    const [amara, bisi] = read.guests as Record<string, unknown>[];

    return {
      ...read,
      seated: true,
      guests: [
        { ...amara, seat: { kind: 'table', name: 'Table 4', seat: chair, section } },
        { ...bisi, seat: null },
      ],
    };
  };

  it.each([
    ['Main hall', 'Table 4 · Main hall'],
    [null, 'Table 4'],
  ])('shows the table with section %s when the chair is missing', async (section, expected) => {
    signedIn();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(seated(section)),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
    });

    const seat = await screen.findByText(expected);
    expect(seat.previousElementSibling?.textContent).toBe('Amara Eze');
    expect(screen.getByText('No seat yet').previousElementSibling?.textContent).toBe('Bísí Adé');
  });

  it('updates the chair under a searched name without clearing the search', async () => {
    signedIn();
    let chair = 7;
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(seated('Main hall', chair)),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
    });
    const search = await screen.findByLabelText('Search by name');
    fireEvent.change(search, { target: { value: 'amara' } });
    expect(await screen.findByText('Table 4, seat 7 · Main hall')).toBeTruthy();

    chair = 8;

    expect(
      await screen.findByText('Table 4, seat 8 · Main hall', {}, { timeout: 7_000 }),
    ).toBeTruthy();
    expect(screen.queryByText('Table 4, seat 7 · Main hall')).toBeNull();
    expect(search).toHaveProperty('value', 'amara');
  }, 10_000);

  it('shows no seat line on an event nobody is seated on', async () => {
    signedIn();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(list()),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
    });

    expect(await screen.findByText('Amara Eze')).toBeTruthy();
    expect(screen.queryByText('No seat yet')).toBeNull();
    expect(document.querySelector('.ci-seat')).toBeNull();
  });
});

describe('a check-in row too narrow for its words and its button (sc-216306)', () => {
  it('moves the button under the words, and splits no word that fits the row', () => {
    const sheet = stylesheet(import.meta.dirname, 'doorCheckIn.css');
    const words = cssRule('.ci-who', sheet);

    expect(cssRule('.ci-row', sheet)).toContain('flex-wrap: wrap;');
    expect(words).toContain('flex: 9999 1 auto;');
    expect(words).toContain('width: min-content;');
    expect(words).toContain('min-width: min(120px, 100%);');
    expect(sheet).toMatch(
      /\.ci-row > \.ci-primary,\n\.ci-row > \.ci-secondary \{\n {2}flex: 1 1 auto;/u,
    );
    expect(cssRule('.ci-name', sheet)).toContain('overflow-wrap: break-word;');
    expect(cssRule('.ci-line', sheet)).toContain('min-width: 0;');
    expect(cssRule('.ci-line', sheet)).toContain('overflow-wrap: break-word;');
  });

  it('moves Try again under the offline words before a word or the time splits (sc-222104)', () => {
    const sheet = stylesheet(import.meta.dirname, 'doorCheckIn.css');
    const words = cssRule('.ci-band .offline-band-words', sheet);

    expect(cssRule('.ci-band.offline-band', sheet)).toContain('flex-wrap: wrap;');
    expect(words).toContain('flex: 9999 1 auto;');
    expect(words).toContain('width: min-content;');
    expect(cssRule('.ci-band .offline-band-words span', sheet)).toContain(
      'overflow-wrap: break-word;',
    );
  });

  it('keeps each name before its button, and lets the words beside an icon wrap', async () => {
    signedIn();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json(list(true)),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
      'POST /api/events/ev_1/check-in/arrivals': () => json(REFUSED(409), 409),
    });

    const undo = await screen.findByRole('button', { name: 'Undo arrival: Amara Eze' });
    const arrive = screen.getByRole('button', { name: 'Arrived: Bísí Adé' });
    for (const [name, button] of [
      ['Amara Eze', undo],
      ['Bísí Adé', arrive],
    ] as const) {
      expect(screen.getByText(name).compareDocumentPosition(button)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    }

    fireEvent.click(arrive);
    await waitFor(() =>
      expect(document.querySelector('.ci-failed .ci-line')?.textContent).toBe(
        'Not recorded. Try again.',
      ),
    );
    expect(document.querySelector('.ci-here .ci-line')?.textContent).toContain('Kemi Okafor');
    expect(document.querySelectorAll('.ci-reply .ci-line')).toHaveLength(2);
  });
});

describe('the one Clear search control (sc-222106)', () => {
  it('shows from the first character, and clearing restores the list and returns focus to the field', async () => {
    const read = list(true);
    const tobi = {
      id: 'g_tobi',
      fullName: 'Tobi Ojo',
      reply: 'coming',
      arrival: null,
      companions: [{ id: 'c_femi', fullName: 'Femi Ojo', state: 'coming', arrival: null }],
    };
    const guests = [...(read.guests as unknown[]), tobi];
    signedIn();
    at('/door/ev_1', {
      'GET /api/events/ev_1/check-in': () => json({ ...read, guests }),
      'GET /api/events/ev_1/my-night': () => json(NIGHT),
    });

    const search = await screen.findByLabelText('Search by name');
    const rows = () => [...document.querySelectorAll('.ci-row')].map((row) => row.textContent);
    const before = rows();
    expect(before).toHaveLength(4);
    search.focus();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();

    fireEvent.change(search, { target: { value: 'a' } });
    expect(screen.getAllByRole('button', { name: 'Clear search' })).toHaveLength(1);

    fireEvent.change(search, { target: { value: 'Nobody here' } });
    expect(rows()).toHaveLength(0);
    const clear = screen.getByRole('button', { name: 'Clear search' });
    clear.focus();
    fireEvent.click(clear);

    expect(search).toHaveProperty('value', '');
    expect(document.activeElement).toBe(search);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    expect(rows()).toEqual(before);
  });

  it('hides the browser’s own cross in the search field', () => {
    const sheet = stylesheet(import.meta.dirname, 'doorCheckIn.css');

    expect(cssRule('.ci-field input::-webkit-search-cancel-button', sheet)).toContain(
      'display: none;',
    );
  });
});
