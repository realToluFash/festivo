import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../../config.ts';
import { setLanguage } from '../../i18n/index.ts';
import { __setSessionState } from '../../session.ts';
import { atPhoneWidth, atWideWidth } from '../../test-widths.ts';
import { routes } from '../index.tsx';

const TOKEN = 'goJP8j72G8dKsdGysCtB7qA4o2SdVzDrjFodz60tDDc';
const ADAEZE = 'Chief Mrs Adaeze Okonkwo-Williams';

type Answer = { status: number; body?: unknown; retryAfter?: string };

function json({ status, body, retryAfter }: Answer): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json',
      ...(retryAfter == null ? {} : { 'Retry-After': retryAfter }),
    },
  });
}

const NO_NEEDS = {
  allergies: [] as string[],
  otherAllergy: null as string | null,
  diet: [] as string[],
  otherDiet: null as string | null,
  access: [] as string[],
  otherAccess: null as string | null,
  changed: null as object | null,
};

const PAGE = {
  guest: {
    fullName: ADAEZE,
    reply: null,
    needs: NO_NEEDS,
    places: 0,
    unnamed: [] as object[],
    companions: [] as object[],
  },
  language: { chosen: null, host: null, organisation: 'en' },
  event: {
    id: '0193f5a8-0000-7000-8000-000000000001',
    name: "Amara & Tobi's wedding",
    type: 'wedding',
    cover: null,
    hosts: ['Amara', 'Tobi'],
    startsAt: '2030-11-14T16:00:00+01:00',
    timeZone: 'Africa/Lagos',
    venue: { name: 'The Civic Centre', address: 'Ozumba Mbadiwe Ave, Victoria Island, Lagos' },
  },
  phase: 'live',
  started: false,
  onTheDay: false,
  answersOpen: true,
};

function answered(
  answer: string,
  at = '2026-10-17T14:20:00+01:00',
  places = 0,
  companions: readonly object[] = [],
) {
  return { ...PAGE, guest: { ...PAGE.guest, reply: { answer, at }, places, companions } };
}

const CHIDI = {
  id: '0193f5a8-0000-7000-8000-0000000000c1',
  fullName: 'Chidi Okonkwo-Williams',
  coming: true,
  namedByGuest: false,
  needs: NO_NEEDS,
};

const SPARE = { id: '0193f5a8-0000-7000-8000-0000000000d9', coming: true, needs: NO_NEEDS };

const WITH_PLACES = {
  ...PAGE,
  guest: { ...PAGE.guest, places: 2, companions: [CHIDI], unnamed: [SPARE] },
};

const CLOSED = {
  type: 'https://soirely.com/errors/replies_closed',
  title: 'Answers have closed.',
  status: 409,
  detail: 'Answers have closed.',
};

const BROKEN = { type: 'https://soirely.com/errors/internal_error', title: 'x', status: 500 };

const NOT_FOUND = {
  type: 'https://soirely.com/errors/not_found',
  title: 'We could not find what you asked for.',
  status: 404,
  detail: 'Not found.',
};

/** Answers each path in turn; the bodies sent are kept. */
function api(answers: Record<string, Answer[]>): { sent: { path: string; body: unknown }[] } {
  const sent: { path: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(typeof input === 'string' ? input : (input as Request).url).pathname;
    sent.push({ path, body: init?.body == null ? null : JSON.parse(String(init.body)) });
    const next = answers[path]?.shift();
    if (next == null) throw new TypeError('Failed to fetch');

    return json(next);
  });

  return { sent };
}

function open(token = TOKEN) {
  return render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`/i/${token}`] })} />,
  );
}

afterEach(async () => {
  await i18next.changeLanguage('en');
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("a guest's own link", () => {
  it.each([PAGE, answered('coming')])(
    'lets the guest send first with no messages from the hosts',
    async (page) => {
      const { sent } = api({
        '/api/guest-links/page': [
          { status: 200, body: { ...page, canWrite: true, hostMessages: [] } },
        ],
        '/api/guest-links/messages': [
          { status: 201, body: { receivedAt: '2026-12-10T10:00:00Z' } },
        ],
      });
      open();

      const messages = within(await screen.findByRole('region', { name: 'Messages' }));
      const box = messages.getByRole('textbox', { name: /Write to Amara and Tobi/u });
      const draft = 'Where should I park?';
      fireEvent.change(box, { target: { value: draft } });
      fireEvent.click(messages.getByRole('button', { name: 'Send' }));

      expect(await messages.findByText(/^Sent ·/u)).toBeTruthy();
      expect(messages.getAllByText(draft)).toHaveLength(1);
      expect(box).toHaveProperty('value', '');
      expect(sent).toContainEqual({
        path: '/api/guest-links/messages',
        body: { token: TOKEN, body: draft },
      });
    },
  );

  it('omits Messages when writing is unavailable and neither side has entries', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...PAGE, canWrite: false, hostMessages: [] } },
      ],
    });
    open();

    await screen.findByRole('heading', { name: 'You are invited' });
    expect(screen.queryByRole('region', { name: 'Messages' })).toBeNull();
  });

  it('reopens the guest’s first question above the writing box', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...PAGE,
            canWrite: true,
            guestMessages: [
              { id: 'question', at: '2026-12-10T10:00:00Z', text: 'Where should I park?' },
            ],
          },
        },
      ],
    });
    open();

    const messages = within(await screen.findByRole('region', { name: 'Messages' }));
    expect(messages.getAllByText('Where should I park?')).toHaveLength(1);
    expect(messages.getByText(/^Sent ·/u)).toBeTruthy();
    expect(messages.getByRole('textbox', { name: /Write to Amara and Tobi/u })).toHaveProperty(
      'value',
      '',
    );
  });

  it.each([
    { hostMessages: [] },
    {
      hostMessages: [
        { id: 'answer', at: '2026-12-10T10:05:00Z', kind: 'answer', text: 'Use the side door' },
      ],
    },
  ])(
    'keeps saved guest history read-only when writing is unavailable with host entries %j',
    async ({ hostMessages }) => {
      api({
        '/api/guest-links/page': [
          {
            status: 200,
            body: {
              ...PAGE,
              canWrite: false,
              guestMessages: [
                { id: 'question', at: '2026-12-10T10:00:00Z', text: 'Where should I park?' },
              ],
              hostMessages,
            },
          },
        ],
      });
      open();

      const messages = await screen.findByRole('region', { name: 'Messages' });
      expect(
        Array.from(messages.querySelectorAll('.gp-bubble'), (entry) => entry.textContent),
      ).toEqual(['Where should I park?', ...hostMessages.map(({ text }) => text)]);
      expect(within(messages).getByText(/^Sent · .* · \d{2}:\d{2}$/u)).toBeTruthy();
      expect(within(messages).queryByRole('textbox')).toBeNull();
    },
  );

  it('shows the hosts’ messages without a writing box when the page disallows writing', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...PAGE,
            canWrite: false,
            hostMessages: [
              { id: 'first', at: '2026-12-10T10:00:00Z', kind: 'message', text: 'First message' },
            ],
          },
        },
      ],
    });
    open();

    expect(await screen.findByText('First message')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: /Write to Amara and Tobi/u })).toBeNull();
  });

  it('keeps the date a message was sent with after the event moves, and leaves typed braces (sc-220073)', async () => {
    const event = {
      ...PAGE.event,
      startsAt: '2027-06-19T16:00:00+01:00',
      endsAt: '2027-06-21T00:00:00+01:00',
      timeZone: 'Europe/London',
    };
    const text = 'On \uE000date\uE001, not {date}';
    const eventDays = {
      firstDay: '2027-06-12',
      lastDay: '2027-06-13',
      timeZone: 'Europe/London',
    };
    const at = '2027-05-01T10:00:00Z';

    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...PAGE,
            event,
            hostMessages: [
              { id: 'kept', at, kind: 'message', text, eventDays },
              { id: 'unsaid', at, kind: 'message', text },
            ],
          },
        },
      ],
    });
    open();

    const messages = await screen.findByRole('region', { name: 'Messages' });
    expect(
      Array.from(messages.querySelectorAll('.gp-bubble'), (entry) => entry.textContent),
    ).toEqual([
      'On Saturday, Jun 12\u2009–\u2009Sunday, Jun 13, not {date}',
      'On Saturday, Jun 19\u2009–\u2009Sunday, Jun 20, not {date}',
    ]);
  });

  it('keeps the draft when the hosts disable writing after the page opens', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...PAGE,
            canWrite: true,
            hostMessages: [
              { id: 'first', at: '2026-12-10T10:00:00Z', kind: 'message', text: 'First message' },
            ],
          },
        },
      ],
      '/api/guest-links/messages': [{ status: 403, body: { title: 'Forbidden' } }],
    });
    open();

    const draft = 'Could I bring a friend?';
    const box = await screen.findByRole('textbox', { name: /Write to Amara and Tobi/u });
    fireEvent.change(box, { target: { value: draft } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(
      await screen.findByText('Your message wasn’t sent. Your words are still here. Try again.'),
    ).toBeTruthy();
    expect(box).toHaveProperty('value', draft);
  });

  it.each([
    [12, '120', /Try again at 12:02/u],
    [23, '3600', /Try again on .* at 00:58/u],
    [12, undefined, /Try again later/u],
  ])('keeps the draft after a 429 with Retry-After %s / %s', async (hour, retryAfter, words) => {
    const start = new Date(2026, 11, 16, hour, hour === 23 ? 58 : 0);
    vi.setSystemTime(start);
    const { sent } = api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...PAGE,
            hostMessages: [
              { id: 'first', at: '2026-12-10T10:00:00Z', kind: 'message', text: 'First message' },
            ],
          },
        },
      ],
      '/api/guest-links/messages': [
        {
          status: 429,
          body: {
            type: 'https://soirely.com/errors/too_many_attempts',
            title: 'Too many attempts',
            status: 429,
          },
          ...(retryAfter != null ? { retryAfter } : {}),
        },
      ],
    });
    open();

    const draft = '  Where should I park?';
    const box = await screen.findByRole('textbox', { name: /Write to Amara and Tobi/u });
    fireEvent.change(box, { target: { value: draft } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText(words)).toBeTruthy();
    expect(box).toHaveProperty('value', draft);
    expect(sent).toContainEqual({
      path: '/api/guest-links/messages',
      body: { token: TOKEN, body: draft.trim() },
    });
  });

  it('shows the whole invitation note before answering and groups later follow-ups with their first message', async () => {
    const note = `A line with https://example.test/guest\n\n${'x'.repeat(9900)}`;
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...PAGE,
            guestMessages: [
              { id: 'question', at: '2026-12-11T11:00:00Z', text: 'A saved guest question' },
            ],
            hostMessages: [
              { id: 'first', at: '2026-12-10T10:00:00Z', kind: 'message', text: 'First message' },
              { id: 'note', at: '2026-12-11T10:00:00Z', kind: 'invitation', text: note },
              {
                id: 'follow',
                at: '2026-12-12T10:00:00Z',
                follows: 'first',
                kind: 'message',
                text: 'Follow-up text',
              },
            ],
          },
        },
      ],
    });

    open();

    const messages = await screen.findByRole('region', { name: 'Messages' });
    expect(
      Array.from(messages.querySelectorAll('.gp-bubble'), (entry) => entry.textContent),
    ).toEqual([note, 'A saved guest question', 'First message', 'Follow-up text']);
    expect(within(messages).getByText(/^A note from Amara and Tobi/)).toBeDefined();
  });

  it('opens You are invited with their full name and the event, the token sent in the body only', async () => {
    const { sent } = api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();

    expect(await screen.findByRole('heading', { level: 1, name: 'You are invited' })).toBeDefined();
    expect(screen.getByText(ADAEZE)).toBeDefined();
    expect(screen.getByText("Amara & Tobi's wedding")).toBeDefined();
    expect(sent).toEqual([{ path: '/api/guest-links/page', body: { token: TOKEN } }]);
  });

  it('keeps the account line last before the closing line, and drops the old body', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();

    const account = await screen.findByText('You do not need an account to answer.');
    const closing = screen.getByText(
      'This invitation is for you and your family. Other guests cannot see your answer.',
    );
    expect(
      account.compareDocumentPosition(closing) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByText(/This page is yours for this event/)).toBeNull();
  });

  it('puts the way into Your messages after the account line, and opens it with the switches alone (sc-3969)', async () => {
    const { sent } = api({
      '/api/guest-links/page': [
        { status: 200, body: { ...PAGE, event: { ...PAGE.event, organisation: 'The Okafors' } } },
      ],
      '/api/your-messages': [
        {
          status: 200,
          body: {
            organisation: 'The Okafors',
            channels: {
              email: { onRecord: true, on: true },
              texts: { onRecord: false, on: false },
              whatsApp: { onRecord: false, on: false },
            },
          },
        },
      ],
    });
    open();

    const account = await screen.findByText('You do not need an account to answer.');
    const wayIn = screen.getByRole('link', { name: 'Choose how The Okafors can reach you' });
    expect(account.compareDocumentPosition(wayIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(wayIn);

    expect(await screen.findByRole('switch', { name: 'Email' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Back' })).toBeDefined();
    expect(sent.at(-1)).toEqual({ path: '/api/your-messages', body: { guestToken: TOKEN } });
  });

  it('has no way into Your messages while answers are closed (sc-3969)', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...PAGE,
            answersOpen: false,
            event: { ...PAGE.event, organisation: 'The Okafors' },
          },
        },
      ],
    });
    open();

    await screen.findByText(
      'This invitation is for you and your family. Other guests cannot see your answer.',
    );
    expect(screen.queryByText('You do not need an account to answer.')).toBeNull();
    expect(screen.queryByRole('link', { name: /can reach you/ })).toBeNull();
  });

  it('reads cover, answers, when, where and who, then the foot', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();

    const answers = await screen.findByRole('heading', { name: 'Your answer' });
    const where = screen.getByText('The Civic Centre');
    const foot = screen.getByText('You do not need an account to answer.');
    const after = (first: Node, second: Node) =>
      first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(after(screen.getByRole('heading', { level: 1 }), answers)).toBeTruthy();
    expect(after(answers, where)).toBeTruthy();
    expect(after(where, foot)).toBeTruthy();
  });

  it('draws only the cover, the answer and three rows while it loads at a phone', async () => {
    atPhoneWidth();
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}));
    const { container } = open();

    await screen.findByRole('status');
    expect(container.querySelector('.gp-skel-cover')).not.toBeNull();
    expect(container.querySelectorAll('.gp-skel-row')).toHaveLength(3);
    expect(container.querySelector('.gp-skel-details')).toBeNull();
  });

  it('adds the details beside the answer while it loads in two columns', async () => {
    atWideWidth();
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}));
    const { container } = open();

    await screen.findByRole('status');
    expect(container.querySelectorAll('.gp-skel-row')).toHaveLength(3);
    expect(container.querySelector('.gp-skel-details')).not.toBeNull();
  });

  it('names the language shown on a button that opens the four in their own names', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();

    const button = await screen.findByRole('button', { name: 'Language: English' });
    expect(screen.queryByRole('combobox')).toBeNull();
    fireEvent.click(button);

    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((item) => item.textContent)).toEqual([
      'English',
      'Español',
      'Français',
      'Português',
    ]);
    expect(items[0]?.getAttribute('aria-checked')).toBe('true');
    expect(items[2]?.getAttribute('lang')).toBe('fr');
    expect(screen.queryByText('Your language follows you to every device.')).toBeNull();

    fireEvent.keyDown(items[0] as HTMLElement, { key: 'End' });
    expect(document.activeElement).toBe(items[3]);
    fireEvent.keyDown(items[3] as HTMLElement, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
  });

  it('is marked not to be indexed and to send no referrer', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();
    await screen.findByText(ADAEZE);

    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe(
      'no-referrer',
    );
  });

  it('shows a photo cover with its description as its text alternative', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...PAGE,
            event: {
              ...PAGE.event,
              cover: {
                position: 30,
                description: 'The couple under the arch',
                sizes: [{ width: 640, url: 'https://storage.test/c/small.webp' }],
              },
            },
          },
        },
      ],
    });
    open();

    expect(
      (await screen.findByRole('img', { name: 'The couple under the arch' })).getAttribute('src'),
    ).toBe('https://storage.test/c/small.webp');
  });

  it('keeps every line in the shade, and the event’s own colour when its photo does not load', async () => {
    const reply = answered('coming');
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...reply,
            event: {
              ...PAGE.event,
              cover: {
                position: 30,
                description: 'The couple under the arch',
                sizes: [{ width: 640, url: 'https://storage.test/c/small.webp' }],
              },
            },
          },
        },
      ],
    });
    open();
    const photo = await screen.findByRole('img', { name: 'The couple under the arch' });
    const cover = photo.closest('.gp-cover') as HTMLElement;
    const lines = () =>
      ['.gp-tag', '.gp-cover-h1', '.gp-cover-guest', '.gp-cover-name', '.gp-cover-line'].map(
        (line) => cover.querySelector(`.gc-words ${line}`)?.textContent,
      );
    const before = lines();

    expect(photo.style.objectPosition).toBe('50% 30%');
    expect(before).toEqual([
      'Coming',
      'You are invited',
      ADAEZE,
      PAGE.event.name,
      expect.stringContaining('The Civic Centre'),
    ]);

    fireEvent.error(photo);

    expect(cover.classList.contains('is-photo')).toBe(false);
    expect(cover.querySelectorAll('.gp-piece')).toHaveLength(7);
    expect(lines()).toEqual(before);
  });

  it('opens This invitation link does not work for a token the API does not know', async () => {
    api({ '/api/guest-links/page': [{ status: 404, body: NOT_FOUND }] });
    open();

    expect(
      await screen.findByRole('heading', { name: 'This invitation link does not work' }),
    ).toBeDefined();
    expect(screen.queryByText(ADAEZE)).toBeNull();
  });
});

