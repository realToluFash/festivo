import type { OrganisationEvent } from '@soirely/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';

import type { NavArea } from '../../../components/eventSideAreas.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { AssistantPanel, AssistantProvider, AssistantTop } from './AssistantPanel.tsx';
import { useShowEvent } from './EventNav.tsx';
import { OFF_CHECK_MS } from './assistantParts.ts';

const CHAT = 'POST /api/assistant/events/e1/chat';
const SWITCH = 'GET /api/orgs/org_1/assistant';
const AI_LINE = 'This is AI and can be wrong. It suggests changes; you decide.';

const EVENT = {
  id: 'e1',
  name: 'Adaeze & Tunde',
  organisationId: 'org_1',
  permissions: ['events.read', 'guests.read'],
} as unknown as OrganisationEvent;

let shownEvent = EVENT;

function holding(permissions: string[]): void {
  shownEvent = { ...EVENT, permissions } as unknown as OrganisationEvent;
}

function signedIn(): void {
  const organisation = membership();
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    userId: 'u1',
    needsOrganisation: false,
    organisation,
    organisations: [organisation, membership({ id: 'org_2' })],
    organisationCountry: null,
    timezone: 'Africa/Lagos',
    waitingFor: null,
    hasPassword: true,
    providers: [],
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function holdSwitch() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((reply) => {
    resolve = reply;
  });

  return { promise, resolve };
}

function problem(code: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status }),
    { status, headers: { 'Content-Type': 'application/problem+json', ...headers } },
  );
}

