import type {
  FloorRead,
  PlateStage,
  ServiceAskRead,
  ServiceCourseRead,
  ServiceGuestRead,
  ServiceOrderRead,
} from '@soirely/domain';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState } from '../../session.ts';
import { tokens } from '../../tokens.ts';
import { routes } from '../index.tsx';

const ME = {
  userId: 'u_bisi',
  name: 'Bisi Lawal',
  email: '',
  verified: true,
  complete: true,
  awaiting: null,
  providers: [],
  hasPassword: false,
  needsOrganisation: false,
  organisation: null,
  organisationCountry: null,
  organisations: [],
  timezone: null,
  waitingFor: null,
};

const hub = vi.hoisted(() => ({ message: (_data: unknown) => {} }));

vi.mock('../app/events/useHubTopics.ts', () => ({
  useHubTopics: (_topics: unknown, _subscribe: unknown, onMessage: (data: unknown) => void) => {
    hub.message = onMessage;
  },
}));

const NO_FLAGS = { allergens: [], allergenOther: null, diet: [], dietOther: null };

function ask(extra: Partial<ServiceAskRead> = {}): ServiceAskRead {
  return {
    guestId: 'ada',
    at: '2026-12-12T19:12:00Z',
    by: 'lead',
    endedAt: null,
    ended: null,
    has: ['chicken', 'rice', 'plantain'],
    refused: {},
    emptied: false,
    ...extra,
  };
}

function ada(order: Partial<ServiceOrderRead> = {}): ServiceGuestRead {
  return {
    id: 'ada',
    seat: 1,
    name: 'Adaeze Obi',
    flags: NO_FLAGS,
    noOrder: null,
    order: {
      id: 'plate',
      guestId: 'ada',
      courseId: 'main',
      isOrder: true,
      stage: 'toServe',
      items: [
        { key: 'chicken', name: 'Chicken', state: 'runOut' },
        { key: 'rice', name: 'Jollof rice', state: 'ready' },
      ],
      trayId: null,
      owedReason: null,
      sentBack: [],
      held: true,
      holding: ['chicken'],
      choice: null,
      owed: [],
      waitingForChoice: ['chicken'],
      ...order,
    },
  };
}

function floor(
  guest: ServiceGuestRead,
  { asks = [], section = 'B' }: { asks?: ServiceAskRead[]; section?: string } = {},
): FloorRead {
  const course: ServiceCourseRead = {
    phase: 'on',
    course: { id: 'main', name: 'Main' },
    items: [
      { key: 'chicken', name: 'Chicken', state: 'runOut', readyIn: null, asks },
      { key: 'fish', name: 'Grilled fish', state: 'ready', readyIn: null },
      { key: 'beef', name: 'Beef', state: 'ready', readyIn: null },
      { key: 'rice', name: 'Jollof rice', state: 'ready', readyIn: null },
      { key: 'suya', name: 'Suya', state: 'runOut', readyIn: null },
      { key: 'plantain', name: 'Plantain', state: 'preparing', readyIn: 4 },
    ],
    trays: [],
    tables: [
      {
        key: 'Table 2',
        kind: 'table',
        name: 'Table 2',
        seats: [],
        section: { id: section, name: `Section ${section}` },
        people: [{ id: 'staff', name: 'Bisi Lawal' }],
        firedAt: '2026-12-12T19:00:00Z',
        guests: [guest],
      },
    ],
  };

  return {
    event: 'Adaeze & Tunde',
    yours: [{ id: 'B', name: 'Section B' }],
    floorLead: 'Ifeoma Nduka',
    manage: false,
    courses: [course],
  };
}

const asked = (extra: Partial<ServiceAskRead> = {}) => floor(ada(), { asks: [ask(extra)] });

function answered(chosen: string | null, stage: PlateStage = 'toServe', byGuest = true): FloorRead {
  return floor(
    ada({
      stage,
      held: false,
      holding: [],
      waitingForChoice: [],
      items: [
        ...(chosen == null ? [] : [{ key: chosen, name: 'Beef', state: 'ready' as const }]),
        { key: 'rice', name: 'Jollof rice', state: 'ready' },
      ],
      replacements: [
        {
          item: 'chicken',
          with: chosen,
          withName: chosen == null ? null : 'Beef',
          at: '2026-12-12T19:15:00Z',
          by: 'staff',
          byGuest,
          plates: ['plate'],
        },
      ],
    }),
    {
      asks: [
        ask({
          ended: byGuest ? 'answered' : 'leadChose',
          endedAt: '2026-12-12T19:15:00Z',
          has: ['rice', 'plantain', ...(chosen == null ? [] : [chosen])],
        }),
      ],
    },
  );
}