describe('Not {full name}? Tell us', () => {
  async function ask(answers: Answer[]) {
    const calls = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/wrong-person': answers,
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: `Not ${ADAEZE}? Tell us` }));

    return calls;
  }

  it('asks first, names both hosts, and thanks the person once told', async () => {
    const { sent } = await ask([{ status: 204 }]);

    expect(
      screen.getByRole('heading', {
        name: 'Tell Amara and Tobi this link reached the wrong person?',
      }),
    ).toBe(document.activeElement);
    fireEvent.click(screen.getByRole('button', { name: 'Tell them' }));

    const thanks = await screen.findByText(
      'Thank you. Amara and Tobi have been told and will look into it. You can close this page.',
    );
    expect(thanks).toBe(document.activeElement);
    expect(sent.at(-1)).toEqual({ path: '/api/guest-links/wrong-person', body: { token: TOKEN } });
    expect(screen.queryByRole('button', { name: `Not ${ADAEZE}? Tell us` })).toBeNull();
  });

  it('goes back to the card, sending nothing', async () => {
    const { sent } = await ask([]);

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));

    expect(screen.getByRole('button', { name: `Not ${ADAEZE}? Tell us` })).toBe(
      document.activeElement,
    );
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);
  });

  it('says when it was not sent, and when the link has been tried too many times', async () => {
    await ask([
      {
        status: 500,
        body: { type: 'https://soirely.com/errors/internal_error', title: 'x', status: 500 },
      },
      {
        status: 429,
        body: { type: 'https://soirely.com/errors/too_many_attempts', title: 'x', status: 429 },
      },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Tell them' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Not sent. Check your connection and try again.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Tell them' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'Too many tries from this link. Try again later.',
      ),
    );
  });
});

describe('answering', () => {
  it('offers the three answers with none marked, and says when and where with a maps link', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();

    const rows = await screen.findAllByRole('button', {
      name: /I’ll be there|I can’t|not sure yet/,
    });
    expect(rows.map((row) => row.querySelector('.gp-answer-words')?.textContent)).toEqual([
      'Yes, I’ll be there',
      'Sorry, I can’t',
      'I’m not sure yet',
    ]);
    expect(rows.every((row) => row.getAttribute('aria-pressed') == null)).toBe(true);
    expect(screen.getByText('The Civic Centre')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open in maps' }).getAttribute('href')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Ozumba+Mbadiwe+Ave%2C+Victoria+Island%2C+Lagos',
    );
  });

  it('shows the address and its link with no name, and no line with neither', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: { ...PAGE, event: { ...PAGE.event, venue: { name: null, address: 'Lekki' } } },
        },
        { status: 200, body: { ...PAGE, event: { ...PAGE.event, venue: null } } },
      ],
    });
    const first = open();
    expect(await screen.findByText('Lekki')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open in maps' })).toBeDefined();
    first.unmount();

    open();
    await screen.findByText(ADAEZE);
    expect(screen.queryByRole('link', { name: 'Open in maps' })).toBeNull();
  });

  it("shows the host's arrival note under the address as typed, alone with no venue, and not on a paused page (sc-24385)", async () => {
    const note = 'Use the side gate.\nDoors open at 17:30.';
    const markup = '<b>Gate 2</b> <script>alert(1)</script>';
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...PAGE, event: { ...PAGE.event, arrivalNote: note } } },
        {
          status: 200,
          body: { ...PAGE, event: { ...PAGE.event, venue: null, arrivalNote: markup } },
        },
        {
          status: 200,
          body: { ...PAGE, phase: 'paused', event: { ...PAGE.event, arrivalNote: note } },
        },
      ],
    });
    const first = open();
    const shown = await screen.findByText(/Use the side gate\./);
    expect(shown.textContent).toBe(note);
    expect(shown.closest('.gp-where')?.textContent).toContain('The Civic Centre');
    first.unmount();

    const second = open();
    const alone = await screen.findByText(markup);
    expect(alone.querySelector('b, script')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open in maps' })).toBeNull();
    second.unmount();

    open();
    await screen.findByText(ADAEZE);
    expect(screen.queryByText(/Use the side gate\./)).toBeNull();
  });

  it('records Sorry, I can’t in one tap and greets the guest by their full name', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 200, body: answered('notComing') }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Sorry, I can’t' }));

    const greeting = await screen.findByRole('heading', { name: `We’ll miss you, ${ADAEZE}.` });
    expect(greeting).toBe(document.activeElement);
    expect(screen.getByText(/You answered Not coming on/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Change my answer' })).toBeDefined();
    expect(sent.at(-1)).toEqual({
      path: '/api/guest-links/reply',
      body: { token: TOKEN, answer: 'notComing' },
    });
  });

  it('tells a guest with companions that they won’t be coming either', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...PAGE, guest: { ...PAGE.guest, places: 2 } } },
      ],
      '/api/guest-links/reply': [{ status: 200, body: answered('notComing', undefined, 2) }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Sorry, I can’t' }));

    expect(await screen.findByText('Your companions won’t be coming either.')).toBeDefined();
  });

  it('records I’m not sure yet in one tap', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 200, body: answered('maybe') }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'I’m not sure yet' }));

    expect(
      await screen.findByRole('heading', { name: `Thanks for letting us know, ${ADAEZE}.` }),
    ).toBeDefined();
  });

  it('takes Yes to Check and send, sending nothing until Send my answer', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 200, body: answered('coming') }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));

    expect(screen.getByRole('heading', { name: 'Anything the kitchen must know?' })).toBe(
      document.activeElement,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));

    expect(screen.getByRole('heading', { name: 'Check and send' })).toBe(document.activeElement);
    expect(screen.getByText('Coming')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDefined();
    expect(screen.queryByText(/Step/)).toBeNull();
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({ token: TOKEN, answer: 'coming' });
  });

  it('goes back from Check and send to the three answers', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change your answer' }));

    expect(screen.getByRole('button', { name: 'Yes, I’ll be there' })).toBe(document.activeElement);
  });

  it('asks Who’s coming with you? after Yes for a guest with places, sending nothing yet', async () => {
    const { sent } = api({ '/api/guest-links/page': [{ status: 200, body: WITH_PLACES }] });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));

    expect(screen.getByRole('heading', { name: 'Who’s coming with you?' })).toBe(
      document.activeElement,
    );
    expect(
      screen.getByText('Amara and Tobi have saved places for you and up to 2 others.'),
    ).toBeDefined();
    expect(screen.getByText('That’s you')).toBeDefined();
    expect(screen.getByText('Named on your invitation')).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Chidi Okonkwo-Williams is coming' }).ariaPressed,
    ).toBe('true');
    expect(screen.getByRole('button', { name: 'Add a name for Your guest 2' })).toBeDefined();
    expect(screen.getByText('No name yet')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Your guest 2 is coming' }).ariaPressed).toBe('true');
    expect(screen.queryByRole('button', { name: /Add someone/ })).toBeNull();
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);
  });

  it('says one host has saved the places, not have (sc-47095)', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: { ...WITH_PLACES, event: { ...WITH_PLACES.event, hosts: ['Funmi'] } },
        },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));

    expect(screen.getByText('Funmi has saved places for you and up to 2 others.')).toBeDefined();
  });

  it('leaves a place unnamed on Done with nothing typed, and refuses a companion’s name cleared, saying why on the button (sc-48740)', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: WITH_PLACES }] });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a name for Your guest 2' }));

    expect(screen.getByLabelText('Their name')).toBe(document.activeElement);
    expect((screen.getByLabelText('Their name') as HTMLInputElement).value).toBe('');

    fireEvent.change(screen.getByLabelText('Their name'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(screen.queryByLabelText('Their name')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Type their name' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add a name for Your guest 2' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Change Chidi Okonkwo-Williams’s name' }));
    fireEvent.change(screen.getByLabelText('Their name'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(screen.getByRole('button', { name: 'Type their name' })).toBeDefined();
    expect(screen.getByLabelText('Their name').getAttribute('aria-invalid')).toBe('true');
  });

  it('keeps Not sure yet on the cover while the guest changes to Coming with companions', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: answered('maybe', undefined, 2, [CHIDI]) }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    fireEvent.click(screen.getByRole('button', { name: /Yes, I’ll be there/ }));

    expect(screen.getByRole('heading', { name: 'Who’s coming with you?' })).toBeDefined();
    expect(document.querySelector('.gp-tag')?.textContent).toBe('?Not sure yet');
  });

  it('sends every place by its id with Send my answer: a toggle, a rename and a place named (sc-48740)', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: WITH_PLACES }],
      '/api/guest-links/reply': [
        {
          status: 200,
          body: answered('coming', undefined, 2, [
            { ...CHIDI, fullName: 'Chidi Okonkwo', coming: false, namedByGuest: true },
            {
              id: SPARE.id,
              fullName: 'Nneka Okonkwo-Williams',
              coming: true,
              namedByGuest: true,
              needs: NO_NEEDS,
            },
          ]),
        },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change Chidi Okonkwo-Williams’s name' }));
    fireEvent.change(screen.getByLabelText('Their name'), { target: { value: 'Chidi Okonkwo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chidi Okonkwo is coming' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a name for Your guest 2' }));
    fireEvent.change(screen.getByLabelText('Their name'), {
      target: { value: ' Nneka Okonkwo-Williams ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(screen.getAllByText('Named by you')).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: 'Nneka Okonkwo-Williams is coming' }).ariaPressed,
    ).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));

    expect(screen.getByRole('heading', { name: 'Check and send' })).toBe(document.activeElement);
    expect(screen.getByText('You and Nneka Okonkwo-Williams · 2 people')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({
      token: TOKEN,
      answer: 'coming',
      companions: [
        { id: CHIDI.id, fullName: 'Chidi Okonkwo', coming: false },
        { id: SPARE.id, fullName: 'Nneka Okonkwo-Williams', coming: true },
      ],
    });
    expect(screen.getByText('You and Nneka Okonkwo-Williams · 2 people')).toBeDefined();
  });

  it('goes back from Check and send to the kitchen step, to Who’s coming with you?, then to the answers', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: WITH_PLACES }] });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.getByRole('heading', { name: 'Anything the kitchen must know?' })).toBe(
      document.activeElement,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.getByRole('heading', { name: 'Who’s coming with you?' })).toBe(
      document.activeElement,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.getByRole('button', { name: 'Yes, I’ll be there' })).toBe(document.activeElement);
  });

  it('says a Yes left part-way was not sent on a return in the same browser, with nothing marked', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: PAGE },
        { status: 200, body: PAGE },
      ],
    });
    const first = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    first.unmount();

    open();

    expect(await screen.findByText(i18next.t('guest.unsent'))).toBeDefined();
    expect(screen.getByRole('button', { name: 'Yes, I’ll be there' })).toBeDefined();
  });

  it('comes back to a recorded answer unchanged, with no notice, after a change left part-way', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: answered('maybe') },
        { status: 200, body: answered('maybe') },
      ],
    });
    const first = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    fireEvent.click(screen.getByRole('button', { name: /Yes, I’ll be there/ }));
    first.unmount();

    open();

    expect(
      await screen.findByRole('heading', { name: `Thanks for letting us know, ${ADAEZE}.` }),
    ).toBeDefined();
    expect(screen.queryByText(i18next.t('guest.unsent'))).toBeNull();
  });

  it('keeps Check and send as it was when the answer could not be sent, and sends again', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [
        { status: 500, body: BROKEN },
        { status: 200, body: answered('coming') },
      ],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect((await screen.findByRole('alert')).textContent).toBe(i18next.t('guest.notSent'));
    expect(screen.queryByText(/See you there/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));
    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
  });

  it('says a one-tap answer was not sent and records nothing on screen', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 500, body: BROKEN }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'I’m not sure yet' }));

    expect((await screen.findByRole('alert')).textContent).toBe(i18next.t('guest.notSentTap'));
    expect(screen.queryByText(/Thanks for letting us know/)).toBeNull();
  });
});

