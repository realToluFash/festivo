import { fireEvent, render, screen, within } from '@testing-library/react';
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

const IFEOMA = {
  id: '0193f5a8-0000-7000-8000-0000000000c1',
  fullName: 'Ifeoma Okonkwo-Williams',
  coming: true,
  namedByGuest: false,
  needs: NO_NEEDS,
};

const KAMSI = {
  id: '0193f5a8-0000-7000-8000-0000000000c2',
  fullName: 'Kamsi Okonkwo-Williams',
  coming: true,
  namedByGuest: false,
  needs: NO_NEEDS,
};

const SPARE = { id: '0193f5a8-0000-7000-8000-0000000000d9', coming: true, needs: NO_NEEDS };

const PAGE = {
  guest: {
    fullName: ADAEZE,
    reply: null as object | null,
    needs: NO_NEEDS,
    places: 3,
    unnamed: [SPARE] as object[],
    companions: [IFEOMA, KAMSI] as object[],
    household: true,
    coming: true,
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

function replied(answer: string, guest: Partial<typeof PAGE.guest> = {}, recordedBy?: string) {
  return {
    ...PAGE,
    guest: {
      ...PAGE.guest,
      ...guest,
      reply: { answer, at: '2026-10-17T14:20:00+01:00', recordedBy: recordedBy ?? null },
    },
  };
}

const CHIEF = { coming: false };
const CODE = { code: TOKEN, qrSvg: '<svg></svg>' };
const HOUSEHOLD_DOOR = 'It lets your household in. A screenshot works too.';

const NOT_A_HOUSEHOLD = {
  type: 'https://soirely.com/errors/guest_not_household',
  title: 'x',
  status: 422,
};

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

function open() {
  return render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`/i/${TOKEN}`] })} />,
  );
}

const toggle = (name: string) => screen.getByRole('button', { name: `${name} is coming` });

function expectHouseholdKitchenReview() {
  const check = screen.getByRole('region', { name: 'Check and send' });
  const firstRow = check.querySelector('.gk-row');

  expect(within(check).queryByText('Your answer')).toBeNull();
  expect(firstRow?.textContent).toContain('Who’s coming');
  expect(firstRow?.textContent).toContain(`Not coming: ${ADAEZE}`);
}