let now: FloorRead;
let sent: { path: string; body: unknown }[] = [];
let answer: () => Response | Promise<Response>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status === 200 ? 'application/json' : 'application/problem+json' },
  });

/** The answer is recorded, and the next read of Floor is `next`. */
const records = (next: FloorRead) => () => {
  now = next;

  return json({});
};

async function open(read: FloorRead) {
  now = read;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith('/items/answers')) {
      sent.push({ path, body: JSON.parse(String(init?.body)) });

      return answer();
    }

    return json(path.endsWith('/service/floor') ? now : {});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/floor/e1'] })} />);
  fireEvent.click(await screen.findByRole('button', { name: /^Table 2,/u }));
}

const seat = () => within(document.querySelector<HTMLElement>('.flr-seat')!);
const choice = (name: string) => seat().getByRole('radio', { name });
const button = (name: string) => seat().getByRole('button', { name });
const lose = () => act(() => void window.dispatchEvent(new Event('offline')));
const elsewhere = (next: FloorRead) => {
  now = next;
  act(() => hub.message({ type: 'patch' }));
};

describe('a run-out guest on Floor in the browser (sc-154259)', () => {
  beforeEach(() => {
    sent = [];
    answer = () => json({});
    tokens.clear();
    localStorage.clear();
    __setSessionState({ status: 'signedIn', session: ME });
  });
  afterEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    await i18next.changeLanguage('en');
  });

  it('reads a held guest’s run-out items, one line each, in place of the holding items and the time, and keeps their choices', async () => {
    await open(
      floor(
        ada({
          holding: ['chicken', 'suya', 'plantain'],
          waitingForChoice: ['chicken', 'suya'],
        }),
      ),
    );

    expect(seat().getByText('Chicken has run out · waiting for the floor lead')).toBeTruthy();
    expect(seat().getByText('Suya has run out · waiting for the floor lead')).toBeTruthy();
    expect(seat().queryByText(/Plantain|Ready in about/u)).toBeNull();
    expect(button('What’s ready, now')).toBeTruthy();
    expect(button('Wait for all')).toBeTruthy();
    expect(seat().queryByRole('radiogroup')).toBeNull();
    expect(screen.getAllByText('Waiting on the kitchen').length).toBeGreaterThan(0);
  });

  it('still reads what holds a guest, and its time, when nothing has run out', async () => {
    await open(floor(ada({ holding: ['plantain'], waitingForChoice: [] })));

    expect(seat().getByText('Plantain · Ready in about 4 min')).toBeTruthy();
  });

  it('gives an asked guest’s choices in one radiogroup under their name, a heading, each ending with the name', async () => {
    await open(asked());

    expect(seat().getByText('Chicken has run out · asking at the table')).toBeTruthy();
    expect(seat().queryByText(/waiting for the floor lead/u)).toBeNull();
    expect(seat().getByRole('heading', { name: 'Adaeze Obi' })).toBeTruthy();
    const group = within(seat().getByRole('radiogroup', { name: 'Adaeze Obi' }));
    expect(group.getAllByRole('radio').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Serve Grilled fish, Adaeze Obi',
      'Serve Beef, Adaeze Obi',
      'Serve without Chicken, Adaeze Obi',
    ]);
    expect(button('Wait for all')).toBeTruthy();
  });

  it('heads a guest with no name by their seat', async () => {
    await open(floor({ ...ada(), name: null }, { asks: [ask()] }));

    expect(seat().getByRole('heading', { name: 'Seat 1' })).toBeTruthy();
    expect(choice('Serve Beef, Seat 1')).toBeTruthy();
  });

  it('shows the asking line and no choices where the person may not write', async () => {
    await open(floor(ada(), { asks: [ask()], section: 'C' }));

    expect(seat().getByText('Chicken has run out · asking at the table')).toBeTruthy();
    expect(seat().queryByRole('radiogroup')).toBeNull();
    expect(seat().queryByRole('heading')).toBeNull();
    expect(seat().queryAllByRole('button')).toEqual([]);
  });

  it('makes a conflicting item a line, and says when its allergens aren’t stated', async () => {
    const guest = { ...ada(), flags: { ...NO_FLAGS, allergens: ['peanuts'] } };
    await open(
      floor(guest, {
        asks: [
          ask({ refused: { fish: { why: 'allergen', flag: 'fish' }, beef: { why: 'notStated' } } }),
        ],
      }),
    );

    expect(seat().getByText('Not for Adaeze Obi · Fish allergy')).toBeTruthy();
    expect(seat().getByText('Not for Adaeze Obi · Peanut allergy')).toBeTruthy();
    expect(seat().getByText('Beef’s allergens aren’t stated')).toBeTruthy();
    expect(seat().queryByText('Grilled fish’s allergens aren’t stated')).toBeNull();
    expect(seat().getAllByRole('radio')).toEqual([choice('Serve without Chicken, Adaeze Obi')]);
  });

  it('names an allergy in the guest’s own words on a conflict line', async () => {
    const guest = { ...ada(), flags: { ...NO_FLAGS, allergens: ['other'], allergenOther: 'Kiwi' } };
    await open(floor(guest, { asks: [ask({ refused: { beef: { why: 'notStated' } } })] }));

    expect(seat().getByText('Not for Adaeze Obi · Other allergy · Kiwi')).toBeTruthy();
  });

  it('records an answer in one tap, says it, and takes the choices away with the focus left on the seat', async () => {
    answer = records(answered('beef'));
    await open(asked());
    choice('Serve Beef, Adaeze Obi').focus();
    fireEvent.click(choice('Serve Beef, Adaeze Obi'));

    expect(await seat().findByText('Now Beef')).toBeTruthy();
    expect(sent).toEqual([
      {
        path: expect.stringMatching(/\/course\/main\/items\/answers$/u),
        body: { item: 'chicken', guest: 'ada', with: 'beef' },
      },
    ]);
    expect(seat().queryByRole('radiogroup')).toBeNull();
    expect(screen.getByText('Adaeze Obi: Now Beef')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Adaeze Obi');
  });

  it('sends one answer for a double tap', async () => {
    let recorded = (_: Response) => {};
    answer = () => new Promise((resolve) => (recorded = resolve));
    await open(asked());
    fireEvent.click(choice('Serve without Chicken, Adaeze Obi'));
    fireEvent.click(choice('Serve Beef, Adaeze Obi'));
    await waitFor(() => expect(sent).toHaveLength(1));
    now = answered(null);
    recorded(json({}));

    expect(await seat().findByText('Without Chicken')).toBeTruthy();
    expect(sent.map((one) => one.body)).toEqual([{ item: 'chicken', guest: 'ada', with: null }]);
  });

  it('shows an ask, an answer, the floor lead’s choice and the item back as each is read', async () => {
    await open(floor(ada()));
    elsewhere(asked());
    expect(await seat().findByRole('radiogroup')).toBeTruthy();

    elsewhere(answered('beef'));
    expect(await seat().findByText('Now Beef')).toBeTruthy();
    expect(seat().queryByRole('radiogroup')).toBeNull();

    elsewhere(answered('beef', 'toServe', false));
    await waitFor(() => expect(seat().queryByText('Now Beef')).toBeNull());
    expect(seat().queryByRole('button', { name: /^Change/u })).toBeNull();
  });

  it('gives an asked guest the item back, and an answered one no Change, once it is available again', async () => {
    const back = (read: FloorRead) => {
      const next = structuredClone(read);
      next.courses[0]!.items[0]!.state = 'ready';

      return next;
    };
    await open(asked());
    elsewhere(
      back(
        floor(ada({ held: false, holding: [], waitingForChoice: [] }), {
          asks: [ask({ ended: 'available', endedAt: '2026-12-12T19:20:00Z' })],
        }),
      ),
    );
    await waitFor(() => expect(seat().queryByRole('radiogroup')).toBeNull());
    expect(seat().queryByText(/has run out/u)).toBeNull();
    expect(seat().getByText('Chicken, Jollof rice')).toBeTruthy();

    elsewhere(back(answered('beef')));
    expect(await seat().findByText('Now Beef')).toBeTruthy();
    expect(seat().queryByRole('button', { name: /^Change/u })).toBeNull();
  });

  it('opens the same choices on Change with the current one marked, and Cancel leaves the answer', async () => {
    await open(answered('beef'));
    fireEvent.click(button('Change Adaeze Obi’s answer'));

    expect(seat().getByRole('heading', { name: 'Adaeze Obi' })).toBeTruthy();
    expect(
      seat()
        .getAllByRole('radio')
        .map((one) => [one.getAttribute('aria-label'), one.getAttribute('aria-checked')]),
    ).toEqual([
      ['Serve Grilled fish, Adaeze Obi', 'false'],
      ['Serve Beef, Adaeze Obi', 'true'],
      ['Serve without Chicken, Adaeze Obi', 'false'],
    ]);
    expect(choice('Serve Beef, Adaeze Obi').textContent).toBe('Serve BeefNow');

    fireEvent.click(button('Cancel, keep Adaeze Obi’s answer'));
    expect(seat().queryByRole('radiogroup')).toBeNull();
    expect(seat().getByText('Now Beef')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('refuses a change once the plate is Dishing, keeps the answer, and takes Change away', async () => {
    answer = () => {
      now = answered('beef', 'dishing');

      return json({ type: 'plate_stage_invalid', title: 'No', status: 409 }, 409);
    };
    await open(answered('beef'));
    fireEvent.click(button('Change Adaeze Obi’s answer'));
    fireEvent.click(choice('Serve Grilled fish, Adaeze Obi'));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Adaeze Obi’s plate is Dishing now, so it can’t change. Nothing changed.',
    );
    await waitFor(() => expect(seat().queryByRole('button', { name: /^Change/u })).toBeNull());
    expect(seat().getByText('Now Beef')).toBeTruthy();
  });

  it('leaves the choices as they are when an answer does not go through', async () => {
    answer = () => json({ type: 'table_not_yours', title: 'No', status: 403 }, 403);
    await open(asked());
    fireEvent.click(choice('Serve Beef, Adaeze Obi'));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'That did not go through. Try again.',
    );
    expect(choice('Serve Beef, Adaeze Obi').getAttribute('aria-checked')).toBe('false');
  });

  it('says an item is available again when an answer to it comes too late', async () => {
    answer = () => json({ type: 'item_not_run_out', title: 'No', status: 409 }, 409);
    await open(asked());
    fireEvent.click(choice('Serve Beef, Adaeze Obi'));

    expect((await screen.findByRole('alert')).textContent).toBe('Chicken is available again.');
    fireEvent.click(screen.getByRole('button', { name: 'Floor' }));
    fireEvent.click(screen.getByRole('button', { name: /^Table 2,/u }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['an answer', () => asked()],
    ['a change', () => answered('beef')],
  ])('refuses %s with no connection, and keeps nothing to send', async (_, read) => {
    await open(read());
    const change = seat().queryByRole('button', { name: /^Change/u });
    if (change != null) fireEvent.click(change);
    lose();
    const kept = JSON.stringify({ ...localStorage });
    fireEvent.click(choice('Serve Grilled fish, Adaeze Obi'));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Needs a connection to record an answer. Nothing is kept to send later.',
    );
    expect(sent).toEqual([]);
    expect(JSON.stringify({ ...localStorage })).toBe(kept);
    expect(screen.queryByText('Waiting to send')).toBeNull();
  });

  it('keeps a held guest’s Wait for all with no connection', async () => {
    await open(asked());
    lose();
    fireEvent.click(button('Wait for all'));

    expect(await seat().findByText('Waiting to send')).toBeTruthy();
  });

  it.each([
    ['es', 'Chicken: agotado · preguntando en la mesa', 'Servir Beef, Adaeze Obi'],
    ['fr', 'Chicken épuisé · question en cours à table', 'Servir Beef, Adaeze Obi'],
    ['pt', 'Chicken: esgotado · a perguntar à mesa', 'Servir Beef, Adaeze Obi'],
  ])('reads in %s', async (locale, line, serve) => {
    await open(asked());
    await act(async () => void (await i18next.changeLanguage(locale)));

    expect(seat().getByText(line)).toBeTruthy();
    expect(choice(serve)).toBeTruthy();
  });
});

describe('the words of a run-out seat', () => {
  it.each(['en', 'es', 'fr', 'pt'])('are the app’s, key for key, in %s', async (locale) => {
    const [web, app] = await Promise.all([
      import(`../../i18n/locales/${locale}.json`),
      import(`../../../../mobile/src/i18n/locales/${locale}.json`),
    ]);

    expect(app.default.service.runOut).toMatchObject(web.default.service.runOut);
    expect(app.default.service.ask).toMatchObject(web.default.service.ask);
    expect(app.default.guestNeeds.allergyName).toEqual(web.default.guestNeeds.allergyName);
    expect(app.default.guestNeeds.otherAllergyOf).toBe(web.default.guestNeeds.otherAllergyOf);
    for (const key of ['serve', 'without', 'notFor', 'notStated'] as const)
      expect(app.default.service.going.runOut[key]).toBe(web.default.service.going.runOut[key]);
    expect(app.default.service.needsConnection.answer).toBe(
      web.default.service.needsConnection.answer,
    );
  });
});