describe('changing an answer', () => {
  it('shows the answer given, then the three with the current one marked', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: answered('coming') }],
      '/api/guest-links/reply': [
        { status: 200, body: answered('notComing', '2026-10-19T10:00:00+01:00') },
      ],
    });
    open();

    expect(await screen.findByText(/You answered Coming on/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }));

    expect(screen.getByRole('heading', { name: 'Your new answer' })).toBe(document.activeElement);
    expect(
      screen.getByRole('button', { name: /Yes, I’ll be there/ }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      screen.getByRole('button', { name: 'Sorry, I can’t' }).getAttribute('aria-pressed'),
    ).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Sorry, I can’t' }));
    expect(
      await screen.findByRole('heading', { name: `We’ll miss you, ${ADAEZE}.` }),
    ).toBeDefined();
  });

  it('says nothing changed when the same answer is sent again', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: answered('maybe') }],
      '/api/guest-links/reply': [{ status: 200, body: answered('maybe') }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    fireEvent.click(screen.getByRole('button', { name: /I’m not sure yet/ }));

    expect(
      await screen.findByText('You’re already down as Not sure yet. Nothing has changed.'),
    ).toBeDefined();
  });

  it('shows a reply a host recorded as theirs, naming only the recorder, until they answer themselves (sc-3787)', async () => {
    const recorded = answered('coming');
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...recorded,
            guest: {
              ...recorded.guest,
              reply: { ...recorded.guest.reply, recordedBy: 'Folake Adeyemi' },
            },
          },
        },
      ],
      '/api/guest-links/reply': [
        { status: 200, body: answered('notComing', '2026-10-19T10:00:00+01:00') },
      ],
    });
    open();

    expect(await screen.findByRole('heading', { name: 'Your answer is Coming.' })).toBeDefined();
    expect(
      screen.getByText(
        /^Folake Adeyemi recorded this answer for you on .*If it isn’t right, change it here\.$/u,
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sorry, I can’t' }));

    expect(
      await screen.findByRole('heading', { name: `We’ll miss you, ${ADAEZE}.` }),
    ).toBeDefined();
    expect(screen.queryByText(/recorded this answer for you/u)).toBeNull();
  });

  it('keeps the answer with Keep my answer', async () => {
    const { sent } = api({ '/api/guest-links/page': [{ status: 200, body: answered('coming') }] });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep my answer' }));

    expect(screen.getByRole('button', { name: 'Change my answer' })).toBe(document.activeElement);
    expect(sent).toHaveLength(1);
  });
});

describe('when answers have closed', () => {
  it('shows the answer given with no buttons', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...answered('coming'), answersOpen: false } },
      ],
    });
    open();

    expect(await screen.findByRole('heading', { name: /You answered Coming on/ })).toBeDefined();
    expect(
      screen.getByText('Answers have closed. Contact your host if something has changed.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Change my answer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Yes, I’ll be there' })).toBeNull();
  });

  it('keeps the closing line and Not {name}? in the foot, without the line about answering', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: { ...PAGE, answersOpen: false } }] });
    open();

    expect(
      await screen.findByText(
        'This invitation is for you and your family. Other guests cannot see your answer.',
      ),
    ).toBeDefined();
    expect(screen.queryByText('You do not need an account to answer.')).toBeNull();
  });

  it('says You didn’t answer to a guest who never did', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: { ...PAGE, answersOpen: false } }] });
    open();

    expect(
      await screen.findByRole('heading', { name: i18next.t('guest.didNotAnswer') }),
    ).toBeDefined();
  });

  it('switches to the closed view when a send is refused 409 replies_closed', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 409, body: CLOSED }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Sorry, I can’t' }));

    expect(
      await screen.findByRole('heading', { name: i18next.t('guest.didNotAnswer') }),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Sorry, I can’t' })).toBeNull();
  });
});

describe('Reply by (sc-3780)', () => {
  const REPLY_BY = { ...PAGE, event: { ...PAGE.event, replyBy: '2030-11-10' } };
  const SHUT = {
    ...answered('coming'),
    event: REPLY_BY.event,
    answersOpen: false,
    answersClosedOn: '2030-11-10',
  };

  it('says the day to answer by while answers are open', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: REPLY_BY }] });
    open();

    expect(
      await screen.findByText(
        'Please answer by Sunday, November 10. You can change your answer any time before then.',
      ),
    ).toBeDefined();
  });

  it('says no day to answer by to a guest reopened after it', async () => {
    const reopened = { ...PAGE, event: { ...PAGE.event, replyBy: '2020-11-10' } };
    api({ '/api/guest-links/page': [{ status: 200, body: reopened }] });
    open();

    expect(await screen.findByRole('heading', { name: 'Your answer' })).toBeDefined();
    expect(screen.queryByText(/Please answer by/)).toBeNull();
  });

  it('names the day answers closed, and lets a Coming guest update the kitchen', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: SHUT }],
      '/api/guest-links/needs': [{ status: 200, body: SHUT }],
    });
    open();

    expect(
      await screen.findByText(
        'Answers closed on Sunday, November 10. Contact your host if something has changed.',
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Update what the kitchen should know' }));
    expect(
      await screen.findByText(
        'Your answer stays Coming, and who is coming with you stays the same.',
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved. The kitchen will see this.')).toBeDefined();
    expect(sent.find((one) => one.path === '/api/guest-links/needs')?.body).toMatchObject({
      token: TOKEN,
    });
  });

  it('says a host recorded the answer, without You answered', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...SHUT,
            guest: {
              ...SHUT.guest,
              reply: { answer: 'coming', at: '2026-10-17T14:20:00+01:00', recordedBy: 'Amara' },
            },
          },
        },
      ],
    });
    open();

    expect(await screen.findByRole('heading', { name: 'Your answer is Coming.' })).toBeDefined();
    expect(screen.getByText(/^Amara recorded this answer for you on /u)).toBeDefined();
  });
});

describe('when the event is paused, called off or over (sc-3591)', () => {
  const PAUSED_NOTICE =
    'This event is paused. Answers are closed. Nothing you sent has been lost, and this page will update if the event resumes.';
  const REASON = 'Answers are closed while the event is paused. Anything you sent is kept.';

  function at(phase: string, started: boolean, page: object = PAGE) {
    return { ...page, phase, started, answersOpen: false };
  }

  it('keeps the invitation’s head when paused before the start, with Change my answer off and described by its reason', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: at('paused', false, answered('coming')) }],
    });
    open();

    const notice = (await screen.findByText(PAUSED_NOTICE)).closest('[role="status"]');
    expect(notice?.getAttribute('aria-live')).toBe('polite');
    expect(notice?.textContent).toContain('Paused');
    expect(screen.getByRole('heading', { level: 1, name: 'You are invited' })).toBeDefined();
    expect(screen.getByText(ADAEZE)).toBeDefined();
    expect(screen.getByRole('heading', { name: /You answered Coming on/ })).toBeDefined();
    const change = screen.getByRole('button', { name: 'Change my answer' });
    expect(change.getAttribute('aria-disabled')).toBe('true');
    expect(
      document.getElementById(change.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe(REASON);
    fireEvent.click(change);
    expect(screen.queryByRole('button', { name: 'Yes, I’ll be there' })).toBeNull();
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);
    expect(screen.queryByText(/Answers have closed/)).toBeNull();
  });

  it('reads the notice before the cover card at a desk, where the columns sit side by side', async () => {
    atWideWidth();
    api({
      '/api/guest-links/page': [{ status: 200, body: at('paused', false, answered('coming')) }],
    });
    open();

    const notice = (await screen.findByText(PAUSED_NOTICE)).closest('[role="status"]');
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(notice?.parentElement?.classList.contains('gp-columns')).toBe(true);
    expect(notice?.compareDocumentPosition(h1)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('says You didn’t answer, paused before the start, and offers no answer', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: at('paused', false) }] });
    open();

    expect(
      await screen.findByRole('heading', { name: i18next.t('guest.didNotAnswer') }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Change my answer' }).getAttribute('aria-disabled'),
    ).toBe('true');
    expect(screen.queryByRole('button', { name: 'Sorry, I can’t' })).toBeNull();
  });

  it('shows the answer read-only when paused after the start, with no closed line', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: at('paused', true, answered('coming')) }],
    });
    open();

    expect(await screen.findByRole('heading', { name: /You answered Coming on/ })).toBeDefined();
    expect(screen.getByText(PAUSED_NOTICE)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Change my answer' })).toBeNull();
    expect(screen.queryByText(/Answers have closed/)).toBeNull();
    expect(screen.queryByText(REASON)).toBeNull();
  });

  it('leads with the event’s name once called off, with no answer and the name only in Tell us', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: at('calledOff', false, answered('coming')) }],
    });
    open();

    expect(
      await screen.findByRole('heading', { level: 1, name: "Amara & Tobi's wedding" }),
    ).toBeDefined();
    expect(
      screen.getByText(
        'This event has been called off. It will not go ahead. There is nothing you need to do.',
      ),
    ).toBeDefined();
    expect(screen.queryByText('You are invited')).toBeNull();
    expect(screen.queryByText(/You answered/)).toBeNull();
    expect(screen.queryByText('Coming')).toBeNull();
    expect(screen.queryByText(ADAEZE)).toBeNull();
    expect(screen.getByRole('button', { name: `Not ${ADAEZE}? Tell us` })).toBeDefined();
    expect(screen.queryByText('You do not need an account to answer.')).toBeNull();
  });

  it('keeps the answer read-only once finished, under the event’s name', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: at('finished', true, answered('notComing')) }],
    });
    open();

    expect(
      await screen.findByRole('heading', { level: 1, name: "Amara & Tobi's wedding" }),
    ).toBeDefined();
    expect(
      screen.getByText('This event has taken place. This page stays here as a keepsake.'),
    ).toBeDefined();
    expect(screen.getByText(/You answered Not coming on/)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Change my answer' })).toBeNull();
    expect(screen.queryByText('You are invited')).toBeNull();
    expect(screen.getByRole('button', { name: `Not ${ADAEZE}? Tell us` })).toBeDefined();
  });

  it('shows the hosts’ thank-you under the notice and above the answer, as typed and outside the status region', async () => {
    const line = 'Thank you all! Photos at https://amara.example <b>soon</b>';
    const page = answered('coming');
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: at('finished', true, { ...page, event: { ...page.event, thankYou: line } }),
        },
      ],
    });
    open();

    const quote = await screen.findByText(line);
    const notice = screen.getByText(
      'This event has taken place. This page stays here as a keepsake.',
    );
    const reply = screen.getByText(/You answered Coming on/);
    expect(quote.tagName).toBe('BLOCKQUOTE');
    expect(quote.querySelector('a, b')).toBeNull();
    expect(quote.closest('[role="status"], [aria-live]')).toBeNull();
    expect(quote.closest('figure')?.querySelector('figcaption')?.textContent).toBe(
      'Amara and Tobi',
    );
    expect(notice.compareDocumentPosition(quote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(quote.compareDocumentPosition(reply) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leaves no slot on a finished page without a thank-you', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: at('finished', true, answered('coming')) }],
    });
    open();

    await screen.findByText(/You answered Coming on/);
    expect(document.querySelector('.gp-thanks')).toBeNull();
  });

  it.each([
    ['paused before the start', 'paused', false],
    ['paused after the start', 'paused', true],
    ['called off', 'calledOff', false],
    ['finished', 'finished', true],
  ])(
    'drops the account line from the foot when %s, keeping the closing line and Tell us',
    async (_, phase, started) => {
      api({
        '/api/guest-links/page': [{ status: 200, body: at(phase, started, answered('coming')) }],
      });
      open();

      expect(await screen.findByText(i18next.t('guest.closing'))).toBeDefined();
      expect(screen.getByRole('button', { name: `Not ${ADAEZE}? Tell us` })).toBeDefined();
      expect(screen.queryByText('You do not need an account to answer.')).toBeNull();
    },
  );

  it('keeps Check and send with what was chosen when a send is refused 409 event_paused', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: PAGE },
        { status: 200, body: at('paused', false) },
      ],
      '/api/guest-links/reply': [
        {
          status: 409,
          body: {
            type: 'https://soirely.com/errors/event_paused',
            title: 'The event is paused.',
            status: 409,
          },
        },
      ],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(
      await screen.findByText(
        'Answers closed before this was sent. Everything you chose is still here.',
      ),
    ).toBeDefined();
    expect(await screen.findByText(PAUSED_NOTICE)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Send my answer' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Check and send' })).toBe(document.activeElement);
  });

  it('gives a one-tap answer refused 409 event_concluded way to the page as it now stands, focus on the h1', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: PAGE },
        { status: 200, body: at('calledOff', false) },
      ],
      '/api/guest-links/reply': [
        {
          status: 409,
          body: {
            type: 'https://soirely.com/errors/event_concluded',
            title: 'x',
            status: 409,
          },
        },
      ],
    });
    open();
    const no = await screen.findByRole('button', { name: 'Sorry, I can’t' });
    no.focus();
    fireEvent.click(no);

    const h1 = await screen.findByRole('heading', { level: 1, name: "Amara & Tobi's wedding" });
    await waitFor(() => expect(document.activeElement).toBe(h1));
  });
});