function frame(name: string, data: unknown): string {
  return `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** How far the panel's body scrolls in these tests: 2000 px of conversation in a 600 px pane. */
const FOOT = 1400;

function body(): HTMLElement {
  return document.querySelector('.ap-body') as HTMLElement;
}

const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

/** jsdom lays nothing out: the panel's body is given a height and a scroll position it keeps. */
function scrolling(): () => void {
  const at = new WeakMap<Element, number>();
  const sized = (element: Element) => element.classList.contains('ap-body');
  const was = ['scrollTop', 'scrollHeight', 'clientHeight'].map(
    (name) => [name, Object.getOwnPropertyDescriptor(Element.prototype, name)] as const,
  );

  Object.defineProperty(Element.prototype, 'scrollHeight', {
    configurable: true,
    get(this: Element) {
      return sized(this) ? 2000 : 0;
    },
  });
  Object.defineProperty(Element.prototype, 'clientHeight', {
    configurable: true,
    get(this: Element) {
      return sized(this) ? 600 : 0;
    },
  });
  Object.defineProperty(Element.prototype, 'scrollTop', {
    configurable: true,
    get(this: Element) {
      return at.get(this) ?? 0;
    },
    set(this: Element, to: number) {
      at.set(this, sized(this) ? Math.min(Math.max(0, to), FOOT) : 0);
    },
  });

  return () => {
    for (const [name, descriptor] of was)
      if (descriptor != null) Object.defineProperty(Element.prototype, name, descriptor);
  };
}

/** A stream the test writes to as it goes, as AssistantController sends one (sc-3988). */
function streaming() {
  const encoder = new TextEncoder();
  let into: ReadableStreamDefaultController<Uint8Array> | null = null;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      into = controller;
    },
    cancel: () => {
      cancelled = true;
    },
  });

  return {
    response: new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
    write: (name: string, data: unknown) =>
      act(() => into?.enqueue(encoder.encode(frame(name, data)))),
    end: () => act(() => into?.close()),
    cancelled: () => cancelled,
  };
}

function answer(text: string, lookedAt: string[] = [], references = {}): Response {
  const words = text.match(/\S+\s*/g) ?? [];

  return new Response(
    [
      ...words.map((word) => frame('text', { text: word, references: {} })),
      frame('looked_at', { lookedAt, resources: [] }),
      frame('usage', { inputTokens: 1, outputTokens: 1 }),
      frame('done', { text, references, interactionId: 'i1' }),
    ].join(''),
    { headers: { 'Content-Type': 'text/event-stream' } },
  );
}

function answering(answers: Record<string, (body: unknown) => Response | Promise<Response>>) {
  const sent: { line: string; body: unknown; accept: string; signal: AbortSignal | null }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    const accept = new Headers(init?.headers).get('Accept') ?? '';
    sent.push({ line, body, accept, signal: init?.signal ?? null });
    const reply =
      answers[line] ?? (line === SWITCH ? () => json({ on: true, ownerChanges: true }) : null);
    if (reply == null) throw new TypeError('Failed to fetch');

    return reply(body);
  });

  return sent;
}

function Area({ area, event }: { area: NavArea; event: OrganisationEvent }) {
  useShowEvent(event.id, event);

  return (
    <>
      <main>
        <header>
          <h1>{area}</h1>
          <AssistantTop bell={<span>bell</span>} />
        </header>
      </main>
      <AssistantPanel area={area} />
    </>
  );
}

function open(area: NavArea = 'guests') {
  const inside = (at: NavArea, event: OrganisationEvent) => (
    <MemoryRouter>
      <AssistantProvider eventId={event.id}>
        <Area area={at} event={event} />
      </AssistantProvider>
    </MemoryRouter>
  );
  const view = render(inside(area, shownEvent));

  return {
    ...view,
    moveTo: (next: NavArea, event = shownEvent) => view.rerender(inside(next, event)),
  };
}

const button = () => screen.getByRole('button', { name: 'Assistant' });
const panel = () => screen.queryByRole('complementary', { name: 'Assistant' });
const input = () => screen.getByRole('textbox', { name: 'Ask about this event' });
const ask = () => screen.getByRole('button', { name: 'Ask' });
const stop = () => screen.getByRole('button', { name: 'Stop' });
const spoken = () => screen.getByRole('status', { hidden: true }).textContent;

function type(question: string): void {
  fireEvent.change(input(), { target: { value: question } });
}

function send(question: string): void {
  type(question);
  fireEvent.keyDown(input(), { key: 'Enter' });
}

beforeEach(() => {
  localStorage.clear();
  shownEvent = EVENT;
  signedIn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the assistant switch for the current event (sc-177495)', () => {
  it.each([false, true])('uses the initial setting after it resolves to on=%s', async (on) => {
    const { promise, resolve } = holdSwitch();
    answering({ [SWITCH]: () => promise });
    open('overview');

    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
    expect(screen.getByText('bell')).toBeTruthy();

    await act(async () => resolve(json({ on, ownerChanges: true })));
    expect(screen.queryAllByRole('button', { name: 'Assistant' })).toHaveLength(on ? 1 : 0);
    if (on) {
      fireEvent.click(button());
      expect(panel()).toBeTruthy();
    }
  });

  it('stays hidden on a failed read, recovers on the next poll and closes when switched Off', async () => {
    vi.useFakeTimers();
    let reply = problem('internal_error', 500);
    const read = vi.fn(() => reply);
    answering({ [SWITCH]: read });
    open('overview');

    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(read).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();

    reply = json({ on: true, ownerChanges: true });
    await act(() => vi.advanceTimersByTimeAsync(OFF_CHECK_MS));
    fireEvent.click(button());
    expect(panel()).toBeTruthy();

    reply = json({ on: false, ownerChanges: true });
    await act(() => vi.advanceTimersByTimeAsync(OFF_CHECK_MS));
    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
    expect(panel()).toBeNull();
  });

  it('keeps an open panel and its draft when a poll fails after On', async () => {
    vi.useFakeTimers();
    const read = vi
      .fn(() => problem('internal_error', 500))
      .mockReturnValueOnce(json({ on: true, ownerChanges: true }));
    answering({ [SWITCH]: read });
    open('overview');

    await act(() => vi.advanceTimersByTimeAsync(0));
    fireEvent.click(button());
    type('How many guests are coming?');

    await act(() => vi.advanceTimersByTimeAsync(OFF_CHECK_MS));
    expect(read).toHaveBeenCalledTimes(2);
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(panel()).toBeTruthy();
    expect(input()).toHaveProperty('value', 'How many guests are coming?');
  });

  it.each([
    { ...EVENT, id: 'e2' },
    { ...EVENT, organisationId: 'org_2' },
    { ...EVENT, id: 'e2', organisationId: 'org_2' },
  ])('starts hidden on event $id in $organisationId even after On', async (next) => {
    const { promise, resolve } = holdSwitch();
    const read = vi.fn(() => promise).mockResolvedValueOnce(json({ on: true, ownerChanges: true }));
    answering({ [SWITCH]: read, 'GET /api/orgs/org_2/assistant': read });
    const view = open('overview');
    await screen.findByRole('button', { name: 'Assistant' });

    view.moveTo('overview', next);
    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();

    await act(async () => resolve(json({ on: false, ownerChanges: true })));
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
  });

  it('ignores an On reply from the event that was left', async () => {
    const { promise, resolve } = holdSwitch();
    answering({
      [SWITCH]: () => promise,
      'GET /api/orgs/org_2/assistant': () => json({ on: false, ownerChanges: true }),
    });
    const view = open('overview');
    view.moveTo('overview', { ...EVENT, id: 'e2', organisationId: 'org_2' });

    await act(async () => resolve(json({ on: true, ownerChanges: true })));
    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
  });
});

describe('the assistant panel beside an event area (sc-3982)', () => {
  it('opens beside the area as a labelled region, says it is AI every time, and closes with Esc back to its button', async () => {
    answering({});
    open();

    expect(panel()).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));

    expect(panel()).not.toBeNull();
    expect(panel()?.tagName).toBe('ASIDE');
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(button().getAttribute('aria-controls')).toBe(panel()?.id);
    expect(screen.getByText(AI_LINE)).toBeTruthy();
    expect(
      screen.getByText('I can answer questions here, but I do not draft or change anything.'),
    ).toBeTruthy();
    expect(screen.getByText('Knows: Adaeze & Tunde › Guests')).toBeTruthy();
    expect(document.activeElement).toBe(input());
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button());

    fireEvent.click(button());
    expect(screen.getByText(AI_LINE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close the assistant' }));
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('follows the area in its Knows line and keeps the conversation', async () => {
    answering({ [CHAT]: () => answer('Twelve guests.', ['28 unseated guests']) });
    const view = open('guests');
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('How many?');
    await screen.findByText('Twelve guests.');

    view.moveTo('schedule');

    expect(screen.getByText('Knows: Adaeze & Tunde › Schedule')).toBeTruthy();
    expect(screen.getByText('Twelve guests.')).toBeTruthy();
  });

  it('sends nothing for an empty or spaces-only question', async () => {
    const sent = answering({});
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));

    expect((ask() as HTMLButtonElement).disabled).toBe(true);
    type('  \n  ');
    expect((ask() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(sent.filter((one) => one.line === CHAT)).toHaveLength(0);
  });

  it('asks with the conversation and what it may read, and shows Looked at exactly as the server sent it', async () => {
    const sent = answering({
      [CHAT]: () =>
        answer('Three tables have room.', ['28 unseated guests', '3 tables with space']),
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));

    expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
    send('Who still needs a seat?');

    await screen.findByText('Three tables have room.');
    expect(screen.getByText('Looked at:').parentElement?.textContent).toBe(
      'Looked at: 28 unseated guests · , 3 tables with space',
    );
    const body = sent.find((one) => one.line === CHAT)?.body as Record<string, unknown>;
    expect(body.context).toBe('organiser');
    expect(body.messages).toEqual([{ role: 'user', content: 'Who still needs a seat?' }]);
    expect(body.resources).toEqual(['soirely://events/e1', 'soirely://events/e1/guests']);
    expect(typeof body.sessionId).toBe('string');
    expect(body).not.toHaveProperty('tools');
    expect(screen.getByRole('status', { hidden: true }).textContent).toBe(
      'Three tables have room. Looked at: 28 unseated guests · 3 tables with space',
    );
  });

  it('says Looked at: nothing from this event for an empty list, and names guests or one the person cannot see', async () => {
    answering({
      [CHAT]: () =>
        answer('g7 and g12 have a nut allergy.', [], {
          g7: { guestId: 'x', name: 'Lucas Moreau' },
        }),
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who has a nut allergy?');

    expect((await screen.findByText('Lucas Moreau')).className).toBe('ap-guest');
    expect(screen.getByText('a guest you can’t see').className).toBe('ap-unseen');
    expect(screen.getByText('nothing from this event')).toBeTruthy();
  });

  it('starts again from the header, back to the empty panel with focus in the input, changing nothing in the event', async () => {
    const sent = answering({ [CHAT]: () => answer('Yes.') });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Is it on?');
    await screen.findByText('Yes.');
    const asked = sent.length;

    fireEvent.click(screen.getByRole('button', { name: 'Start again' }));

    expect(screen.queryByText('Yes.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
    expect(document.activeElement).toBe(input());
    expect(sent.slice(asked).filter((one) => one.line !== SWITCH)).toHaveLength(0);
  });

  it('keeps the question on Busy, with Try again', async () => {
    let busy = true;
    answering({ [CHAT]: () => (busy ? problem('assistant_busy', 503) : answer('Done.')) });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who is late?');

    await screen.findByText('The assistant is busy right now. Your question has been kept.');
    expect((input() as HTMLTextAreaElement).value).toBe('Who is late?');
    busy = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await screen.findByText('Done.');
  });

  it('holds Try again after a 429 until Retry-After has passed, then enables it by itself', async () => {
    answering({ [CHAT]: () => problem('too_many_attempts', 429, { 'Retry-After': '1' }) });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who is late?');

    await screen.findByText('The assistant is busy right now. Your question has been kept.');
    const again = screen.getByRole('button', { name: 'Try again' }) as HTMLButtonElement;
    expect(again.disabled).toBe(true);
    await waitFor(
      () =>
        expect(
          (screen.getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled,
        ).toBe(false),
      { timeout: 2500 },
    );
  });

  it('says Refused with no Try again, the question back in the input and not in the conversation', async () => {
    answering({ [CHAT]: () => problem('assistant_refused', 422) });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Write me a poem');

    await screen.findByText('The assistant cannot answer that.');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect((input() as HTMLTextAreaElement).value).toBe('Write me a poem');
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('says Could not answer on a 500, with Try again enabled at once', async () => {
    answering({ [CHAT]: () => problem('internal_error', 500) });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who is late?');

    await screen.findByText('The assistant could not answer. Your question has been kept.');
    expect((screen.getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('shows the button disabled with its line once an answer says the assistant is unavailable', async () => {
    answering({ [CHAT]: () => problem('assistant_unavailable', 503) });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who is late?');

    await waitFor(() => expect(panel()).toBeNull());
    expect((button() as HTMLButtonElement).disabled).toBe(true);
    const line = screen.getByText('The assistant is not available right now.');
    expect(button().getAttribute('aria-describedby')).toBe(line.id);
  });

  it('hides the button when an answer says the assistant is off', async () => {
    const sent = answering({ [CHAT]: () => problem('assistant_off', 403) });
    open();
    await waitFor(() => expect(sent.some((one) => one.line === SWITCH)).toBe(true));
    await act(() => Promise.resolve());
    fireEvent.click(button());
    send('Who is late?');

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull());
    expect(panel()).toBeNull();
  });

  it('disables Ask offline and keeps the typed question', async () => {
    answering({});
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    type('Who is late?');

    expect(screen.getByText('You are offline. Your question has been kept.')).toBeTruthy();
    expect((ask() as HTMLButtonElement).disabled).toBe(true);
    expect((input() as HTMLTextAreaElement).value).toBe('Who is late?');
    online.mockRestore();
  });

  it('replaces the input with Start again once the conversation holds 200 messages', async () => {
    answering({});
    const turn = { question: 'q', answer: 'a', lookedAt: [], names: {} };
    localStorage.setItem(
      'soirely:assistant:u1:e1',
      JSON.stringify({ sessionId: 's1', turns: Array.from({ length: 100 }, () => turn) }),
    );
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));

    expect(screen.getByText('This conversation is full. Start again to ask more.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    const startAgain = screen.getAllByRole('button', { name: 'Start again' }).at(-1);
    expect(document.activeElement).toBe(startAgain);

    fireEvent.click(startAgain as HTMLElement);
    expect(document.activeElement).toBe(input());
  });

  it('opens a kept conversation on its latest turn, and again after it is closed', async () => {
    const restore = scrolling();
    try {
      answering({});
      const turns = Array.from({ length: 9 }, (_, at) => ({
        question: `Question ${at + 1}`,
        answer: 'a',
        lookedAt: [],
        names: {},
      }));
      localStorage.setItem('soirely:assistant:u1:e1', JSON.stringify({ sessionId: 's1', turns }));
      open();
      fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
      expect(body().scrollTop).toBe(FOOT);

      fireEvent.keyDown(input(), { key: 'Escape' });
      fireEvent.click(button());
      expect(body().scrollTop).toBe(FOOT);
    } finally {
      restore();
    }
  });

  it.each([
    ['scrolled up', 200, 200],
    ['at the foot', FOOT, FOOT],
  ])('leaves a reader %s where they are when a question is refused', async (_, at, stays) => {
    const restore = scrolling();
    try {
      let refuse: (reply: Response) => void = () => {};
      const held = new Promise<Response>((resolve) => {
        refuse = resolve;
      });
      answering({ [CHAT]: () => held as unknown as Response });
      const turns = Array.from({ length: 9 }, (_, n) => ({
        question: `Question ${n + 1}`,
        answer: 'a',
        lookedAt: [],
        names: {},
      }));
      localStorage.setItem('soirely:assistant:u1:e1', JSON.stringify({ sessionId: 's1', turns }));
      open();
      fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
      send('Who still needs a seat?');
      await settled();

      body().scrollTop = at;
      fireEvent.scroll(body());
      refuse(problem('assistant_busy', 503));
      await waitFor(() => expect(body().textContent).not.toContain('Who still needs a seat?'));
      await settled();

      expect(body().scrollTop).toBe(stays);
    } finally {
      restore();
    }
  });
});

describe('answers that appear as they are written (sc-3988)', () => {
  it('leaves a person who scrolled up where they are while the answer streams, and moves them for a new question', async () => {
    const restore = scrolling();
    try {
      const streams = [streaming(), streaming()];
      const replies = streams.map((one) => one.response);
      answering({ [CHAT]: () => replies.shift() as Response });
      open();
      fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
      send('Who still needs a seat?');
      streams[0]?.write('text', { text: 'Three tables ', references: {} });
      await screen.findByText(/Three tables/);
      await settled();
      expect(body().scrollTop).toBe(FOOT);

      body().scrollTop = 200;
      fireEvent.scroll(body());
      streams[0]?.write('text', { text: 'have room.', references: {} });
      await screen.findByText(/have room/);
      streams[0]?.end();
      await waitFor(() => expect(ask()).toBeTruthy());
      await settled();
      expect(body().scrollTop).toBe(200);

      send('Is it on?');
      await settled();
      expect(body().scrollTop).toBe(FOOT);
    } finally {
      restore();
    }
  });

  it('asks for a stream, writes the answer as it arrives with Stop in Ask’s place, and announces it once, on done', async () => {
    const stream = streaming();
    const sent = answering({ [CHAT]: () => stream.response });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who still needs a seat?');

    expect(stop()).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask' })).toBeNull();
    await waitFor(() =>
      expect(sent.find((one) => one.line === CHAT)?.accept).toBe('text/event-stream'),
    );

    stream.write('text', { text: 'Three tables ', references: {} });
    stream.write('text', {
      text: 'and g7 ',
      references: { g7: { guestId: 'x', name: 'Lucas Moreau' } },
    });
    const writing = await screen.findByText(/Three tables/);
    expect(writing.closest('[aria-busy]')?.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByText('Lucas Moreau').className).toBe('ap-guest');
    expect(screen.queryByText('Looked at:')).toBeNull();
    expect(spoken()).toBe('');

    stop().focus();
    stream.write('text', { text: 'have room.', references: {} });
    stream.write('looked_at', { lookedAt: ['3 tables with space'], resources: [] });
    stream.write('usage', { inputTokens: 1, outputTokens: 1 });
    stream.write('done', {
      text: 'Three tables and g7 have room.',
      references: { g7: { guestId: 'x', name: 'Lucas Moreau' } },
      interactionId: 'i1',
    });
    stream.end();

    await screen.findByText('Looked at:');
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(ask()).toBeTruthy();
    expect(document.activeElement).toBe(input());
    expect(document.querySelector('[aria-busy]')).toBeNull();
    expect(spoken()).toBe(
      'Three tables and Lucas Moreau have room. Looked at: 3 tables with space',
    );
  });

  it('Stop closes the stream, keeps what was shown marked Stopped, and gives focus to the input', async () => {
    const stream = streaming();
    const sent = answering({ [CHAT]: () => stream.response });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who still needs a seat?');
    stream.write('text', { text: 'Three tables ', references: {} });
    await screen.findByText(/Three tables/);

    stop().focus();
    fireEvent.click(stop());

    expect(sent.find((one) => one.line === CHAT)?.signal?.aborted).toBe(true);
    expect(screen.getByText('Three tables')).toBeTruthy();
    expect(screen.getByText('Stopped', { selector: '.ap-ended' })).toBeTruthy();
    expect(screen.queryByText('Looked at:')).toBeNull();
    expect(document.activeElement).toBe(input());
    expect(ask()).toBeTruthy();
    expect(spoken()).toBe('Stopped');
  });

  it('keeps a question stopped before any text, marked Stopped, and sends no empty answer back', async () => {
    const replies = [streaming().response, answer('Yes.')];
    const sent = answering({ [CHAT]: () => replies.shift() as Response });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who still needs a seat?');
    fireEvent.click(stop());

    expect(screen.getByText('Who still needs a seat?')).toBeTruthy();
    expect(screen.getByText('Stopped', { selector: '.ap-ended' })).toBeTruthy();
    expect((input() as HTMLTextAreaElement).value).toBe('');

    send('Is it on?');
    await screen.findByText('Yes.');
    expect(
      (sent.filter((one) => one.line === CHAT).at(-1)?.body as { messages: unknown }).messages,
    ).toEqual([
      { role: 'user', content: 'Who still needs a seat?' },
      { role: 'user', content: 'Is it on?' },
    ]);
  });

  it('says a stream that drops was cut off, keeps its text, and Try again asks the same question as a new turn', async () => {
    const stream = streaming();
    const replies = [stream.response, answer('Three tables have room.')];
    const sent = answering({ [CHAT]: () => replies.shift() as Response });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who still needs a seat?');
    stream.write('text', { text: 'Three tables ', references: {} });
    stream.end();

    await screen.findByText('The answer was cut off.', { selector: '.ap-cut > p' });
    expect(screen.getByText('Three tables')).toBeTruthy();
    expect(spoken()).toBe('The answer was cut off.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await screen.findByText('Three tables have room.');
    expect(screen.getAllByText('Who still needs a seat?')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(
      (sent.filter((one) => one.line === CHAT).at(-1)?.body as { messages: unknown[] }).messages.at(
        -1,
      ),
    ).toEqual({
      role: 'user',
      content: 'Who still needs a seat?',
    });
  });

  it('holds Try again offline, described by the offline line, and gives it back with the connection', async () => {
    const stream = streaming();
    answering({ [CHAT]: () => stream.response });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Who still needs a seat?');
    stream.end();
    await screen.findByText('The answer was cut off.', { selector: '.ap-cut > p' });

    online.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    const again = screen.getByRole('button', { name: 'Try again' }) as HTMLButtonElement;
    expect(again.disabled).toBe(true);
    expect(document.getElementById(again.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'You are offline. Your question has been kept.',
    );

    online.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect((screen.getByRole('button', { name: 'Try again' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    online.mockRestore();
  });

  describe('Try again on a cut-off turn that gets no stream (sc-165763)', () => {
    const tryAgains = () => screen.getAllByRole('button', { name: 'Try again' });
    const cutOff = async (replies: (() => Response)[]) => {
      const stream = streaming();
      const queue = [() => stream.response, ...replies];
      const sent = answering({ [CHAT]: () => (queue.shift() as () => Response)() });
      open();
      fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
      send('Who still needs a seat?');
      stream.write('text', { text: 'Three tables ', references: {} });
      stream.end();
      await screen.findByText('The answer was cut off.', { selector: '.ap-cut > p' });

      return sent;
    };

    it('leaves an empty input empty, the cut-off turn as it was and no new turn', async () => {
      await cutOff([() => problem('assistant_refused', 422)]);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

      await screen.findByText('The assistant cannot answer that.');
      expect((input() as HTMLTextAreaElement).value).toBe('');
      expect(screen.getAllByText('Who still needs a seat?')).toHaveLength(1);
      expect(screen.getByText('The answer was cut off.', { selector: '.ap-cut > p' })).toBeTruthy();
      expect(tryAgains()).toHaveLength(1);
    });

    it('keeps what was typed word for word', async () => {
      await cutOff([() => problem('internal_error', 500)]);
      type('And the  tables? ');
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

      await screen.findByText('The assistant could not answer. Your question has been kept.');
      expect((input() as HTMLTextAreaElement).value).toBe('And the  tables? ');
    });

    it('shows Busy and Could not answer with no Try again of their own, the turn’s enabled', async () => {
      await cutOff([() => problem('assistant_busy', 503), () => problem('internal_error', 500)]);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await screen.findByText('The assistant is busy right now. Your question has been kept.');
      expect(tryAgains()).toHaveLength(1);
      expect((tryAgains()[0] as HTMLButtonElement).disabled).toBe(false);
      expect(tryAgains()[0]!.closest('.ap-notice')).toBeNull();

      fireEvent.click(tryAgains()[0]!);
      await screen.findByText('The assistant could not answer. Your question has been kept.');
      expect(tryAgains()).toHaveLength(1);
      expect(tryAgains()[0]!.closest('.ap-notice')).toBeNull();
    });

    it('holds the turn’s Try again after a 429 until Retry-After, then enables it by itself', async () => {
      await cutOff([() => problem('too_many_attempts', 429, { 'Retry-After': '1' })]);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

      await screen.findByText('The assistant is busy right now. Your question has been kept.');
      expect(tryAgains()).toHaveLength(1);
      expect(tryAgains()[0]!.closest('.ap-notice')).toBeNull();
      expect((tryAgains()[0] as HTMLButtonElement).disabled).toBe(true);
      await waitFor(() => expect((tryAgains()[0] as HTMLButtonElement).disabled).toBe(false), {
        timeout: 2500,
      });
    });

    it('lets Busy after a 429 end the hold at once, both Try agains enabled', async () => {
      await cutOff([
        () => problem('too_many_attempts', 429, { 'Retry-After': '30' }),
        () => problem('assistant_busy', 503),
      ]);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await screen.findByText('The assistant is busy right now. Your question has been kept.');
      expect((tryAgains()[0] as HTMLButtonElement).disabled).toBe(true);

      send('Anyone else?');
      await waitFor(() => expect(tryAgains()).toHaveLength(2));
      for (const one of tryAgains()) expect((one as HTMLButtonElement).disabled).toBe(false);
    });

    it('ends qa3’s sequence with an empty input and exactly one new turn', async () => {
      const sent = await cutOff([
        () => {
          throw new TypeError('Failed to fetch');
        },
        () => answer('Three tables have room.'),
      ]);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await screen.findByText('The assistant could not answer. Your question has been kept.');
      expect((input() as HTMLTextAreaElement).value).toBe('');

      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await screen.findByText('Three tables have room.');
      expect((input() as HTMLTextAreaElement).value).toBe('');
      expect(screen.getAllByText('Who still needs a seat?')).toHaveLength(2);
      expect(sent.filter((one) => one.line === CHAT)).toHaveLength(3);
    });

    it('still gives a question asked with Ask back to the input, with its own Try again', async () => {
      await cutOff([() => problem('assistant_busy', 503)]);
      send('Anyone else?');

      await screen.findByText('The assistant is busy right now. Your question has been kept.');
      expect((input() as HTMLTextAreaElement).value).toBe('Anyone else?');
      expect(tryAgains().some((one) => one.closest('.ap-notice') != null)).toBe(true);
    });
  });

  it('treats an error event as the refusal it carries', async () => {
    const stream = streaming();
    answering({ [CHAT]: () => stream.response });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Write me a poem');
    stream.write('error', {
      type: 'https://soirely.com/errors/assistant_refused',
      title: 'assistant_refused',
      status: 422,
    });
    stream.end();

    await screen.findByText('The assistant cannot answer that.');
    expect((input() as HTMLTextAreaElement).value).toBe('Write me a poem');
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('takes away the text already shown when an error event follows it', async () => {
    const stream = streaming();
    answering({ [CHAT]: () => stream.response });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Write me a poem');
    stream.write('text', { text: 'Roses are ', references: {} });
    await screen.findByText(/Roses are/);

    stream.write('error', {
      type: 'https://soirely.com/errors/assistant_refused',
      title: 'assistant_refused',
      status: 422,
    });
    stream.end();

    await screen.findByText('The assistant cannot answer that.');
    expect(screen.queryByText(/Roses are/)).toBeNull();
    expect((input() as HTMLTextAreaElement).value).toBe('Write me a poem');
    expect(screen.queryByRole('listitem')).toBeNull();
  });
});

describe('Overview asks where the event stands (sc-3992)', () => {
  const OWNER = [
    'events.read',
    'guests.read',
    'guests.manage',
    'seating.read',
    'messages.read',
    'budget.read',
  ];
  const chip = (name: string) => screen.queryByRole('button', { name });

  it('offers its two questions to a member with only events.read, and sends one when tapped', async () => {
    holding(['events.read']);
    const sent = answering({ [CHAT]: () => answer('Nothing is late.', ['no dates']) });
    open('overview');
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));

    expect(chip('Summarise where we stand')).not.toBeNull();
    expect(chip('What’s late?')).not.toBeNull();
    fireEvent.click(chip('What’s late?') as HTMLElement);

    await screen.findByText('Nothing is late.');
    const body = sent.find((one) => one.line === CHAT)?.body as Record<string, unknown>;
    expect(body.context).toBe('overview');
    expect(body.messages).toEqual([{ role: 'user', content: 'What’s late?' }]);
    expect(body.resources).toEqual(['soirely://events/e1', 'soirely://events/e1/timeline']);
    expect(chip('Summarise where we stand')).toBeNull();
  });

  it('names each of the six resources only when the person holds its permission', async () => {
    holding(OWNER);
    const owner = answering({ [CHAT]: () => answer('Fine.') });
    const view = open('overview');
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    fireEvent.click(chip('Summarise where we stand') as HTMLElement);
    await screen.findByText('Fine.');

    expect(
      (owner.find((one) => one.line === CHAT)?.body as { resources: string[] }).resources,
    ).toEqual([
      'soirely://events/e1',
      'soirely://events/e1/guests/counts',
      'soirely://events/e1/seating-numbers',
      'soirely://events/e1/timeline',
      'soirely://events/e1/messages/counts',
      'soirely://events/e1/budget/totals',
    ]);
    view.unmount();
    vi.restoreAllMocks();
    localStorage.clear();

    holding(['events.read', 'guests.read']);
    const member = answering({ [CHAT]: () => answer('Fine.') });
    open('overview');
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    fireEvent.click(chip('Summarise where we stand') as HTMLElement);
    await screen.findByText('Fine.');

    expect(
      (member.find((one) => one.line === CHAT)?.body as { resources: string[] }).resources,
    ).toEqual([
      'soirely://events/e1',
      'soirely://events/e1/guests/counts',
      'soirely://events/e1/timeline',
    ]);
  });

  it('shows no chip in any other area, which asks as before', async () => {
    holding(OWNER);
    const sent = answering({ [CHAT]: () => answer('Fine.') });
    open('guests');
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));

    expect(chip('Summarise where we stand')).toBeNull();
    send('How many?');
    await screen.findByText('Fine.');
    const body = sent.find((one) => one.line === CHAT)?.body as Record<string, unknown>;
    expect(body.context).toBe('organiser');
    expect(body.resources).toEqual(['soirely://events/e1', 'soirely://events/e1/guests']);
  });

  it('renders a link to All dates and to Guests as links', async () => {
    answering({
      [CHAT]: () =>
        answer(
          '- Dates: 2 overdue, in [All dates](/app/events/e1/dates).\n- Replies: 71 coming, in [Guests](/app/events/e1/guests).',
        ),
    });
    open('overview');
    fireEvent.click(await screen.findByRole('button', { name: 'Assistant' }));
    send('Where do we stand?');

    const dates = await screen.findByRole('link', { name: 'All dates' });
    expect(dates.getAttribute('href')).toBe('/app/events/e1/dates');
    expect(screen.getByRole('link', { name: 'Guests' }).getAttribute('href')).toBe(
      '/app/events/e1/guests',
    );
  });
});
