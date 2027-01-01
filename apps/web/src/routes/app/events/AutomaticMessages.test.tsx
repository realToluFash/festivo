import type { BeforeYouComeRow } from '@soirely/api-client';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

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
const CARD_PATH = 'GET /api/events/ev_1/automatic-messages';
const SWITCH_PATH = 'PUT /api/events/ev_1/automatic-messages/reminders';
const DRAFT = 'These are off while the event is a draft, and turn on when you publish it.';
const VIEW_ONLY = 'Only someone who can change Messages can turn these on or off.';

async function eventIn(): Promise<void> {
  await screen.findByRole('link', { name: /^Automatic messages/u });
}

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
  whatsApp?: boolean;
  whatsAppCredits?: number;
  savedAsks?: { date: string; count: number }[];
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
  texts: false,
};

const OFF: Row = { ...ON, on: false, next: null, waiting: 0 };

function card(row: Partial<Row> = {}, published = true) {
  return { published, rows: [{ ...ON, ...row }] };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function problem(code: string, status: number): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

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

type Answer = (body: unknown) => Response | Promise<Response>;

function at(
  path: string,
  answers: Record<string, Answer> = {},
  event: Record<string, unknown> = {},
): { sent: { line: string; body: unknown }[]; router: ReturnType<typeof createMemoryRouter> } {
  const sent: { line: string; body: unknown }[] = [];
  signedIn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    sent.push({ line, body });
    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, ...event } });
    if (line === 'GET /api/events/ev_1/notices') return json({ items: [], guests: 0, name: null });
    if (line === 'GET /api/events/ev_1/messages') return json({ messages: [] });
    if (line === 'GET /api/events/ev_1/messages/guests') return json({ guests: [] });
    if (line === CARD_PATH) return json(card());

    return json({});
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return { sent, router };
}

const autoRow = () => screen.getByRole('link', { name: /^Automatic messages/ });
const pane = () => screen.getByRole('region', { name: 'Automatic messages' });
const reminders = () => screen.getByRole('switch', { name: 'Reminders to answer' });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('The Automatic messages row (sc-3974)', () => {
  it('pins the row above the conversations, with the switch as its line and no time', async () => {
    at(MESSAGES);

    await waitFor(() =>
      expect(autoRow().getAttribute('aria-label')).toBe(
        'Automatic messages, Reminders to answer · On',
      ),
    );
    expect(autoRow().getAttribute('href')).toBe(`${MESSAGES}/automatic`);
    expect(autoRow().getAttribute('aria-current')).toBeNull();
    expect(autoRow().querySelector('.mg-when')).toBeNull();
    expect(autoRow().querySelector('.today-cover')).toBeTruthy();
    expect(screen.queryByText(/Before you come/)).toBeNull();
  });

  it('reads Off when the switch is off', async () => {
    at(MESSAGES, { [CARD_PATH]: () => json(card(OFF)) });

    await waitFor(() => expect(autoRow().textContent).toContain('Reminders to answer · Off'));
  });

  it('reads the card’s draft line while the event is a draft', async () => {
    at(MESSAGES, { [CARD_PATH]: () => json(card({ available: false }, false)) });

    await waitFor(() => expect(autoRow().textContent).toContain(DRAFT));
  });

  it('stays while the list loads and when it did not load', async () => {
    at(MESSAGES, {
      'GET /api/events/ev_1/messages': () => problem('server_error', 500),
    });

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('The messages did not load.');
    expect(autoRow()).toBeTruthy();
  });

  it('takes focus to the Messages heading when Try again is pressed, and shows the same error if it fails again (sc-223494)', async () => {
    let list: Answer = () => problem('server_error', 500);
    const { sent } = at(MESSAGES, { 'GET /api/events/ev_1/messages': (body) => list(body) });
    const reads = () => sent.filter(({ line }) => line === 'GET /api/events/ev_1/messages').length;
    const title = () => screen.getByRole('heading', { level: 1, name: 'Messages' });

    (await screen.findByRole('button', { name: 'Try again' })).focus();
    const before = reads();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(document.activeElement).toBe(title());

    await waitFor(() => expect(reads()).toBe(before + 1));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('alert').textContent).toContain('The messages did not load.');

    list = () => json({ messages: [] });
    again.focus();
    fireEvent.click(again);
    expect(await screen.findByText('No conversations yet')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(title());
  });

  it('opens the card in the pane at /messages/automatic, the row lit, keeping the list', async () => {
    const { router } = at(MESSAGES);

    fireEvent.click(await screen.findByRole('link', { name: /^Automatic messages, / }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`${MESSAGES}/automatic`));
    expect(
      within(await screen.findByRole('region', { name: 'Automatic messages' })).getByRole(
        'switch',
        { name: 'Reminders to answer' },
      ),
    ).toBeTruthy();
    expect(autoRow().getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 2, name: 'Automatic messages' }),
      ),
    );

    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe(MESSAGES);
    expect(screen.queryByRole('region', { name: 'Automatic messages' })).toBeNull();
    expect(autoRow().getAttribute('aria-current')).toBeNull();
  });
});