describe('a page left open (sc-3591)', () => {
  async function leftOpen(first: object, next: object) {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    api({
      '/api/guest-links/page': [
        { status: 200, body: first },
        { status: 200, body: next },
      ],
    });
    open();
    await screen.findByRole('heading', { level: 1 });
  }

  async function later() {
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
  }

  it('shows the paused notice within a minute and moves focus from an answer button to the h1', async () => {
    await leftOpen(PAGE, { ...PAGE, phase: 'paused', answersOpen: false });
    screen.getByRole('button', { name: 'Sorry, I can’t' }).focus();

    await later();

    expect(await screen.findByText(/This event is paused\. Answers are closed\./)).toBeDefined();
    const h1 = screen.getByRole('heading', { level: 1, name: 'You are invited' });
    await waitFor(() => expect(document.activeElement).toBe(h1));
  });

  it('keeps focus on Change my answer when a guest who answered sees the event resume', async () => {
    await leftOpen(
      { ...answered('coming'), phase: 'paused', answersOpen: false },
      answered('coming'),
    );
    screen.getByRole('button', { name: 'Change my answer' }).focus();

    await later();

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    expect(screen.queryByText(/This event is paused/)).toBeNull();
    const change = screen.getByRole('button', { name: 'Change my answer' });
    expect(change.getAttribute('aria-disabled')).toBe('false');
    expect(document.activeElement).toBe(change);
  });

  it('moves focus to the h1 when a guest who never answered sees the event resume', async () => {
    await leftOpen({ ...PAGE, phase: 'paused', answersOpen: false }, PAGE);
    screen.getByRole('button', { name: 'Change my answer' }).focus();

    await later();

    expect(await screen.findByRole('button', { name: 'Sorry, I can’t' })).toBeDefined();
    expect(screen.getByText('You do not need an account to answer.')).toBeDefined();
    const h1 = screen.getByRole('heading', { level: 1, name: 'You are invited' });
    await waitFor(() => expect(document.activeElement).toBe(h1));
  });

  it('moves focus from the switched-off Change my answer to the h1 when the start passes while paused', async () => {
    await leftOpen(
      { ...answered('coming'), phase: 'paused', answersOpen: false },
      { ...answered('coming'), phase: 'paused', started: true, answersOpen: false },
    );
    screen.getByRole('button', { name: 'Change my answer' }).focus();

    await later();

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Change my answer' })).toBeNull(),
    );
    const h1 = screen.getByRole('heading', { level: 1, name: 'You are invited' });
    await waitFor(() => expect(document.activeElement).toBe(h1));
  });

  it('writes the paused notice into the status region already there while Live', async () => {
    await leftOpen(PAGE, { ...PAGE, phase: 'paused', answersOpen: false });
    const region = document.querySelector('.gp-columns [aria-live="polite"][role="status"]');
    expect(region?.textContent).toBe('');

    await later();

    await waitFor(() => expect(region?.textContent).toContain('This event is paused.'));
    expect(region?.isConnected).toBe(true);
  });

  it('keeps the answer just sent when a poll asked before it lands after it', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let land: (response: Response) => void = () => undefined;
    const pages = [
      Promise.resolve(json({ status: 200, body: PAGE })),
      new Promise<Response>((resolve) => {
        land = resolve;
      }),
    ];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = new URL(typeof input === 'string' ? input : (input as Request).url).pathname;
      if (path === '/api/guest-links/reply') {
        return json({ status: 200, body: answered('notComing') });
      }
      const next = pages.shift();
      if (next == null) throw new TypeError('Failed to fetch');

      return next;
    });
    open();
    await screen.findByRole('heading', { level: 1 });

    await later();
    fireEvent.click(screen.getByRole('button', { name: 'Sorry, I can’t' }));
    const greeting = await screen.findByRole('heading', { name: `We’ll miss you, ${ADAEZE}.` });
    await act(async () => {
      land(json({ status: 200, body: PAGE }));
    });

    expect(greeting.isConnected).toBe(true);
    expect(screen.getByRole('button', { name: 'Change my answer' })).toBeDefined();
  });

  it('leaves focus where it was when nothing it held goes away', async () => {
    await leftOpen(PAGE, { ...PAGE, phase: 'paused', answersOpen: false });
    const tell = screen.getByRole('button', { name: `Not ${ADAEZE}? Tell us` });
    tell.focus();

    await later();

    expect(await screen.findByText(/This event is paused\. Answers are closed\./)).toBeDefined();
    expect(document.activeElement).toBe(tell);
  });

  describe('when writing to the hosts is turned off (sc-211699)', () => {
    const DRAFT = '  Could I bring a friend? ';
    const FAILED = 'Your message wasn’t sent. Your words are still here. Try again.';
    const WRITING_ON = { ...PAGE, canWrite: true, hostMessages: [] };
    const WRITING_OFF = { ...WRITING_ON, canWrite: false };
    const EARLIER = { id: 'earlier', text: 'See you there.', at: '2026-12-09T10:00:00Z' };
    const box = () => screen.queryByRole<HTMLTextAreaElement>('textbox', { name: /Write to/u });
    const sendButton = () => screen.getByRole('button', { name: 'Send' });

    function writing(message: () => Promise<Response>) {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      let page: object = WRITING_ON;
      const send = vi.fn(message);
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const path = new URL(typeof input === 'string' ? input : (input as Request).url).pathname;
        if (path === '/api/guest-links/page') return json({ status: 200, body: page });
        if (path === '/api/guest-links/messages') return send();
        throw new TypeError('Failed to fetch');
      });

      return {
        send,
        async turn(next: object) {
          page = next;
          await later();
        },
      };
    }

    const refused = () => json({ status: 403, body: { title: 'Forbidden' } });

    it('keeps an unsent draft that can be edited but not sent, until it is cleared', async () => {
      const { send, turn } = writing(async () => refused());
      open();
      fireEvent.change(await screen.findByRole('textbox', { name: /Write to/u }), {
        target: { value: DRAFT },
      });

      await turn(WRITING_OFF);

      expect(box()?.value).toBe(DRAFT);
      expect(box()?.readOnly).toBe(false);
      expect(sendButton().getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(sendButton());
      expect(send).not.toHaveBeenCalled();

      fireEvent.change(box()!, { target: { value: '' } });
      expect(box()).toBeNull();
      expect(screen.queryByRole('region', { name: 'Messages' })).toBeNull();
    });

    it.each([
      { left: 'the Messages heading', guestMessages: [EARLIER], level: 2, name: 'Messages' },
      { left: 'the page heading', guestMessages: [], level: 1, name: undefined },
    ])('hands focus to $left when a kept draft is cleared', async (now) => {
      const { turn } = writing(async () => refused());
      open();
      fireEvent.change(await screen.findByRole('textbox', { name: /Write to/u }), {
        target: { value: DRAFT },
      });
      await turn({ ...WRITING_OFF, guestMessages: now.guestMessages });
      box()!.focus();
      expect(document.activeElement).toBe(box());

      fireEvent.change(box()!, { target: { value: '' } });

      expect(box()).toBeNull();
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: now.level, ...(now.name && { name: now.name }) }),
      );
    });

    it('keeps a refused draft and its notice, never retries it, and sends once writing is back', async () => {
      const { send, turn } = writing(async () => refused());
      open();
      fireEvent.change(await screen.findByRole('textbox', { name: /Write to/u }), {
        target: { value: DRAFT },
      });
      fireEvent.click(sendButton());
      await screen.findByText(FAILED);

      await turn(WRITING_OFF);
      await turn(WRITING_OFF);

      expect(box()?.value).toBe(DRAFT);
      expect(screen.getByText(FAILED)).toBeDefined();
      expect(sendButton().getAttribute('aria-disabled')).toBe('true');

      await turn(WRITING_ON);
      expect(sendButton().getAttribute('aria-disabled')).toBe('false');
      expect(send).toHaveBeenCalledTimes(1);
      fireEvent.click(sendButton());
      expect(send).toHaveBeenCalledTimes(2);
      await screen.findByText(FAILED);
    });

    it.each([
      { status: 403, body: { title: 'Forbidden' } },
      { status: 201, body: { id: 'sent', receivedAt: '2026-12-10T10:00:00Z' } },
    ])('settles a send in flight when the page learns, answered $status', async (answer) => {
      let land: (response: Response) => void = () => undefined;
      const { turn } = writing(
        () =>
          new Promise<Response>((resolve) => {
            land = resolve;
          }),
      );
      open();
      fireEvent.change(await screen.findByRole('textbox', { name: /Write to/u }), {
        target: { value: DRAFT },
      });
      fireEvent.click(sendButton());
      box()!.focus();

      await turn(WRITING_OFF);
      expect(screen.getByText(DRAFT.trim())).toBeDefined();
      await act(async () => land(json(answer)));

      if (answer.status === 403) {
        expect(await screen.findByText(FAILED)).toBeDefined();
        expect(box()?.value).toBe(DRAFT);
        expect(sendButton().getAttribute('aria-disabled')).toBe('true');
        expect(document.activeElement).toBe(box());
      } else {
        expect(await screen.findByText(/^Sent ·/u)).toBeDefined();
        expect(screen.getAllByText(DRAFT.trim())).toHaveLength(1);
        expect(box()).toBeNull();
        expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Messages' }));
      }
    });

    it('hides an empty box, and shows no box or draft after a reload', async () => {
      const { turn } = writing(async () => refused());
      const first = open();
      await screen.findByRole('textbox', { name: /Write to/u });
      await turn(WRITING_OFF);
      expect(box()).toBeNull();

      await turn(WRITING_ON);
      fireEvent.change(box()!, { target: { value: DRAFT } });
      await turn(WRITING_OFF);
      expect(box()?.value).toBe(DRAFT);
      first.unmount();
      open();
      await screen.findByRole('heading', { level: 1 });
      expect(box()).toBeNull();
    });
  });

  it('opens This invitation link does not work once the event is deleted', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    api({
      '/api/guest-links/page': [
        { status: 200, body: PAGE },
        { status: 404, body: NOT_FOUND },
      ],
    });
    open();
    await screen.findByRole('heading', { level: 1 });

    await later();

    expect(
      await screen.findByRole('heading', { name: 'This invitation link does not work' }),
    ).toBeDefined();
  });
});

describe("the guest's language (sc-3790)", () => {
  function browser(...languages: string[]): void {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  }

  function language(chosen: string | null, host: string | null, organisation = 'en') {
    return { ...PAGE, language: { chosen, host, organisation } };
  }

  it('opens in Portuguese for a browser asking for pt-BR, with <html lang> following', async () => {
    browser('pt-BR');
    api({ '/api/guest-links/page': [{ status: 200, body: language(null, 'fr') }] });
    open();

    expect(await screen.findByRole('button', { name: /Português/u })).toBeDefined();
    expect(document.documentElement.lang).toBe('pt');
  });

  it('falls through a browser asking only for de to the host’s Language, then the organisation’s', async () => {
    browser('de');
    api({ '/api/guest-links/page': [{ status: 200, body: language(null, 'fr') }] });
    const first = open();

    expect(await screen.findByRole('button', { name: /Français/u })).toBeDefined();
    first.unmount();

    api({ '/api/guest-links/page': [{ status: 200, body: language(null, null, 'es') }] });
    open();

    expect(await screen.findByRole('button', { name: /Español/u })).toBeDefined();
  });

  it('opens in what the guest chose, whatever the browser asks for', async () => {
    browser('en-GB', 'en');
    api({ '/api/guest-links/page': [{ status: 200, body: language('fr', 'pt') }] });
    open();

    expect(await screen.findByRole('button', { name: /Français/u })).toBeDefined();
  });

  it('opens exactly as before in English for a guest with nothing set on an English browser', async () => {
    browser('en-US', 'en');
    api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();

    expect(await screen.findByRole('heading', { level: 1, name: 'You are invited' })).toBeDefined();
    expect(document.documentElement.lang).toBe('en');
  });

  it('switches at once, says so once, and keeps the choice on the guest with a copy on this device', async () => {
    browser('en');
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/language': [{ status: 204 }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Language: English' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Français' }));

    await waitFor(() => expect(document.documentElement.lang).toBe('fr'));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Français/u }));
    expect(screen.getByText(i18next.t('guest.languageSwitched'))).toBeDefined();
    await waitFor(() =>
      expect(sent).toContainEqual({
        path: '/api/guest-links/language',
        body: { token: TOKEN, language: 'fr' },
      }),
    );
    expect(localStorage.getItem('soirely:language')).toBe('fr');
    expect(localStorage.getItem('soirely:language:chosen-signed-out')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opens again in the language a failed save kept on this device, ahead of the browser', async () => {
    browser('en');
    api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/language': [{ status: 500, body: BROKEN }],
    });
    const first = open();

    fireEvent.click(await screen.findByRole('button', { name: 'Language: English' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Français' }));
    await screen.findByRole('alert');
    first.unmount();
    await i18next.changeLanguage('en');

    api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();

    expect(await screen.findByRole('button', { name: /Français/u })).toBeDefined();
    expect(document.documentElement.lang).toBe('fr');
  });

  it('opens in the saved choice over this device’s copy', async () => {
    browser('en');
    localStorage.setItem('soirely:language', 'es');
    api({ '/api/guest-links/page': [{ status: 200, body: language('pt', null) }] });
    open();

    expect(await screen.findByRole('button', { name: /Português/u })).toBeDefined();
  });

  it('leaves a signed-in account’s language alone: no account request, no device write, and Español again on the way out', async () => {
    browser('en');
    await setLanguage('es');
    __setSessionState({
      status: 'signedIn',
      session: {
        userId: 'u1',
        name: 'Folake Adeyemi',
        email: 'folake@ire.events',
        verified: true,
        complete: true,
        awaiting: null,
        providers: [],
        hasPassword: true,
        needsOrganisation: false,
        organisation: null,
        organisationCountry: null,
        organisations: [],
        timezone: null,
        waitingFor: null,
      },
    });
    try {
      const { sent } = api({
        '/api/guest-links/page': [{ status: 200, body: PAGE }],
        '/api/guest-links/language': [{ status: 204 }],
      });
      const page = open();

      fireEvent.click(await screen.findByRole('button', { name: /Español/u }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }));

      await waitFor(() =>
        expect(sent).toContainEqual({
          path: '/api/guest-links/language',
          body: { token: TOKEN, language: 'en' },
        }),
      );
      expect(document.documentElement.lang).toBe('en');
      expect(sent.some((one) => one.path === '/api/auth/locale')).toBe(false);
      expect(localStorage.getItem('soirely:language')).toBe('es');
      expect(localStorage.getItem('soirely:language:chosen-signed-out')).toBeNull();

      page.unmount();

      await waitFor(() => expect(document.documentElement.lang).toBe('es'));
    } finally {
      __setSessionState({ status: 'unknown' });
    }
  });

  it('says the language was not saved, as an alert with Try again, and clears it once saved', async () => {
    browser('en');
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/language': [{ status: 500, body: BROKEN }, { status: 204 }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Language: English' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Português' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(i18next.t('guest.languageNotSaved'));
    expect(document.documentElement.lang).toBe('pt');

    fireEvent.click(within(alert).getByRole('button', { name: i18next.t('error.retry') }));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(sent.filter((one) => one.path === '/api/guest-links/language')).toHaveLength(2);
  });

  it('saves only the last of quick picks, once the save before it has answered', async () => {
    browser('en');
    let answerFirst: (response: Response) => void = () => {};
    const saves: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const path = new URL(typeof input === 'string' ? input : (input as Request).url).pathname;
      if (path === '/api/guest-links/page') return json({ status: 200, body: PAGE });
      saves.push((JSON.parse(String(init?.body)) as { language: string }).language);
      if (saves.length > 1) return json({ status: 204 });

      return new Promise<Response>((resolve) => {
        answerFirst = resolve;
      });
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Language: English' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Français' }));
    await waitFor(() => expect(saves).toEqual(['fr']));

    fireEvent.click(screen.getByRole('button', { name: /Français/u }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Español' }));
    await waitFor(() => expect(document.documentElement.lang).toBe('es'));
    fireEvent.click(screen.getByRole('button', { name: /Español/u }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Português' }));
    await waitFor(() => expect(document.documentElement.lang).toBe('pt'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(saves).toEqual(['fr']);

    await act(async () => {
      answerFirst(json({ status: 204 }));
    });

    await waitFor(() => expect(saves).toEqual(['fr', 'pt']));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Add to calendar (sc-3627)', () => {
  const FEED = '/api/guest-calendars/abc.ics';
  const coming = (extra: Record<string, unknown> = {}) => ({
    ...answered('coming'),
    calendarFeed: FEED,
    ...extra,
  });

  it('offers Apple / Outlook by webcal and Google Calendar by URL after Coming, each read with the line', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: coming() }] });
    open();

    const heading = await screen.findByRole('heading', { level: 2, name: 'Add to calendar' });
    const apple = screen.getByRole('link', { name: 'Apple / Outlook' });
    const google = screen.getByRole('link', { name: 'Google Calendar' });
    const line = screen.getByText(
      'Your calendar updates by itself if the date, time or place changes.',
    );

    expect(heading).toBeDefined();
    expect(apple.getAttribute('href')).toMatch(/^webcal:\/\/.+\/api\/guest-calendars\/abc\.ics$/);
    expect(google.getAttribute('href')).toMatch(
      /^https:\/\/calendar\.google\.com\/calendar\/r\?cid=webcal%3A%2F%2F.+abc\.ics$/,
    );
    expect(google.getAttribute('target')).toBe('_blank');
    for (const link of [apple, google]) {
      expect(link.getAttribute('aria-describedby')).toBe(line.id);
    }
  });

  it('stays with Coming once answers have closed, during Happening now', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: coming({ answersOpen: false, started: true }) },
      ],
    });
    open();

    expect(await screen.findByRole('heading', { name: 'Add to calendar' })).toBeDefined();
  });

  it('is not there without a feed: another answer, or a paused, called-off or finished event', async () => {
    for (const body of [
      { ...answered('notComing'), calendarFeed: null },
      { ...answered('maybe'), calendarFeed: null },
      { ...answered('coming'), phase: 'paused', answersOpen: false, calendarFeed: null },
      { ...answered('coming'), phase: 'calledOff', answersOpen: false, calendarFeed: null },
      { ...answered('coming'), phase: 'finished', answersOpen: false, calendarFeed: null },
    ]) {
      api({ '/api/guest-links/page': [{ status: 200, body }] });
      const { unmount } = open();

      expect(await screen.findAllByRole('heading', { level: 1 })).toBeDefined();
      expect(screen.queryByRole('heading', { name: 'Add to calendar' })).toBeNull();
      unmount();
      vi.restoreAllMocks();
    }
  });

  it('leaves while the answer is being changed, and comes back on keeping it', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: coming() }] });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    expect(screen.queryByRole('heading', { name: 'Add to calendar' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Keep my answer' }));
    expect(screen.getByRole('heading', { name: 'Add to calendar' })).toBeDefined();
  });

  it('leaves when Coming changes to Sorry, I can’t', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: coming() }],
      '/api/guest-links/reply': [
        { status: 200, body: { ...answered('notComing'), calendarFeed: null } },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sorry, I can’t' }));

    expect(
      await screen.findByRole('heading', { name: `We’ll miss you, ${ADAEZE}.` }),
    ).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Add to calendar' })).toBeNull();
  });
});

