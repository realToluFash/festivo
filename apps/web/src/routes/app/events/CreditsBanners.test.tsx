import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { realtimeTopic } from '@soirely/api-client';

import { __setConfig, config } from '../../../config.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { cssRule, stylesheet } from '../../../test-styles.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });
const ADMIN = membership({
  id: 'org_1',
  name: 'Ìrè Events',
  role: { id: 'role_2', seededAs: 'administrator', name: null },
  permissions: OWNER_PERMISSIONS.filter((one) => one !== 'billing.manage'),
});

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-15T18:00:00+01:00',
  endsAt: '2030-11-16T02:00:00+01:00',
  timeZone: 'Africa/Lagos',
  dayCount: 1,
  currency: 'NGN',
  cover: null,
  venue: null,
  arrivalNote: null,
  hosts: [],
  madeLiveAt: '2026-10-26T15:00:00+00:00',
  pausedAt: null,
  phase: 'live',
  concludedAt: null,
  createdAt: '2026-10-21T09:00:00+00:00',
  permissions: OWNER_PERMISSIONS,
};

const MESSAGES = '/app/events/ev_1/messages';
/** MessagesArea reads the hub's news at most every two seconds. */
const HUB_READS_APART = 3_000;
const CARD_PATH = 'GET /api/events/ev_1/automatic-messages';
const ASK_PATH = 'POST /api/orgs/org_1/credit-asks';

type Row = {
  key: 'reminders';
  on: boolean;
  available: boolean;
  unavailable: boolean;
  noReplyBy: boolean;
  time: string;
  next: { date: string; count: number } | null;
  waiting: number;
  texts: boolean;
  textsCredits?: number | null;
};

const ON: Row = {
  key: 'reminders',
  on: true,
  available: true,
  unavailable: false,
  noReplyBy: false,
  time: '10:00',
  next: { date: '2030-12-05', count: 3 },
  waiting: 129,
  texts: true,
};

const BEFORE = {
  key: 'beforeYouCome',
  on: true,
  available: true,
  texts: true,
  time: '10:00',
  next: { date: '2030-11-14', count: 3 },
  sent: null,
  waiting: 3,
  textsCredits: 133,
};

const REMINDERS = {
  id: 'w_1',
  message: 'reminders',
  sendsAt: '2030-11-10T09:00:00+00:00',
  timeZone: 'Africa/Lagos',
  credits: 133,
};

const BEFORE_WARNING = {
  id: 'w_2',
  message: 'beforeYouCome',
  sendsAt: '2030-11-14T09:00:00+00:00',
  timeZone: 'Africa/Lagos',
  credits: 1,
};