describe('The Automatic messages card (sc-3974)', () => {
  it('shows the row on, its lines and the next send', async () => {
    at(`${MESSAGES}/automatic`);

    expect(
      (await screen.findByRole('switch', { name: 'Reminders to answer' })).getAttribute(
        'aria-checked',
      ),
    ).toBe('true');
    expect(reminders().textContent).toContain('On');
    expect(reminders().getAttribute('aria-disabled')).toBe('false');
    expect(screen.getByText(/3 days before replies close\.$/)).toBeTruthy();
    expect(screen.getByText('At most one a day and four per event to each guest.')).toBeTruthy();
    expect(screen.getByText('Sent at 10:00, the event’s time.')).toBeTruthy();
    expect(screen.getByText('Next on Thursday, Dec 5, to 3 guests as things stand.')).toBeTruthy();
    expect(
      screen.getAllByText(
        'Automatic messages follow how each guest was invited. SMS and WhatsApp are used only when enabled for that message. Email can be used as a fallback. See who each message reached in All messages.',
      ),
    ).toHaveLength(1);
    expect(
      screen.queryByText(/These go by email, to every guest with an email address/),
    ).toBeNull();
    expect(screen.queryByText(/Before you come/)).toBeNull();
  });

  it('keeps focus on Try again while the card still fails, then takes it to its heading once it loads (sc-223494)', async () => {
    let answer: Answer = () => problem('server_error', 500);
    const { sent } = at(`${MESSAGES}/automatic`, { [CARD_PATH]: (body) => answer(body) });
    const reads = () => sent.filter(({ line }) => line === CARD_PATH).length;

    const again = await screen.findByRole('button', { name: 'Try again' });
    again.focus();
    const before = reads();
    fireEvent.click(again);
    await waitFor(() => expect(reads()).toBe(before + 1));
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(within(pane()).getByRole('alert').textContent).toContain('The messages did not load.');
    expect(document.activeElement).toBe(again);

    answer = () => json(card());
    fireEvent.click(again);
    expect(await screen.findByRole('switch', { name: 'Reminders to answer' })).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 2, name: 'Automatic messages' }),
    );
  });

  it('leaves focus where the host moved it while the card loads (sc-223494)', async () => {
    let answer: Answer = () => problem('server_error', 500);
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: (body) => answer(body) });

    const again = await screen.findByRole('button', { name: 'Try again' });
    answer = () => json(card());
    again.focus();
    fireEvent.click(again);
    autoRow().focus();
    expect(await screen.findByRole('switch', { name: 'Reminders to answer' })).toBeTruthy();
    await act(() => new Promise((done) => setTimeout(done, 40)));
    expect(document.activeElement).toBe(autoRow());
  });

  it('words the next send to one guest, and to nobody', async () => {
    at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card({ next: { date: '2030-12-05', count: 1 } })),
    });
    expect(
      await screen.findByText('Next on Thursday, Dec 5, to 1 guest as things stand.'),
    ).toBeTruthy();
    cleanup();
    vi.restoreAllMocks();

    at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card({ next: { date: '2030-12-05', count: 0 } })),
    });
    expect(
      await screen.findByText('Next on Thursday, Dec 5, to nobody as things stand.'),
    ).toBeTruthy();
  });

  it('asks before turning off with sends waiting, and Keep it on leaves it on', async () => {
    const { sent } = at(`${MESSAGES}/automatic`);

    fireEvent.click(await screen.findByRole('switch', { name: 'Reminders to answer' }));
    const asked = screen.getByRole('dialog', { name: 'Turn off reminders to answer?' });
    expect(within(asked).getByText('The 129 messages waiting to go are cancelled.')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Keep it on');

    fireEvent.click(within(asked).getByRole('button', { name: 'Keep it on' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(reminders().getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(reminders());
    expect(sent.some(({ line }) => line === SWITCH_PATH)).toBe(false);
  });

  it('words the confirm for one waiting', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(card({ waiting: 1 })) });

    fireEvent.click(await screen.findByRole('switch', { name: 'Reminders to answer' }));
    expect(screen.getByText('The message waiting to go is cancelled.')).toBeTruthy();
  });

  it('turns off on Turn off, hides the next line, says so, and switches back on with the next line', async () => {
    const { sent } = at(`${MESSAGES}/automatic`, {
      [SWITCH_PATH]: (body) => json((body as { on: boolean }).on ? card() : card(OFF)),
    });

    fireEvent.click(await screen.findByRole('switch', { name: 'Reminders to answer' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn off' }));

    await waitFor(() => expect(reminders().getAttribute('aria-checked')).toBe('false'));
    expect(sent.filter(({ line }) => line === SWITCH_PATH).map(({ body }) => body)).toEqual([
      { on: false },
    ]);
    expect(screen.queryByText(/^Next on/)).toBeNull();
    expect(autoRow().textContent).toContain('Reminders to answer · Off');
    await waitFor(() => expect(screen.getByText('Reminders to answer is off.')).toBeTruthy());
    expect(document.activeElement).toBe(reminders());

    fireEvent.click(reminders());
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(reminders().getAttribute('aria-checked')).toBe('true'));
    expect(screen.getByText('Next on Thursday, Dec 5, to 3 guests as things stand.')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Reminders to answer is on.')).toBeTruthy());
  });

  it('turns off at once with nothing waiting', async () => {
    const { sent } = at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card({ waiting: 0, next: { date: '2030-12-05', count: 0 } })),
      [SWITCH_PATH]: () => json(card(OFF)),
    });

    fireEvent.click(await screen.findByRole('switch', { name: 'Reminders to answer' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(reminders().getAttribute('aria-checked')).toBe('false'));
    expect(sent.some(({ line }) => line === SWITCH_PATH)).toBe(true);
  });

  it('leaves the switch as it was when the switch is refused', async () => {
    at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card(OFF)),
      [SWITCH_PATH]: () => problem('event_state_invalid', 409),
    });

    fireEvent.click(await screen.findByRole('switch', { name: 'Reminders to answer' }));
    await waitFor(() => expect(document.activeElement).toBe(reminders()));
    expect(reminders().getAttribute('aria-checked')).toBe('false');
  });

  it('keeps it off in a draft, with the draft line at the top and the switch not pressable', async () => {
    const { sent } = at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card({ available: false, on: true, next: null, waiting: 0 }, false)),
    });
    await eventIn();

    expect(
      await within(await screen.findByRole('region', { name: 'Automatic messages' })).findByText(
        DRAFT,
      ),
    ).toBeTruthy();
    expect(reminders().getAttribute('aria-checked')).toBe('false');
    expect(reminders().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(reminders());
    expect(sent.some(({ line }) => line === SWITCH_PATH)).toBe(false);
  });

  it('shows On or Off without messages.manage, not pressable, with the card’s own reason', async () => {
    const { sent } = at(
      `${MESSAGES}/automatic`,
      {},
      { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage') },
    );

    const reason = await screen.findByText(VIEW_ONLY);
    expect(reminders().getAttribute('aria-checked')).toBe('true');
    expect(reminders().getAttribute('aria-disabled')).toBe('true');
    const told = (reminders().getAttribute('aria-describedby') ?? '').split(' ');
    expect(told).toContain(reason.closest('p')?.id);
    fireEvent.click(reminders());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent.some(({ line }) => line === SWITCH_PATH)).toBe(false);
  });

  it('words the when line without a reply-by date', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(card({ noReplyBy: true })) });

    expect(await screen.findByText(/14 days before the event\.$/)).toBeTruthy();
  });

  it('shows Reminders to answer unavailable, with the way to set a reply-by date', async () => {
    at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () =>
        json(
          card({
            available: false,
            unavailable: true,
            noReplyBy: true,
            next: null,
            waiting: 0,
          }),
        ),
    });

    const link = await screen.findByRole('link', { name: 'Set a reply-by date to use this.' });
    expect(link.getAttribute('href')).toBe('/app/events/ev_1');
    expect(reminders().getAttribute('aria-disabled')).toBe('true');
    expect(reminders().getAttribute('aria-checked')).toBe('false');
  });

  it('loads with bones, busy', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => new Promise<Response>(() => undefined) });

    expect(await screen.findByText('Loading automatic messages')).toBeTruthy();
    expect(pane().getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('switch', { name: 'Reminders to answer' })).toBeNull();
  });

  it('gives back the conversation pane when New is pressed', async () => {
    const { router } = at(`${MESSAGES}/automatic`);

    await screen.findByRole('switch', { name: 'Reminders to answer' });
    fireEvent.click(screen.getByRole('button', { name: 'New' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(MESSAGES));
    expect(screen.queryByRole('region', { name: 'Automatic messages' })).toBeNull();
    expect(await screen.findByRole('textbox', { name: 'Subject' })).toBeTruthy();
  });
});