describe('Anything the kitchen must know? (sc-3778)', () => {
  const RECORDED = {
    ...answered('coming', undefined, 1, [
      { ...CHIDI, needs: { ...NO_NEEDS, allergies: ['sesame'] } },
    ]),
  };
  RECORDED.guest.needs = {
    ...NO_NEEDS,
    access: ['step_free'],
    changed: { by: 'hosts', at: '2026-11-02T10:00:00+01:00' },
  };

  const UNSAVED = {
    type: 'https://soirely.com/errors/validation_failed',
    title: 'x',
    status: 422,
  };

  it('says who will see it before anything is picked, and sends the codes chosen with Coming', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 200, body: answered('coming') }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));

    const head = screen.getByRole('heading', { name: 'Anything the kitchen must know?' });
    const consent = document.getElementById(head.getAttribute('aria-describedby') ?? '');
    const peanuts = screen.getByRole('button', { name: 'Peanuts' });
    expect(consent?.textContent).toBe(
      'This helps Amara and Tobi plan your meal, where you sit and how you get in and around. It goes only to the people and services that help run the event.',
    );
    expect(consent?.compareDocumentPosition(peanuts)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByText('Choose anything that applies to you.')).toBeDefined();

    fireEvent.click(peanuts);
    fireEvent.click(screen.getByRole('button', { name: 'Milk' }));
    expect(peanuts.getAttribute('aria-pressed')).toBe('true');
    expect(
      screen.getByText('Peanuts and milk. The kitchen and your server will see this.'),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Other allergy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const which = screen.getByLabelText('Which allergy?');
    expect(which).toBe(document.activeElement);
    expect(which.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Say which')).toBeDefined();

    fireEvent.change(which, { target: { value: ' Kiwi ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vegan' }));
    fireEvent.change(screen.getByLabelText(/Anything else, in your own words/), {
      target: { value: 'No mushrooms' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('heading', { name: 'Check and send' })).toBe(document.activeElement);
    expect(screen.getByText('Allergies: peanuts, milk and Kiwi')).toBeDefined();
    expect(screen.getByText('Vegan')).toBeDefined();
    expect(screen.getByText('“No mushrooms”')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({
      token: TOKEN,
      answer: 'coming',
      needs: {
        allergies: ['peanuts', 'milk', 'other'],
        otherAllergy: 'Kiwi',
        diet: ['vegan', 'other'],
        otherDiet: 'No mushrooms',
        access: [],
        otherAccess: null,
      },
    });
  });

  it('shows a returning guest the record for each person coming, and removes what the hosts noted only on Send', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: RECORDED }],
      '/api/guest-links/reply': [{ status: 200, body: RECORDED }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    fireEvent.click(screen.getByRole('button', { name: /Yes, I’ll be there/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByText(/^Last changed by Amara and Tobi on /)).toBeDefined();
    expect(screen.getByRole('group', { name: 'Chidi Okonkwo-Williams' })).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Sesame' })[1]?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'Leave it as it is' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Step-free access' }));
    expect(screen.getByText('Step-free access will be removed when you send.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Keep it, Step-free access' })).toBe(
      document.activeElement,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Removed: Step-free access')).toBeDefined();
    expect(screen.getByText('Allergy: sesame')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    await waitFor(() => expect(sent.at(-1)?.path).toBe('/api/guest-links/reply'));
    const body = sent.at(-1)?.body as {
      needs: { access: string[] };
      companions: { needs: { allergies: string[] } }[];
    };
    expect(body.needs.access).toEqual([]);
    expect(body.companions[0]?.needs.allergies).toEqual(['sesame']);
  });

  it('sends no needs with Leave it as it is, so the record stays', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: RECORDED }],
      '/api/guest-links/reply': [{ status: 200, body: RECORDED }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    fireEvent.click(screen.getByRole('button', { name: /Yes, I’ll be there/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Step-free access' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave it as it is' }));

    expect(screen.getByText('Step-free access')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    await waitFor(() => expect(sent.at(-1)?.path).toBe('/api/guest-links/reply'));
    expect(sent.at(-1)?.body).toEqual({
      token: TOKEN,
      answer: 'coming',
      companions: [{ id: CHIDI.id, fullName: CHIDI.fullName, coming: true }],
    });
  });

  const PLACE_1 = '0193f5a8-0000-7000-8000-0000000000d1';
  const PLACE_2 = '0193f5a8-0000-7000-8000-0000000000d2';
  const OBI = { ...CHIDI, id: '0193f5a8-0000-7000-8000-0000000000c3', fullName: 'Obi Okonkwo' };
  const unnamed = (ids: string[], named: object[] = [], answer: string | null = null) => ({
    ...PAGE,
    guest: {
      ...PAGE.guest,
      reply: answer == null ? null : { answer, at: '2026-10-17T14:20:00+01:00' },
      places: ids.length + named.length,
      companions: named,
      unnamed: ids.map((id) => ({ id, coming: true, needs: NO_NEEDS })),
    },
  });

  it('gives a place nobody named its own card, “Your guest”, and sends its needs by the place', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: unnamed([PLACE_1]) }],
      '/api/guest-links/reply': [{ status: 200, body: answered('coming', undefined, 1) }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));

    expect(screen.getByRole('button', { name: 'Add a name for Your guest' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    const guest = screen.getByRole('group', { name: 'Your guest' });
    expect(screen.queryByRole('group', { name: 'Your guest 1' })).toBeNull();
    fireEvent.click(within(guest).getByRole('button', { name: 'Peanuts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Allergy: peanuts')).toBeDefined();
    expect(screen.getByText('You and Your guest · 2 people')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    const body = sent.at(-1)?.body as { unnamed: object[] };
    expect(body.unnamed).toEqual([
      {
        id: PLACE_1,
        coming: true,
        needs: {
          allergies: ['peanuts'],
          otherAllergy: null,
          diet: [],
          otherDiet: null,
          access: [],
          otherAccess: null,
        },
      },
    ]);
  });

  it('labels a place by its position on all three screens, named first, with another declined (sc-48740)', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: unnamed([PLACE_1, PLACE_2], [OBI]) }],
      '/api/guest-links/reply': [{ status: 200, body: answered('coming', undefined, 3) }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));

    expect(
      within(document.querySelector('.gp-with-rows') as HTMLElement)
        .getAllByRole('listitem')
        .map((row) => row.querySelector('.gp-with-name')?.textContent),
    ).toEqual([ADAEZE, 'Obi Okonkwo', 'Your guest 2', 'Your guest 3']);
    fireEvent.click(screen.getByRole('button', { name: 'Your guest 2 is coming' }));
    expect(screen.getByRole('button', { name: 'Your guest 2 is coming' }).ariaPressed).toBe(
      'false',
    );
    expect(screen.getByRole('button', { name: 'Add a name for Your guest 3' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.queryByRole('group', { name: 'Your guest 2' })).toBeNull();
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Your guest 3' })).getByRole('button', {
        name: 'Vegan',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByText('You, Obi Okonkwo and Your guest 3 · 3 people')).toBeDefined();
    expect(screen.getByText('Your guest 3')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    await waitFor(() => expect(sent.at(-1)?.path).toBe('/api/guest-links/reply'));
    const body = sent.at(-1)?.body as {
      companions: { id: string; coming: boolean }[];
      unnamed: { id: string; coming: boolean; needs?: { diet: string[] } }[];
    };
    expect(body.companions.map((one) => [one.id, one.coming])).toEqual([[OBI.id, true]]);
    expect(body.unnamed.map((one) => [one.id, one.coming, one.needs?.diet])).toEqual([
      [PLACE_1, false, undefined],
      [PLACE_2, true, ['vegan']],
    ]);
  });

  it('keeps a declined place’s record, and gives its card back once it is Coming again (sc-48740)', async () => {
    const page = unnamed([PLACE_1, PLACE_2]);
    page.guest.unnamed[0] = {
      id: PLACE_1,
      coming: true,
      needs: { ...NO_NEEDS, allergies: ['peanuts'] },
    };
    api({ '/api/guest-links/page': [{ status: 200, body: page }] });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Your guest 1 is coming' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.queryByRole('group', { name: 'Your guest 1' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Your guest 2' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Your guest 1 is coming' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    const first = screen.getByRole('group', { name: 'Your guest 1' });
    expect(
      within(first).getByRole('button', { name: 'Peanuts' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('names a place, keeping what was recorded for it, and the other keeps its number (sc-48740)', async () => {
    const page = unnamed([PLACE_1, PLACE_2]);
    page.guest.unnamed[0] = {
      id: PLACE_1,
      coming: true,
      needs: { ...NO_NEEDS, allergies: ['peanuts'] },
    };
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: page }],
      '/api/guest-links/reply': [{ status: 200, body: answered('coming', undefined, 2) }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a name for Your guest 1' }));
    fireEvent.change(screen.getByLabelText('Their name'), { target: { value: 'Kemi Adewale' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(screen.getByText('Named by you')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Add a name for Your guest 2' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    const kemi = screen.getByRole('group', { name: 'Kemi Adewale' });
    expect(within(kemi).getByRole('button', { name: 'Peanuts' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('group', { name: 'Your guest 2' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Allergy: peanuts')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    await waitFor(() => expect(sent.at(-1)?.path).toBe('/api/guest-links/reply'));
    const body = sent.at(-1)?.body as {
      companions: { id: string; fullName: string; needs: { allergies: string[] } }[];
      unnamed: { id: string; coming: boolean }[];
    };
    expect(body.companions.map((one) => [one.id, one.fullName, one.needs.allergies])).toEqual([
      [PLACE_1, 'Kemi Adewale', ['peanuts']],
    ]);
    expect(body.unnamed.map((one) => [one.id, one.coming])).toEqual([[PLACE_2, true]]);
  });

  it('counts each place Coming in a returning guest’s line, and You · 1 person once all are declined (sc-48740)', async () => {
    const page = unnamed([PLACE_1, PLACE_2], [OBI], 'coming');
    page.guest.unnamed[1] = { id: PLACE_2, coming: false, needs: NO_NEEDS };
    const alone = unnamed([PLACE_1], [{ ...OBI, coming: false }], 'coming');
    alone.guest.unnamed[0] = { id: PLACE_1, coming: false, needs: NO_NEEDS };
    api({ '/api/guest-links/page': [{ status: 200, body: page }] });
    const first = open();

    expect(await screen.findByText('You, Obi Okonkwo and Your guest 2 · 3 people')).toBeDefined();
    first.unmount();

    api({ '/api/guest-links/page': [{ status: 200, body: alone }] });
    open();

    expect(await screen.findByText('You · 1 person')).toBeDefined();
  });

  it.each([
    ['the Other allergy', 'Which allergy?'],
    ['Anything else', /Anything else, in your own words/],
    ['the access line', /Anything that would make it easier to get in or around/],
  ])('refuses %s over 100 characters, and passes at 100', async (_, label) => {
    const { sent } = api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    if (label === 'Which allergy?') {
      fireEvent.click(screen.getByRole('button', { name: 'Other allergy' }));
    }
    const field = screen.getByLabelText(label);
    fireEvent.change(field, { target: { value: 'k'.repeat(101) } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByText('Shorten it to 100 characters or fewer.')).toBeDefined();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('heading', { name: 'Check and send' })).toBeNull();

    fireEvent.change(field, { target: { value: 'k'.repeat(100) } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Check and send' })).toBeDefined();
    expect(sent.map((one) => one.path)).not.toContain('/api/guest-links/reply');
  });

  it('keeps what was chosen on screen when the API refuses it 422, and says so', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 422, body: UNSAVED }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Peanuts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect((await screen.findByRole('alert')).textContent).toBe(i18next.t('guestKitchen.notSaved'));
    expect(screen.getByText('Allergy: peanuts')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Change what the kitchen must know' })).toBe(
      document.activeElement,
    );
  });
});

describe('Your table on the page (sc-4022)', () => {
  const SEATED = {
    ...answered('coming', '2026-10-17T14:20:00+01:00', 1, [CHIDI]),
    seating: {
      seat: { kind: 'table', name: 'Table 4', section: 'Main hall' },
      elsewhere: [
        {
          name: 'Chidi Okonkwo-Williams',
          seat: { kind: 'table', name: 'Table 6', section: 'Main hall' },
        },
      ],
    },
  };

  it('shows a Coming guest their table under the answer, and each companion seated elsewhere', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: SEATED }] });
    open();

    expect(await screen.findByText('Your table: Table 4 · Main hall')).toBeDefined();
    expect(screen.getByText('Chidi Okonkwo-Williams: Table 6')).toBeDefined();
    expect(
      screen.getByRole('region', { name: 'Your table' }).querySelector('[aria-live="polite"]'),
    ).not.toBeNull();
  });

  it('names a row seat and its section, and a companion with no name as Your guest', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...SEATED,
            seating: {
              seat: { kind: 'row', name: 'C', seat: 4, section: 'Balcony' },
              elsewhere: [
                { name: null, seat: { kind: 'row', name: 'D', seat: 1, section: 'Balcony' } },
              ],
            },
          },
        },
      ],
    });
    open();

    expect(await screen.findByText('Your seat: Row C, seat 4 · Balcony')).toBeDefined();
    expect(screen.getByText('Your guest: Row D, seat 1')).toBeDefined();
  });

  it('shows nothing about seating before the hosts share, as the page was', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: answered('coming') }] });
    open();

    expect(await screen.findByRole('heading', { level: 1 })).toBeDefined();
    expect(screen.queryByText(/^Your (table|seat):/)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Your table' })).toBeNull();
  });

  it('shows the table as soon as the hosts share, by the event’s signal rather than the next poll', async () => {
    const before = config();
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    const made: { url: string; onmessage: ((message: { data: string }) => void) | null }[] = [];
    vi.stubGlobal(
      'EventSource',
      class {
        static readonly CLOSED = 2;
        readyState = 0;
        onopen = null;
        onmessage: ((message: { data: string }) => void) | null = null;
        onerror = null;
        url: string;
        constructor(url: string | URL) {
          this.url = String(url);
          made.push(this);
        }
        close(): void {}
      },
    );
    const { sent } = api({
      '/api/guest-links/page': [
        { status: 200, body: answered('coming') },
        { status: 200, body: SEATED },
      ],
      '/api/guest-links/subscriptions': [
        {
          status: 200,
          body: { token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
        },
      ],
    });

    try {
      open();
      await screen.findByRole('heading', { level: 1 });
      await waitFor(() =>
        expect(made.some((one) => decodeURIComponent(one.url).includes('/guest-pages'))).toBe(true),
      );
      expect(sent.find((one) => one.path === '/api/guest-links/subscriptions')?.body).toEqual({
        token: TOKEN,
      });

      act(() =>
        made
          .find((one) => decodeURIComponent(one.url).includes('/guest-pages'))
          ?.onmessage?.({ data: '[]' }),
      );

      expect(await screen.findByText('Your table: Table 4 · Main hall')).toBeDefined();
    } finally {
      __setConfig(before);
      vi.unstubAllGlobals();
    }
  });
});

