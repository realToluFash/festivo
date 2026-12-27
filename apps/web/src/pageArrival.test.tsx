import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { useEffect, useState } from 'react';
import { Link, RouterProvider, createMemoryRouter, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setLanguage } from './i18n/index.ts';
import { ArrivalNotice, PageArrival } from './components/PageArrival.tsx';
import { UNASKED } from './pageArrival.ts';
import { __setSessionState, forgetSession, type Session } from './session.ts';
import { OWNER_PERMISSIONS, membership } from './test-memberships.ts';
import { pageTitle, usePageTitle } from './pageTitle.ts';
import { routes } from './routes/index.tsx';
import { cssRule } from './test-styles.ts';

function Page({ heading, to }: { heading: string; to?: string }) {
  return (
    <main>
      <h1>{heading}</h1>
      {to != null && <Link to={to}>Onwards</Link>}
    </main>
  );
}

function Later() {
  const [shown, setShown] = useState(false);

  return shown ? (
    <h1>Arrived</h1>
  ) : (
    <button type="button" onClick={() => setShown(true)}>
      Show it
    </button>
  );
}

function SentOn() {
  const navigate = useNavigate();

  useEffect(() => {
    void navigate('/two', { replace: true, state: UNASKED });
  }, [navigate]);

  return null;
}

function Named() {
  usePageTitle(pageTitle(i18next.t, ['Members', 'Settings']));

  return <h1>Ada Okonkwo</h1>;
}

function Failed() {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void Promise.resolve().then(() => setFailed(true));
  }, []);

  return failed ? (
    <ArrivalNotice
      role="alert"
      line="The event did not load."
      lineRef={null}
      focusable
      retry="Try again"
      onRetry={() => {}}
    />
  ) : (
    <p>Loading the event…</p>
  );
}

function Loading() {
  const [rows, setRows] = useState(0);
  const [loaded, setLoaded] = useState(false);

  return (
    <main>
      <h1>Security</h1>
      {Array.from({ length: rows }, (_, row) => (
        <p key={row}>Row {row}</p>
      ))}
      {!loaded && <div className="desk-loading" role="status" aria-label="Loading" />}
      <button type="button" onClick={() => setRows((count) => count + 1)}>
        Grow
      </button>
      <button type="button" onClick={() => setLoaded(true)}>
        Load
      </button>
    </main>
  );
}

function site(initial = '/one') {
  const router = createMemoryRouter(
    [
      {
        element: <PageArrival />,
        children: [
          { path: '/one', element: <Page heading="One" to="/two" /> },
          { path: '/two', element: <Page heading="Two" to="/one" /> },
          { path: '/later', element: <Later /> },
          { path: '/sent-on', element: <SentOn /> },
          { path: '/named', element: <Named /> },
          { path: '/failed', element: <Failed /> },
          { path: '/plain', element: <p>Nothing to name it</p> },
          { path: '/loading', element: <Loading /> },
        ],
      },
    ],
    { initialEntries: [initial] },
  );

  render(<RouterProvider router={router} />);

  return router;
}

/** A click that sends the person on once its answer comes, as Sign in does. */
async function clickThen(router: ReturnType<typeof site>, path: string): Promise<void> {
  fireEvent.click(document.body);
  await act(() => router.navigate(path));
}

afterEach(async () => {
  await setLanguage('en');
});

describe('opening another page (sc-11370)', () => {
  it('leaves focus alone on the page a tab opens on, and titles it with its heading', () => {
    site();

    expect(document.activeElement).toBe(document.body);
    expect(document.title).toBe('One – Soirely');
  });

  it('takes focus to the new heading after a click, and titles the tab with it', async () => {
    site();

    fireEvent.click(screen.getByRole('link', { name: 'Onwards' }));

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading')));
    expect(screen.getByRole('heading').textContent).toBe('Two');
    expect(document.title).toBe('Two – Soirely');
  });

  it('takes focus to the heading of the page Back shows', async () => {
    const router = site();

    fireEvent.click(screen.getByRole('link', { name: 'Onwards' }));
    await screen.findByRole('heading', { name: 'Two' });
    act(() => screen.getByRole('link', { name: 'Onwards' }).focus());

    await act(() => router.navigate(-1));

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'One' }));
  });

  it('waits for a heading that shows later', async () => {
    const router = site();

    await clickThen(router, '/later');
    fireEvent.click(screen.getByRole('button', { name: 'Show it' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Arrived' })),
    );
  });

  it('leaves focus where the person put it while the page was loading', async () => {
    const router = site();

    await clickThen(router, '/later');
    const button = screen.getByRole('button', { name: 'Show it' });
    fireEvent.pointerDown(button);
    act(() => button.focus());
    fireEvent.click(button);

    await screen.findByRole('heading', { name: 'Arrived' });
    expect(document.activeElement).not.toBe(screen.getByRole('heading', { name: 'Arrived' }));
  });

  it('leaves focus alone on a page change nobody asked for', async () => {
    const router = site();

    await act(() => router.navigate('/sent-on'));

    expect(await screen.findByRole('heading', { name: 'Two' })).toBeDefined();
    expect(document.activeElement).toBe(document.body);
  });

  it('takes focus to the line that says the page did not load, which is then not also an alert', async () => {
    const router = site();

    await clickThen(router, '/failed');

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByText('The event did not load.')),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the alert of a notice on the page a tab opens on', async () => {
    site('/failed');

    expect((await screen.findByRole('alert')).textContent).toContain('The event did not load.');
  });

  it('titles the tab with what the page names, over its heading', () => {
    site('/named');

    expect(document.title).toBe('Members – Settings – Soirely');
  });

  it('titles a page with no heading Soirely', () => {
    site('/plain');

    expect(document.title).toBe('Soirely');
  });

  it('titles the tab in the language the page is shown in', async () => {
    await setLanguage('fr');

    expect(
      pageTitle(i18next.t, [i18next.t('settings.sectionMembers'), i18next.t('nav.settings')]),
    ).toBe('Membres – Paramètres – Soirely');
  });
});