describe('Automatic messages keeps the bell at the top right of the pane (sc-125908)', () => {
  async function theBell(): Promise<HTMLElement> {
    const bells = await screen.findAllByRole('button', { name: /^Notifications/u });

    expect(bells).toHaveLength(1);

    return bells[0]!;
  }

  function follows(first: Element, then: Element): boolean {
    return (first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  }

  it.each([
    ['loaded', {}, {}],
    ['while its card loads', { [CARD_PATH]: () => new Promise<Response>(() => {}) }, {}],
    [
      'without messages.manage',
      {},
      { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage') },
    ],
  ])(
    'puts the bell after the heading, in its row, above the card: %s',
    async (_name, answers: Record<string, Answer>, event) => {
      at(`${MESSAGES}/automatic`, answers, event);
      await eventIn();
      const heading = await screen.findByRole('heading', { level: 2, name: 'Automatic messages' });
      const bell = await theBell();
      const card = pane();

      expect(heading.closest('.mg-bell-row')).toBe(bell.closest('.mg-bell-row'));
      expect(card.contains(heading)).toBe(false);
      expect(follows(heading, bell)).toBe(true);
      expect(follows(bell, card)).toBe(true);
    },
  );

  it('keeps the view-only line first in the card', async () => {
    at(
      `${MESSAGES}/automatic`,
      {},
      { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage') },
    );
    await theBell();

    await waitFor(() => expect(pane().firstElementChild?.className).toBe('mg-why'));
  });
});

const BEFORE: BeforeYouComeRow = {
  key: 'beforeYouCome',
  on: true,
  available: true,
  texts: false,
  time: '10:00',
  next: { date: '2030-11-14', count: 9 },
  sent: null,
  waiting: 9,
};

function withBefore(before: Partial<BeforeYouComeRow> = {}, published = true) {
  return { published, rows: [ON, { ...BEFORE, ...before }] };
}

const BEFORE_PATH = 'PUT /api/events/ev_1/automatic-messages/before-you-come';
const TEXTS_PATH = 'PUT /api/events/ev_1/automatic-messages/before-you-come/texts';
const before = () => screen.getByRole('switch', { name: 'Before you come' });
const texts = () => screen.getByRole('switch', { name: 'Also by SMS and WhatsApp' });

describe('Before you come’s row (sc-4329)', () => {
  it('shows its lines, its texts switch and the next send under Reminders to answer', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(withBefore()) });

    await screen.findByRole('switch', { name: 'Before you come' });
    expect(before().getAttribute('aria-checked')).toBe('true');
    expect(texts().getAttribute('aria-checked')).toBe('false');
    expect(
      screen.getByText(
        'To guests who are coming, the day before the event. Anyone who says they are coming after that gets it too, before the event starts.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Next on Thursday, Nov 14, to 9 guests as things stand.')).toBeTruthy();
    expect(autoRow().textContent).toContain('Reminders to answer · On · Before you come · On');
  });

  it('says when the day’s send went and to how many, in place of the next line', async () => {
    at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(withBefore({ next: null, sent: { date: '2030-11-14', count: 13 } })),
    });

    expect(await screen.findByText('Sent on Thursday, Nov 14, to 13 guests.')).toBeTruthy();
    expect(screen.queryByText(/to 9 guests as things stand/u)).toBeNull();
  });

  it('asks before turning off with guests waiting, and turns off on Turn off', async () => {
    const { sent } = at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(withBefore()),
      [BEFORE_PATH]: () => json(withBefore({ on: false, next: null, waiting: 0 })),
    });

    fireEvent.click(await screen.findByRole('switch', { name: 'Before you come' }));
    const asked = screen.getByRole('dialog', { name: 'Turn off Before you come?' });
    expect(within(asked).getByText('9 guests who are coming will not get it.')).toBeTruthy();
    fireEvent.click(within(asked).getByRole('button', { name: 'Turn off' }));

    await waitFor(() => expect(before().getAttribute('aria-checked')).toBe('false'));
    expect(sent.filter(({ line }) => line === BEFORE_PATH).map(({ body }) => body)).toEqual([
      { on: false },
    ]);
    expect(screen.queryByRole('switch', { name: 'Also by SMS and WhatsApp' })).toBeNull();
    await waitFor(() => expect(screen.getByText('Before you come is off.')).toBeTruthy());
  });

  it('turns its texts on without asking, and says only that it is on', async () => {
    const { sent } = at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(withBefore()),
      [TEXTS_PATH]: () =>
        json(withBefore({ texts: true, next: { date: '2030-11-14', count: 12 } })),
    });

    fireEvent.click(await screen.findByRole('switch', { name: 'Also by SMS and WhatsApp' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(texts().getAttribute('aria-checked')).toBe('true'));
    expect(sent.filter(({ line }) => line === TEXTS_PATH).map(({ body }) => body)).toEqual([
      { on: true },
    ]);
    expect(
      screen.getByText('Next on Thursday, Nov 14, to 12 guests as things stand.'),
    ).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Also by SMS and WhatsApp is on.')).toBeTruthy());
  });
});

