import type { OrganisationEvent } from '@soirely/api-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';

import type { NavArea } from '../../../components/eventSideAreas.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { AssistantPanel, AssistantProvider, AssistantTop } from './AssistantPanel.tsx';
import { useShowEvent } from './EventNav.tsx';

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
    organisations: [organisation],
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

function problem(code: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status }),
    { status, headers: { 'Content-Type': 'application/problem+json', ...headers } },
  );
}

function answer(text: string, lookedAt: string[] = [], references = {}): Response {
  return json({
    success: true,
    data: {
      text,
      toolCall: null,
      usage: { inputTokens: 1, outputTokens: 1 },
      resources: [],
      lookedAt,
      references,
      interactionId: 'i1',
    },
  });
}

function answering(answers: Record<string, (body: unknown) => Response>) {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    sent.push({ line, body });
    const reply =
      answers[line] ?? (line === SWITCH ? () => json({ on: true, ownerChanges: true }) : null);
    if (reply == null) throw new TypeError('Failed to fetch');

    return reply(body);
  });

  return sent;
}

function Area({ area }: { area: NavArea }) {
  useShowEvent('e1', shownEvent);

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
  const view = render(
    <MemoryRouter>
      <AssistantProvider eventId="e1">
        <Area area={area} />
      </AssistantProvider>
    </MemoryRouter>,
  );

  return {
    ...view,
    moveTo: (next: NavArea) =>
      view.rerender(
        <MemoryRouter>
          <AssistantProvider eventId="e1">
            <Area area={next} />
          </AssistantProvider>
        </MemoryRouter>,
      ),
  };
}

const button = () => screen.getByRole('button', { name: 'Assistant' });
const panel = () => screen.queryByRole('complementary', { name: 'Assistant' });
const input = () => screen.getByRole('textbox', { name: 'Ask about this event' });
const ask = () => screen.getByRole('button', { name: 'Ask' });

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

afterEach(() => vi.restoreAllMocks());

describe('the assistant panel beside an event area (sc-3982)', () => {
  it('opens beside the area as a labelled region, says it is AI every time, and closes with Esc back to its button', async () => {
    answering({});
    open();

    expect(panel()).toBeNull();
    fireEvent.click(button());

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
    fireEvent.click(button());
    send('How many?');
    await screen.findByText('Twelve guests.');

    view.moveTo('schedule');

    expect(screen.getByText('Knows: Adaeze & Tunde › Schedule')).toBeTruthy();
    expect(screen.getByText('Twelve guests.')).toBeTruthy();
  });

  it('sends nothing for an empty or spaces-only question', () => {
    const sent = answering({});
    open();
    fireEvent.click(button());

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
    fireEvent.click(button());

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
    fireEvent.click(button());
    send('Who has a nut allergy?');

    expect((await screen.findByText('Lucas Moreau')).className).toBe('ap-guest');
    expect(screen.getByText('a guest you can’t see').className).toBe('ap-unseen');
    expect(screen.getByText('nothing from this event')).toBeTruthy();
  });

  it('starts again from the header, back to the empty panel with focus in the input, changing nothing in the event', async () => {
    const sent = answering({ [CHAT]: () => answer('Yes.') });
    open();
    fireEvent.click(button());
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
    fireEvent.click(button());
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
    fireEvent.click(button());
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
    fireEvent.click(button());
    send('Write me a poem');

    await screen.findByText('The assistant cannot answer that.');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect((input() as HTMLTextAreaElement).value).toBe('Write me a poem');
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('says Could not answer on a 500, with Try again enabled at once', async () => {
    answering({ [CHAT]: () => problem('internal_error', 500) });
    open();
    fireEvent.click(button());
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
    fireEvent.click(button());
    send('Who is late?');

    await waitFor(() => expect(panel()).toBeNull());
    expect((button() as HTMLButtonElement).disabled).toBe(true);
    const line = screen.getByText('The assistant is not available right now.');
    expect(button().getAttribute('aria-describedby')).toBe(line.id);
  });

  it('shows no button while the organisation has the assistant off', async () => {
    answering({ [SWITCH]: () => json({ on: false, ownerChanges: false }) });
    open();

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull());
    expect(screen.getByText('bell')).toBeTruthy();
  });

  it('hides the button when an answer says the assistant is off', async () => {
    answering({ [CHAT]: () => problem('assistant_off', 403) });
    open();
    fireEvent.click(button());
    send('Who is late?');

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull());
    expect(panel()).toBeNull();
  });

  it('disables Ask offline and keeps the typed question', () => {
    answering({});
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    open();
    fireEvent.click(button());
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    type('Who is late?');

    expect(screen.getByText('You are offline. Your question has been kept.')).toBeTruthy();
    expect((ask() as HTMLButtonElement).disabled).toBe(true);
    expect((input() as HTMLTextAreaElement).value).toBe('Who is late?');
    online.mockRestore();
  });

  it('replaces the input with Start again once the conversation holds 200 messages', () => {
    answering({});
    const turn = { question: 'q', answer: 'a', lookedAt: [], names: {} };
    localStorage.setItem(
      'soirely:assistant:u1:e1',
      JSON.stringify({ sessionId: 's1', turns: Array.from({ length: 100 }, () => turn) }),
    );
    open();
    fireEvent.click(button());

    expect(screen.getByText('This conversation is full. Start again to ask more.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    const startAgain = screen.getAllByRole('button', { name: 'Start again' }).at(-1);
    expect(document.activeElement).toBe(startAgain);

    fireEvent.click(startAgain as HTMLElement);
    expect(document.activeElement).toBe(input());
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
    fireEvent.click(button());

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
    fireEvent.click(button());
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
    fireEvent.click(button());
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
    fireEvent.click(button());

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
    fireEvent.click(button());
    send('Where do we stand?');

    const dates = await screen.findByRole('link', { name: 'All dates' });
    expect(dates.getAttribute('href')).toBe('/app/events/e1/dates');
    expect(screen.getByRole('link', { name: 'Guests' }).getAttribute('href')).toBe(
      '/app/events/e1/guests',
    );
  });
});