describe('a heading opening a page scrolls to (sc-126196)', () => {
  let scrolled: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'getAnimations');
  });

  function headingBelowTheWindow(): void {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const top = this.tagName === 'H1' ? window.innerHeight + 100 : 0;

      return DOMRect.fromRect({ x: 0, y: top, width: 300, height: 40 });
    });
  }

  async function openLoading(): Promise<HTMLElement> {
    const router = site();

    await clickThen(router, '/loading');
    const heading = screen.getByRole('heading', { name: 'Security' });
    await waitFor(() => expect(document.activeElement).toBe(heading));

    return heading;
  }

  it("rests 12px below the window's top, as a notice focus lands on does", async () => {
    headingBelowTheWindow();
    const heading = await openLoading();

    expect(scrolled).toHaveBeenCalledWith({ block: 'start' });
    expect(heading.hasAttribute('data-arrival-landing')).toBe(true);
    expect(cssRule('[data-arrival-landing]')).toContain('scroll-margin-block: var(--spaceLg);');
  });

  it('does not scroll to a heading already in view', async () => {
    const heading = await openLoading();

    expect(scrolled).not.toHaveBeenCalled();
    expect(heading.hasAttribute('data-arrival-landing')).toBe(false);
  });

  it('scrolls back to it as the page grows while it loads, and stops once it has loaded', async () => {
    headingBelowTheWindow();
    await openLoading();
    scrolled.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Grow' }));
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    scrolled.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Grow' }));
    await screen.findByText('Row 1');
    expect(scrolled).not.toHaveBeenCalled();
  });

  it.each([
    ['a scroll of the wheel', (): void => void fireEvent.wheel(document.body)],
    ['a touch', (): void => void fireEvent.touchStart(document.body)],
    ['a press of a key', (): void => void fireEvent.keyDown(document.body, { key: 'ArrowDown' })],
    ['a click', (): void => void fireEvent.pointerDown(document.body)],
  ])(
    'leaves the window where the person put it after %s before the page loads',
    async (_, move) => {
      headingBelowTheWindow();
      await openLoading();
      move();
      scrolled.mockClear();

      fireEvent.click(screen.getByRole('button', { name: 'Grow' }));
      await screen.findByText('Row 0');
      expect(scrolled).not.toHaveBeenCalled();
    },
  );

  it('leaves the window where the person put it once they move focus on the page', async () => {
    headingBelowTheWindow();
    const heading = await openLoading();
    screen.getByRole('button', { name: 'Load' }).focus();
    scrolled.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Grow' }));
    await screen.findByText('Row 0');
    expect(scrolled).not.toHaveBeenCalled();
    expect(heading.hasAttribute('data-arrival-landing')).toBe(false);
  });

  it('settles the heading again once the page has risen in, after it has loaded', async () => {
    let risen = (): void => undefined;
    const rise = {
      effect: { target: document.body },
      finished: new Promise<void>((done) => (risen = done)),
    };
    Object.defineProperty(document, 'getAnimations', { configurable: true, value: () => [rise] });
    headingBelowTheWindow();
    await openLoading();

    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    scrolled.mockClear();
    risen();
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));

    scrolled.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Grow' }));
    await screen.findByText('Row 0');
    expect(scrolled).not.toHaveBeenCalled();
  });

  it('keeps holding the heading while the window itself is away, as in the developer tools', async () => {
    headingBelowTheWindow();
    const heading = await openLoading();
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    heading.dispatchEvent(new FocusEvent('blur'));
    scrolled.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Grow' }));
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
    expect(heading.hasAttribute('data-arrival-landing')).toBe(true);
  });
});

