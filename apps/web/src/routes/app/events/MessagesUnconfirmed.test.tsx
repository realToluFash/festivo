import { forgetCountdowns } from '@soirely/domain';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import i18n from 'i18next';
import { __setSessionState } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const hub = vi.hoisted(() => ({ heard: new Map<string, (data: unknown) => void>() }));

vi.mock('./useHubTopics.ts', () => ({
  useHubTopics: (
    topics: readonly string[],
    _subscribe: unknown,
    onMessage: (data: unknown) => void,
  ) => {
    hub.heard.set(topics.join(' '), onMessage);
  },
}));

const UNCONFIRMED = 'We cannot yet confirm whether the message was cancelled.';
const CANCELLED = 'Cancelled. Nothing was sent; your message is back in the box.';
const WENT = 'Not cancelled. It went before your Cancel reached Soirely.';
const OFFLINE = 'Not cancelled. Check your connection and try again.';
const WORDS = 'Gates open at six';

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

const delivered = {
  guestId: 'g_ada',
  name: 'Ada Obi',
  channel: 'email',
  state: 'delivered',
  reason: null,
  code: null,
  at: null,
  address: 'ada@example.test',
};

const message = (id: string, words: string, over: Record<string, unknown> = {}) => ({
  id,
  kind: 'message',
  subject: null,
  firstLine: words,
  message: words,
  audience: 'all',
  guestIds: [],
  channels: ['email'],
  sentBy: 'Folake Adeyemi',
  sentAt: new Date(Date.now() - 60_000).toISOString(),
  reached: 1,
  people: 1,
  sending: false,
  state: 'sent',
  goes: 'countdown',
  goesAt: null,
  sendsAt: null,
  wentAt: null,
  paused: false,
  tooLateAfterHours: 48,
  cancelledBy: null,
  reason: null,
  endedAt: null,
  version: 1,
  follows: null,
  deliveries: [delivered],
  ...over,
});

const counting = (id: string, words: string, seconds: number) =>
  message(id, words, {
    state: 'countdown',
    sentAt: new Date().toISOString(),
    sendsAt: new Date(Date.now() + seconds * 1000).toISOString(),
    countdownShownAt: new Date().toISOString(),
    reached: 0,
    deliveries: [],
    follows: 'm_1',
  });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });

type Server = 'counting' | 'cancelled' | 'sent';