const dish = (id: string, name: string, allergens: string[] | null) => ({
  id,
  name,
  description: null,
  allergens,
  diets: [],
  variants: [],
  choices: [],
});

const CLOSE = { at: '2030-11-10T23:59:00+01:00', source: 'replyBy', closed: false };

const MEALS = {
  you: '0193f5a8-0000-7000-8000-0000000000a1',
  courses: [
    {
      id: 'main',
      name: 'Main',
      answer: 'choose',
      skippable: false,
      picksClose: CLOSE,
      dishes: [
        dish('jollof', 'Jollof rice', ['celery']),
        dish('egusi', 'Pounded yam and egusi', ['fish', 'milk']),
        dish('gizdodo', 'Gizdodo', null),
      ],
    },
    {
      id: 'dessert',
      name: 'Dessert',
      answer: 'choose',
      skippable: true,
      picksClose: CLOSE,
      dishes: [dish('cake', 'Coconut cake', ['gluten', 'eggs'])],
    },
  ],
  answers: {} as Record<string, object[]>,
};

const MEAL_PAGE = { ...PAGE, meals: MEALS };

describe('a meal for each person coming (sc-3907)', () => {
  it('asks each course after the kitchen note, refuses Next with nothing chosen, and sends the picks after the answer', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: MEAL_PAGE }],
      '/api/guest-links/reply': [{ status: 200, body: { ...answered('coming'), meals: MEALS } }],
      '/api/guest-links/meals': [{ status: 200, body: { ...answered('coming'), meals: MEALS } }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));

    expect(screen.getByRole('heading', { name: /Which main\?/ })).toBe(document.activeElement);
    expect(screen.getByText('For you · Main · 1 of 2')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('alert').textContent).toContain(
      'Choose a main for you, or let the kitchen choose.',
    );
    expect(screen.getByRole('radio', { name: /Jollof rice/ })).toBe(document.activeElement);

    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('heading', { name: /Which dessert\?/ })).toBe(document.activeElement);

    fireEvent.click(screen.getByRole('radio', { name: 'No dessert for me' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('heading', { name: 'Check and send' })).toBe(document.activeElement);
    expect(screen.getByText('Your meals')).toBeDefined();
    expect(screen.getByText('Jollof rice')).toBeDefined();
    expect(screen.getByText('No dessert')).toBeDefined();
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    await waitFor(() => expect(sent.at(-1)?.path).toBe('/api/guest-links/meals'));
    expect(sent.at(-1)?.body).toEqual({
      token: TOKEN,
      picks: [
        {
          person: MEALS.you,
          course: 'main',
          answer: 'chosen',
          dish: 'jollof',
          variant: null,
          options: [],
        },
        { person: MEALS.you, course: 'dessert', answer: 'skipped' },
      ],
    });
  });

  it('greys a dish holding the person’s allergen, and one that states nothing, with the reason', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...MEAL_PAGE,
            guest: { ...PAGE.guest, needs: { ...NO_NEEDS, allergies: ['milk'] } },
          },
        },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave it as it is' }));

    const egusi = screen.getByRole('radio', { name: /Pounded yam and egusi/ });
    expect((egusi as HTMLInputElement).disabled).toBe(true);
    expect(egusi.closest('label')?.textContent).toContain('You are allergic to: milk.');
    expect(screen.getByRole('radio', { name: /Gizdodo/ }).closest('label')?.textContent).toContain(
      'The kitchen hasn’t said what’s in this, so it can’t be picked for you.',
    );
    expect(screen.getByText('The host can arrange a dish for you.')).toBeDefined();
  });

  it('refuses Send my changes while a saved pick holds an allergen given since, with focus on its Change', async () => {
    const back = {
      ...answered('coming'),
      guest: {
        ...answered('coming').guest,
        needs: { ...NO_NEEDS, allergies: ['milk'] },
      },
      meals: {
        ...MEALS,
        answers: {
          [MEALS.you]: [
            { course: 'main', answer: 'needsHost', dish: 'egusi', variant: null, options: [] },
            { course: 'dessert', answer: 'skipped', dish: null, variant: null, options: [] },
          ],
        },
      },
    };
    const { sent } = api({ '/api/guest-links/page': [{ status: 200, body: back }] });
    open();

    expect(await screen.findByRole('heading', { name: 'Your meal picks' })).toBeDefined();
    expect(screen.getByText('Pounded yam and egusi')).toBeDefined();
    expect(screen.getByText('You are allergic to: milk.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send my changes' }));

    expect(screen.getByRole('alert').textContent).toContain(
      'A pick contains an allergen. Change it before you send.',
    );
    expect(screen.getByRole('button', { name: 'Change main for you' })).toBe(
      document.activeElement,
    );
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);
  });

  it('says there is nothing to send when no pick changed', async () => {
    const back = {
      ...answered('coming'),
      meals: {
        ...MEALS,
        answers: {
          [MEALS.you]: [
            { course: 'main', answer: 'chefsChoice', dish: null, variant: null, options: [] },
            { course: 'dessert', answer: 'skipped', dish: null, variant: null, options: [] },
          ],
        },
      },
    };
    const { sent } = api({ '/api/guest-links/page': [{ status: 200, body: back }] });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Send my changes' }));

    expect(screen.getByText('Nothing has changed, so there is nothing to send.')).toBeDefined();
    expect(screen.getByText('The kitchen will choose')).toBeDefined();
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);
  });
});

describe('Same as an earlier person (sc-17283)', () => {
  const MILKY = { ...CHIDI, needs: { ...NO_NEEDS, allergies: ['milk'] } };
  const PARTY_PAGE = {
    ...PAGE,
    guest: { ...PAGE.guest, places: 1, companions: [MILKY], unnamed: [] },
    meals: MEALS,
  };
  const CHIDI_NAME = 'Chidi Okonkwo-Williams';

  function toMeals(): void {
    fireEvent.click(screen.getByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  }

  function mine(main: RegExp): void {
    expect(screen.queryByRole('button', { name: /^Same as/ })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: main }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('radio', { name: 'No dessert for me' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  }

  it('copies every course that can be picked, shows the card, and sends the copy as picks made by hand', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PARTY_PAGE }],
      '/api/guest-links/reply': [
        {
          status: 200,
          body: {
            ...PARTY_PAGE,
            guest: {
              ...PARTY_PAGE.guest,
              reply: { answer: 'coming', at: '2026-10-17T14:20:00+01:00' },
            },
          },
        },
      ],
      '/api/guest-links/meals': [{ status: 200, body: PARTY_PAGE }],
    });
    open();
    await screen.findByRole('button', { name: 'Yes, I’ll be there' });
    toMeals();
    mine(/Jollof rice/);

    const same = screen.getByRole('button', { name: `Same as mine, for ${CHIDI_NAME}` });
    expect(same.textContent).toBe('Same as mine');
    expect(same.closest('fieldset')).toBeNull();
    fireEvent.click(same);

    expect(screen.getByRole('heading', { name: `For ${CHIDI_NAME}` })).toBe(document.activeElement);
    expect(
      screen.getByText('Copied from your picks. Change anything that should be different.'),
    ).toBeDefined();
    expect(screen.getByText('Jollof rice')).toBeDefined();
    expect(screen.getByText('No dessert')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: `Change main for ${CHIDI_NAME}` }));
    expect(screen.queryByRole('button', { name: /^Same as/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: `Change main for ${CHIDI_NAME}` })).toBe(
      document.activeElement,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { name: 'Check and send' })).toBe(document.activeElement);
    expect(screen.queryByText(/Copied from/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));
    await waitFor(() => expect(sent.at(-1)?.path).toBe('/api/guest-links/meals'));
    const jollof = { answer: 'chosen', dish: 'jollof', variant: null, options: [] };
    expect(sent.at(-1)?.body).toEqual({
      token: TOKEN,
      picks: [
        { person: MEALS.you, course: 'main', ...jollof },
        { person: MEALS.you, course: 'dessert', answer: 'skipped' },
        { person: CHIDI.id, course: 'main', ...jollof },
        { person: CHIDI.id, course: 'dessert', answer: 'skipped' },
      ],
    });
  });

  it('asks a course that can’t be copied with its line, refuses it unanswered, and Back from the card returns to the buttons', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: PARTY_PAGE }] });
    open();
    await screen.findByRole('button', { name: 'Yes, I’ll be there' });
    toMeals();
    mine(/Pounded yam and egusi/);

    fireEvent.click(screen.getByRole('radio', { name: /Gizdodo/ }));
    fireEvent.click(screen.getByRole('button', { name: `Same as mine, for ${CHIDI_NAME}` }));

    const head = screen.getByRole('heading', { name: /Which main\?/ });
    expect(head).toBe(document.activeElement);
    const line = screen.getByText(`Your main can’t be picked for ${CHIDI_NAME}.`);
    expect(head.closest('fieldset')?.getAttribute('aria-describedby')).toContain(
      line.closest('p')?.id,
    );
    expect(screen.queryByRole('button', { name: /^Same as/ })).toBeNull();
    expect((screen.getByRole('radio', { name: /Gizdodo/ }) as HTMLInputElement).checked).toBe(
      false,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('alert').textContent).toContain(
      `Choose a main for ${CHIDI_NAME}, or let the kitchen choose.`,
    );

    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('heading', { name: `For ${CHIDI_NAME}` })).toBe(document.activeElement);
    expect(screen.getByText('No dessert')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: `Same as mine, for ${CHIDI_NAME}` })).toBeDefined();
    expect((screen.getByRole('radio', { name: /Jollof rice/ }) as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it('takes Back on a course Same as couldn’t copy to the person’s first course with the buttons, keeping the copy’s sequence', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: PARTY_PAGE }] });
    open();
    await screen.findByRole('button', { name: 'Yes, I’ll be there' });
    toMeals();
    mine(/Pounded yam and egusi/);
    fireEvent.click(screen.getByRole('button', { name: `Same as mine, for ${CHIDI_NAME}` }));
    expect(screen.getByText(`Your main can’t be picked for ${CHIDI_NAME}.`)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.getByRole('heading', { name: /Which main\?/ })).toBe(document.activeElement);
    expect(screen.queryByText(`Your main can’t be picked for ${CHIDI_NAME}.`)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `Same as mine, for ${CHIDI_NAME}` }));
    expect(screen.getByText(`Your main can’t be picked for ${CHIDI_NAME}.`)).toBeDefined();
    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: `For ${CHIDI_NAME}` })).toBe(document.activeElement);
  });
});