afterEach(async () => {
  await i18next.changeLanguage('en');
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("a household's Who's coming? (sc-5223)", () => {
  it('asks Who’s coming? first: the invitation holder, the named companions, then Your guest 4', async () => {
    api({ '/api/guest-links/page': [{ status: 200, body: PAGE }] });
    open();

    expect(await screen.findByRole('heading', { name: 'Who’s coming?' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Yes, I’ll be there' })).toBeNull();
    expect(screen.getByText('Invitation holder')).toBeDefined();
    expect(screen.queryByText('That’s you')).toBeNull();
    expect(
      screen.getByText('Amara and Tobi have invited your household, up to 4 people.'),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Add a name for Your guest 4' })).toBeDefined();
    expect(screen.getByText('4 of 4 coming').getAttribute('role')).toBe('status');

    fireEvent.click(toggle(ADAEZE));

    expect(toggle(ADAEZE).ariaPressed).toBe('false');
    expect(screen.getByText('3 of 4 coming')).toBeDefined();
    expect(screen.getByRole('button', { name: 'I’m not sure yet' })).toBeDefined();
  });

  it('sends the Chief case as Coming with the named guest’s own Not coming, and no kitchen card for them', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 200, body: replied('coming', CHIEF) }],
    });
    open();

    await screen.findByRole('heading', { name: 'Who’s coming?' });
    fireEvent.click(toggle(ADAEZE));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByRole('heading', { name: 'Anything the kitchen must know?' })).toBeDefined();
    expect(screen.queryByText('You')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));

    expectHouseholdKitchenReview();
    expect(
      screen.getByText('Coming: Ifeoma Okonkwo-Williams, Kamsi Okonkwo-Williams and Your guest 4'),
    ).toBeDefined();
    expect(screen.getByText(`Not coming: ${ADAEZE}`)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Change who is coming' }));
    expect(screen.getByRole('heading', { name: 'Who’s coming?' })).toBeDefined();
    expect(toggle(ADAEZE).ariaPressed).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByText(`Not coming: ${ADAEZE}`)).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({
      token: TOKEN,
      answer: 'coming',
      coming: false,
      companions: [
        { id: IFEOMA.id, fullName: IFEOMA.fullName, coming: true },
        { id: KAMSI.id, fullName: KAMSI.fullName, coming: true },
      ],
      unnamed: [{ id: SPARE.id, coming: true }],
    });
  });

  it('skips the kitchen step with nobody coming, and sends Not coming', async () => {
    const nobody = {
      coming: false,
      companions: [
        { ...IFEOMA, coming: false },
        { ...KAMSI, coming: false },
      ],
      unnamed: [{ ...SPARE, coming: false }],
    };
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 200, body: replied('notComing', nobody) }],
    });
    open();

    for (const name of [ADAEZE, IFEOMA.fullName, KAMSI.fullName, 'Your guest 4'])
      fireEvent.click(await screen.findByRole('button', { name: `${name} is coming` }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByRole('heading', { name: 'Check and send' })).toBe(document.activeElement);
    expect(screen.getByText('Nobody from your household is coming')).toBeDefined();
    expect(screen.getByText('Your reply will be Not coming.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('button', { name: 'Change my answer' })).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({
      token: TOKEN,
      answer: 'notComing',
      coming: false,
      companions: [
        { id: IFEOMA.id, fullName: IFEOMA.fullName, coming: false },
        { id: KAMSI.id, fullName: KAMSI.fullName, coming: false },
      ],
      unnamed: [{ id: SPARE.id, coming: false }],
    });
  });

  it('sends Not sure yet at once, with nothing else', async () => {
    const { sent } = api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 200, body: replied('maybe') }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'I’m not sure yet' }));

    expect(await screen.findByRole('button', { name: 'Change my answer' })).toBeDefined();
    expect(sent.at(-1)?.body).toEqual({ token: TOKEN, answer: 'maybe' });
  });

  it('shows a returning household who is and isn’t coming, and Change my answer reopens the saved toggles', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...replied('coming', CHIEF), checkInCode: CODE } },
      ],
    });
    open();

    expect(await screen.findByText(`Not coming: ${ADAEZE}`)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }));

    expect(screen.getByRole('heading', { name: 'Who’s coming?' })).toBe(document.activeElement);
    expect(toggle(ADAEZE).ariaPressed).toBe('false');
    expect(toggle(IFEOMA.fullName).ariaPressed).toBe('true');

    fireEvent.click(toggle(IFEOMA.fullName));
    fireEvent.click(toggle(ADAEZE));
    fireEvent.click(screen.getByRole('button', { name: 'Keep my answer' }));
    expect(screen.getByRole('heading', { name: `We’ll miss you, ${ADAEZE}.` })).toBeDefined();
    expect(screen.getByText(`Not coming: ${ADAEZE}`)).toBeDefined();
    expect(screen.getByText(HOUSEHOLD_DOOR)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }));

    expect(toggle(IFEOMA.fullName).ariaPressed).toBe('true');
  });

  it('reads a change to the named guest’s own toggle alone as saved, not as nothing changed', async () => {
    api({
      '/api/guest-links/page': [{ status: 200, body: replied('coming') }],
      '/api/guest-links/reply': [{ status: 200, body: replied('coming', CHIEF) }],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    fireEvent.click(toggle(ADAEZE));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByText(`Not coming: ${ADAEZE}`)).toBeDefined();
    expect(screen.queryByText(/Nothing has changed/)).toBeNull();
  });

  it.each([false, true])(
    'greets the named guest after resending with their own row set to %s',
    async (coming) => {
      api({
        '/api/guest-links/page': [{ status: 200, body: replied('coming', CHIEF) }],
        '/api/guest-links/reply': [{ status: 200, body: replied('coming', { coming }) }],
      });
      open();

      fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
      if (coming) fireEvent.click(toggle(ADAEZE));
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
      fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

      const name = coming ? `See you there, ${ADAEZE}.` : `We’ll miss you, ${ADAEZE}.`;
      expect(await screen.findByRole('heading', { name })).toBeDefined();
    },
  );

  it('reopens a reply the hosts recorded the same way', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...replied('coming', CHIEF, 'Amara'), checkInCode: CODE } },
      ],
    });
    open();

    const heading = await screen.findByRole('heading', { name: 'Your answer is Coming.' });
    expect(heading.previousElementSibling?.classList.contains('is-coming')).toBe(true);
    expect(screen.getByText(HOUSEHOLD_DOOR)).toBeDefined();
    expect(screen.getByText(/Amara recorded this answer for you/)).toBeDefined();
    expect(screen.getByText(`Not coming: ${ADAEZE}`)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }));

    expect(screen.getByRole('heading', { name: 'Who’s coming?' })).toBeDefined();
  });

  it('says the invitation changed on a 422, and Reload the invitation opens it as it is now', async () => {
    const plain = { ...PAGE, guest: { ...PAGE.guest, household: false } };
    api({
      '/api/guest-links/page': [
        { status: 200, body: PAGE },
        { status: 200, body: plain },
      ],
      '/api/guest-links/reply': [{ status: 422, body: NOT_A_HOUSEHOLD }],
    });
    open();

    await screen.findByRole('heading', { name: 'Who’s coming?' });
    fireEvent.click(toggle(ADAEZE));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    const reload = await screen.findByRole('button', { name: 'Reload the invitation' });
    expectHouseholdKitchenReview();
    expect(
      screen.getByText(
        'Your answer wasn’t sent. Amara and Tobi changed this invitation while you were answering. Reload it to see it as it is now.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Send my answer' })).toBeNull();

    fireEvent.click(reload);

    expect(await screen.findByRole('button', { name: 'Yes, I’ll be there' })).toBeDefined();
  });

  it('says a failed Reload the invitation didn’t load, and a press that works reopens the invitation without it', async () => {
    const plain = { ...PAGE, guest: { ...PAGE.guest, household: false } };
    api({
      '/api/guest-links/page': [
        { status: 200, body: PAGE },
        { status: 500, body: {} },
        { status: 200, body: plain },
      ],
      '/api/guest-links/reply': [{ status: 422, body: NOT_A_HOUSEHOLD }],
    });
    open();

    await screen.findByRole('heading', { name: 'Who’s coming?' });
    fireEvent.click(toggle(ADAEZE));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reload the invitation' }));

    await screen.findByText('The invitation didn’t load. Check your connection and try again.');
    expectHouseholdKitchenReview();
    expect(screen.getByRole('alert').textContent).toBe(
      'The invitation didn’t load. Check your connection and try again.',
    );
    expect(
      screen
        .getAllByRole('status')
        .some((one) =>
          /changed this invitation while you were answering/.test(one.textContent ?? ''),
        ),
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Reload the invitation' }));

    expect(await screen.findByRole('button', { name: 'Yes, I’ll be there' })).toBeDefined();
    expect(screen.queryByText(/didn’t load/)).toBeNull();
  });

  it('says the same on Check and send with nobody coming when a place is no longer theirs', async () => {
    const gone = {
      type: 'https://soirely.com/errors/validation_failed',
      title: 'x',
      status: 422,
      violations: [{ propertyPath: 'companions[1].id', message: 'x', code: 'validation_failed' }],
    };
    api({
      '/api/guest-links/page': [{ status: 200, body: PAGE }],
      '/api/guest-links/reply': [{ status: 422, body: gone }],
    });
    open();

    for (const name of [ADAEZE, IFEOMA.fullName, KAMSI.fullName, 'Your guest 4'])
      fireEvent.click(await screen.findByRole('button', { name: `${name} is coming` }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByRole('button', { name: 'Reload the invitation' })).toBe(
      document.activeElement,
    );
  });

  it('leaves a guest who isn’t a household with sc-3779’s step', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...PAGE, guest: { ...PAGE.guest, household: false } } },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Yes, I’ll be there' }));

    expect(screen.getByRole('heading', { name: 'Who’s coming with you?' })).toBeDefined();
    expect(screen.getByText('That’s you')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Add a name for Your guest 3' })).toBeDefined();
  });

  const PAUSED_SEND = {
    type: 'https://soirely.com/errors/event_paused',
    title: 'The event is paused.',
    status: 409,
  };
  const REFUSED = 'Answers closed before this was sent. Everything you chose is still here.';
  const paused = { ...PAGE, phase: 'paused', answersOpen: false };

  it('keeps nobody coming on Check and send when the send is refused 409 event_paused', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: PAGE },
        { status: 200, body: paused },
      ],
      '/api/guest-links/reply': [{ status: 409, body: PAUSED_SEND }],
    });
    open();

    for (const name of [ADAEZE, IFEOMA.fullName, KAMSI.fullName, 'Your guest 4'])
      fireEvent.click(await screen.findByRole('button', { name: `${name} is coming` }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByText(REFUSED)).toBeDefined();
    expect(screen.getByText('Nobody from your household is coming')).toBeDefined();
    expect(
      screen.getByText(
        `Not coming: ${ADAEZE}, Ifeoma Okonkwo-Williams, Kamsi Okonkwo-Williams and Your guest 4`,
      ),
    ).toBeDefined();
    expect(screen.queryByText('Your answer: Coming')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send my answer' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Change/ })).toBeNull();
  });

  it('keeps who is coming and who is not on Check and send when the Chief case is refused 409 event_paused', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: PAGE },
        { status: 200, body: paused },
      ],
      '/api/guest-links/reply': [{ status: 409, body: PAUSED_SEND }],
    });
    open();

    await screen.findByRole('heading', { name: 'Who’s coming?' });
    fireEvent.click(toggle(ADAEZE));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(await screen.findByText(REFUSED)).toBeDefined();
    expect(
      screen.getByText('Coming: Ifeoma Okonkwo-Williams, Kamsi Okonkwo-Williams and Your guest 4'),
    ).toBeDefined();
    expect(screen.getByText(`Not coming: ${ADAEZE}`)).toBeDefined();
    expect(screen.queryByText('Your answer: Coming')).toBeNull();
    expect(screen.queryByText(/4 people/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send my answer' })).toBeNull();
  });

  it('lists who is coming and who is not under Your answer on the event’s day', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...replied('coming', CHIEF), onTheDay: true } },
      ],
    });
    open();

    expect(await screen.findByRole('heading', { name: 'Your answer' })).toBeDefined();
    expect(
      screen.getByText('Coming: Ifeoma Okonkwo-Williams, Kamsi Okonkwo-Williams and Your guest 4'),
    ).toBeDefined();
    expect(screen.getByText(`Not coming: ${ADAEZE}`)).toBeDefined();
    expect(screen.queryByText(/4 people/)).toBeNull();
  });
});