function card(creditsWarnings: unknown[]) {
  return { published: true, rows: [{ ...ON, textsCredits: 268 }, BEFORE], creditsWarnings };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function signedIn(organisation = IRE): void {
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
    organisation,
    organisations: [organisation],
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

type Answer = (body: unknown) => Response | Promise<Response>;

function at(
  path: string,
  answers: Record<string, Answer> = {},
  organisation = IRE,
): { sent: { line: string; body: unknown }[]; router: ReturnType<typeof createMemoryRouter> } {
  const sent: { line: string; body: unknown }[] = [];
  signedIn(organisation);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    sent.push({ line, body });
    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
    if (line === 'GET /api/events/ev_1/notices') return json({ items: [], guests: 0, name: null });
    if (line === 'GET /api/events/ev_1/messages') return json({ messages: [] });
    if (line === 'GET /api/events/ev_1/messages/guests') return json({ guests: [] });
    if (line === CARD_PATH) return json(card([REMINDERS]));

    return json({});
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return { sent, router };
}

const banners = () => screen.getAllByRole('region', { name: /^Not enough credits for / });
const TEXT =
  'It sends on Sunday, Nov 10 at 10:00. This send needs about 133 credits. Email goes either way.';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('The credits warning on Messages (sc-163882)', () => {
  it('shows the banner above both panes with Add credits for whoever manages billing', async () => {
    at(MESSAGES);

    const banner = await screen.findByRole('region', {
      name: 'Not enough credits for Reminders to answer',
    });
    expect(banner.textContent).toContain(TEXT);
    expect(within(banner).getByRole('link', { name: 'Add credits' }).getAttribute('href')).toBe(
      '/app/settings/plan-and-billing',
    );
    expect(within(banner).queryByRole('button')).toBeNull();
    const stack = banner.closest('.messages-credits-banners');
    expect(stack?.matches('.ev-msgs > .messages-credits-banners')).toBe(true);
    expect(stack?.matches('.cw-top')).toBe(false);
    expect(stack?.nextElementSibling?.matches('.mg')).toBe(true);
    expect(
      cssRule(
        '.ev-msgs:has(> :is(.mg-moved, .messages-credits-banners))',
        stylesheet(import.meta.dirname, 'messages.css'),
      ),
    ).toContain('flex-direction: column;');
  });

  it('stacks two banners in send order, one credit read as one', async () => {
    at(MESSAGES, { [CARD_PATH]: () => json(card([REMINDERS, BEFORE_WARNING])) });

    await waitFor(() => expect(banners()).toHaveLength(2));
    expect(banners().map((one) => one.getAttribute('aria-labelledby') != null)).toEqual([
      true,
      true,
    ]);
    expect(banners()[1]?.textContent).toContain('This send needs about 1 credit.');
  });

  it.each([
    {
      sendsAt: '2030-11-10T10:00:00+01:00',
      order: ['reminders', 'beforeYouCome'],
    },
    {
      sendsAt: '2030-11-10T08:59:00+00:00',
      order: ['beforeYouCome', 'reminders'],
    },
  ])(
    'orders warnings by send time then Automatic messages row order ($sendsAt)',
    async ({ sendsAt, order }) => {
      at(MESSAGES, {
        [CARD_PATH]: () => json(card([{ ...BEFORE_WARNING, sendsAt }, REMINDERS])),
      });

      await waitFor(() => expect(banners()).toHaveLength(2));
      expect(banners().map((banner) => banner.getAttribute('data-cw'))).toEqual(order);
    },
  );

  it('sends one ask from the second banner for both, confirming on each and focusing the pressed', async () => {
    const { sent } = at(
      MESSAGES,
      {
        [CARD_PATH]: () => json(card([REMINDERS, BEFORE_WARNING])),
        [ASK_PATH]: () => json({ owners: 2 }),
      },
      ADMIN,
    );

    await waitFor(() => expect(banners()).toHaveLength(2));
    expect(screen.queryByRole('link', { name: 'Add credits' })).toBeNull();
    const second = banners()[1] ?? expect.fail('no second banner');
    const ask = within(second).getByRole('button', { name: 'Ask an owner' });
    fireEvent.click(ask);

    expect(ask.getAttribute('aria-busy')).toBe('true');
    const ring = ask.nextElementSibling;
    expect(ring?.matches('.credits-warning-ring[aria-hidden="true"]')).toBe(true);
    expect(ring?.matches('.cw-ring')).toBe(false);
    expect(
      cssRule('.credits-warning-ring', stylesheet(import.meta.dirname, 'creditsBanners.css')),
    ).toContain('width: 16px;');

    fireEvent.click(within(banners()[0] ?? second).getByRole('button', { name: 'Ask an owner' }));

    await waitFor(() =>
      expect(screen.queryAllByRole('button', { name: 'Ask an owner' })).toHaveLength(0),
    );
    const said = 'The owners have been sent the link to Plan and billing.';
    expect(banners().map((one) => one.textContent?.includes(said))).toEqual([true, true]);
    expect(screen.getAllByRole('status').filter((one) => one.textContent === said)).toHaveLength(1);
    await waitFor(() => expect(document.activeElement?.closest('section')).toBe(banners()[1]));
    expect(sent.filter((one) => one.line === ASK_PATH)).toEqual([
      { line: ASK_PATH, body: { eventId: 'ev_1' } },
    ]);
  });

  it.each([
    { answer: () => json({ owners: 0 }), line: 'Not sent. Try again in a moment.' },
    {
      answer: () => {
        const response = json({ type: 'about:blank', title: 'Too many', status: 429 }, 429);
        response.headers.set('Retry-After', '1140');
        return response;
      },
      line: 'Not sent. Try again at 10:27.',
    },
  ])(
    'shows "$line" under the pressed banner alone, keeping every button',
    async ({ answer, line }) => {
      vi.setSystemTime(new Date(2026, 11, 14, 10, 7, 42));
      at(
        MESSAGES,
        {
          [CARD_PATH]: () => json(card([REMINDERS, BEFORE_WARNING])),
          [ASK_PATH]: answer,
        },
        ADMIN,
      );

      await waitFor(() => expect(banners()).toHaveLength(2));
      fireEvent.click(
        within(banners()[1] ?? expect.fail('no banner')).getByRole('button', {
          name: 'Ask an owner',
        }),
      );

      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe(line);
      expect(alert.closest('section')).toBe(banners()[1]);
      expect(screen.getAllByRole('button', { name: 'Ask an owner' })).toHaveLength(2);
    },
  );

  it('marks the warned row in Automatic messages with no link, read with its SMS switch', async () => {
    at(`${MESSAGES}/automatic`);

    const mark = await screen.findByText('Not enough credits to send on Sunday, Nov 10 at 10:00');
    expect(mark.closest('a, button')).toBeNull();
    const texts = screen.getByRole('switch', { name: 'Also by SMS' });
    const insets = mark.closest('.am-row')?.querySelectorAll('.am-paid') ?? [];
    expect(insets[0]).toBe(texts.closest('.am-paid'));
    expect(insets[insets.length - 1]?.nextElementSibling).toBe(mark);
    expect(texts.getAttribute('aria-describedby')?.split(' ')).toContain(mark.id);
  });

  it('marks Before you come below the paid-channel inset and describes its switch', async () => {
    at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card([BEFORE_WARNING])),
    });

    const mark = await screen.findByText('Not enough credits to send on Thursday, Nov 14 at 10:00');
    const texts = screen.getByRole('switch', { name: 'Also by SMS and WhatsApp' });
    const inset = texts.closest('.am-paid');

    expect(inset?.nextElementSibling).toBe(mark);
    expect(texts.getAttribute('aria-describedby')?.split(' ')).toContain(mark.id);
    expect(mark.closest('a, button')).toBeNull();
  });

  it(
    'raises and clears the banner and the row mark on an open page without a reload',
    { timeout: 15_000 },
    async () => {
      const before = config();
      __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
      StubSource.made = [];
      vi.stubGlobal('EventSource', StubSource);
      document.documentElement.style.setProperty('--motionFast', '120ms');
      let now: unknown[] = [REMINDERS];
      try {
        at(`${MESSAGES}/automatic`, {
          [CARD_PATH]: () => json(card(now)),
          'POST /api/events/ev_1/messages/subscriptions': () =>
            json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
        });
        await waitFor(() => expect(banners()).toHaveLength(1));
        await screen.findByText('Not enough credits to send on Sunday, Nov 10 at 10:00');
        const topic = realtimeTopic('EventMessages', 'ev_1');
        const listeners = () =>
          StubSource.made.filter(
            (source) =>
              source.readyState !== StubSource.CLOSED &&
              new URL(source.url).searchParams.getAll('topic').includes(topic),
          );
        await waitFor(() => expect(listeners().length).toBeGreaterThan(0));

        now = [];
        for (const source of listeners()) source.publish();
        await waitFor(
          () =>
            expect(
              screen.queryByText('Not enough credits to send on Sunday, Nov 10 at 10:00'),
            ).toBeNull(),
          { timeout: HUB_READS_APART },
        );
        const leaving = document.querySelector('.credits-warning-banner.is-leaving');
        expect(leaving?.getAttribute('aria-hidden')).toBe('true');
        await waitFor(() => expect(document.querySelector('.credits-warning-banner')).toBeNull());

        now = [{ ...REMINDERS, id: 'w_3' }, BEFORE_WARNING];
        for (const source of listeners()) source.publish();
        await waitFor(() => expect(banners()).toHaveLength(2), { timeout: HUB_READS_APART });
        expect(banners().map((one) => one.classList.contains('is-arriving'))).toEqual([true, true]);
        expect(screen.getAllByText(/^Not enough credits to send on /u)).toHaveLength(2);
      } finally {
        document.documentElement.style.removeProperty('--motionFast');
        __setConfig(before);
        vi.unstubAllGlobals();
      }
    },
  );

  it('shows nothing with no warning standing', async () => {
    at(MESSAGES, { [CARD_PATH]: () => json(card([])) });

    await screen.findByRole('link', { name: /^Automatic messages/u });
    expect(screen.queryByRole('region', { name: /^Not enough credits/ })).toBeNull();
  });
});

class StubSource {
  static readonly CLOSED = 2;
  static made: StubSource[] = [];

  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string | URL) {
    StubSource.made.push(this);
  }

  close(): void {
    this.readyState = StubSource.CLOSED;
  }

  publish(): void {
    act(() => this.onmessage?.({ data: '{}' }));
  }
}