/** A follow-up counting with `seconds` left under a sent message, and every answer about it in the test's hands; `two` has a second one counting beside it. */
async function onFollowUp(seconds: number, two = false) {
  const first = message('m_1', 'Dinner starts at seven');
  const other = message('m_other', 'The guest entrance', {
    sentAt: new Date(Date.now() - 120_000).toISOString(),
  });
  const follow = counting('m_2', WORDS, seconds);
  const second = counting('m_3', 'Parking is round the back', two ? seconds : 60);
  const server = { follow: 'counting' as Server, readsFail: false };
  const cancels: { answer: (response: Response) => void; lose: () => void }[] = [];
  let lists = 0;
  let answerSend: ((response: Response) => void) | undefined;
  const read = (one = follow) =>
    server.follow === 'sent'
      ? { ...one, state: 'sent', sendsAt: null, reached: 1, deliveries: [delivered] }
      : one;
  const row = ({ message: _words, deliveries, ...one }: ReturnType<typeof message>) => ({
    ...one,
    deliveries: deliveries.length,
  });
  const organisation = membership();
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
      organisation,
      organisations: [organisation],
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
    },
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    switch (`${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`) {
      case 'GET /api/events/ev_1':
        return json({ event: EVENT });
      case 'GET /api/events/ev_1/notices':
        return json({ items: [], guests: 0, name: null });
      case 'GET /api/events/ev_1/messages':
        lists += 1;
        return json({
          messages: [
            ...(server.follow === 'cancelled' ? [] : [row(read())]),
            ...(two ? [row(read(second))] : []),
            row(first),
            row(other),
          ],
        });
      case 'GET /api/events/ev_1/conversations':
        return json({ waiting: 0, notMatched: 0, conversations: [] });
      case 'GET /api/events/ev_1/messages/guests':
        return json({ guests: [{ id: 'g_ada', name: 'Ada Obi', flag: null, email: 'a@x.test' }] });
      case 'GET /api/events/ev_1/messages/audiences':
        return json({ audiences: [], groups: [] });
      case 'GET /api/events/ev_1/messages/m_1':
        return json({ message: first });
      case 'GET /api/events/ev_1/messages/m_other':
        return json({ message: other });
      case 'GET /api/events/ev_1/messages/m_2':
        if (server.readsFail) return json({}, 503);
        return server.follow === 'cancelled' ? json({}, 404) : json({ message: read() });
      case 'GET /api/events/ev_1/messages/m_3':
        if (two && server.readsFail) return json({}, 503);
        return json({ message: two ? read(second) : second });
      case 'POST /api/events/ev_1/messages/check':
        return json({ people: 1, toldByEmail: 1, cantBeTold: [] });
      case 'POST /api/events/ev_1/messages':
        return new Promise<Response>((answer) => {
          answerSend = () =>
            answer(
              json(
                { id: 'm_3', queued: {}, notSent: {}, goesAt: second.sendsAt, message: second },
                202,
              ),
            );
        });
      case 'DELETE /api/events/ev_1/messages/m_2/countdown':
      case 'DELETE /api/events/ev_1/messages/m_3/countdown':
        return new Promise<Response>((answer, reject) => {
          cancels.push({ answer, lose: () => reject(new TypeError('offline')) });
        });
      default:
        return json({});
    }
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/app/events/ev_1/messages'] });
  render(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByRole('button', { name: /Dinner starts at seven/ }));
  await waitFor(() =>
    expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(two ? 2 : 1),
  );
  const spoken: string[] = [];
  let last = '';
  new MutationObserver(() => {
    const now =
      document.querySelector('p.desk-unseen[role="status"]:not(.mg-keys *)')?.textContent ?? '';
    if (now !== last && now !== '') spoken.push(now);
    last = now;
  }).observe(document.body, { childList: true, subtree: true, characterData: true });

  return {
    server,
    cancels,
    router,
    spoken: (words: string) => spoken.filter((one) => one === words).length,
    lists: () => lists,
    relist: () => act(() => hub.heard.forEach((heard) => heard({ type: 'told' }))),
    answerSend: () => answerSend?.(new Response()),
    press: async (at = 0) => {
      const button = screen.getAllByRole('button', { name: 'Cancel' })[at] as HTMLElement;
      button.focus();
      fireEvent.click(button);
      await pass(100);
    },
  };
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const row = () => screen.getByRole('button', { name: /^Dinner starts at seven/ });
const rowLine = () => row().querySelector('.desk-row-line')?.textContent;
const log = () => screen.getByRole('log', { name: 'Dinner starts at seven' });
const status = () => log().querySelector('.mg-not-cancelled.is-unconfirmed');
const bubble = () => within(log()).getByText(WORDS).closest('.mg-bubble');
const box = () => screen.getByRole('textbox', { name: 'Message' });
const backFromReached = () => document.querySelector('button.desk-back') as HTMLElement;
const yes = () => new Response(null, { status: 204 });
const tooLate = () => json({ type: 'about:blank', title: 'Sent', status: 409, state: 'sent' }, 409);

function type(words: string): void {
  const field = box();
  field.textContent = words;
  fireEvent.input(field);
}

async function followUp(words: string): Promise<void> {
  fireEvent.change(screen.getByRole('textbox', { name: 'Write a follow-up' }), {
    target: { value: words.slice(0, 1) },
  });
  await pass(100);
  type(words);
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    shouldAdvanceTime: true,
  });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  forgetCountdowns();
  await i18n.changeLanguage('en');
});