describe('the pages Soirely has', () => {
  function at(path: string) {
    const router = createMemoryRouter(routes, { initialEntries: [path] });

    render(<RouterProvider router={router} />);

    return router;
  }

  it('takes focus from Sign in to Reset your password, and titles both', async () => {
    at('/sign-in');

    expect(document.title).toBe('Sign in – Soirely');
    fireEvent.click(screen.getByRole('link', { name: 'Forgot your password?' }));

    const heading = await screen.findByRole('heading', { level: 1, name: 'Reset your password' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(document.title).toBe('Reset your password – Soirely');
  });

  it('titles the home page Soirely, though its heading is the tagline', () => {
    at('/');

    expect(document.title).toBe('Soirely');
  });
});

describe('the pages Soirely has, signed in', () => {
  const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });
  const FOLAKE: Session = {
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
  };
  const EVENT = {
    id: 'ev_1',
    organisationId: 'org_1',
    name: 'Adaeze and Tunde',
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
    hosts: ['Funmi Adeyemi'],
    madeLiveAt: null,
    pausedAt: null,
    phase: 'draft',
    concludedAt: null,
    createdAt: '2026-10-21T09:00:00+00:00',
    permissions: OWNER_PERMISSIONS,
  };

  function at(path: string) {
    const router = createMemoryRouter(routes, { initialEntries: [path] });

    render(<RouterProvider router={router} />);

    return router;
  }

  beforeEach(() => {
    __setSessionState({ status: 'signedIn', session: FOLAKE });
    // The event answers; every other request stays in flight, so each page shows as it loads.
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) =>
      new URL(String(input)).pathname === '/api/events/ev_1'
        ? Promise.resolve(
            new Response(JSON.stringify({ event: EVENT }), { headers: { ETag: '"1"' } }),
          )
        : new Promise<Response>(() => {}),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['/app/settings', 'General – Settings – Soirely'],
    ['/app/settings/members', 'Members – Settings – Soirely'],
    ['/app/settings/sign-in-rules', 'Sign-in rules – Settings – Soirely'],
    ['/app/account', 'Account – Your account – Soirely'],
    ['/app/account/security', 'Security – Your account – Soirely'],
  ])('titles %s "%s"', async (path, title) => {
    at(path);

    await waitFor(() => expect(document.title).toBe(title));
  });

  it.each([['/app/events/ev_1/guests', 'Guests – Adaeze and Tunde – Soirely']])(
    'titles %s "%s" once the event loads',
    async (path, title) => {
      at(path);

      await waitFor(() => expect(document.title).toBe(title));
    },
  );

  it("titles a paused organisation's page with Paused and its name", async () => {
    const {
      id,
      name,
      countryCode,
      currency,
      timezone,
      contactAddress,
      locale,
      plan,
      subscription,
    } = membership({
      id: 'org_3',
      name: 'Lagos Weddings',
    });
    __setSessionState({
      status: 'signedIn',
      session: {
        ...FOLAKE,
        pausedIn: {
          id,
          name,
          countryCode,
          currency,
          timezone,
          contactAddress,
          plan,
          subscription,
          features: [],
          locale,
          suspension: {
            reason: 'address_gone',
            domain: 'lagosweddings.ng',
            since: { at: '2026-10-16T08:40:00+00:00', written: 'Friday, Oct 16 at 09:40 WAT' },
            removesAt: null,
            onlyOwner: false,
          },
          ownerClaim: null,
        },
      },
    });

    at('/app/events');

    await waitFor(() => expect(document.title).toBe('Paused – Lagos Weddings – Soirely'));
  });

  it('titles the page Cannot reach Soirely when the API does not answer', async () => {
    __setSessionState({ status: 'unreachable', retrying: false });

    at('/app');

    await waitFor(() => expect(document.title).toBe('Cannot reach Soirely'));
  });

  it("takes focus to the heading of each of Your account's sections opened from another, and on Back and Forward", async () => {
    const router = at('/app');

    fireEvent.click(screen.getByRole('link', { name: /^Folake Adeyemi/ }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Your account' }),
      ),
    );

    for (const [link, heading] of [
      ['Security', 'Security'],
      ['Notifications', 'Notification settings'],
      ['Personalisation', 'Personalisation'],
      ['Account', 'Your account'],
    ] as const) {
      fireEvent.click(screen.getByRole('link', { name: link }));
      await waitFor(() =>
        expect(document.activeElement).toBe(
          screen.getByRole('heading', { level: 1, name: heading }),
        ),
      );
    }

    fireEvent.click(screen.getByRole('link', { name: 'Security' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Security' }),
      ),
    );

    await act(() => router.navigate(-1));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Your account' }),
      ),
    );

    await act(() => router.navigate(1));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Security' }),
      ),
    );
  });

  it('takes focus to the line, not its Try again, when an event opened after a click does not load', async () => {
    vi.mocked(fetch).mockImplementation((input) =>
      new URL(String(input)).pathname === '/api/events/ev_1'
        ? Promise.reject(new TypeError('Failed to fetch'))
        : new Promise<Response>(() => {}),
    );
    const router = at('/app');

    fireEvent.click(document.body);
    await act(() => router.navigate('/app/events/ev_1'));

    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByText('The event did not load. Try again in a moment.'),
      ),
    );
  });

  it('leaves focus alone on Sign in when the session ends after a click', async () => {
    at('/app/events');

    fireEvent.click(document.body);
    act(() => forgetSession(true));

    expect(await screen.findByText('You were signed out')).toBeDefined();
    expect(document.activeElement).toBe(document.body);
  });
});