describe('a meal for each person coming, the close and the allergy rules (sc-3907)', () => {
  const CLOSED_CLOSE = { ...CLOSE, closed: true };
  const comingBack = (courses: object[], answers: object[], needs: object = NO_NEEDS) => ({
    ...answered('coming'),
    guest: { ...answered('coming').guest, needs },
    meals: { ...MEALS, courses, answers: { [MEALS.you]: answers } },
  });
  const [MAIN, DESSERT] = MEALS.courses as [
    (typeof MEALS.courses)[number],
    (typeof MEALS.courses)[number],
  ];
  const saved = (course: string, over: object) => ({
    course,
    answer: 'chosen',
    dish: null,
    variant: null,
    options: [],
    ...over,
  });

  it('shows a closed course’s pick read-only, with the close and no Change', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: comingBack(
            [{ ...MAIN, picksClose: CLOSED_CLOSE }, DESSERT],
            [saved('main', { dish: 'jollof' }), saved('dessert', { answer: 'skipped' })],
          ),
        },
      ],
    });
    open();

    expect(await screen.findByRole('heading', { name: 'Your meal picks' })).toBeDefined();
    expect(screen.getByText('Jollof rice')).toBeDefined();
    expect(screen.getByText(/^Picks closed on /)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Change main for you' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Change dessert for you' })).toBeDefined();
  });

  it('turns a course refused 409 read-only with what was saved before, and says the change was not saved', async () => {
    const before = [
      saved('main', { answer: 'chefsChoice' }),
      saved('dessert', { answer: 'skipped' }),
    ];
    const { sent } = api({
      '/api/guest-links/page': [
        { status: 200, body: comingBack([MAIN, DESSERT], before) },
        { status: 200, body: comingBack([{ ...MAIN, picksClose: CLOSED_CLOSE }, DESSERT], before) },
      ],
      '/api/guest-links/meals': [
        {
          status: 409,
          body: {
            type: 'https://soirely.com/errors/meal_picks_closed',
            title: 'Picks closed',
            status: 409,
            courses: ['main'],
          },
        },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change main for you' }));
    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send my changes' }));

    expect(
      (
        await screen.findByText(/^Picks for Main closed on .*, so your change was not saved\.$/)
      ).closest('[role="alert"]'),
    ).not.toBeNull();
    expect(screen.getByText('The kitchen will choose')).toBeDefined();
    expect(screen.queryByText('Jollof rice')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change main for you' })).toBeNull();
    expect(screen.queryByText('Your other changes are saved.')).toBeNull();
    expect(sent.map(({ path }) => path)).toEqual([
      '/api/guest-links/page',
      '/api/guest-links/meals',
      '/api/guest-links/page',
    ]);
  });

  it('says the other changes are saved when a send changes a closed course and one still open', async () => {
    const before = [
      saved('main', { answer: 'chefsChoice' }),
      saved('dessert', { answer: 'skipped' }),
    ];
    const after = [saved('main', { answer: 'chefsChoice' }), saved('dessert', { dish: 'cake' })];
    api({
      '/api/guest-links/page': [
        { status: 200, body: comingBack([MAIN, DESSERT], before) },
        { status: 200, body: comingBack([{ ...MAIN, picksClose: CLOSED_CLOSE }, DESSERT], after) },
      ],
      '/api/guest-links/meals': [
        {
          status: 409,
          body: {
            type: 'https://soirely.com/errors/meal_picks_closed',
            title: 'Picks closed',
            status: 409,
            courses: ['main'],
          },
        },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change main for you' }));
    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Change dessert for you' }));
    fireEvent.click(screen.getByRole('radio', { name: /Coconut cake/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send my changes' }));

    await screen.findByText(/^Picks for Main closed on .*, so your change was not saved\.$/);
    expect(
      screen.getByText('Your other changes are saved.').closest('[role="status"]'),
    ).not.toBeNull();
    expect(screen.getByText('Coconut cake')).toBeDefined();
  });

  it('puts the refused alert only on the rows the send changed, after their close line', async () => {
    const mine = [
      saved('main', { answer: 'chefsChoice' }),
      saved('dessert', { answer: 'skipped' }),
    ];
    const his = [saved('main', { answer: 'chefsChoice' }), saved('dessert', { answer: 'skipped' })];
    const withChidi = (courses: object[]) => ({
      ...answered('coming', undefined, 1, [CHIDI]),
      meals: { ...MEALS, courses, answers: { [MEALS.you]: mine, [CHIDI.id]: his } },
    });
    api({
      '/api/guest-links/page': [
        { status: 200, body: withChidi([MAIN, DESSERT]) },
        { status: 200, body: withChidi([{ ...MAIN, picksClose: CLOSED_CLOSE }, DESSERT]) },
      ],
      '/api/guest-links/meals': [
        {
          status: 409,
          body: {
            type: 'https://soirely.com/errors/meal_picks_closed',
            title: 'Picks closed',
            status: 409,
            courses: ['main'],
          },
        },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change main for you' }));
    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send my changes' }));

    const alert = (
      await screen.findByText(/^Picks for Main closed on .*, so your change was not saved\.$/)
    ).closest('[role="alert"]') as HTMLElement;
    expect(screen.getAllByText(/, so your change was not saved\.$/)).toHaveLength(1);
    expect(alert).toBe(document.activeElement);
    const close = alert.parentElement?.querySelector('.mx-close') as HTMLElement;
    expect(close.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/^Picks closed on /)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: `Change main for ${CHIDI.fullName}` })).toBeNull();
  });

  it('shows every pick read-only once Reply by closes answers, with no send and no Change', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...comingBack(
              [
                { ...MAIN, picksClose: CLOSED_CLOSE },
                { ...DESSERT, picksClose: CLOSED_CLOSE },
              ],
              [saved('main', { dish: 'jollof' }), saved('dessert', { answer: 'skipped' })],
            ),
            answersOpen: false,
          },
        },
      ],
    });
    open();

    expect(await screen.findByRole('heading', { name: 'Your meal picks' })).toBeDefined();
    expect(screen.getByText('Jollof rice')).toBeDefined();
    expect(screen.getAllByText(/^Picks closed on /)).toHaveLength(2);
    expect(screen.getByText(/^To change a pick now, ask /)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Send my changes' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Change (main|dessert) for you$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change what the kitchen must know' })).toBeNull();
  });

  it('keeps the refused row and its alert when the 409 comes with answers closed', async () => {
    const before = [
      saved('main', { answer: 'chefsChoice' }),
      saved('dessert', { answer: 'skipped' }),
    ];
    const shut = [
      { ...MAIN, picksClose: CLOSED_CLOSE },
      { ...DESSERT, picksClose: CLOSED_CLOSE },
    ];
    api({
      '/api/guest-links/page': [
        { status: 200, body: comingBack([MAIN, DESSERT], before) },
        { status: 200, body: { ...comingBack(shut, before), answersOpen: false } },
      ],
      '/api/guest-links/meals': [
        {
          status: 409,
          body: {
            type: 'https://soirely.com/errors/meal_picks_closed',
            title: 'Picks closed',
            status: 409,
            courses: ['main'],
          },
        },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change main for you' }));
    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send my changes' }));

    const alert = (
      await screen.findByText(/^Picks for Main closed on .*, so your change was not saved\.$/)
    ).closest('[role="alert"]');
    expect(alert).toBe(document.activeElement);
    expect(screen.getByText('The kitchen will choose')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Send my changes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change my answer' })).toBeNull();
  });

  it('shows For the kitchen on coming back, and sends its change with Send my changes', async () => {
    const before = [saved('main', { dish: 'jollof' }), saved('dessert', { answer: 'skipped' })];
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: comingBack([MAIN, DESSERT], before) }],
      '/api/guest-links/needs': [
        {
          status: 200,
          body: comingBack([MAIN, DESSERT], before, { ...NO_NEEDS, allergies: ['peanuts'] }),
        },
      ],
    });
    open();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Change what the kitchen must know' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Peanuts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('button', { name: 'Change what the kitchen must know' })).toBe(
      document.activeElement,
    );
    expect(screen.getByText('Not sent yet')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Send my changes' }));

    expect(await screen.findByText('Your changes are saved.')).toBeDefined();
    expect(screen.queryByText('Not sent yet')).toBeNull();
    expect(sent.map(({ path }) => path)).toEqual([
      '/api/guest-links/page',
      '/api/guest-links/needs',
    ]);
  });

  it('keeps the picks read-only under the paused card, with each close line and no send (#82715)', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...comingBack(
              [{ ...MAIN, picksClose: CLOSED_CLOSE }, DESSERT],
              [saved('main', { dish: 'jollof' }), saved('dessert', { answer: 'skipped' })],
            ),
            phase: 'paused',
            answersOpen: false,
          },
        },
      ],
    });
    open();

    expect(
      await screen.findByText(
        'Answers are closed while the event is paused. Anything you sent is kept.',
      ),
    ).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Your meal picks' })).toBeDefined();
    expect(screen.getByText('Jollof rice')).toBeDefined();
    expect(screen.getByText(/^Picks closed on /)).toBeDefined();
    expect(screen.getByText(/^Picks close /)).toBeDefined();
    expect(screen.getByText('For the kitchen')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Change (main|dessert) for you$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change what the kitchen must know' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send my changes' })).toBeNull();
    expect(screen.queryByText(/^Saved\. You can change them until/)).toBeNull();
    expect(screen.queryByText(/^To change a pick now, ask/)).toBeNull();
  });

  it('offers no Change on For the kitchen while answers are open and every course is closed', async () => {
    const shut = [
      { ...MAIN, picksClose: CLOSED_CLOSE },
      { ...DESSERT, picksClose: CLOSED_CLOSE },
    ];
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: comingBack(shut, [
            saved('main', { dish: 'jollof' }),
            saved('dessert', { answer: 'skipped' }),
          ]),
        },
      ],
    });
    open();

    expect(await screen.findByRole('heading', { name: 'Your meal picks' })).toBeDefined();
    expect(screen.getByText('For the kitchen')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Change what the kitchen must know' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send my changes' })).toBeNull();
    expect(screen.getByText(/^To change a pick now, ask/)).toBeDefined();
  });

  it('lands on the page as it stands when the API refuses a kitchen change 409', async () => {
    const before = [saved('main', { dish: 'jollof' }), saved('dessert', { answer: 'skipped' })];
    const { sent } = api({
      '/api/guest-links/page': [
        { status: 200, body: comingBack([MAIN, DESSERT], before) },
        {
          status: 200,
          body: { ...comingBack([MAIN, DESSERT], before), phase: 'paused', answersOpen: false },
        },
      ],
      '/api/guest-links/needs': [
        {
          status: 409,
          body: {
            type: 'https://soirely.com/errors/guest.event_paused',
            title: 'Paused',
            status: 409,
          },
        },
      ],
    });
    open();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Change what the kitchen must know' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Peanuts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my changes' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Send my changes' })).toBeNull(),
    );
    expect(screen.queryByText('Not sent yet')).toBeNull();
    expect(screen.queryByText('Not sent. Check your connection and try again.')).toBeNull();
    expect(sent.map(({ path }) => path)).toEqual([
      '/api/guest-links/page',
      '/api/guest-links/needs',
      '/api/guest-links/page',
    ]);
  });

  it('refuses Send my changes when an allergy given on the kitchen row rules out a pick', async () => {
    const before = [saved('main', { dish: 'egusi' }), saved('dessert', { answer: 'skipped' })];
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: comingBack([MAIN, DESSERT], before) }],
    });
    open();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Change what the kitchen must know' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Milk' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my changes' }));

    expect(screen.getByRole('alert').textContent).toBe(
      'A pick contains an allergen. Change it before you send.',
    );
    expect(screen.getByRole('button', { name: 'Change main for you' })).toBe(
      document.activeElement,
    );
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);
  });

  it('says on the first course that an Other allergy isn’t checked, ruling nothing out', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...MEAL_PAGE,
            guest: {
              ...PAGE.guest,
              needs: { ...NO_NEEDS, allergies: ['other'], otherAllergy: 'Kiwi' },
            },
          },
        },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave it as it is' }));

    expect(
      screen.getByText(/allergy isn’t checked against the menu\. The host will confirm\.$/),
    ).toBeDefined();
    expect((screen.getByRole('radio', { name: /Gizdodo/ }) as HTMLInputElement).disabled).toBe(
      false,
    );

    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.queryByText(/allergy isn’t checked against the menu/)).toBeNull();
  });

  it('asks an Everyone gets the same course’s way, then its choice, counted in the total', async () => {
    const rice = {
      ...dish('jollof', 'Jollof rice', ['celery']),
      variants: [
        { id: 'chicken', name: 'Chicken', allergens: ['celery'], diets: [] },
        { id: 'fish', name: 'Fish', allergens: ['fish'], diets: [] },
      ],
      choices: [
        {
          id: 'side',
          question: 'And a side?',
          pick: 1,
          required: true,
          options: [
            { id: 'plantain', name: 'Plantain', allergens: [] },
            { id: 'beans', name: 'Beans', allergens: ['milk'] },
          ],
        },
      ],
    };
    const meals = { ...MEALS, courses: [{ ...MAIN, answer: 'same', dishes: [rice] }] };
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: { ...PAGE, meals } }],
      '/api/guest-links/reply': [{ status: 200, body: { ...answered('coming'), meals } }],
      '/api/guest-links/meals': [{ status: 200, body: { ...answered('coming'), meals } }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));

    expect(screen.getByText('For you · Main · 1 of 1')).toBeDefined();
    expect(screen.getByRole('heading', { name: /Jollof rice · Chicken or Fish\?/ })).toBeDefined();
    expect(screen.queryByRole('radio', { name: /Jollof rice/ })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: /Chicken/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('heading', { name: /Jollof rice · And a side\?/ })).toBeDefined();
    fireEvent.click(screen.getByRole('radio', { name: /Plantain/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send my answer' }));

    await waitFor(() => expect(sent.at(-1)?.path).toBe('/api/guest-links/meals'));
    expect(sent.at(-1)?.body).toEqual({
      token: TOKEN,
      picks: [
        {
          person: MEALS.you,
          course: 'main',
          answer: 'chosen',
          dish: 'jollof',
          variant: 'chicken',
          options: ['plantain'],
        },
      ],
    });
  });

  it('clears a kept pick on Back that an allergy given since rules out, saying why', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: MEAL_PAGE }] });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    fireEvent.click(screen.getByRole('radio', { name: /Pounded yam and egusi/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('radio', { name: 'No dessert for me' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(
      (screen.getByRole('radio', { name: /Pounded yam and egusi/ }) as HTMLInputElement).checked,
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Milk' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    const egusi = screen.getByRole('radio', { name: /Pounded yam and egusi/ }) as HTMLInputElement;
    expect(egusi.checked).toBe(false);
    expect(egusi.disabled).toBe(true);
    expect(
      screen.getByText(
        'Your pick for you, Pounded yam and egusi, was cleared because it contains milk.',
      ),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(
      (screen.getByRole('radio', { name: 'No dessert for me' }) as HTMLInputElement).checked,
    ).toBe(true);
  });
});

describe('Show this at the door (sc-1301)', () => {
  const CODE = { code: 'q2k9tD0tX3vYb1mLw7pZc4sRf8hJn6aE5uGi0oKy2Vx', qrSvg: '<svg></svg>' };
  const NOT_COMING = { ...CHIDI, coming: false };

  it('shows a Coming guest the code, above Add to calendar, telling one with companions coming that it lets them in too', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...answered('coming', undefined, 1, [CHIDI]),
            checkInCode: CODE,
            calendarFeed: '/api/guest-calendars/abc.ics',
          },
        },
      ],
    });
    open();

    const heading = await screen.findByRole('heading', { level: 2, name: 'Show this at the door' });
    const code = screen.getByRole('img', { name: 'Your code for the door. It holds no name.' });
    const calendar = screen.getByRole('heading', { level: 2, name: 'Add to calendar' });

    expect(heading).toBeDefined();
    expect(
      screen.getByText('It lets you and anyone coming with you in. A screenshot works too.'),
    ).toBeDefined();
    expect(code.getAttribute('src')).toBe(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(CODE.qrSvg)}`,
    );
    expect(heading.compareDocumentPosition(calendar) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(
      0,
    );
  });

  it('says only that a screenshot works to a guest alone, or whose companions are all not coming', async () => {
    for (const companions of [[], [NOT_COMING]]) {
      api({
        '/api/guest-links/page': [
          {
            status: 200,
            body: {
              ...answered('coming', undefined, companions.length, companions),
              checkInCode: CODE,
            },
          },
        ],
      });
      const { unmount } = open();

      expect(await screen.findByText('A screenshot works too.')).toBeDefined();
      expect(screen.queryByText(/coming with you in/u)).toBeNull();
      unmount();
      vi.restoreAllMocks();
    }
  });

  it('is not there without a code: no reply, Not coming or Not sure yet', async () => {
    for (const body of [PAGE, answered('notComing'), answered('maybe')]) {
      api({ '/api/guest-links/page': [{ status: 200, body: { ...body, checkInCode: null } }] });
      const { unmount } = open();

      expect(await screen.findAllByRole('heading', { level: 1 })).toBeDefined();
      expect(screen.queryByRole('heading', { name: 'Show this at the door' })).toBeNull();
      unmount();
      vi.restoreAllMocks();
    }
  });
});

describe("on the event's day (sc-24381)", () => {
  const CODE = { code: 'q2k9tD0tX3vYb1mLw7pZc4sRf8hJn6aE5uGi0oKy2Vx', qrSvg: '<svg></svg>' };
  const CEREMONY = {
    title: 'Ceremony',
    startsAt: '2030-11-14T17:20:00+01:00',
    day: '2030-11-14',
    place: null,
  };

  function today(body: object, more: object = {}) {
    return { ...body, onTheDay: true, checkInCode: CODE, ...more };
  }

  function headings(): string[] {
    return screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent ?? '');
  }

  it('leads a Coming guest with Your code, then Where, The day and Your answer, the place shown once', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: today(answered('coming'), {
            programme: [CEREMONY],
            event: { ...PAGE.event, arrivalNote: 'Enter by the garden gate.' },
          }),
        },
      ],
    });
    open();

    await screen.findByRole('heading', { level: 2, name: 'Your code' });

    expect(headings()).toEqual(['Your code', 'Where', 'The day', 'Your answer', 'Messages']);
    expect(screen.getAllByText('The Civic Centre')).toHaveLength(1);
    expect(screen.getAllByText('Ozumba Mbadiwe Ave, Victoria Island, Lagos')).toHaveLength(1);
    expect(screen.getAllByText('Enter by the garden gate.')).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: 'Open in maps' })).toHaveLength(1);
    expect(screen.getByText('Show this at the door')).toBeDefined();
  });

  it('has no Where without a venue name, an address or a note, and the head keeps the time', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: today(answered('coming'), {
            event: { ...PAGE.event, venue: null, arrivalNote: null },
          }),
        },
      ],
    });
    open();

    await screen.findByRole('heading', { level: 2, name: 'Your code' });

    expect(headings()).toEqual(['Your code', 'Your answer', 'Messages']);
    expect(document.querySelector('.gp-cover-line')?.textContent).toMatch(/·/u);
  });

  it("leads Open in maps to the planner's pick by its place ID, before the day and on the day (sc-141292)", async () => {
    const picked = {
      name: 'The Civic Centre',
      address: 'Plot 1, Ozumba Mbadiwe Ave, Lagos',
      placeId: 'ChIJ+Civic/1=',
    };
    const link =
      'https://www.google.com/maps/search/?api=1&query=Plot+1%2C+Ozumba+Mbadiwe+Ave%2C+Lagos&query_place_id=ChIJ%2BCivic%2F1%3D';
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...PAGE, event: { ...PAGE.event, venue: picked } } },
        {
          status: 200,
          body: today(answered('coming'), { event: { ...PAGE.event, venue: picked } }),
        },
      ],
    });
    const first = open();
    expect(await screen.findByText('Plot 1, Ozumba Mbadiwe Ave, Lagos')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open in maps' }).getAttribute('href')).toBe(link);
    first.unmount();

    open();
    await screen.findByRole('region', { name: 'Where' });
    expect(screen.getByRole('link', { name: 'Open in maps' }).getAttribute('href')).toBe(link);
  });

  it('shows a name with no address without Open in maps', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: today(answered('coming'), {
            event: { ...PAGE.event, venue: { name: 'The Civic Centre', address: null } },
          }),
        },
      ],
    });
    open();

    const where = await screen.findByRole('region', { name: 'Where' });

    expect(within(where).getByText('The Civic Centre')).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Open in maps' })).toBeNull();
  });

  it('sits Your table between Where and The day for a seated Coming guest', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: today(answered('coming'), {
            programme: [CEREMONY],
            seating: { seat: { kind: 'table', name: 'Table 4', section: null }, elsewhere: [] },
          }),
        },
      ],
    });
    open();

    await screen.findByRole('heading', { level: 2, name: 'Your code' });

    expect(headings()).toEqual([
      'Your code',
      'Where',
      'Your table',
      'The day',
      'Your answer',
      'Messages',
    ]);
  });

  it('drops the time from the head when Where shows', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: today(answered('coming')) }] });
    open();

    await screen.findByRole('region', { name: 'Where' });

    expect(document.querySelector('.gp-cover-line')?.textContent).not.toMatch(/·/u);
  });

  it('shows an address with no name and Open in maps', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: today(answered('coming'), {
            event: {
              ...PAGE.event,
              venue: { name: null, address: 'Ozumba Mbadiwe Ave, Victoria Island, Lagos' },
            },
          }),
        },
      ],
    });
    open();

    const where = await screen.findByRole('region', { name: 'Where' });

    expect(within(where).getByText('Ozumba Mbadiwe Ave, Victoria Island, Lagos')).toBeDefined();
    expect(within(where).getByRole('link', { name: 'Open in maps' })).toBeDefined();
  });

  it('keeps the party line in Your answer, and leaves it out once answers have closed', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: today(answered('coming', undefined, 1, [CHIDI])) },
      ],
    });
    const { unmount } = open();

    expect(await screen.findByText(/· 2 people$/u)).toBeDefined();
    unmount();
    vi.restoreAllMocks();

    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: today(answered('coming', undefined, 1, [CHIDI]), { answersOpen: false }),
        },
      ],
    });
    open();

    expect(
      await screen.findByText('Answers have closed. Contact your host if something has changed.'),
    ).toBeDefined();
    expect(screen.queryByText(/· 2 people$/u)).toBeNull();
  });

  it('keeps the usual order for Not coming, Not sure yet and no answer', async () => {
    for (const body of [answered('notComing'), answered('maybe'), PAGE]) {
      api({
        '/api/guest-links/page': [
          { status: 200, body: { ...body, onTheDay: true, checkInCode: null } },
        ],
      });
      const { unmount } = open();

      expect(await screen.findAllByRole('heading', { level: 1 })).toBeDefined();
      expect(screen.queryByRole('heading', { name: 'Your code' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Where' })).toBeNull();
      unmount();
      vi.restoreAllMocks();
    }
  });

  it('keeps the usual order for a Coming guest on any other day', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...answered('coming'), onTheDay: false, checkInCode: CODE } },
      ],
    });
    open();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Show this at the door' }),
    ).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Your code' })).toBeNull();
  });

  it('keeps the order the page opened with when the page asks again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...answered('coming'), onTheDay: false, checkInCode: CODE } },
        { status: 200, body: today(answered('coming')) },
      ],
    });
    open();

    await screen.findByRole('heading', { level: 2, name: 'Show this at the door' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });

    expect(screen.getByRole('heading', { level: 2, name: 'Show this at the door' })).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Your code' })).toBeNull();
  });
});

describe("the screen kept on while the code shows on the event's day (sc-24381)", () => {
  const CODE = { code: 'q2k9tD0tX3vYb1mLw7pZc4sRf8hJn6aE5uGi0oKy2Vx', qrSvg: '<svg></svg>' };

  function stubs() {
    const watched: { callback: IntersectionObserverCallback; targets: Element[] }[] = [];
    const sentinel = Object.assign(new EventTarget(), { release: vi.fn(() => Promise.resolve()) });
    const request = vi.fn(() => Promise.resolve(sentinel));

    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly one: { callback: IntersectionObserverCallback; targets: Element[] };
        constructor(callback: IntersectionObserverCallback) {
          this.one = { callback, targets: [] };
          watched.push(this.one);
        }
        observe(target: Element) {
          this.one.targets.push(target);
        }
        unobserve() {}
        disconnect() {}
        takeRecords() {
          return [];
        }
      },
    );
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    const seen = async (isIntersecting: boolean) => {
      await act(async () => {
        for (const one of watched) {
          one.callback(
            one.targets.map((target) => ({ isIntersecting, target }) as IntersectionObserverEntry),
            {} as never,
          );
        }
        await Promise.resolve();
      });
    };

    return { request, sentinel, seen };
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    vi.unstubAllGlobals();
  });

  function day(body: object) {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...body, onTheDay: true, checkInCode: CODE } },
      ],
    });
    open();
  }

  it('asks for the lock with the code in view and lets it go once it scrolls away', async () => {
    const { request, sentinel, seen } = stubs();
    day(answered('coming'));
    await screen.findByRole('heading', { level: 2, name: 'Your code' });

    await seen(true);
    expect(request).toHaveBeenCalledWith('screen');
    await seen(false);
    expect(sentinel.release).toHaveBeenCalled();
  });

  it('asks again when the page comes back with the code in view', async () => {
    const { request, sentinel, seen } = stubs();
    day(answered('coming'));
    await screen.findByRole('heading', { level: 2, name: 'Your code' });
    await seen(true);

    sentinel.dispatchEvent(new Event('release'));
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('never asks for a guest who is not Coming', async () => {
    const { request, seen } = stubs();
    day(answered('notComing'));
    await screen.findAllByRole('heading', { level: 1 });
    await seen(true);

    expect(request).not.toHaveBeenCalled();
  });
});

describe('a guest asked again after a menu change (sc-3913)', () => {
  const [MAIN, DESSERT] = MEALS.courses as [
    (typeof MEALS.courses)[number],
    (typeof MEALS.courses)[number],
  ];
  const changed = (course: string, picked: string, why: object = { why: 'removed' }) => ({
    course,
    answer: 'menuChanged',
    dish: null,
    variant: null,
    options: [],
    changed: { picked, ways: null, allergens: [], ...why },
  });
  const chosen = (course: string, dish: string) => ({
    course,
    answer: 'chosen',
    dish,
    variant: null,
    options: [],
  });
  const back = (answers: Record<string, object[]>, courses: object[] = [MAIN, DESSERT]) => ({
    ...answered('coming', undefined, 1, [CHIDI]),
    meals: { ...MEALS, courses, answers },
  });

  it('opens straight on the changed course, says why, and sends the new pick with Send my changes', async () => {
    const before = back({
      [MEALS.you]: [changed('main', 'Sea bass'), chosen('dessert', 'cake')],
      [CHIDI.id]: [chosen('main', 'jollof'), chosen('dessert', 'cake')],
    });
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: before }],
      '/api/guest-links/meals': [{ status: 200, body: before }],
    });
    open();

    const head = await screen.findByRole('heading', { name: /Pick a new main$/ });
    expect(head.textContent).toContain('For you, Main, 1 of 1.');
    expect(screen.getByText('You picked Sea bass, which is no longer on the menu.')).toBeDefined();
    expect(screen.getByRole('radio', { name: /Let the kitchen choose for me/ })).toBeDefined();
    fireEvent.click(screen.getByRole('radio', { name: /Jollof rice/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByRole('heading', { name: 'Your meal picks' })).toBe(
      document.activeElement,
    );
    expect(screen.getByText('Not sent yet')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Send my changes' }));

    await waitFor(() => expect(sent.map(({ path }) => path)).toContain('/api/guest-links/meals'));
    const body = sent.find(({ path }) => path === '/api/guest-links/meals')?.body as {
      picks: { person: string; course: string; answer: string; dish?: string }[];
    };
    expect(body.picks.find((one) => one.person === MEALS.you && one.course === 'main')).toEqual(
      expect.objectContaining({ answer: 'chosen', dish: 'jollof' }),
    );
  });

  it('walks only the changed courses of the people they changed, naming only their added allergens', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: back({
            [MEALS.you]: [chosen('main', 'jollof'), changed('dessert', 'Coconut cake')],
            [CHIDI.id]: [
              changed('main', 'Pounded yam and egusi', {
                why: 'allergen',
                allergens: ['milk', 'sesame'],
              }),
              chosen('dessert', 'cake'),
            ],
          }),
        },
      ],
    });
    open();

    const first = await screen.findByRole('heading', { name: /Pick a new dessert$/ });
    expect(first.textContent).toContain('For you, Dessert, 1 of 2.');
    fireEvent.click(screen.getByRole('radio', { name: /No dessert/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    const second = await screen.findByRole('heading', { name: /Pick a new main$/ });
    expect(second.textContent).toContain('For Chidi Okonkwo-Williams, Main, 2 of 2.');
    expect(
      screen.getByText(
        'Chidi Okonkwo-Williams picked Pounded yam and egusi, which now contains milk and sesame.',
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(await screen.findByRole('heading', { name: /Pick a new dessert$/ })).toBeDefined();
  });

  it('keeps the row Menu changed on Back, and refuses Send my changes while it is', async () => {
    const { sent } = api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: back({
            [MEALS.you]: [
              changed('main', 'Pounded yam and egusi', { why: 'ways', ways: 2 }),
              chosen('dessert', 'cake'),
            ],
            [CHIDI.id]: [chosen('main', 'jollof'), chosen('dessert', 'cake')],
          }),
        },
      ],
    });
    open();

    expect(
      await screen.findByText('You picked Pounded yam and egusi, which now comes 2 ways.'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    const change = await screen.findByRole('button', { name: 'Change main for you' });
    expect(change).toBe(document.activeElement);
    expect(screen.getByText('Menu changed')).toBeDefined();
    expect(change.getAttribute('aria-describedby')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send my changes' }));

    expect(
      (await screen.findByText('The menu changed for a pick. Pick again before you send.')).closest(
        '[role="alert"]',
      ),
    ).not.toBeNull();
    expect(change).toBe(document.activeElement);
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);
  });

  it('shows a course closed since read-only, with the host in touch, and does not refuse Send', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: back(
            {
              [MEALS.you]: [
                changed('main', 'Jollof rice', { why: 'choices' }),
                chosen('dessert', 'cake'),
              ],
              [CHIDI.id]: [chosen('main', 'jollof'), chosen('dessert', 'cake')],
            },
            [{ ...MAIN, picksClose: { ...CLOSE, closed: true } }, DESSERT],
          ),
        },
      ],
    });
    open();

    expect(await screen.findByRole('heading', { name: 'Your meal picks' })).toBeDefined();
    expect(screen.getByText('You picked Jollof rice, and its choices have changed.')).toBeDefined();
    expect(screen.getByText('The host will be in touch.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Change main for you' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send my changes' }));

    expect(
      await screen.findByText('Nothing has changed, so there is nothing to send.'),
    ).toBeDefined();
  });
});

describe('Send me updates on WhatsApp on Check and send (sc-3950)', () => {
  const ORGANISATION = 'Ìrè Events';
  const LINE = `Soirely sends them on behalf of ${ORGANISATION}. Reply STOP at any time to end them.`;
  const OFFERED = {
    ...PAGE,
    event: { ...PAGE.event, organisation: ORGANISATION },
    whatsApp: { offered: true },
  };
  const AGREED = {
    ...answered('coming'),
    event: OFFERED.event,
    whatsApp: { offered: false },
  };

  async function checking(page: object, reply: object = AGREED) {
    const calls = api({
      '/api/guest-links/page': [{ status: 200, body: page }],
      '/api/guest-links/reply': [{ status: 200, body: reply }],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    expect(screen.getByRole('heading', { name: 'Check and send' })).toBe(document.activeElement);

    return calls;
  }

  function box(): HTMLInputElement {
    return screen.getByRole('checkbox', {
      name: 'Send me updates on WhatsApp',
    }) as HTMLInputElement;
  }

  it('shows the box unticked, its line naming the organisation, before Send my answer', async () => {
    await checking(OFFERED);

    expect(box().checked).toBe(false);
    const line = screen.getByText(LINE);
    expect(box().getAttribute('aria-describedby')).toBe(line.id);
    expect(
      box().compareDocumentPosition(screen.getByRole('button', { name: 'Send my answer' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('records nothing on the tick, and sends the agreement with the words shown only with Send my answer', async () => {
    const { sent } = await checking(OFFERED);

    fireEvent.click(screen.getByText('Send me updates on WhatsApp'));

    expect(box().checked).toBe(true);
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({
      token: TOKEN,
      answer: 'coming',
      whatsApp: { label: 'Send me updates on WhatsApp', line: LINE, language: 'en' },
    });
    expect(screen.queryByRole('checkbox', { name: 'Send me updates on WhatsApp' })).toBeNull();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it('left unticked, sends the answer alone', async () => {
    const { sent } = await checking(OFFERED);

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({ token: TOKEN, answer: 'coming' });
  });

  it('ticked then unticked, sends the answer alone', async () => {
    const { sent } = await checking(OFFERED);

    fireEvent.click(box());
    fireEvent.click(box());
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({ token: TOKEN, answer: 'coming' });
  });

  it('a failed send keeps the box ticked, and nothing is agreed until it goes', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: OFFERED }],
      '/api/guest-links/reply': [
        { status: 500, body: BROKEN },
        { status: 200, body: AGREED },
      ],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    fireEvent.click(box());
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Send my answer' })),
    );
    expect(box().checked).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    expect(sent.filter(({ path }) => path === '/api/guest-links/reply')).toHaveLength(2);
    expect((sent.at(-1)?.body as { whatsApp?: unknown }).whatsApp).toEqual({
      label: 'Send me updates on WhatsApp',
      line: LINE,
      language: 'en',
    });
  });

  it('has no box when the page does not offer it, as for a guest with no mobile number', async () => {
    await checking({ ...OFFERED, whatsApp: { offered: false } });

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it('has no box from an API that says nothing of it', async () => {
    await checking(PAGE);

    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