describe('a follow-up’s Cancel not yet confirmed (sc-203924)', () => {
  it('says so in the conversation and its row once five seconds have passed, and still when reopened, announced once', async () => {
    const on = await onFollowUp(1.8);
    await on.press();
    Object.assign(on.server, { follow: 'cancelled', readsFail: true });
    await pass(4_000);
    expect(status()).toBeNull();

    await pass(1_500);
    expect(status()?.textContent).toBe(UNCONFIRMED);
    expect(rowLine()).toBe(`Follow-up · ${UNCONFIRMED}`);
    expect(within(log()).queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(within(log()).getAllByRole('button', { name: 'Who it reached' })).toHaveLength(1);
    expect(screen.queryByText(WENT)).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
    expect(document.activeElement).toBe(bubble());

    fireEvent.click(screen.getByRole('button', { name: /^The guest entrance/ }));
    await pass(20_000);
    expect(rowLine()).toBe(`Follow-up · ${UNCONFIRMED}`);
    fireEvent.click(row());
    await pass(10_000);
    expect(status()?.textContent).toBe(UNCONFIRMED);
    expect(on.spoken(UNCONFIRMED)).toBe(1);
  });

  it.each([
    ['the late yes', 1.8],
    ['the late yes', 9],
    ['a reread', 1.8],
  ] as const)(
    'puts the words back once when %s confirms it, Cancel at %d',
    async (first, seconds) => {
      const on = await onFollowUp(seconds);
      await on.press();
      Object.assign(on.server, { follow: 'cancelled', readsFail: true });
      await pass(5_500);
      if (seconds === 9) {
        expect(status()).toBeNull();
        expect(within(log()).getByText(OFFLINE)).toBeTruthy();
        expect(within(log()).getByRole('button', { name: 'Cancel' })).toBeTruthy();
        await pass(5_000);
        expect(document.activeElement).toBe(bubble());
      }
      expect(status()?.textContent).toBe(UNCONFIRMED);
      expect(screen.queryByText(OFFLINE)).toBeNull();

      if (first === 'a reread') {
        on.server.readsFail = false;
        await pass(25_000);
        expect(box().textContent).toBe(WORDS);
      }
      on.cancels[0]?.answer(yes());
      await pass(1_000);

      expect(screen.getAllByText(CANCELLED)).toHaveLength(1);
      expect(box().textContent).toBe(WORDS);
      expect(document.activeElement).toBe(box());
      expect(rowLine()).not.toContain('Follow-up');
      expect(status()).toBeNull();
    },
  );

  it.each(['the late refusal', 'a reread'])(
    'says it went, and who it reached, when %s says so',
    async (first) => {
      const on = await onFollowUp(1.8);
      await on.press();
      Object.assign(on.server, { follow: 'sent', readsFail: true });
      await pass(5_500);
      expect(status()?.textContent).toBe(UNCONFIRMED);
      const focused = bubble();
      expect(document.activeElement).toBe(focused);

      if (first === 'a reread') on.server.readsFail = false;
      else on.cancels[0]?.answer(tooLate());
      await pass(first === 'a reread' ? 4_000 : 1_000);
      expect(within(log()).getByText(WENT)).toBeTruthy();
      expect(status()).toBeNull();
      expect(rowLine()).not.toContain(UNCONFIRMED);
      expect(document.activeElement).toBe(focused);

      on.server.readsFail = false;
      await pass(30_000);
      expect(within(log()).getAllByRole('button', { name: 'Who it reached' })).toHaveLength(2);
      expect(within(log()).getByText(WENT)).toBeTruthy();
      expect(rowLine()).toContain('Reached 1 of 1');
      expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
      if (first === 'a reread') on.cancels[0]?.answer(tooLate());
      await pass(1_000);
      expect(within(log()).getAllByText(WENT)).toHaveLength(1);
    },
  );

  it('keeps counting in its row at the top, through the wait and after it, once the list no longer holds the follow-up', async () => {
    const on = await onFollowUp(9);
    const order = () =>
      row().compareDocumentPosition(screen.getByRole('button', { name: /^The guest entrance/ }));
    await on.press();
    Object.assign(on.server, { follow: 'cancelled', readsFail: true });
    const before = on.lists();
    on.relist();
    await pass(1_000);
    expect(on.lists()).toBeGreaterThan(before);
    expect(rowLine()).toMatch(/^Follow-up · Sending in [89]…$/);

    await pass(4_500);
    expect(within(log()).getByRole('button', { name: 'Cancel' })).toBeTruthy();
    const first = rowLine();
    expect(first).toMatch(/^Follow-up · Sending in [345]…$/);
    expect(order()).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await pass(1_000);
    expect(rowLine()).toMatch(/^Follow-up · Sending in [234]…$/);
    expect(rowLine()).not.toBe(first);

    fireEvent.click(screen.getByRole('button', { name: /^The guest entrance/ }));
    await pass(300);
    fireEvent.click(row());
    await pass(300);
    expect(within(log()).getByText(WORDS)).toBeTruthy();
    expect(within(log()).getByRole('button', { name: 'Cancel' })).toBeTruthy();

    await pass(4_000);
    expect(rowLine()).toBe(`Follow-up · ${UNCONFIRMED}`);
    on.cancels[0]?.answer(yes());
    await pass(1_000);
    expect(rowLine()).not.toContain('Follow-up');
    expect(box().textContent).toBe(WORDS);
  });

  it('becomes unconfirmed at 0 after a Cancel that failed with seconds left, and leaves focus elsewhere', async () => {
    const on = await onFollowUp(4);
    await on.press();
    Object.assign(on.server, { readsFail: true });
    on.cancels[0]?.lose();
    await pass(500);
    expect(within(log()).getByText(OFFLINE)).toBeTruthy();
    const elsewhere = screen.getByRole('button', { name: 'New' });
    elsewhere.focus();

    await pass(4_500);
    expect(status()?.textContent).toBe(UNCONFIRMED);
    expect(document.activeElement).toBe(elsewhere);
    expect(screen.queryByText(WENT)).toBeNull();
  });

  it('becomes unconfirmed while the host is in New, says it when they open the conversation, and leaves New as it was once cancelled', async () => {
    const on = await onFollowUp(1.8);
    await on.press();
    Object.assign(on.server, { follow: 'cancelled', readsFail: true });
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    await pass(100);
    type('Band call at five');
    const field = box();
    field.focus();
    window.getSelection()?.collapse(field.firstChild, 4);

    await pass(6_000);
    expect(rowLine()).toBe(`Follow-up · ${UNCONFIRMED}`);
    expect(on.spoken(UNCONFIRMED)).toBe(0);

    on.cancels[0]?.answer(yes());
    await pass(1_000);
    expect(on.spoken('Cancelled.')).toBe(1);
    expect(box()).toBe(field);
    expect(field.textContent).toBe('Band call at five');
    expect(document.activeElement).toBe(field);
    expect(window.getSelection()?.anchorOffset).toBe(4);
    expect(screen.queryByText(CANCELLED)).toBeNull();

    fireEvent.click(row());
    await pass(500);
    expect(screen.getByText(CANCELLED)).toBeTruthy();
    expect(box().textContent).toBe(WORDS);
  });

  it('puts the words before those typed in the same box, the caret staying where it was in them', async () => {
    const on = await onFollowUp(1.8);
    await on.press();
    Object.assign(on.server, { follow: 'cancelled', readsFail: true });
    await pass(5_500);
    await followUp('Bring a coat');
    const field = box();
    field.focus();
    window.getSelection()?.collapse(field.firstChild, 5);

    on.cancels[0]?.answer(yes());
    await pass(1_000);
    expect(box()).toBe(field);
    expect(field.textContent).toBe(`${WORDS}\n\nBring a coat`);
    expect(document.activeElement).toBe(field);
    expect(window.getSelection()?.anchorOffset).toBe(WORDS.length + 2 + 5);
  });

  it('answers a second follow-up’s Send before the first one’s outcome, focus staying on the second’s Cancel', async () => {
    const on = await onFollowUp(1.8);
    await on.press();
    Object.assign(on.server, { follow: 'cancelled', readsFail: true });
    await pass(5_500);
    await followUp('Parking is round the back');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await pass(200);
    fireEvent.click(screen.getByRole('button', { name: 'Send to 1 person' }));
    await pass(200);

    on.cancels[0]?.answer(yes());
    await pass(1_000);
    expect(screen.queryByText(CANCELLED)).toBeNull();
    expect(status()?.textContent).toBe(UNCONFIRMED);

    on.answerSend();
    await pass(1_000);
    expect(within(log()).getByText(CANCELLED)).toBeTruthy();
    expect(box().textContent).toBe(WORDS);
    expect(document.activeElement).toBe(within(log()).getByRole('button', { name: 'Cancel' }));
  });

  it('keeps the status, and an outcome that came meanwhile, for a host who left Messages', async () => {
    const on = await onFollowUp(1.8);
    await on.press();
    Object.assign(on.server, { follow: 'cancelled', readsFail: true });
    await pass(5_500);
    expect(on.spoken(UNCONFIRMED)).toBe(1);

    await act(() => on.router.navigate('/app/events/ev_1/tasks'));
    expect(screen.queryByRole('log')).toBeNull();
    await act(() => on.router.navigate('/app/events/ev_1/messages'));
    await pass(1_000);
    expect(rowLine()).toBe(`Follow-up · ${UNCONFIRMED}`);
    fireEvent.click(row());
    await pass(1_000);
    expect(status()?.textContent).toBe(UNCONFIRMED);
    expect(on.spoken(UNCONFIRMED)).toBe(1);

    await act(() => on.router.navigate('/app/events/ev_1/tasks'));
    on.cancels[0]?.answer(yes());
    await pass(500);
    await act(() => on.router.navigate('/app/events/ev_1/messages'));
    await pass(1_000);
    fireEvent.click(row());
    await pass(500);
    expect(screen.getByText(CANCELLED)).toBeTruthy();
    expect(box().textContent).toBe(WORDS);
  });

  it('shows the Cancelled line and the words on the way back from who it reached, and keeps them with what is typed next', async () => {
    const on = await onFollowUp(1.8);
    await on.press();
    Object.assign(on.server, { follow: 'cancelled', readsFail: true });
    await pass(5_500);
    fireEvent.click(within(log()).getByRole('button', { name: 'Who it reached' }));
    await pass(200);
    expect(screen.queryByRole('log')).toBeNull();
    on.cancels[0]?.answer(yes());
    await pass(1_000);

    fireEvent.click(backFromReached());
    await pass(500);
    expect(screen.getAllByText(CANCELLED)).toHaveLength(1);
    expect(box().textContent).toBe(WORDS);

    type(`${WORDS}. Bring a coat`);
    fireEvent.click(screen.getByRole('button', { name: /^The guest entrance/ }));
    await pass(500);
    fireEvent.click(row());
    await pass(500);
    expect(box().textContent).toBe(`${WORDS}. Bring a coat`);
  });

  it('keeps a follow-up being written, and puts the cancelled words before it, on the way back from who it reached', async () => {
    const on = await onFollowUp(1.8);
    await on.press();
    Object.assign(on.server, { follow: 'cancelled', readsFail: true });
    await pass(5_500);
    await followUp('Bring a coat');
    fireEvent.click(within(log()).getByRole('button', { name: 'Who it reached' }));
    await pass(200);
    on.cancels[0]?.answer(yes());
    await pass(1_000);

    fireEvent.click(backFromReached());
    await pass(500);
    expect(screen.getAllByText(CANCELLED)).toHaveLength(1);
    expect(box().textContent).toBe(`${WORDS}\n\nBring a coat`);
  });

  it('says of each of two follow-ups that it went', async () => {
    const on = await onFollowUp(1.8, true);
    await on.press(0);
    await on.press(1);
    Object.assign(on.server, { follow: 'sent', readsFail: true });
    await pass(5_500);
    expect(within(log()).getAllByText(UNCONFIRMED)).toHaveLength(2);

    on.server.readsFail = false;
    await pass(30_000);
    expect(within(log()).queryByText(UNCONFIRMED)).toBeNull();
    expect(within(log()).getAllByText(WENT)).toHaveLength(2);
  });

  it.each([
    ['es', 'Seguimiento · Aún no podemos confirmar si se ha cancelado el mensaje.'],
    ['fr', 'Suivi · Nous ne savons pas encore si le message a été annulé.'],
    ['pt', 'Seguimento · Ainda não é possível confirmar se a mensagem foi cancelada.'],
  ])('uses the approved words in %s', async (language, line) => {
    const on = await onFollowUp(1.8);
    await on.press();
    Object.assign(on.server, { follow: 'cancelled', readsFail: true });
    await pass(5_500);
    await act(async () => {
      await i18n.changeLanguage(language);
    });
    expect(rowLine()).toBe(line);
    expect(status()?.textContent).toBe(line.split(' · ')[1]);
  });
});