describe('where a household coming without its named guest sits (sc-166645)', () => {
  const MAIN = (name: string) => ({ kind: 'table', name, section: 'Main hall' });
  const SEATED = {
    seat: null,
    elsewhere: [
      { name: IFEOMA.fullName, seat: MAIN('Table 4') },
      { name: KAMSI.fullName, seat: MAIN('Table 4') },
      { name: null, seat: MAIN('Table 6') },
    ],
  };
  const LINES = [
    'Ifeoma Okonkwo-Williams: Table 4 · Main hall',
    'Kamsi Okonkwo-Williams: Table 4 · Main hall',
    'Your guest: Table 6 · Main hall',
  ];
  const lines = () =>
    within(screen.getByRole('region', { name: 'Where your household sits' }))
      .getAllByRole('listitem')
      .map((one) => one.textContent);

  it.each([
    ['en', `We’ll miss you, ${ADAEZE}.`, HOUSEHOLD_DOOR],
    [
      'es',
      `Le echaremos de menos, ${ADAEZE}.`,
      'Con este código entra su hogar. También sirve una captura de pantalla.',
    ],
    [
      'fr',
      `Vous nous manquerez, ${ADAEZE}.`,
      'Ce code fait entrer votre foyer. Une capture d’écran convient aussi.',
    ],
    [
      'pt',
      `Vamos sentir a sua falta, ${ADAEZE}.`,
      'Este código dá entrada ao seu agregado. Uma captura de ecrã também serve.',
    ],
  ])(
    'greets the named guest and admits their household in %s before and after tables are shared',
    async (chosen, greeting, door) => {
      for (const seating of [null, SEATED]) {
        api({
          '/api/guest-links/page': [
            {
              status: 200,
              body: {
                ...replied('coming', CHIEF),
                seating,
                checkInCode: CODE,
                language: { ...PAGE.language, chosen },
              },
            },
          ],
        });
        const { unmount } = open();
        const heading = await screen.findByRole('heading', { name: greeting });
        expect(heading.previousElementSibling?.classList.contains('is-not-coming')).toBe(true);
        expect(screen.getByText(door)).toBeDefined();
        unmount();
      }
    },
  );

  it.each([
    [
      'coming',
      {},
      `See you there, ${ADAEZE}.`,
      'It lets you and anyone coming with you in. A screenshot works too.',
    ],
    [
      'coming',
      { household: false, coming: false },
      `See you there, ${ADAEZE}.`,
      'It lets you and anyone coming with you in. A screenshot works too.',
    ],
    [
      'coming',
      { household: false, places: 0, companions: [], unnamed: [] },
      `See you there, ${ADAEZE}.`,
      'A screenshot works too.',
    ],
    ['notComing', CHIEF, `We’ll miss you, ${ADAEZE}.`, null],
    ['maybe', CHIEF, `Thanks for letting us know, ${ADAEZE}.`, null],
  ] satisfies [string, Partial<typeof PAGE.guest>, string, string | null][])(
    'keeps the existing heading and door for %s with %j',
    async (answer, guest, greeting, door) => {
      api({
        '/api/guest-links/page': [
          { status: 200, body: { ...replied(answer, { ...guest }), checkInCode: CODE } },
        ],
      });
      open();
      expect(await screen.findByRole('heading', { name: greeting })).toBeDefined();
      if (door == null) expect(screen.queryByText('Show this at the door')).toBeNull();
      else expect(screen.getByText(door)).toBeDefined();
    },
  );

  it('lists every seated companion under the answer, those sharing a table included, and no Your table', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...replied('coming', CHIEF), seating: SEATED } },
      ],
    });
    open();

    expect(await screen.findByText('Where your household sits')).toBeDefined();
    expect(lines()).toEqual(LINES);
    expect(screen.queryByText(/^Your (table|seat)/u)).toBeNull();
    expect(
      screen
        .getByRole('region', { name: 'Where your household sits' })
        .querySelector('.is-lead svg'),
    ).not.toBeNull();
  });

  it('sits between Where and The day on the event’s day', async () => {
    api({
      '/api/guest-links/page': [
        {
          status: 200,
          body: {
            ...replied('coming', CHIEF),
            seating: SEATED,
            checkInCode: CODE,
            onTheDay: true,
            started: true,
            programme: [
              {
                title: 'Ceremony',
                startsAt: '2030-11-14T16:00:00+01:00',
                day: '2030-11-14',
                place: null,
              },
            ],
          },
        },
      ],
    });
    open();

    const heading = await screen.findByRole('heading', {
      level: 2,
      name: 'Where your household sits',
    });
    const order = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);

    expect(screen.getByText(HOUSEHOLD_DOOR)).toBeDefined();
    expect(order.indexOf('Where your household sits')).toBe(order.indexOf('Where') + 1);
    expect(heading).toBeDefined();
    expect(lines()).toEqual(LINES);
  });

  it('shows nothing about seating with nobody seated, before sharing, or after Stop sharing', async () => {
    for (const seating of [{ seat: null, elsewhere: [] }, null, undefined]) {
      vi.restoreAllMocks();
      api({
        '/api/guest-links/page': [{ status: 200, body: { ...replied('coming', CHIEF), seating } }],
      });
      const { unmount } = open();

      expect(await screen.findByText(`Not coming: ${ADAEZE}`)).toBeDefined();
      expect(screen.queryByText('Where your household sits')).toBeNull();
      expect(screen.queryByText(/^Your (table|seat)/u)).toBeNull();
      unmount();
    }
  });

  it('drops a companion marked Not coming once Send my answer succeeds', async () => {
    api({
      '/api/guest-links/page': [
        { status: 200, body: { ...replied('coming', CHIEF), seating: SEATED } },
      ],
      '/api/guest-links/reply': [
        {
          status: 200,
          body: {
            ...replied('coming', { ...CHIEF, companions: [IFEOMA, { ...KAMSI, coming: false }] }),
            seating: { seat: null, elsewhere: [SEATED.elsewhere[0], SEATED.elsewhere[2]] },
          },
        },
      ],
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }));
    fireEvent.click(toggle(KAMSI.fullName));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    while (screen.queryByRole('button', { name: 'Send my answer' }) == null) {
      fireEvent.click(
        screen.queryByRole('button', { name: 'Nothing to add' }) ??
          screen.getByRole('button', { name: 'Next' }),
      );
    }
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));

    expect(
      await screen.findByText(`Not coming: ${ADAEZE} and Kamsi Okonkwo-Williams`),
    ).toBeDefined();
    expect(lines()).toEqual([LINES[0], LINES[2]]);
  });
});