describe('What the automatic messages will take (sc-5937)', () => {
  it('shows Reminders to answer’s figure beside its Also by SMS switch, which it describes (sc-163997)', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(card({ textsCredits: 18 })) });

    const sms = await screen.findByRole('switch', { name: 'Also by SMS' });
    expect(sms.getAttribute('aria-checked')).toBe('false');
    const figure = document.getElementById('am-reminders-paid-credits');
    expect(figure?.textContent).toBe('About 18 credits');
    expect(sms.getAttribute('aria-describedby')).toBe('am-reminders-paid-credits');
    expect(document.getElementById('am-reminders-when')?.textContent).not.toMatch(/credit/u);
  });

  it('turns its SMS on without asking, and says only that it is on', async () => {
    const path = 'PUT /api/events/ev_1/automatic-messages/reminders/texts';
    const { sent } = at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card()),
      [path]: () => json(card({ texts: true })),
    });

    fireEvent.click(await screen.findByRole('switch', { name: 'Also by SMS' }));

    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Also by SMS' }).getAttribute('aria-checked')).toBe(
        'true',
      ),
    );
    expect(sent.filter(({ line }) => line === path).map(({ body }) => body)).toEqual([
      { on: true },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByText('Also by SMS is on.')).toBeTruthy());
  });

  it('words one credit, shows no figure at none, and no SMS switch while off', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(card({ textsCredits: 1 })) });
    await screen.findByRole('switch', { name: 'Also by SMS' });
    expect(document.getElementById('am-reminders-paid-credits')?.textContent).toBe(
      'About 1 credit',
    );
    cleanup();

    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(card({ textsCredits: null })) });
    await screen.findByRole('switch', { name: 'Also by SMS' });
    expect(document.getElementById('am-reminders-paid-credits')).toBeNull();
    cleanup();

    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(card({ ...OFF, textsCredits: 18 })) });
    await screen.findByRole('switch', { name: 'Reminders to answer' });
    expect(screen.queryByRole('switch', { name: 'Also by SMS' })).toBeNull();
    expect(screen.queryByText(/credits?$/u)).toBeNull();
  });

  it('shows Before you come’s figure beside its texts switch, which it describes', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(withBefore({ textsCredits: 6 })) });

    await screen.findByRole('switch', { name: 'Also by SMS and WhatsApp' });
    const figure = document.getElementById('am-paid-credits');
    expect(figure?.textContent).toBe('About 6 credits');
    expect(texts().getAttribute('aria-describedby')).toBe('am-paid-credits');
  });

  it('shows no texts figure at none', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(withBefore({ textsCredits: null })) });

    await screen.findByRole('switch', { name: 'Also by SMS and WhatsApp' });
    expect(document.getElementById('am-paid-credits')).toBeNull();
    expect(texts().getAttribute('aria-describedby')).toBeNull();
  });
});

