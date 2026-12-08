import { fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../index.tsx';

const TOKEN = 'goJP8j72G8dKsdGysCtB7qA4o2SdVzDrjFodz60tDDc';
const ADAEZE = 'Chief Mrs Adaeze Okonkwo-Williams';

type Answer = { status: number; body?: unknown };

function json({ status, body }: Answer): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json' },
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

const BROKEN = { type: 'https://soirely.com/errors/internal_error', title: 'x', status: 500 };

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

const QUESTION = {
  state: 'question',
  on: null,
  options: [
    { key: 'week', on: '2030-10-22' },
    { key: 'twoWeeks', on: '2030-10-29' },
    { key: 'weekBefore', on: '2030-11-07' },
    { key: 'never', on: null },
  ],
  replyBy: false,
};

function notSure(askAgain: object | null) {
  return { ...answered('maybe'), askAgain };
}

const REFUSED = {
  type: 'https://soirely.com/errors/validation_failed',
  title: 'x',
  status: 422,
  violations: [{ propertyPath: 'when', message: 'x', code: 'validation_failed' }],
};

const CHANGED = { type: 'https://soirely.com/errors/reply_changed', title: 'x', status: 409 };

async function chosen(name: string): Promise<void> {
  fireEvent.click(await screen.findByRole('radio', { name: new RegExp(`^${name}`, 'u') }));
}

function save(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
}

describe('when to ask a Not sure yet guest again (sc-1363)', () => {
  it('asks after Not sure yet with each date that qualifies, and says the day once saved', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 200, body: notSure(QUESTION) }],
      '/api/guest-links/ask-again': [
        {
          status: 200,
          body: notSure({ ...QUESTION, state: 'will', on: '2030-10-22', options: [] }),
        },
      ],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'I’m not sure yet' }));

    const group = await screen.findByRole('group', { name: 'When should we ask you again?' });
    expect(
      Array.from(group.querySelectorAll('.gp-again-name')).map((one) => one.textContent),
    ).toEqual(['In a week', 'In two weeks', 'A week before the event', 'Don’t ask me again']);
    expect(group.textContent).toMatch(/October 22/u);

    await chosen('In a week');
    save();

    const saved = await screen.findByText(/^We’ll ask you on .*October 22\.$/u);
    expect(saved.closest('[role="status"]')).not.toBeNull();
    expect(sent.at(-1)).toEqual({
      path: '/api/guest-links/ask-again',
      body: { token: TOKEN, when: 'week', on: '2030-10-22' },
    });
  });

  it('says to choose when Save is pressed with nothing chosen, and sends nothing', async () => {
    const { sent } = api({ '/api/guest-links/page': [{ status: 200, body: notSure(QUESTION) }] });
    open();
    await screen.findByRole('group', { name: 'When should we ask you again?' });

    save();

    const empty = await screen.findByText('Choose when we should ask you, or Don’t ask me again.');
    expect(empty.closest('[role="alert"]')).not.toBeNull();
    expect(sent.map(({ path }) => path)).toEqual(['/api/guest-links/page']);
  });

  it('keeps the choice when a save does not reach us, and sends again', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: notSure(QUESTION) }],
      '/api/guest-links/ask-again': [
        { status: 500, body: BROKEN },
        { status: 200, body: notSure({ ...QUESTION, state: 'wont', options: [] }) },
      ],
    });
    open();
    await chosen('Don’t ask me again');
    save();

    const unsent = await screen.findByText(
      'Not saved. Check your connection and press Save again.',
    );
    expect(unsent.closest('[role="alert"]')).not.toBeNull();
    expect(
      screen.getByRole<HTMLInputElement>('radio', { name: 'Don’t ask me again' }).checked,
    ).toBe(true);

    save();
    expect(await screen.findByText('We won’t ask again.')).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({ token: TOKEN, when: 'never', on: null });
  });

  it('asks again with what qualifies now after a 422, and says it is too close when nothing does', async () => {
    const { sent } = api({
      '/api/guest-links/page': [
        { status: 200, body: notSure(QUESTION) },
        { status: 200, body: notSure({ ...QUESTION, options: QUESTION.options.slice(1) }) },
        { status: 200, body: notSure({ ...QUESTION, state: 'none', options: [], replyBy: true }) },
      ],
      '/api/guest-links/ask-again': [
        { status: 422, body: REFUSED },
        { status: 422, body: REFUSED },
      ],
    });
    open();
    await chosen('In a week');
    save();

    const moved = await screen.findByText(
      'Not saved. The choices have changed since you opened this page. Choose again.',
    );
    expect(moved.closest('[role="alert"]')).not.toBeNull();
    expect(screen.queryByRole('radio', { name: /^In a week/u })).toBeNull();
    expect(screen.getAllByRole<HTMLInputElement>('radio').some((one) => one.checked)).toBe(false);

    await chosen('In two weeks');
    save();

    expect(
      await screen.findByText('Not saved. Answers close too soon for us to ask you again.'),
    ).toBeDefined();
    expect(screen.queryByRole('group', { name: 'When should we ask you again?' })).toBeNull();
    expect(
      sent.filter(({ path }) => path === '/api/guest-links/ask-again').map(({ body }) => body),
    ).toEqual([
      { token: TOKEN, when: 'week', on: '2030-10-22' },
      { token: TOKEN, when: 'twoWeeks', on: '2030-10-29' },
    ]);
  });

  it('shows the answer as it now stands after a 409', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: notSure(QUESTION) },
        { status: 200, body: answered('coming') },
      ],
      '/api/guest-links/ask-again': [{ status: 409, body: CHANGED }],
    });
    open();
    await chosen('In a week');
    save();

    expect(await screen.findByRole('heading', { name: `See you there, ${ADAEZE}.` })).toBeDefined();
    expect(screen.queryByRole('group', { name: 'When should we ask you again?' })).toBeNull();
  });

  it('shows what was saved when the guest comes back, quietly, and nothing once the ask has gone', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: notSure({ ...QUESTION, state: 'will', on: '2030-10-22', options: [] }),
        },
      ],
    });
    const { unmount } = open();

    const quiet = await screen.findByText(/^We’ll ask you on .*October 22\.$/u);
    expect(quiet.closest('[role="status"]')).toBeNull();
    unmount();

    api({
      '/api/guest-links/page': [
        { status: 200, body: notSure({ ...QUESTION, state: 'none', options: [] }) },
      ],
    });
    open();
    expect(
      await screen.findByRole('heading', { name: `Thanks for letting us know, ${ADAEZE}.` }),
    ).toBeDefined();
    expect(screen.queryByText(/ask you/u)).toBeNull();
  });
});