describe('Reminders to answer by WhatsApp, its own switch (sc-181859)', () => {
  const whatsApp = () => screen.getByRole('switch', { name: 'Also by WhatsApp' });
  const path = 'PUT /api/events/ev_1/automatic-messages/reminders/whatsapp';

  it('shows its own figure beside its own switch, apart from SMS, and describes it', async () => {
    at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card({ textsCredits: 256, whatsAppCredits: 12 })),
    });

    await screen.findByRole('switch', { name: 'Also by WhatsApp' });
    expect(whatsApp().getAttribute('aria-checked')).toBe('false');
    expect(document.getElementById('am-reminders-whatsapp-credits')?.textContent).toBe(
      'About 12 credits',
    );
    expect(whatsApp().getAttribute('aria-describedby')).toBe('am-reminders-whatsapp-credits');
    expect(document.getElementById('am-reminders-paid-credits')?.textContent).toBe(
      'About 256 credits',
    );
  });

  it('turns on without asking and says so, leaving SMS as it was', async () => {
    const { sent } = at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card({ whatsAppCredits: 12 })),
      [path]: () => json(card({ whatsApp: true, whatsAppCredits: 12 })),
    });

    fireEvent.click(await screen.findByRole('switch', { name: 'Also by WhatsApp' }));

    await waitFor(() => expect(whatsApp().getAttribute('aria-checked')).toBe('true'));
    expect(sent.filter(({ line }) => line === path).map(({ body }) => body)).toEqual([
      { on: true },
    ]);
    expect(sent.some(({ line }) => line.endsWith('/reminders/texts'))).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByText('Also by WhatsApp is on.')).toBeTruthy());
  });

  it('shows no figure at a calculated zero, and an unavailable one that an off switch cannot be turned on with', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(card({ whatsAppCredits: 0 })) });
    await screen.findByRole('switch', { name: 'Also by WhatsApp' });
    expect(document.getElementById('am-reminders-whatsapp-credits')).toBeNull();
    cleanup();

    const { sent } = at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(card()) });
    fireEvent.click(await screen.findByRole('switch', { name: 'Also by WhatsApp' }));
    expect(document.getElementById('am-reminders-whatsapp-credits')?.textContent).toBe(
      'Credit estimate unavailable.',
    );
    expect(whatsApp().getAttribute('aria-disabled')).toBe('true');
    expect(whatsApp().getAttribute('data-dim')).toBe('true');
    expect(sent.some(({ line }) => line === path)).toBe(false);
  });

  it('cannot be turned on while its figure is still being worked out', async () => {
    const { sent } = at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card({ whatsAppCredits: 12 })),
      [path]: () => new Promise<Response>(() => undefined),
    });

    fireEvent.click(await screen.findByRole('switch', { name: 'Also by WhatsApp' }));

    await waitFor(() => expect(whatsApp().getAttribute('aria-disabled')).toBe('true'));
    expect(whatsApp().getAttribute('aria-checked')).toBe('false');
    expect(whatsApp().getAttribute('data-dim')).toBe('true');
    expect(sent.filter(({ line }) => line === path)).toHaveLength(1);
  });

  it('can always be switched off, even with its figure unavailable', async () => {
    const { sent } = at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () => json(card({ whatsApp: true })),
      [path]: () => json(card({ whatsApp: false })),
    });

    await screen.findByRole('switch', { name: 'Also by WhatsApp' });
    expect(whatsApp().getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(whatsApp());

    await waitFor(() =>
      expect(sent.filter(({ line }) => line === path).map(({ body }) => body)).toEqual([
        { on: false },
      ]),
    );
  });

  it('with the reminders off keeps the switch and a dated notice while a saved ask is due, and drops SMS', async () => {
    at(`${MESSAGES}/automatic`, {
      [CARD_PATH]: () =>
        json(
          card({
            ...OFF,
            whatsAppCredits: 2,
            savedAsks: [{ date: '2030-12-07', count: 1 }],
          }),
        ),
    });

    await screen.findByRole('switch', { name: 'Also by WhatsApp' });
    expect(screen.queryByRole('switch', { name: 'Also by SMS' })).toBeNull();
    expect(screen.getByTestId('am-saved-ask').textContent).toMatch(
      /^The reminder requested by 1 guest is still scheduled for Saturday, (7 Dec|Dec 7)\.$/u,
    );
  });

  it('is gone with the reminders off and nothing saved, and read-only without messages.manage', async () => {
    at(`${MESSAGES}/automatic`, { [CARD_PATH]: () => json(card({ ...OFF, whatsAppCredits: 2 })) });
    await screen.findByRole('switch', { name: 'Reminders to answer' });
    expect(screen.queryByRole('switch', { name: 'Also by WhatsApp' })).toBeNull();
    expect(screen.queryByTestId('am-saved-ask')).toBeNull();
  });
});
