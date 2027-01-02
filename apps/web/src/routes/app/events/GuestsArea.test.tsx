import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';
import i18next from 'i18next';

import { __setConfig, config } from '../../../config.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';
import { routes } from '../../index.tsx';

const NONE = {
  allergies: [],
  diet: [],
  access: [],
  otherAllergy: null,
  otherDiet: null,
  otherAccess: null,
  note: null,
};
const GUESTS_CSS = stylesheet(import.meta.dirname, 'guests.css');
const SELECT_CSS = stylesheet(import.meta.dirname, 'guestSelect.css');
const GROUPS_CSS = stylesheet(import.meta.dirname, 'guestGroups.css');
const SETTINGS_CSS = stylesheet(import.meta.dirname, '../../../components/SettingsParts.css');
const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-14T16:00:00+01:00',
  endsAt: '2030-11-15T02:00:00+01:00',
  timeZone: 'Africa/Lagos',
  dayCount: 2,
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

function guest(id: string, fullName: string, more: Record<string, unknown> = {}) {
  return {
    id,
    fullName,
    email: null,
    mobile: null,
    reply: 'noReply',
    invitation: null as { at: string; how: string; by: string | null } | null,
    companions: [] as { id: string; fullName: string | null; state: string }[],
    ...more,
  };
}

function listOf(guests: ReturnType<typeof guest>[]) {
  const companions = guests.reduce((sum, one) => sum + one.companions.length, 0);

  const counts = { people: guests.length + companions, guests: guests.length, companions };

  return { guests, counts, groups: [], ungrouped: counts };
}

const NGOZI = guest('g_1', 'Ngozi Eze', {
  email: 'ngozi@example.com',
  mobile: '+2348035550142',
  reply: 'coming',
  companions: [
    { id: 'c_1', fullName: 'Obi Eze', state: 'coming', coming: true, namedByGuest: false },
    { id: 'c_2', fullName: null, state: 'coming', coming: true, namedByGuest: false },
    { id: 'c_3', fullName: null, state: 'coming', coming: true, namedByGuest: false },
  ],
});
const AMAKA = guest('g_2', 'Chief Amaka Obi', { reply: 'maybe' });
const INVITED = { at: '2026-11-01T10:00:00+01:00', how: 'whatsapp', by: 'Folake Adeyemi' };

function signedIn(timezone: string | null = null): void {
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
    organisationCountry: 'GB',
    timezone,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function problem(code: string, status: number, more: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, ...more }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

type Answer = (body: unknown) => Response | Promise<Response>;

type Listed = ReturnType<typeof listOf>;

/** sc-99's headcount for a list, as HeadcountCalculator counts it: nobody waits on a reply until invited (sc-3788). */
function headcountOf({ guests }: Listed) {
  const asked = guests.filter((one) => one.invitation != null || one.reply !== 'noReply');
  const companions = asked.flatMap((one) => one.companions.map(() => one.reply));
  const count = (reply: string) => asked.filter((one) => one.reply === reply).length;
  const held = (reply: string) => companions.filter((host) => host === reply).length;
  const onList = guests.reduce((sum, one) => sum + 1 + one.companions.length, 0);
  const invited = asked.length + companions.length;

  return {
    headcount: {
      counts: {
        onList,
        notYetInvited: onList - invited,
        invited,
        accepted: count('coming') + held('coming'),
        maybe: count('maybe'),
        awaitingReply: count('noReply'),
        held: held('noReply') + held('maybe') + held('notComing'),
        heldBy: {
          hostNoReply: held('noReply'),
          hostMaybe: held('maybe'),
          hostNotComing: held('notComing'),
        },
        declined: count('notComing'),
        walkIns: 0,
        attended: 0,
        expected: count('coming') + held('coming'),
      },
      byGroup: [],
      byDietaryNeed: { addsUp: false, needs: [] },
    },
  };
}

let shownRouter: ReturnType<typeof createMemoryRouter> | null = null;

async function onGuests(
  answers: Record<string, Answer>,
  permissions: string[] = OWNER_PERMISSIONS,
  at = '',
): Promise<{ line: string; body: unknown }[]> {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });
    const listed = answers['GET /api/events/ev_1/guests'];
    if (line === 'GET /api/events/ev_1/headcount' && listed != null) {
      const list = (await (await listed(null)).json()) as Listed;

      return json(headcountOf(list));
    }

    return json({});
  });
  shownRouter = createMemoryRouter(routes, { initialEntries: [`/app/events/ev_1/guests${at}`] });
  render(<RouterProvider router={shownRouter} />);

  return sent;
}

function field(name: string | RegExp): HTMLInputElement {
  return screen.getByRole('textbox', { name }) as HTMLInputElement;
}

const EMAIL = /^Email address/u;

function type(name: string | RegExp, value: string): void {
  fireEvent.change(field(name), { target: { value } });
}

function form(): HTMLElement {
  return screen.getByRole('region', { name: 'Add guest' });
}

async function opened(answers: Record<string, Answer>) {
  signedIn();
  const sent = await onGuests({
    'GET /api/events/ev_1/guests': () => json(listOf([NGOZI])),
    ...answers,
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Add guest' }));
  await waitFor(() => expect(document.activeElement).toBe(field('Full name')));

  return sent;
}

function addButton(): HTMLElement {
  return within(form()).getAllByRole('button', { name: 'Add guest' }).at(-1)!;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Guests (sc-1468)', () => {
  it('lists every guest by name, each companion under their host, under the card’s count', async () => {
    signedIn();
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA])) });

    expect(await screen.findByRole('heading', { level: 1, name: 'Guests' })).toBeDefined();
    expect(await screen.findByText('4 coming of 5 invited')).toBeDefined();
    expect(screen.getByText('Everyone has replied.')).toBeDefined();
    const list = screen.getByRole('region', { name: 'Guests' });
    const rows = within(list).getAllByRole('listitem');

    expect(
      within(list)
        .getAllByRole('heading', { level: 2 })
        .map((head) => head.textContent),
    ).toEqual(['Coming · 4', 'Not sure yet · 1']);
    expect(rows.map((row) => row.textContent)).toEqual([
      'Ngozi EzeComing · 3 companions · 1 of 3 named · ngozi@example.com · +234 803 555 0142',
      'Obi EzeComing',
      'Guest of Ngozi EzeComing',
      'Guest of Ngozi Eze · 2Coming',
      'Chief Amaka ObiNot sure yet',
    ]);
    expect(rows[1]?.className).toBe('is-companion');
  });

  it('says on a guest’s row how many places are named, but not on a companion’s, nor under No reply (sc-3779)', async () => {
    signedIn();
    const bisi = guest('g_3', 'Bisi Adewale', {
      invitation: INVITED,
      companions: [{ id: 'c_9', fullName: null, state: 'held', coming: true, namedByGuest: false }],
    });
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA, bisi])) });

    expect(await screen.findByText('Bisi Adewale')).toBeDefined();
    expect(
      within(screen.getByRole('region', { name: 'Guests' }))
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([
      'Ngozi EzeComing · 3 companions · 1 of 3 named · ngozi@example.com · +234 803 555 0142',
      'Obi EzeComing',
      'Guest of Ngozi EzeComing',
      'Guest of Ngozi Eze · 2Coming',
      'Chief Amaka ObiNot sure yet',
      'Bisi AdewaleNo reply · 1 companion · 0 of 1 named',
      'Guest of Bisi AdewaleHeld · comes only if their host accepts',
    ]);
  });

  it('puts who invited a guest, how and when on their row under the No reply filter (sc-3779, sc-3788)', async () => {
    signedIn();
    const bisi = guest('g_3', 'Bisi Adewale', {
      invitation: INVITED,
      companions: [{ id: 'c_9', fullName: null, state: 'held', coming: true, namedByGuest: false }],
    });
    await onGuests(
      { 'GET /api/events/ev_1/guests': () => json(listOf([bisi])) },
      undefined,
      '?filter=noReply',
    );

    expect(await screen.findByText('Invited by Folake Adeyemi, WhatsApp, Nov 1')).toBeDefined();
    expect(screen.queryByText(/of 1 named/u)).toBeNull();
  });

  it('dates a reply by the event’s day, not the browser’s (sc-1439)', async () => {
    const zone = process.env.TZ;
    process.env.TZ = 'Europe/London';
    try {
      signedIn();
      await onGuests({
        'GET /api/events/ev_1/guests': () =>
          json(
            listOf([
              guest('g_2', 'Chief Amaka Obi', {
                reply: 'coming',
                repliedAt: '2030-11-13T23:30:00+00:00',
              }),
            ]),
          ),
      });

      expect(await screen.findByText('Coming · replied Nov 14')).toBeDefined();
    } finally {
      if (zone == null) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('dates the reply in a replied guest’s details by the event’s day too (sc-3773)', async () => {
    const zone = process.env.TZ;
    process.env.TZ = 'Europe/London';
    try {
      const amaka = guest('g_2', 'Chief Amaka Obi', {
        reply: 'coming',
        repliedAt: '2030-11-13T23:30:00+00:00',
      });
      signedIn();
      await onGuests({
        'GET /api/events/ev_1/guests': () => json(listOf([amaka])),
        'GET /api/events/ev_1/guests/g_2': () =>
          tagged({ ...amaka, added: { at: '2030-11-01T10:00:00+00:00', by: null } }, '"1"'),
      });
      fireEvent.click(await screen.findByRole('link', { name: /^Chief Amaka Obi/u }));

      const reply = await screen.findByRole('region', { name: 'Reply' });
      expect(within(reply).getByText('Coming')).toBeDefined();
      expect(within(reply).getByText('replied Nov 14')).toBeDefined();
      const card = screen
        .getByRole('heading', { level: 2, name: 'Chief Amaka Obi' })
        .closest('section') as HTMLElement;
      expect(card.querySelector('.desk-on-card')?.textContent).toBe('Coming · replied Nov 14');
    } finally {
      if (zone == null) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('shows no Reply in the details of a guest who has not replied (sc-3773)', async () => {
    await openNgozi();

    expect(within(column()).queryByRole('region', { name: 'Reply' })).toBeNull();
    expect(column().querySelector('.gs-card.is-guest .desk-on-card')).toBeNull();
  });

  it('says No guests yet with Add guest on the event’s cover, and no count', async () => {
    signedIn();
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf([])) });

    const cover = (await screen.findByText('No guests yet')).closest('section') as HTMLElement;
    expect(cover.className).toMatch(/\bev-card today-cover is-\S+ gs-card is-page\b/u);
    expect(
      within(cover).getByRole('button', { name: 'Add guest' }).closest('.ev-card-foot'),
    ).not.toBeNull();
    expect(screen.queryByText(/on the list/u)).toBeNull();
  });

  it('holds the card’s place and five guest rows while the list loads, heard as Loading… (sc-44950)', async () => {
    signedIn();
    await onGuests({ 'GET /api/events/ev_1/guests': () => new Promise<Response>(() => {}) });

    const loading = await screen.findByRole('status');
    expect(loading.getAttribute('aria-busy')).toBe('true');
    expect(loading.textContent).toBe('Loading…');
    expect(loading.querySelector('.desk-unseen')?.textContent).toBe('Loading…');
    expect(
      [...loading.children].map((child) =>
        ['gs-bone-card', 'gs-bone-field', 'gs-rows'].find((name) => child.classList.contains(name)),
      ),
    ).toEqual([undefined, 'gs-bone-card', 'gs-bone-field', 'gs-rows']);
    const rows = loading.querySelectorAll('.desk-row.is-bones');
    expect(rows).toHaveLength(5);
    rows.forEach((row) => {
      expect(row.querySelectorAll('.gs-bone-mark')).toHaveLength(1);
      expect(row.querySelectorAll('.is-title, .is-line')).toHaveLength(2);
    });
    expect(loading.querySelector('[tabindex], button, a, input')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Guests' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Add guest' })).toBeNull();
    expect(cssRule('.gs-bone-card', GUESTS_CSS)).toContain('height: 150px;');
    expect(cssRule('.gs-bone-field', GUESTS_CSS)).toContain('height: 48px;');
    expect(cssRule('.gs-bone-mark', GUESTS_CSS)).toContain('border-radius: 50%;');
  });

  it('shows the five rows again while Try again reloads the list (sc-44950)', async () => {
    signedIn();
    let asked = 0;
    await onGuests({
      'GET /api/events/ev_1/guests': () =>
        ++asked === 1
          ? Promise.resolve(new Response('', { status: 500 }))
          : new Promise<Response>(() => {}),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    const loading = await screen.findByRole('status');
    expect(loading.querySelectorAll('.desk-row.is-bones')).toHaveLength(5);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says No guests yet alone without guests.manage', async () => {
    signedIn();
    await onGuests(
      { 'GET /api/events/ev_1/guests': () => json(listOf([])) },
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(await screen.findByText('No guests yet')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Add guest' })).toBeNull();
  });

  it('is not found without guests.read', async () => {
    signedIn();
    await onGuests(
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.read'),
    );

    expect(await screen.findByRole('heading', { level: 1, name: /not/iu })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Add guest' })).toBeNull();
  });

  it('adds a guest with a companion, clears the form and lists them at once', async () => {
    let added = false;
    const sent = await opened({
      'GET /api/events/ev_1/headcount': () =>
        json(
          headcountOf(
            listOf(
              added
                ? [
                    NGOZI,
                    guest('g_9', 'Bimpe', {
                      companions: [
                        {
                          id: 'c_9',
                          fullName: null,
                          state: 'notYetInvited',
                          coming: true,
                          namedByGuest: false,
                        },
                      ],
                    }),
                  ]
                : [NGOZI],
            ),
          ),
        ),
      'POST /api/events/ev_1/guests': () => {
        added = true;

        return json(
          {
            guest: guest('g_9', 'Bimpe Adeyemi', {
              email: 'bimpe@example.com',
              mobile: '+447700900123',
              companions: [
                {
                  id: 'c_9',
                  fullName: null,
                  state: 'notYetInvited',
                  coming: true,
                  namedByGuest: false,
                },
              ],
            }),
          },
          201,
        );
      },
    });

    type('Full name', '  Bimpe Adeyemi ');
    type(EMAIL, 'bimpe@example.com');
    fireEvent.change(screen.getByRole('combobox', { name: 'Country' }), {
      target: { value: 'GB' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: /^Mobile number/u }), {
      target: { value: '07700 900123' },
    });
    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    fireEvent.click(addButton());

    expect(await within(form()).findByText('Bimpe Adeyemi added.')).toBeDefined();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests')?.body).toEqual({
      fullName: 'Bimpe Adeyemi',
      greetAs: null,
      email: 'bimpe@example.com',
      mobile: { countryCode: 'GB', number: '07700 900123' },
      companions: [{ fullName: null, needs: NONE }],
      language: null,
      needs: NONE,
    });
    expect(field('Full name').value).toBe('');
    expect(within(form()).getByText('0 of 0 named')).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));
    expect(await screen.findByRole('button', { name: 'All · 6' })).toBeDefined();
    expect(screen.getByText('4 coming of 4 invited')).toBeDefined();
    expect(screen.getByText('Everyone has replied.')).toBeDefined();
    expect(screen.getByText('Bimpe Adeyemi')).toBeDefined();
    expect(
      screen.getByText(
        'Not yet invited · 1 companion · 0 of 1 named · bimpe@example.com · +44 7700 900123',
      ),
    ).toBeDefined();
    expect(
      within(screen.getByRole('region', { name: 'Guests' }))
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toContain('Guest of Bimpe AdeyemiNot yet invited');
  });

  it('sends nothing for a blank name and says every problem at once, focus on the first', async () => {
    const sent = await opened({});

    type('Full name', '   ');
    type(EMAIL, 'bimpe@');
    fireEvent.click(addButton());

    expect(within(form()).getByText('Enter their full name.')).toBeDefined();
    expect(
      within(form()).getByText(
        'That does not look like an email address. Check it has an @ and a domain.',
      ),
    ).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/guests')).toBe(false);
  });

  it('refuses a number too short for its country and a name over 200', async () => {
    await opened({});

    type('Full name', 'A'.repeat(201));
    fireEvent.change(screen.getByRole('combobox', { name: 'Country' }), {
      target: { value: 'GB' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: /^Mobile number/u }), {
      target: { value: '0770' },
    });
    fireEvent.click(addButton());

    expect(within(form()).getByText('Shorten the name to 200 characters or fewer.')).toBeDefined();
    expect(within(form()).getByText(/^That number looks too short for/u)).toBeDefined();
  });

  it('asks about a name already on the list, ignoring case and accents, and adds it anyway', async () => {
    const sent = await opened({
      'POST /api/events/ev_1/guests': () => json({ guest: guest('g_9', 'NGÓZI eze') }, 201),
    });

    type('Full name', 'NGÓZI eze');
    fireEvent.click(addButton());

    const ask = await within(form()).findByRole('alert');
    expect(
      within(ask).getByRole('heading', { name: 'NGÓZI eze is already on the list' }),
    ).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/guests')).toBe(false);

    fireEvent.click(within(ask).getByRole('button', { name: 'Add anyway' }));

    expect(await within(form()).findByText('NGÓZI eze added.')).toBeDefined();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests')?.body).toMatchObject({
      fullName: 'NGÓZI eze',
      allowDuplicate: true,
    });
  });

  it('asks about a name a companion already has (Decided, 13 Nov)', async () => {
    const sent = await opened({});

    type('Full name', 'OBI EZE');
    fireEvent.click(addButton());

    expect(
      await within(form()).findByRole('heading', { name: 'OBI EZE is already on the list' }),
    ).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/guests')).toBe(false);
  });

  it('never takes an unnamed companion for a name that keys to nothing (Decided, 13 Nov)', async () => {
    const sent = await opened({
      'POST /api/events/ev_1/guests': () => json({ guest: guest('g_9', '\u0301') }, 201),
    });

    type('Full name', '\u0301');
    fireEvent.click(addButton());

    await waitFor(() =>
      expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests')?.body).toEqual(
        expect.not.objectContaining({ allowDuplicate: true }),
      ),
    );
    expect(within(form()).queryByRole('heading', { name: /is already on the list$/u })).toBeNull();
  });

  it('refuses a guest over the plan’s people per event and keeps the form (sc-3930)', async () => {
    await opened({
      'POST /api/events/ev_1/guests': () =>
        problem('plan_limit_reached', 403, {
          limit: 'guests_per_event',
          plan: 'free',
          used: 100,
          allowed: 100,
          adding: 1,
        }),
    });

    type('Full name', 'Kwame Mensah');
    fireEvent.click(addButton());

    const refused = await screen.findByRole('dialog', {
      name: 'Your plan allows 100 people per event',
    });
    expect(within(refused).getByText('This event already has 100 people.')).toBeDefined();
    expect(
      within(refused).getByText('100 of 100 people · companions count as people · Free plan'),
    ).toBeDefined();
    expect(within(refused).getByText('The form is kept as you left it.')).toBeDefined();
    expect(within(refused).getByText('Remove a guest')).toBeDefined();
    expect(within(refused).getByRole('link', { name: 'Go to the guest list' })).toBeDefined();
    expect(within(refused).queryByRole('button', { name: 'Change plan' })).toBeNull();
    expect(within(refused).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
    fireEvent.click(within(refused).getByRole('button', { name: 'Back to the form' }));

    expect(
      screen.queryByRole('dialog', { name: 'Your plan allows 100 people per event' }),
    ).toBeNull();
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: /^Full name/u }).value).toBe(
      'Kwame Mensah',
    );
  });

  it('refuses a guest past the ceiling with no plan named (sc-3930)', async () => {
    await opened({
      'POST /api/events/ev_1/guests': () =>
        problem('event_capacity_reached', 403, { ceiling: 10000, onEvent: 10000, adding: 1 }),
    });

    type('Full name', 'Kwame Mensah');
    fireEvent.click(addButton());

    const refused = await screen.findByRole('dialog', {
      name: 'An event can have up to 10,000 people',
    });
    expect(
      within(refused).getByText('10,000 of 10,000 people · companions count as people'),
    ).toBeDefined();
    expect(within(refused).getByText('Remove a guest')).toBeDefined();
    expect(within(refused).getByRole('button', { name: 'Back to the form' })).toBeDefined();
  });

  it('says a number the server refuses as not a mobile in the server’s words, not as too short', async () => {
    await opened({
      'POST /api/events/ev_1/guests': () =>
        problem('validation_failed', 422, {
          violations: [
            {
              propertyPath: 'mobile',
              message: 'That is not a mobile number for United Kingdom. Check it and try again.',
              code: 'phone_invalid',
            },
          ],
        }),
    });

    type('Full name', 'Kwame Mensah');
    fireEvent.change(screen.getByRole('combobox', { name: 'Country' }), {
      target: { value: 'GB' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: /^Mobile number/u }), {
      target: { value: '07700900123' },
    });
    fireEvent.click(addButton());

    expect(
      await within(form()).findByText(
        'That is not a mobile number for United Kingdom. Check it and try again.',
      ),
    ).toBeDefined();
    expect(within(form()).queryByText(/too short/u)).toBeNull();
  });

  it('answers a deleted event as one that never existed, under the organisation’s sidebar', async () => {
    signedIn();
    await onGuests({ 'GET /api/events/ev_1': () => problem('not_found', 404) });

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'This event is not available',
    });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.queryByRole('navigation', { name: 'Event' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Event$/u })).toBeNull();
    const bell = await screen.findByRole('button', { name: /^Notifications/ });
    expect(bell.closest('.ev-crumb-row')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: /^Notifications/ })).toHaveLength(1);
  });

  it('asks the same when the server answers guest_already_listed', async () => {
    await opened({
      'POST /api/events/ev_1/guests': () => problem('guest_already_listed', 409),
    });

    type('Full name', 'Kwame Mensah');
    fireEvent.click(addButton());

    expect(
      await within(form()).findByRole('heading', { name: 'Kwame Mensah is already on the list' }),
    ).toBeDefined();
    fireEvent.click(within(form()).getByRole('button', { name: 'Cancel' }));
    expect(within(form()).queryByRole('heading', { name: /already on the list/u })).toBeNull();
  });

  it('puts the server’s refusals beside their fields', async () => {
    await opened({
      'POST /api/events/ev_1/guests': () =>
        problem('validation_failed', 422, {
          violations: [{ propertyPath: 'email', message: 'Bad', code: 'x' }],
        }),
    });

    type('Full name', 'Kwame Mensah');
    type(EMAIL, 'kwame@example.com');
    fireEvent.click(addButton());

    expect(
      await within(form()).findByText(
        'That does not look like an email address. Check it has an @ and a domain.',
      ),
    ).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(field(EMAIL)));
  });

  it('keeps everything typed when the save fails', async () => {
    await opened({
      'POST /api/events/ev_1/guests': () => problem('internal_error', 500),
    });

    type('Full name', 'Kwame Mensah');
    fireEvent.click(addButton());

    expect(
      await within(form()).findByText('Not added. Nothing was saved. Try again.'),
    ).toBeDefined();
    expect(field('Full name').value).toBe('Kwame Mensah');
  });

  it('closes on Escape, focus back on Add guest', async () => {
    await opened({});

    fireEvent.keyDown(field('Full name'), { key: 'Escape' });

    expect(screen.queryByRole('region', { name: 'Add guest' })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add guest' })),
    );
  });

  it('names each Remove by the companion, or as the host’s guest while it has no name (sc-43267)', async () => {
    await opened({});

    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    expect(
      within(form()).getByRole('button', { name: 'Remove Companion’s full name, 1 of 1' }),
    ).toBeDefined();

    type('Full name', 'Ifeoluwa Bankole');
    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    type('Companion’s full name, 3 of 3', 'Tolu Bankole');

    expect(
      within(form())
        .getAllByRole('button', { name: /^Remove /u })
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'Remove Ifeoluwa Bankole’s guest',
      'Remove Ifeoluwa Bankole’s guest · 2',
      'Remove Tolu Bankole',
    ]);
  });

  it('stops at 10 companions', async () => {
    await opened({});

    for (let at = 0; at < 10; at += 1)
      fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));

    expect(
      within(form()).getByRole('button', { name: 'More places' }).getAttribute('aria-disabled'),
    ).toBe('true');
    expect(
      within(form()).getByText('10 companions is the most one guest can bring.'),
    ).toBeDefined();
    expect(within(form()).getByText('0 of 10 named')).toBeDefined();
  });

  it('takes unnamed places only, from the end, and refuses fewer places than are named (sc-3779)', async () => {
    await opened({});

    type('Full name', 'Chief Mrs Adaeze Okonkwo-Williams');
    for (let at = 0; at < 3; at += 1)
      fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    type('Companion’s full name, 1 of 3', 'Chidi Okonkwo-Williams');
    type('Companion’s full name, 3 of 3', 'Nneka Okonkwo-Williams');
    expect(within(form()).getByText('2 of 3 named')).toBeDefined();

    fireEvent.click(within(form()).getByRole('button', { name: 'Fewer places' }));

    expect(within(form()).getByText('2 of 2 named')).toBeDefined();
    expect(field('Companion’s full name, 2 of 2').value).toBe('Nneka Okonkwo-Williams');

    fireEvent.click(within(form()).getByRole('button', { name: 'Fewer places' }));

    const places = within(form()).getByRole('spinbutton', { name: 'Places for companions' });
    expect(
      within(form()).getByText(
        'Chief Mrs Adaeze Okonkwo-Williams already has 2 named. Remove some first.',
      ),
    ).toBeDefined();
    expect(places.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(places);
    expect(within(form()).getByText('2 of 2 named')).toBeDefined();

    type('Companion’s full name, 2 of 2', 'Nneka Okonkwo');

    expect(within(form()).queryByText(/Remove some first/u)).toBeNull();
  });
});

class StubSource {
  static readonly CLOSED = 2;
  static made: StubSource[] = [];

  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  readonly url: string;

  constructor(url: string | URL) {
    this.url = String(url);
    StubSource.made.push(this);
  }

  close(): void {
    this.readyState = StubSource.CLOSED;
  }

  publish(data: unknown): void {
    act(() => this.onmessage?.({ data: JSON.stringify(data) }));
  }
}

describe('Finding a guest (sc-3772)', () => {
  const invitation = { at: '2026-11-01T10:00:00+01:00', how: 'whatsapp', by: 'Folake Adeyemi' };
  const WAITING = [
    guest('g_3', 'Bola Ade', { invitation }),
    guest('g_4', 'José Ávila', {
      invitation,
      companions: [
        { id: 'c_4', fullName: 'Rui Ávila', state: 'held', coming: true, namedByGuest: false },
      ],
    }),
    guest('g_5', 'Dayo Kalu', { invitation, mobile: '+2348031234567' }),
  ];
  const EVERYONE = [NGOZI, AMAKA, ...WAITING];

  async function shown(at = '') {
    signedIn();
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf(EVERYONE)) }, undefined, at);
    await screen.findByText('4 coming of 9 invited');
  }

  function names(): string[] {
    return within(screen.getByRole('region', { name: 'Guests' }))
      .getAllByRole('listitem')
      .map((row) => row.querySelector('.desk-row-name')?.textContent ?? '');
  }

  it('says who hasn’t replied, companions held behind them in the bracket', async () => {
    await shown();

    expect(screen.getByText('4 haven’t replied (3 guests and 1 companion).')).toBeDefined();
  });

  async function cardOn(
    event: Record<string, unknown>,
    permissions: string[] = OWNER_PERMISSIONS,
  ): Promise<HTMLElement> {
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf(EVERYONE)),
      'GET /api/events/ev_1': () => json({ event: { ...EVENT, ...event, permissions } }),
    });

    return (await screen.findByText(/^(4 coming of 9 invited|\d+ on the list)$/u)).closest(
      'section',
    )!;
  }

  it('offers Write to them while guests haven’t replied, opening New message to Hasn’t replied (sc-3957)', async () => {
    const card = await cardOn({});

    fireEvent.click(within(card).getByRole('button', { name: 'Write to them' }));

    await waitFor(() =>
      expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1/messages'),
    );
    expect(shownRouter?.state.location.state).toEqual({ write: 'notReplied' });
  });

  it('offers no Write to them without messages.manage, or once everyone has replied', async () => {
    const card = await cardOn(
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage'),
    );
    expect(within(card).queryByRole('button', { name: 'Write to them' })).toBeNull();
    cleanup();

    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, { ...AMAKA, invitation: INVITED }])),
    });
    const replied = (await screen.findByText('Everyone has replied.')).closest('section')!;
    expect(within(replied).queryByRole('button', { name: 'Write to them' })).toBeNull();
  });

  it('says Paused on the card, with its line and no step, as the demo draws it', async () => {
    const card = await cardOn({
      status: 'paused',
      phase: 'paused',
      pausedAt: '2026-11-01T10:00:00+00:00',
    });

    expect(within(card).getByText('Paused')).toBeDefined();
    expect(
      within(card).getByText('Guests can’t be invited while this event is paused.'),
    ).toBeDefined();
    expect(within(card).queryByRole('button')).toBeNull();
  });

  it('says Draft on the card, with its line and Make live as its step', async () => {
    const card = await cardOn({ status: 'draft', phase: 'draft', madeLiveAt: null });

    expect(within(card).getByText('Draft')).toBeDefined();
    expect(
      within(card).getByText('Guests can’t be invited until this event is live.'),
    ).toBeDefined();
    fireEvent.click(within(card).getByRole('button', { name: 'Make live' }));

    expect(await screen.findByRole('alertdialog')).toBeDefined();
  });

  it.each([
    [
      'a reader',
      OWNER_PERMISSIONS.filter((one) => one.endsWith('.read')),
      'This event’s end has passed, so it cannot be made live. Someone who can edit this event can change its dates.',
    ],
    [
      'someone with events.manage',
      OWNER_PERMISSIONS,
      'This event’s end has passed, so it cannot be made live. Change its dates first.',
    ],
  ])('words a passed Draft’s card for %s (sc-50996)', async (_, permissions, line) => {
    const card = await cardOn(
      {
        status: 'draft',
        phase: 'draft',
        madeLiveAt: null,
        startsAt: '2026-10-24T12:00:00+01:00',
        endsAt: '2026-10-24T18:00:00+01:00',
      },
      permissions,
    );

    expect(within(card).getByText(line)).toBeDefined();
    expect(within(card).queryByRole('button', { name: 'Change dates' }) != null).toBe(
      permissions === OWNER_PERMISSIONS,
    );
  });

  it.each([
    ['a reader', OWNER_PERMISSIONS.filter((one) => one.endsWith('.read'))],
    ['someone with events.manage', OWNER_PERMISSIONS],
  ])(
    'keeps the Draft and Paused “can’t be invited” lines for %s (sc-50996)',
    async (_, permissions) => {
      const draft = await cardOn(
        { status: 'draft', phase: 'draft', madeLiveAt: null },
        permissions,
      );
      expect(
        within(draft).getByText('Guests can’t be invited until this event is live.'),
      ).toBeDefined();
      cleanup();

      const paused = await cardOn(
        { status: 'paused', phase: 'paused', pausedAt: '2026-11-01T10:00:00+00:00' },
        permissions,
      );
      expect(
        within(paused).getByText('Guests can’t be invited while this event is paused.'),
      ).toBeDefined();
    },
  );

  it('says a Draft whose end has passed cannot be made live, with Change dates as its step', async () => {
    const card = await cardOn({
      status: 'draft',
      phase: 'draft',
      madeLiveAt: null,
      startsAt: '2026-10-24T12:00:00+01:00',
      endsAt: '2026-10-24T18:00:00+01:00',
    });

    expect(within(card).getByText('Draft')).toBeDefined();
    expect(
      within(card).getByText(
        'This event’s end has passed, so it cannot be made live. Change its dates first.',
      ),
    ).toBeDefined();
    expect(within(card).queryByRole('button', { name: 'Make live' })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Change dates' }));

    const starts = await screen.findByRole('group', { name: 'Starts' });
    expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1');
    await waitFor(() =>
      expect(document.activeElement).toBe(within(starts).getByLabelText('Starts, Date')),
    );

    await act(() => shownRouter!.navigate(-1));
    expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1/guests');
  });

  it('says Finished on the card, with its line, its counts and no step', async () => {
    const card = await cardOn({ status: 'live', phase: 'finished' });

    expect(within(card).getByText('Finished')).toBeDefined();
    expect(within(card).getByText('4 coming of 9 invited')).toBeDefined();
    expect(
      within(card).getByText('This event has finished, so guests can’t be invited.'),
    ).toBeDefined();
    expect(within(card).queryByRole('button')).toBeNull();
  });

  it('groups All by reply, each with its first rows and Show all', async () => {
    await shown();

    expect(screen.getByRole('heading', { level: 2, name: 'No reply · 3' })).toBeDefined();
    expect(names()).not.toContain('José Ávila');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 3' }));

    expect(names()).toContain('Rui Ávila');
    await waitFor(() => expect(document.activeElement?.textContent).toContain('José Ávila'));
  });

  it('chooses from the filter menu with each count, kept in the address', async () => {
    await shown();
    fireEvent.click(screen.getByRole('button', { name: 'All · 9' }));
    const menu = screen.getByRole('menu');

    expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((item) => item.textContent),
    ).toEqual([
      'All9',
      'Invited9',
      'Coming4',
      'Not sure yet1',
      'No reply3',
      'Held1',
      'Not coming0',
    ]);
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: /^Held/u }));

    expect(names()).toEqual(['Rui Ávila']);
    expect(
      screen.getByText('Guest of José Ávila · Held · comes only if their host accepts'),
    ).toBeDefined();
    expect(screen.getByText('1 of 9 shown')).toBeDefined();
    expect(shownRouter?.state.location.search).toBe('?filter=held');
  });

  it('lists Not yet invited last, counting companions, with its own group on All and none of them under No reply (sc-3788)', async () => {
    signedIn();
    const BISI = guest('g_6', 'Bisi Adewale', {
      companions: [
        {
          id: 'c_6',
          fullName: 'Tunde Adewale',
          state: 'notYetInvited',
          coming: true,
          namedByGuest: false,
        },
      ],
    });
    const counts = headcountOf(listOf(EVERYONE)).headcount.counts;
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([...EVERYONE, BISI])),
      'GET /api/events/ev_1/headcount': () =>
        json({
          headcount: {
            counts: { ...counts, onList: 11, notYetInvited: 2 },
            byGroup: [],
            byDietaryNeed: { addsUp: false, needs: [] },
          },
        }),
    });
    await screen.findByText('4 coming of 9 invited');

    const groups = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);

    expect(groups.slice(-2)).toEqual(['No reply · 3', 'Not yet invited · 2']);

    fireEvent.click(screen.getByRole('button', { name: 'All · 11' }));
    const menu = screen.getByRole('menu');

    expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((item) => item.textContent),
    ).toEqual([
      'All11',
      'Invited9',
      'Coming4',
      'Not sure yet1',
      'No reply3',
      'Held1',
      'Not coming0',
      'Not yet invited2',
    ]);
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: /^No reply/u }));

    expect(names()).toEqual(['Bola Ade', 'Dayo Kalu', 'José Ávila']);
    fireEvent.click(screen.getByRole('button', { name: 'No reply · 3' }));
    fireEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitemradio', { name: /^Not yet invited/u }),
    );

    expect(names()).toEqual(['Bisi Adewale', 'Tunde Adewale']);
    expect(screen.getByText('2 of 11 shown')).toBeDefined();
    expect(shownRouter?.state.location.search).toBe('?filter=notYetInvited');

    fireEvent.click(screen.getByRole('button', { name: 'Not yet invited · 2' }));
    fireEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitemradio', { name: /^Invited/u }),
    );

    expect(shownRouter?.state.location.search).toBe('?filter=invited');
    expect(screen.getByText('9 of 11 shown')).toBeDefined();
    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map((one) => one.textContent)
        .filter((one) => one?.includes(' · ')),
    ).not.toContain('Not yet invited · 2');
    expect(names()).not.toContain('Bisi Adewale');
  });

  it('keeps the held line alone for an unnamed companion away from their host, already called Guest of', async () => {
    signedIn();
    await onGuests(
      {
        'GET /api/events/ev_1/guests': () =>
          json(
            listOf([
              guest('g_6', 'Kemi Bello', {
                invitation: INVITED,
                companions: [
                  { id: 'c_6', fullName: null, state: 'held', coming: true, namedByGuest: false },
                ],
              }),
            ]),
          ),
      },
      undefined,
      '?filter=held',
    );

    expect(await screen.findByText('Held · comes only if their host accepts')).toBeDefined();
    expect(names()).toEqual(['Guest of Kemi Bello']);
  });

  it('gives a held companion under their host the held line, as the demo does', async () => {
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () =>
        json(
          listOf([
            guest('g_6', 'Kemi Bello', {
              invitation: INVITED,
              companions: [
                {
                  id: 'c_6',
                  fullName: 'Tunde Bello',
                  state: 'held',
                  coming: true,
                  namedByGuest: false,
                },
              ],
            }),
          ]),
        ),
    });

    expect(await screen.findByText('Held · comes only if their host accepts')).toBeDefined();
    expect(screen.queryByText(/Guest of Kemi Bello/u)).toBeNull();
  });

  it('writes the menu’s counts as numbers are read, with a thousands separator', async () => {
    signedIn();
    const many = Array.from({ length: 1000 }, (_, at) =>
      guest(`g_${at}`, `Guest ${String(at).padStart(4, '0')}`),
    );
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf(many)) });

    fireEvent.click(await screen.findByRole('button', { name: 'All · 1,000' }));

    expect(
      within(screen.getByRole('menu')).getByRole('menuitemradio', { name: /^All/u }).textContent,
    ).toBe('All1,000');
  });

  it('draws a search matching most of a long list a hundred rows at a time, until every row is there', async () => {
    signedIn();
    const many = Array.from({ length: 1000 }, (_, at) =>
      guest(`g_${at}`, `Guest ${String(at).padStart(4, '0')}`),
    );
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf(many)) });
    const rows = () => [...document.querySelectorAll('.gs-rows > li')];
    const search = await screen.findByRole('searchbox', { name: 'Find a guest' });
    const frames = new Map<number, FrameRequestCallback>();
    let frameIds = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((frame) => {
      frames.set(++frameIds, frame);
      return frameIds;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => frames.delete(id));

    fireEvent.change(search, { target: { value: 'guest' } });

    expect(rows()).toHaveLength(100);
    expect(screen.getByText('1,000 of 1,000 shown')).toBeDefined();
    for (let drawn = 200; drawn <= 1000; drawn += 100) {
      const due = [...frames.values()];
      frames.clear();
      act(() => due.forEach((frame) => frame(performance.now())));
      expect(rows()).toHaveLength(drawn);
    }
    expect(rows().at(-1)?.textContent).toContain('Guest 0999');
  });

  it('steps Back through each change, the search once typing settles, then the choice', async () => {
    await shown();
    fireEvent.click(screen.getByRole('button', { name: 'All · 9' }));
    fireEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitemradio', { name: /^Held/u }),
    );
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a guest' }), {
      target: { value: 'zz' },
    });
    await waitFor(() => expect(shownRouter?.state.location.search).toBe('?filter=held&q=zz'));
    expect(screen.getByRole('heading', { name: 'No guests match' })).toBeDefined();

    await act(() => shownRouter?.navigate(-1));

    expect(shownRouter?.state.location.search).toBe('?filter=held');
    expect(screen.getByRole<HTMLInputElement>('searchbox', { name: 'Find a guest' }).value).toBe(
      '',
    );
    expect(names()).toEqual(['Rui Ávila']);

    await act(() => shownRouter?.navigate(-1));

    expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1/guests');
    expect(shownRouter?.state.location.search).toBe('');
    expect(screen.getByRole('button', { name: 'All · 9' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: 'Coming · 4' })).toBeDefined();
  });

  it('finds a name ignoring accents, and a number typed the national way, then keeps the search', async () => {
    await shown();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a guest' }), {
      target: { value: 'jose' },
    });

    expect(names()).toEqual(['José Ávila']);
    await waitFor(() => expect(shownRouter?.state.location.search).toBe('?q=jose'));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a guest' }), {
      target: { value: '0803 123' },
    });

    expect(names()).toEqual(['Dayo Kalu']);
  });

  it('says No guests match with Clear, never an empty list, and Clear brings everyone back', async () => {
    await shown('?filter=maybe&q=ngozi');

    expect(screen.getByRole('heading', { name: 'No guests match' })).toBeDefined();
    expect(screen.getByText('0 of 9 shown')).toBeDefined();
    expect(screen.queryByText('Pick a guest to see their details, or add one.')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' }).at(-1)!);

    await waitFor(() => expect(shownRouter?.state.location.search).toBe(''));
    expect(screen.getByRole('heading', { level: 2, name: 'Coming · 4' })).toBeDefined();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Find a guest' })),
    );
  });
});

describe('Guests, live (sc-1468)', () => {
  const before = config();

  beforeEach(() => {
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
  });

  afterEach(() => {
    __setConfig(before);
    vi.unstubAllGlobals();
  });

  const hub = () =>
    json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });

  async function live(list: () => unknown, permissions?: string[]) {
    signedIn();
    const sent = await onGuests(
      {
        'GET /api/events/ev_1/guests': () => json(list()),
        'POST /api/events/ev_1/guests/subscriptions': hub,
        'POST /api/realtime/subscriptions': hub,
      },
      permissions,
    );
    await screen.findByText('Chief Amaka Obi');
    const guests = () => StubSource.made.filter((one) => one.url.includes('guests'));
    await waitFor(() => expect(guests()).toHaveLength(1));

    return { sent, source: guests()[0]! };
  }

  it('shows a guest another session added, from the list published on the event’s topic', async () => {
    let listed = listOf([AMAKA]);
    const { source } = await live(
      () => listed,
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(source.url).toContain('topic=events%2Fev_1%2Fguests');
    listed = listOf([AMAKA, guest('g_3', 'Tomás Ferreira', { invitation: INVITED })]);
    source.publish(listed);

    expect(await screen.findByText('Tomás Ferreira')).toBeDefined();
    expect(await screen.findByText('0 coming of 2 invited')).toBeDefined();
    expect(screen.getByText('1 hasn’t replied.')).toBeDefined();
  });

  it('reads the list again for someone who manages guests, since the published one has no contacts (sc-3773)', async () => {
    let list = listOf([AMAKA]);
    const { sent, source } = await live(() => list);
    const reads = () => sent.filter((one) => one.line === 'GET /api/events/ev_1/guests').length;
    const before = reads();

    list = listOf([AMAKA, guest('g_3', 'Tomás Ferreira', { email: 'tomas@example.com' })]);
    source.publish(listOf([AMAKA, guest('g_3', 'Tomás Ferreira')]));

    expect(await screen.findByText('Not yet invited · tomas@example.com')).toBeDefined();
    expect(reads()).toBe(before + 1);
  });

  it.each([
    ['guest', 'Ngozi Eze has arrived, so they stay on the list.'],
    ['companion', 'A companion of Ngozi Eze has arrived, so they stay on the list.'],
  ])('closes bulk removal when the last arrival is a %s (sc-187956)', async (who, reason) => {
    const arrival = { at: '2030-11-14T15:10:00Z', by: 'Door' };
    let listed = listOf([NGOZI, AMAKA]);
    const { sent, source } = await live(() => listed);
    const ngozi = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select Ngozi Eze' });
    const amaka = screen.getByRole<HTMLInputElement>('checkbox', {
      name: 'Select Chief Amaka Obi',
    });

    fireEvent.click(ngozi);
    fireEvent.click(amaka);
    fireEvent.click(screen.getByRole('button', { name: 'Remove from the list' }));
    const question = await screen.findByRole('alertdialog', {
      name: 'Remove 2 guests and their 3 companions?',
    });
    const keep = within(question).getByRole('button', { name: 'Keep on the list' });
    keep.focus();

    const arrived = { ...AMAKA, arrival };
    listed = listOf([NGOZI, arrived]);
    source.publish(listed);

    const one = await screen.findByRole('alertdialog', {
      name: 'Remove 1 guest and their 3 companions?',
    });
    const firstReason = 'Chief Amaka Obi has arrived, so they stay on the list.';
    expect(within(one).getByText(firstReason)).toBeDefined();
    expect(document.activeElement).toBe(keep);

    const last =
      who === 'guest'
        ? { ...NGOZI, arrival }
        : {
            ...NGOZI,
            companions: NGOZI.companions.map((companion, index) =>
              index === 0 ? { ...companion, arrival } : companion,
            ),
          };
    listed = listOf([last, arrived]);
    source.publish(listed);

    const heading = await screen.findByText('Nothing removed.');
    const result = heading.closest<HTMLElement>('[role="status"]')!;
    expect([...result.querySelectorAll('p > span')].map((word) => word.textContent)).toEqual([
      'Nothing removed.',
      reason,
      firstReason,
    ]);
    expect(document.activeElement).toBe(result);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove 0' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(ngozi.checked).toBe(true);
    expect(amaka.checked).toBe(true);
    expect(sent.some((request) => request.line.includes('/guests/removals'))).toBe(false);

    fireEvent.click(within(result).getByRole('button', { name: 'Back to the selection' }));
    const selectAll = screen.getByRole('checkbox', { name: 'Select all 2 shown' });
    await waitFor(() => expect(document.activeElement).toBe(selectAll));
    expect(
      within(screen.getByRole('region', { name: 'Selected guests' })).getByText('2 selected'),
    ).toBeDefined();
  });
});

function tagged(body: unknown, tag: string, status = 200): Response {
  return new Response(JSON.stringify({ guest: body }), {
    status,
    headers: { ETag: tag, 'Content-Type': 'application/json' },
  });
}

const DETAILS = {
  ...NGOZI,
  companions: [
    { id: 'c_1', fullName: 'Obi Eze', state: 'coming', coming: true, namedByGuest: false },
  ],
  added: { at: '2026-09-14T10:00:00+00:00', by: 'Kemi Bankole' },
};

function column(): HTMLElement {
  return screen
    .getAllByRole('region', { name: 'Ngozi Eze' })
    .find((one) => one.classList.contains('gs-column'))!;
}

async function openNgozi(answers: Record<string, Answer> = {}, permissions?: string[]) {
  signedIn();
  const sent = await onGuests(
    {
      'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA])),
      'GET /api/events/ev_1/guests/g_1': () => tagged(DETAILS, '"1"'),
      ...answers,
    },
    permissions,
  );
  fireEvent.click(await screen.findByRole('link', { name: /^Ngozi Eze/u }));
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 2, name: 'Ngozi Eze' }),
    ),
  );

  return sent;
}

describe('Their conversation on the guest record (sc-3976)', () => {
  const path = 'GET /api/events/ev_1/conversations/guest%3Ag_1';
  const message = {
    id: 'inbound',
    type: 'theirs',
    kind: 'message',
    channel: 'email',
    text: 'Can I park?',
    attachmentsDropped: 0,
    at: '2026-12-14T13:00:00Z',
  };
  const response = (items: unknown[]) =>
    json({ key: 'guest:g_1', kind: 'guest', guestId: 'g_1', items, done: null });

  it('opens the guest’s conversation in Messages', async () => {
    await openNgozi({ [path]: () => response([message]) });
    const region = within(await screen.findByRole('region', { name: 'Their conversation' }));
    const link = region.getByRole('link', { name: /1 message/u });
    expect(link.getAttribute('href')).toBe('/app/events/ev_1/messages?guest=g_1');
    expect(link.textContent).toContain('Can I park?');
  });

  it.each(['messages.read', 'guests.manage'])(
    'omits the row and request without %s',
    async (missing) => {
      const sent = await openNgozi(
        { [path]: () => response([message]) },
        OWNER_PERMISSIONS.filter((permission) => permission !== missing),
      );
      expect(screen.queryByRole('region', { name: 'Their conversation' })).toBeNull();
      expect(sent.some(({ line }) => line === path)).toBe(false);
    },
  );

  it('omits the row when the guest has no messages', async () => {
    const sent = await openNgozi({ [path]: () => response([]) });
    await waitFor(() => expect(sent.some(({ line }) => line === path)).toBe(true));
    expect(screen.queryByRole('region', { name: 'Their conversation' })).toBeNull();
  });
});

async function editNgozi(answers: Record<string, Answer> = {}) {
  const sent = await openNgozi(answers);
  fireEvent.click(within(column()).getByRole('button', { name: 'Edit' }));
  await waitFor(() => expect(document.activeElement).toBe(field('Full name')));

  return sent;
}

function puts(sent: { line: string; body: unknown }[]) {
  return sent.filter((one) => one.line === 'PUT /api/events/ev_1/guests/g_1');
}

it.each(['Add guest', 'Edit'])(
  '%s numbers only blank companion fields, updating placeholders and Remove names as they change',
  async (mode) => {
    if (mode === 'Edit') {
      await editNgozi();
      type('Companion’s full name, 1 of 1', '');
    } else {
      await opened({});
      fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    }
    const area = within(mode === 'Edit' ? column() : form());
    const add = () => fireEvent.click(area.getByRole('button', { name: 'More places' }));
    const placeholders = () =>
      area
        .getAllByRole('textbox', { name: /^Companion’s full name/u })
        .map((input) => input.getAttribute('placeholder'));
    const removeNames = () =>
      area
        .getAllByRole('button', { name: /^Remove /u })
        .map((button) => button.getAttribute('aria-label'));
    const first = (count: number, name: string) =>
      type(`Companion’s full name, 1 of ${count}`, name);

    add();
    if (mode === 'Add guest') {
      expect(placeholders()).toEqual(['', '']);
      expect(removeNames()).toEqual([
        'Remove Companion’s full name, 1 of 2',
        'Remove Companion’s full name, 2 of 2',
      ]);
    }
    type('Full name', 'Ngozi Eze');
    expect(placeholders()).toEqual(['Guest of Ngozi Eze', 'Guest of Ngozi Eze · 2']);
    expect(removeNames()).toEqual(['Remove Ngozi Eze’s guest', 'Remove Ngozi Eze’s guest · 2']);

    first(2, 'Obi Eze');
    expect(placeholders()).toEqual(['Obi Eze', 'Guest of Ngozi Eze']);
    expect(removeNames()).toEqual(['Remove Obi Eze', 'Remove Ngozi Eze’s guest']);

    add();
    type('Companion’s full name, 2 of 3', 'Ada Eze');
    expect(placeholders()).toEqual(['Obi Eze', 'Ada Eze', 'Guest of Ngozi Eze']);
    expect(removeNames()).toEqual(['Remove Obi Eze', 'Remove Ada Eze', 'Remove Ngozi Eze’s guest']);

    first(3, '');
    expect(placeholders()).toEqual(['Guest of Ngozi Eze', 'Ada Eze', 'Guest of Ngozi Eze · 2']);
    expect(removeNames()).toEqual([
      'Remove Ngozi Eze’s guest',
      'Remove Ada Eze',
      'Remove Ngozi Eze’s guest · 2',
    ]);

    type('Full name', '');
    expect(placeholders()).toEqual(['', '', '']);
    expect(removeNames()).toEqual([
      'Remove Companion’s full name, 1 of 3',
      'Remove Ada Eze',
      'Remove Companion’s full name, 3 of 3',
    ]);

    type('Full name', 'Ngozi Eze');
    expect(placeholders()).toEqual(['Guest of Ngozi Eze', 'Ada Eze', 'Guest of Ngozi Eze · 2']);
  },
);

describe('A guest’s details, and correcting them (sc-3773)', () => {
  const erasedPlace = { fullName: 'Erased guest', erased: true };
  const namedPlace = { fullName: 'Obi Eze', erased: false };

  it.each([
    {
      label: 'an erased household',
      places: [erasedPlace, erasedPlace, erasedPlace],
      erasedAt: '2026-11-05T14:20:07+00:00',
      expected: '3 companions · 0 of 3 named',
    },
    {
      label: 'a companion erased on their own',
      places: [namedPlace, { fullName: '   ' }, erasedPlace],
      expected: '3 companions · 1 of 3 named',
    },
    {
      label: 'names still present during erasure',
      places: [namedPlace, { fullName: 'Ada Eze' }, { fullName: '' }],
      expected: '3 companions · 2 of 3 named',
    },
    {
      label: 'a single erased place',
      places: [erasedPlace],
      expected: '1 companion · 0 of 1 named',
    },
  ])('matches the companion count in the row and details for $label (sc-184191)', async (test) => {
    const companions = test.places.map((place, index) => ({
      id: `c_${index + 1}`,
      state: 'coming',
      coming: true,
      namedByGuest: false,
      ...place,
    }));
    const holder =
      test.erasedAt == null ? NGOZI : guest('g_1', 'Erased guest', { reply: 'coming' });
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([{ ...holder, companions }])),
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...DETAILS, ...holder, companions, erasedAt: test.erasedAt }, '"1"'),
    });

    const row = await screen.findByRole('link', {
      name: (_, link) => link.getAttribute('data-focus') === 'row:g_1',
    });
    expect(row.textContent).toContain(test.expected);
    fireEvent.click(row);
    const heading = await screen.findByRole('heading', { level: 2, name: holder.fullName });
    const details = within(heading.closest('.gs-guest') as HTMLElement);
    expect(details.getByText(test.expected)).toBeDefined();
    if (test.erasedAt != null) expect(details.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(details.queryAllByText('Erased guest', { selector: '.desk-row-name' })).toHaveLength(
      companions.filter((place) => 'erased' in place && place.erased).length,
    );
  });

  const companionPlaces = [namedPlace, { fullName: '   ', erased: false }, erasedPlace].map(
    (place, index) => ({
      id: `c_${index + 1}`,
      state: 'coming',
      coming: true,
      namedByGuest: false,
      ...place,
    }),
  );

  it.each([
    {
      locale: 'en',
      editLabel: 'Edit',
      erasedLabel: 'Erased guest',
      removeErased: 'Remove Erased guest',
      firstBlank: 'Guest of Ngozi Eze',
      removeSecondBlank: 'Remove Ngozi Eze’s guest · 2',
      morePlaces: 'More places',
      moreCompanions: '1 more companion',
      before: '1 of 3 named',
      after: '1 of 4 named',
      save: 'Save',
    },
    {
      locale: 'es',
      editLabel: 'Editar',
      erasedLabel: 'Invitado borrado',
      removeErased: 'Quitar a Invitado borrado',
      firstBlank: 'Acompaña a Ngozi Eze',
      removeSecondBlank: 'Quitar a quien acompaña a Ngozi Eze · 2',
      morePlaces: 'Más plazas',
      moreCompanions: '1 acompañante más',
      before: '1 de 3 con nombre',
      after: '1 de 4 con nombre',
      save: 'Guardar',
    },
  ])(
    'keeps blank place numbers consistent through save and reopening in $locale (sc-188774)',
    async (words) => {
      let companions = companionPlaces.map((place) =>
        place.erased === true ? { ...place, fullName: 'Old name' } : place,
      );
      const answers = {
        'GET /api/events/ev_1/guests': () => json(listOf([{ ...NGOZI, companions }])),
        'GET /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, companions }, '"1"'),
        'PUT /api/events/ev_1/guests/g_1': () => {
          companions = [...companions, { ...companions[1]!, id: 'c_4', fullName: '' }];

          return tagged({ ...DETAILS, companions }, '"2"');
        },
      };
      const secondBlank = `${words.firstBlank} · 2`;
      try {
        await act(() => i18next.changeLanguage(words.locale));
        const sent = await openNgozi(answers);
        fireEvent.click(within(column()).getByRole('button', { name: words.editLabel }));
        const edit = within(column());
        const erased = edit.getByPlaceholderText<HTMLInputElement>(words.erasedLabel);

        expect(erased.readOnly).toBe(true);
        expect(erased.value).toBe('');
        expect(edit.queryByDisplayValue('Old name')).toBeNull();
        expect(edit.getByRole('button', { name: words.removeErased })).toBeDefined();
        fireEvent.change(erased, { target: { value: 'Ada' } });
        expect(erased.value).toBe('');
        expect(edit.getByText(words.before)).toBeDefined();
        expect(edit.getByPlaceholderText(words.firstBlank)).toBeDefined();

        fireEvent.click(edit.getByRole('button', { name: words.morePlaces }));
        expect(edit.getByText(words.after)).toBeDefined();
        expect(edit.getByPlaceholderText(secondBlank)).toBeDefined();
        expect(edit.getByRole('button', { name: words.removeSecondBlank })).toBeDefined();
        fireEvent.click(edit.getByRole('button', { name: words.save }));

        const details = within(column());
        const reopen = await details.findByRole('button', { name: words.editLabel });
        const placeNames = ['Obi Eze', words.firstBlank, words.erasedLabel, secondBlank];
        const rows = details.getAllByText((name) => placeNames.includes(name), {
          selector: '.desk-row-name',
        });
        expect(rows.map((row) => row.textContent)).toEqual(placeNames);
        expect(puts(sent)[0]?.body).toMatchObject({
          companions: [
            { id: 'c_1', fullName: 'Obi Eze' },
            { id: 'c_2', fullName: null },
            { id: 'c_3', fullName: null },
            { id: null, fullName: null },
          ],
        });

        fireEvent.click(reopen);
        const reopened = within(column());
        expect(reopened.getByPlaceholderText<HTMLInputElement>(words.erasedLabel).value).toBe('');
        expect(reopened.getByText(words.after)).toBeDefined();
        fireEvent.click(reopened.getByRole('button', { name: words.moreCompanions }));
        expect(reopened.getByPlaceholderText(secondBlank)).toBeDefined();
        expect(reopened.getByRole('button', { name: words.removeSecondBlank })).toBeDefined();
      } finally {
        cleanup();
        await act(() => i18next.changeLanguage('en'));
      }
    },
  );

  it('counts a companion whose name is still present during erasure (sc-185659)', async () => {
    const companions = companionPlaces.map((place) =>
      place.erased === true ? { ...place, fullName: 'Ada Eze', erased: false } : place,
    );

    await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, companions }, '"1"'),
    });

    expect(within(column()).getByText('2 of 3 named')).toBeDefined();
    expect(within(column()).getByDisplayValue<HTMLInputElement>('Ada Eze').readOnly).toBe(false);
  });

  it.each([
    ['en', 'Edit', 'Erased guest', '1 of 3 named', '1 of 1 named'],
    ['es', 'Editar', 'Invitado borrado', '1 de 3 con nombre', '1 de 1 con nombre'],
    ['fr', 'Modifier', 'Invité effacé', 'Noms : 1 sur 3', 'Noms : 1 sur 1'],
    ['pt', 'Editar', 'Convidado apagado', '1 de 3 com nome', '1 de 1 com nome'],
  ])(
    'renders the mixed and single-place counts in %s (sc-185659)',
    async (locale, editLabel, erasedLabel, mixed, single) => {
      for (const [companions, count] of [
        [companionPlaces, mixed],
        [companionPlaces.slice(0, 1), single],
      ] as const) {
        try {
          await act(() => i18next.changeLanguage(locale));
          await openNgozi({
            'GET /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, companions }, '"1"'),
          });
          fireEvent.click(within(column()).getByRole('button', { name: editLabel }));

          expect(within(column()).getByText(count)).toBeDefined();
          if (companions.length === 3)
            expect(within(column()).getByPlaceholderText(erasedLabel)).toBeDefined();
        } finally {
          cleanup();
          await act(() => i18next.changeLanguage('en'));
        }
      }
    },
  );

  it('opens a guest beside the list: their reply, contacts, companions and who added them', async () => {
    await openNgozi();

    const row = screen.getByRole('link', { name: /^Ngozi Eze/u });
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(row.getAttribute('href')).toBe('/app/events/ev_1/guests?guest=g_1');
    const details = within(column());
    expect(details.getByText('Coming')).toBeDefined();
    expect(details.getByText('ngozi@example.com')).toBeDefined();
    expect(details.getByText('+234 803 555 0142')).toBeDefined();
    expect(details.getByText('Obi Eze')).toBeDefined();
    expect(details.getByText('Companion · Coming')).toBeDefined();
    expect(details.getByText('Sep 14 by Kemi Bankole')).toBeDefined();
    expect(details.getByRole('button', { name: 'Edit' })).toBeDefined();
  });

  it('counts the places named, marks a name the guest gave, and shows a companion they untick as Not coming (sc-3779)', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          {
            ...DETAILS,
            companions: [
              {
                id: 'c_1',
                fullName: 'Obi Eze',
                state: 'notComing',
                coming: false,
                namedByGuest: true,
              },
              { id: 'c_2', fullName: null, state: 'coming', coming: true, namedByGuest: false },
            ],
          },
          '"1"',
        ),
    });

    const details = within(column());
    expect(details.getByText('2 companions · 1 of 2 named')).toBeDefined();
    expect(details.getByText('Places for companions')).toBeDefined();
    expect(details.getByText('Named by the guest')).toBeDefined();
    expect(details.getByText('Companion · Not coming')).toBeDefined();
  });

  it('writes the Added date in the browser’s date order, as the reply’s (sc-3773, #44910)', async () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
    await openNgozi();

    expect(within(column()).getByText(/^14 Sept? by Kemi Bankole$/u)).toBeDefined();
  });

  it('holds the cover card’s place and three detail rows while the guest loads, heard as Loading…', async () => {
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA])),
      'GET /api/events/ev_1/guests/g_1': () => new Promise<Response>(() => {}),
    });
    fireEvent.click(await screen.findByRole('link', { name: /^Ngozi Eze/u }));

    const loading = await within(column()).findByRole('status');
    expect(loading.textContent).toBe('Loading…');
    expect(loading.querySelectorAll('.gs-bone-guest')).toHaveLength(1);
    expect(loading.querySelectorAll('.desk-row.is-bones')).toHaveLength(3);
    expect(cssRule('.gs-bone-guest', GUESTS_CSS)).toContain('height: 170px;');
  });

  it('shows no contact details and no Edit with guests.read alone', async () => {
    const { email: _email, mobile: _mobile, ...withoutContacts } = DETAILS;
    await openNgozi(
      { 'GET /api/events/ev_1/guests/g_1': () => tagged(withoutContacts, '"1"') },
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    const details = within(column());
    expect(details.queryByText('Email address')).toBeNull();
    expect(details.queryByText('Mobile number')).toBeNull();
    expect(details.queryByText('Added')).toBeNull();
    expect(details.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(details.getByText('Obi Eze')).toBeDefined();
  });

  it('closes on Escape and gives the focus back to the guest’s row', async () => {
    await openNgozi();

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('link', { name: /^Ngozi Eze/u })),
    );
    expect(screen.getByText('Pick a guest to see their details, or add one.')).toBeDefined();
  });

  it('sends nothing when Save changes nothing, and goes back to the details', async () => {
    const sent = await editNgozi();

    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(within(column()).getByRole('button', { name: 'Edit' })),
    );
    expect(puts(sent)).toHaveLength(0);
  });

  it('focuses the guest’s name once they load, however long the read takes (#45708)', async () => {
    let answer: (response: Response) => void = () => undefined;
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA])),
      'GET /api/events/ev_1/guests/g_1': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    fireEvent.click(await screen.findByRole('link', { name: /^Ngozi Eze/u }));
    await within(column()).findByRole('status');
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));

    act(() => answer(tagged(DETAILS, '"1"')));

    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 2, name: 'Ngozi Eze' }),
      ),
    );
  });

  it.each(['Save', 'Cancel'])(
    'shows a colleague’s save that landed mid-edit after %s with nothing changed (#45708)',
    async (leave) => {
      const before = config();
      __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
      StubSource.made = [];
      vi.stubGlobal('EventSource', StubSource);
      const hub = () =>
        json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
      let details = DETAILS;

      try {
        await editNgozi({
          'GET /api/events/ev_1/guests/g_1': () => tagged(details, '"1"'),
          'POST /api/events/ev_1/guests/subscriptions': hub,
          'POST /api/realtime/subscriptions': hub,
        });
        const source = StubSource.made.find((one) => one.url.includes('guests'))!;
        details = { ...DETAILS, fullName: 'Ngozi Okafor' };
        source.publish(listOf([{ ...NGOZI, fullName: 'Ngozi Okafor' }, AMAKA]));

        fireEvent.click(within(column()).getByRole('button', { name: leave }));

        expect(
          await screen.findByRole('heading', { level: 2, name: 'Ngozi Okafor' }),
        ).toBeDefined();
      } finally {
        __setConfig(before);
        vi.unstubAllGlobals();
      }
    },
  );

  it('saves against the version it read, and says Saved', async () => {
    const saved = { ...DETAILS, fullName: 'Ngozi Eze-Okafor' };
    const sent = await editNgozi({
      'PUT /api/events/ev_1/guests/g_1': () => tagged(saved, '"2"'),
    });
    let ifMatch: string | null = null;
    const fetch = vi.mocked(globalThis.fetch);
    const answer = fetch.getMockImplementation()!;
    fetch.mockImplementation(async (input, init) => {
      if (init?.method === 'PUT') ifMatch = new Headers(init.headers).get('If-Match');
      return answer(input, init);
    });

    type('Full name', 'Ngozi Eze-Okafor');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect(ifMatch).toBe('"1"');
    expect(puts(sent)[0]?.body).toEqual({
      erasedCompanionIds: [],
      fullName: 'Ngozi Eze-Okafor',
      greetAs: null,
      email: 'ngozi@example.com',
      mobile: { countryCode: 'NG', number: '0803 555 0142' },
      companions: [{ id: 'c_1', fullName: 'Obi Eze', needs: NONE }],
      language: null,
      needs: NONE,
    });
    expect(screen.getByRole('heading', { level: 2, name: 'Ngozi Eze-Okafor' })).toBeDefined();
  });

  describe('Edit recovers after a companion is erased (sc-188765)', () => {
    const originalPlace = DETAILS.companions[0]!;
    const places = [
      originalPlace,
      { ...originalPlace, id: 'c_2', fullName: 'Chi Eze' },
      { ...originalPlace, id: 'c_3', fullName: null },
    ] as const;
    const opening = { ...DETAILS, companions: places };
    const erased = { ...places[0], fullName: 'Erased guest', erased: true };
    const current = {
      ...opening,
      greetAs: 'Mrs Eze',
      companions: [erased, places[1], places[2]],
    };
    const panel = 'Not saved. A companion was erased while you were editing.';
    const conflictTitle = 'Someone else changed this guest. Here is their version.';
    const first = 'Companion’s full name, 1 of 3';
    const second = 'Companion’s full name, 2 of 3';
    const third = 'Companion’s full name, 3 of 3';
    const save = () => screen.getByRole('button', { name: 'Save' });

    it.each([
      ['Use theirs', 409, 'Ngozi Eze-Ade', 'Chi Eze-Ade'],
      ['Keep mine', 412, 'Ngozi N. Eze', 'Chi N. Eze'],
    ])(
      'resolves both conflict rows with %s and waits for an explicit Save',
      async (choice, status, fullName, companionName) => {
        const latest = {
          ...current,
          fullName: 'Ngozi Eze-Ade',
          companions: [erased, { ...places[1], fullName: 'Chi Eze-Ade' }, places[2]],
        };
        let reads = 0;
        let writes = 0;
        const sent = await editNgozi({
          'GET /api/events/ev_1/guests/g_1': () =>
            reads++ === 0 ? tagged(opening, '"1"') : tagged(latest, '"2"'),
          'PUT /api/events/ev_1/guests/g_1': () =>
            writes++ === 0
              ? problem(status === 409 ? 'guest_erased' : 'precondition_failed', status)
              : tagged({ ...latest, fullName }, '"3"'),
        });
        const tags: (string | null)[] = [];
        const fetch = vi.mocked(globalThis.fetch);
        const answer = fetch.getMockImplementation()!;
        fetch.mockImplementation(async (input, init) => {
          if (init?.method === 'PUT') tags.push(new Headers(init.headers).get('If-Match'));
          return answer(input, init);
        });

        type('Full name', 'Ngozi N. Eze');
        type(first, 'Obi N. Eze');
        type(second, 'Chi N. Eze');
        type(third, 'Ife Eze');
        fireEvent.click(save());

        const heading = await screen.findByRole('heading', { name: conflictTitle });
        await waitFor(() => expect(document.activeElement).toBe(heading));
        expect(screen.getByRole('heading', { name: panel })).toBeDefined();
        expect(Array.from(screen.getAllByRole('term'), (one) => one.textContent)).toEqual([
          'Full name',
          'Companions',
        ]);
        const comparisons = within(heading.closest('[role="alert"]')!);
        expect(comparisons.getByText('Chi Eze-Ade')).toBeDefined();
        expect(comparisons.getByText('Chi N. Eze')).toBeDefined();
        expect(
          comparisons.getByText(
            'Use theirs puts their version of these in the form, and Keep mine keeps yours. Your other changes stay, and nothing is saved until you press Save.',
          ),
        ).toBeDefined();
        expect(screen.queryByText('Obi N. Eze')).toBeNull();
        const erasedInput = screen.getByPlaceholderText<HTMLInputElement>('Erased guest');
        expect([erasedInput.value, erasedInput.readOnly]).toEqual(['', true]);
        expect(save().getAttribute('aria-disabled')).toBe('true');
        fireEvent.click(save());
        fireEvent.click(screen.getByRole('button', { name: choice }));
        expect(screen.queryByText(conflictTitle)).toBeNull();
        expect(puts(sent)).toHaveLength(1);
        expect(field('Full name').value).toBe(fullName);
        expect(field(second).value).toBe(companionName);
        expect(field(third).value).toBe('Ife Eze');
        expect(field(/^Greet as/u).value).toBe('Mrs Eze');

        fireEvent.click(save());

        expect(await screen.findByText('Saved')).toBeDefined();
        expect(tags).toEqual(['"1"', '"2"']);
        expect(puts(sent)[1]?.body).toMatchObject({
          fullName,
          greetAs: 'Mrs Eze',
          companions: [
            { id: 'c_1' },
            { id: 'c_2', fullName: companionName, needs: NONE },
            { id: 'c_3', fullName: 'Ife Eze', needs: NONE },
          ],
        });
        expect(puts(sent)[1]?.body).toHaveProperty('companions.0', { id: 'c_1', fullName: null });
      },
    );

    function editWithRecovery(
      versions: readonly { companions: readonly { id: string; fullName: string | null }[] }[] = [
        current,
      ],
      replies: (() => Response)[] = [() => problem('guest_erased', 409)],
    ) {
      let reads = 0;
      let writes = 0;
      const guests = [opening, ...versions];

      return editNgozi({
        'GET /api/events/ev_1/guests/g_1': () => {
          const at = Math.min(reads++, guests.length - 1);
          return tagged(guests[at], `"${at + 1}"`);
        },
        'PUT /api/events/ev_1/guests/g_1': () =>
          replies[writes++]?.() ?? tagged(versions.at(-1), `"${versions.length + 2}"`),
      });
    }

    it('drops a staged removal of a newly erased place and retains its ID on Save', async () => {
      const sent = await editWithRecovery();
      type('Full name', 'Ngozi N. Eze');
      fireEvent.click(screen.getByRole('button', { name: 'Remove Obi Eze' }));
      expect(screen.queryByDisplayValue('Obi Eze')).toBeNull();
      fireEvent.click(save());

      await screen.findByRole('heading', { name: panel });
      expect(screen.getByPlaceholderText<HTMLInputElement>('Erased guest').readOnly).toBe(true);
      expect(screen.getByText('1 of 3 named')).toBeDefined();
      expect(
        screen.getByText(
          'Your changes to the place for the companion whose data was erased were not kept. The place still counts towards the total.',
        ),
      ).toBeDefined();
      expect(puts(sent)[0]?.body).toHaveProperty('companions.0.id', 'c_2');
      fireEvent.click(save());

      await screen.findByText('Saved');
      expect(puts(sent)[1]?.body).toHaveProperty('companions.0', { id: 'c_1', fullName: null });
    });

    it('recovers the same companion rename in both sessions without asking for a choice', async () => {
      const renamed = {
        ...current,
        companions: [erased, { ...places[1], fullName: 'Chi N. Eze' }, places[2]],
      };
      const sent = await editWithRecovery([renamed]);
      type('Full name', 'Ngozi N. Eze');
      type(second, 'Chi N. Eze');
      fireEvent.click(save());

      await screen.findByRole('heading', { name: panel });
      expect(screen.queryByRole('heading', { name: conflictTitle })).toBeNull();
      expect(field(second).value).toBe('Chi N. Eze');
      expect(save().getAttribute('aria-disabled')).toBe('false');
      fireEvent.click(save());

      await screen.findByText('Saved');
      expect(puts(sent)[1]?.body).toHaveProperty('companions.1.fullName', 'Chi N. Eze');
    });

    it.each([
      ['Use theirs', 'Chi Eze-Ade'],
      ['Keep mine', 'Chi N. Eze'],
    ])(
      'settles a companion-only conflict with %s before the explicit Save',
      async (choice, name) => {
        const latest = {
          ...current,
          companions: [erased, { ...places[1], fullName: 'Chi Eze-Ade' }, places[2]],
        };
        const sent = await editWithRecovery([latest]);
        type('Full name', 'Ngozi N. Eze');
        type(second, 'Chi N. Eze');
        fireEvent.click(save());

        const heading = await screen.findByRole('heading', { name: conflictTitle });
        const comparisons = within(heading.closest('[role="alert"]')!);
        expect(comparisons.getAllByRole('term').map((term) => term.textContent)).toEqual([
          'Companions',
        ]);
        expect(comparisons.getAllByRole('definition').map((value) => value.textContent)).toEqual([
          'TheirsChi Eze-Ade',
          'YoursChi N. Eze',
        ]);
        expect(save().getAttribute('aria-disabled')).toBe('true');
        fireEvent.click(save());
        fireEvent.click(comparisons.getByRole('button', { name: choice }));

        expect(screen.queryByRole('heading', { name: conflictTitle })).toBeNull();
        expect(puts(sent)).toHaveLength(1);
        expect(field('Full name').value).toBe('Ngozi N. Eze');
        expect(field(/^Greet as/u).value).toBe('Mrs Eze');
        expect(field(second).value).toBe(name);
        fireEvent.click(save());

        await screen.findByText('Saved');
        expect(puts(sent)[1]?.body).toMatchObject({ fullName: 'Ngozi N. Eze', greetAs: 'Mrs Eze' });
        expect(puts(sent)[1]?.body).toHaveProperty('companions.1.fullName', name);
      },
    );

    it('keeps an explicitly added place and a permitted removal on the next Save', async () => {
      const sent = await editWithRecovery();
      fireEvent.click(screen.getByRole('button', { name: 'Remove Chi Eze' }));
      fireEvent.click(screen.getByRole('button', { name: 'More places' }));
      type(third, 'Ife Eze');
      fireEvent.click(save());

      await screen.findByRole('heading', { name: panel });
      expect(screen.queryByDisplayValue('Chi Eze')).toBeNull();
      expect(field(third).value).toBe('Ife Eze');
      fireEvent.click(save());

      await screen.findByText('Saved');
      expect(puts(sent)[1]?.body).toHaveProperty('companions', [
        { id: 'c_1', fullName: null },
        { id: 'c_3', fullName: null, needs: NONE },
        { id: null, fullName: 'Ife Eze', needs: NONE },
      ]);
    });

    it('recovers again against the updated places when a second companion is erased', async () => {
      const erasedAgain = {
        ...current,
        greetAs: 'The Ezes',
        companions: [erased, { ...places[1], fullName: 'Erased guest', erased: true }, places[2]],
      };
      const refused = () => problem('guest_erased', 409);
      const sent = await editWithRecovery([current, erasedAgain], [refused, refused]);
      type('Full name', 'Ngozi N. Eze');
      type(second, 'Chi N. Eze');
      fireEvent.click(save());

      await screen.findByRole('heading', { name: panel });
      expect(field(second).value).toBe('Chi N. Eze');
      expect(screen.getByText('1 of 3 named')).toBeDefined();
      fireEvent.click(save());

      await screen.findByText('0 of 3 named');
      expect(screen.getAllByPlaceholderText('Erased guest')).toHaveLength(2);
      expect(screen.queryByDisplayValue('Chi N. Eze')).toBeNull();
      expect(field('Full name').value).toBe('Ngozi N. Eze');
      expect(field(/^Greet as/u).value).toBe('The Ezes');
      expect(puts(sent)[1]?.body).toHaveProperty('erasedCompanionIds', ['c_1']);
      fireEvent.click(save());

      await screen.findByText('Saved');
      expect(puts(sent)[2]?.body).toMatchObject({
        fullName: 'Ngozi N. Eze',
        greetAs: 'The Ezes',
        erasedCompanionIds: ['c_1', 'c_2'],
      });
      expect(puts(sent)[2]?.body).toHaveProperty('companions', [
        { id: 'c_1', fullName: null },
        { id: 'c_2', fullName: null },
        { id: 'c_3', fullName: null, needs: NONE },
      ]);
    });

    it('holds Save when permission is withdrawn after recovering the draft', async () => {
      const sent = await editWithRecovery(
        [current],
        [() => problem('guest_erased', 409), () => problem('forbidden', 403)],
      );
      type('Full name', 'Ngozi N. Eze');
      fireEvent.click(save());
      await screen.findByRole('heading', { name: panel });

      fireEvent.click(save());
      await screen.findByText('Not saved. Nothing was changed. Try again.');
      expect(field('Full name').value).toBe('Ngozi N. Eze');
      expect(save().getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(save());
      expect(puts(sent)).toHaveLength(2);
    });

    it('closes Edit and focuses the guest heading if recovery finds the holder erased', async () => {
      const erasedHolder = {
        ...current,
        fullName: 'Erased guest',
        erasedAt: '2026-11-05T14:20:07+00:00',
        email: null,
        mobile: null,
        greetAs: null,
        companions: current.companions.map((place) => ({
          ...place,
          fullName: 'Erased guest',
          erased: true,
        })),
      };
      const sent = await editWithRecovery([erasedHolder]);
      type('Full name', 'Ngozi N. Eze');
      fireEvent.click(save());

      const heading = await screen.findByRole('heading', { name: 'Erased guest', level: 2 });
      await waitFor(() => expect(document.activeElement).toBe(heading));
      expect(screen.queryByRole('button', { name: /^(?:Edit|Save)$/u })).toBeNull();
      expect(puts(sent)).toHaveLength(1);
    });

    it('replaces the recovery status when a later save finds an ordinary conflict', async () => {
      const latest = { ...current, fullName: 'Ngozi Eze-Ade' };
      const sent = await editWithRecovery(
        [current, latest],
        [
          () => problem('guest_erased', 409),
          () => problem('precondition_failed', 412),
          () => problem('forbidden', 403),
        ],
      );
      type('Full name', 'Ngozi N. Eze');
      fireEvent.click(save());
      await screen.findByRole('heading', { name: panel });

      fireEvent.click(save());
      await screen.findByRole('heading', { name: conflictTitle });
      expect(screen.queryByRole('heading', { name: panel })).toBeNull();
      expect(save().getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(screen.getByRole('button', { name: 'Keep mine' }));

      await screen.findByText('Not saved. Nothing was changed. Try again.');
      expect(save().getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(save());
      expect(puts(sent)).toHaveLength(3);
    });

    it('hides companion details through a failed refresh and retries without resending the draft', async () => {
      let reads = 0;
      const sent = await editNgozi({
        'GET /api/events/ev_1/guests/g_1': () => {
          reads += 1;
          if (reads === 1) return tagged(opening, '"1"');
          if (reads === 2) return problem('unavailable', 503);
          return tagged(current, '"2"');
        },
        'PUT /api/events/ev_1/guests/g_1': () => problem('guest_erased', 409),
      });
      type(first, 'Obi N. Eze');
      fireEvent.click(save());

      const failure = await screen.findByRole('heading', {
        name: 'Not saved, and the latest version of this guest did not load.',
      });
      await waitFor(() => expect(document.activeElement).toBe(failure));
      expect(screen.queryByDisplayValue('Obi N. Eze')).toBeNull();
      expect(screen.queryByDisplayValue('Chi Eze')).toBeNull();
      expect(save().getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(save());
      fireEvent.click(
        within(failure.closest('[role="alert"]')!).getByRole('button', { name: 'Try again' }),
      );

      expect(
        await screen.findByText(
          'Your changes only affected the place for the companion whose data was erased. There is nothing left to save.',
        ),
      ).toBeDefined();
      expect(screen.getByText('1 of 3 named')).toBeDefined();
      fireEvent.click(save());

      expect(await screen.findByRole('heading', { name: 'Ngozi Eze', level: 2 })).toBeDefined();
      expect(puts(sent)).toHaveLength(1);
      expect(screen.queryByText('Saved')).toBeNull();
    });
  });

  describe('Edit refreshes after a stale write (sc-191694)', () => {
    const loading = 'Not saved. Loading the latest version of this guest.';
    const failure = 'Not saved, and the latest version of this guest did not load.';
    const comparison = 'Someone else changed this guest. Here is their version.';
    const recovery = 'Not saved. A companion was erased while you were editing.';
    const first = 'Companion’s full name, 1 of 3';
    const second = 'Companion’s full name, 2 of 3';
    const opening = {
      ...DETAILS,
      companions: [
        DETAILS.companions[0]!,
        { ...DETAILS.companions[0]!, id: 'c_2', fullName: 'Chi Eze' },
        { ...DETAILS.companions[0]!, id: 'c_3', fullName: 'Ife Eze' },
      ],
    };
    const colleague = {
      ...opening,
      fullName: 'Ngozi O. Eze',
      companions: opening.companions.map((one) =>
        one.id === 'c_3' ? { ...one, fullName: 'Ife Ade' } : one,
      ),
    };
    const erased = {
      ...colleague,
      companions: colleague.companions.map((one) =>
        one.id === 'c_1' ? { ...one, fullName: 'Erased guest', erased: true } : one,
      ),
    };
    const stale = () => problem('precondition_failed', 412);
    const save = () => screen.getByRole('button', { name: /^Sav(?:e|ing…)$/u });
    const heading = (name: string) => screen.findByRole('heading', { name });

    function draft() {
      type('Full name', 'Ngozi N. Eze');
      type(first, 'Obi N. Eze');
      type(second, 'Chi N. Eze');
    }

    function placesHidden() {
      expect(screen.queryByRole('group', { name: 'Places for companions' })).toBeNull();
      expect(screen.queryByDisplayValue('Obi N. Eze')).toBeNull();
      expect(screen.queryByDisplayValue('Chi N. Eze')).toBeNull();
      expect(
        screen.getByText('Places for companions show again once the latest version loads.'),
      ).toBeDefined();
      expect(save().getAttribute('aria-disabled')).toBe('true');
      expect(screen.queryByRole('button', { name: 'Keep mine' })).toBeNull();
    }

    it.each([false, true])(
      'holds the draft through two read failures and retries, with erasure %s',
      async (erasure) => {
        const latest = erasure ? erased : colleague;
        let reads = 0;
        let finish: (response: Response) => void = () => {};
        const sent = await editNgozi({
          'GET /api/events/ev_1/guests/g_1': () =>
            reads++ === 0
              ? tagged(opening, '"1"')
              : new Promise((resolve) => {
                  finish = resolve;
                }),
          'PUT /api/events/ev_1/guests/g_1': stale,
        });

        draft();
        const pressed = save();
        pressed.focus();
        fireEvent.click(pressed);
        const status = (await heading(loading)).closest('[role="status"]');
        expect(status?.getAttribute('aria-busy')).toBe('true');
        const announcement = status?.parentElement?.querySelector('[aria-live="polite"]');
        expect(announcement?.textContent).toBe(loading);
        expect(announcement?.closest('[aria-busy="true"]')).toBeNull();
        expect(document.activeElement).toBe(pressed);
        expect(pressed.textContent).toBe('Saving…');
        expect(field('Full name').value).toBe('Ngozi N. Eze');
        placesHidden();

        for (let attempt = 0; attempt < 2; attempt++) {
          finish(problem('unavailable', 503));
          const alert = await heading(failure);
          expect(alert.closest('[role="alert"]')).not.toBeNull();
          expect(announcement?.isConnected).toBe(true);
          expect(announcement?.textContent).toBe('');
          expect(document.activeElement).toBe(alert);
          placesHidden();
          expect(save().textContent).toBe('Save');
          if (attempt === 0) {
            fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
            const discard = await screen.findByRole('alertdialog', {
              name: 'Discard your changes?',
            });
            fireEvent.click(within(discard).getByRole('button', { name: 'Keep editing' }));
            await waitFor(() => expect(discard.isConnected).toBe(false));
          }
          const retry = within(alert.closest('[role="alert"]')!).getByRole('button', {
            name: 'Try again',
          });
          fireEvent.click(retry);
          const pending = await heading(loading);
          expect(announcement?.textContent).toBe(loading);
          expect(document.activeElement).toBe(pending);
          placesHidden();
        }

        finish(tagged(latest, '"2"'));
        const asked = await heading(comparison);
        expect(document.activeElement).toBe(asked);
        expect(puts(sent)).toHaveLength(1);
        expect(reads).toBe(4);
        if (erasure) {
          expect(await heading(recovery)).toBeDefined();
          const place = screen.getByPlaceholderText<HTMLInputElement>('Erased guest');
          expect([place.value, place.readOnly]).toEqual(['', true]);
          expect(asked.closest('.gs-amber')?.textContent).not.toContain('Obi');
          expect(field(second).value).toBe('Chi N. Eze');
        } else {
          const panel = within(asked.closest('.gs-amber')!);
          expect(panel.getByText('Obi N. Eze, Chi N. Eze')).toBeDefined();
          expect(panel.queryByText(/Ife/u)).toBeNull();
          fireEvent.click(panel.getByRole('button', { name: 'Use theirs' }));
          expect(document.activeElement).toBe(field('Full name'));
          expect(field('Full name').value).toBe(colleague.fullName);
          expect(field(second).value).toBe('Chi Eze');
          expect(puts(sent)).toHaveLength(1);
        }
      },
    );

    it('keeps focus on the pending Keep mine and hides places again on its 412', async () => {
      let reads = 0;
      let writes = 0;
      let refuse: (response: Response) => void = () => {};
      let finish: (response: Response) => void = () => {};
      const sent = await editNgozi({
        'GET /api/events/ev_1/guests/g_1': () => {
          reads += 1;
          if (reads === 1) return tagged(opening, '"1"');
          if (reads === 2) return tagged(colleague, '"2"');
          return new Promise((resolve) => {
            finish = resolve;
          });
        },
        'PUT /api/events/ev_1/guests/g_1': () =>
          writes++ === 0
            ? stale()
            : new Promise((resolve) => {
                refuse = resolve;
              }),
      });

      draft();
      fireEvent.click(save());
      await heading(comparison);
      const keep = screen.getByRole('button', { name: 'Keep mine' });
      keep.focus();
      fireEvent.click(keep);
      expect(document.activeElement).toBe(keep);
      expect(keep.getAttribute('aria-disabled')).toBe('true');
      expect(screen.getByRole('button', { name: 'Use theirs' }).getAttribute('aria-disabled')).toBe(
        'true',
      );
      await waitFor(() => expect(puts(sent)).toHaveLength(2));
      expect(puts(sent)[1]?.body).toHaveProperty('companions.2.fullName', 'Ife Ade');

      refuse(stale());
      const pending = await heading(loading);
      expect(document.activeElement).toBe(pending);
      placesHidden();

      finish(tagged(erased, '"3"'));
      const recovered = await heading(recovery);
      expect(document.activeElement).toBe(recovered);
      expect(field(second).value).toBe('Chi N. Eze');
      expect(puts(sent)).toHaveLength(2);
    });

    it('closes silently when the latest guest already includes the holder and companion edits', async () => {
      let reads = 0;
      const current = {
        ...colleague,
        fullName: 'Ngozi N. Eze',
        companions: [
          { ...opening.companions[0]!, fullName: 'Obi N. Eze' },
          { ...opening.companions[1]!, fullName: 'Chi N. Eze' },
          colleague.companions[2]!,
        ],
      };
      const sent = await editNgozi({
        'GET /api/events/ev_1/guests/g_1': () =>
          reads++ === 0 ? tagged(opening, '"1"') : tagged(current, '"2"'),
        'PUT /api/events/ev_1/guests/g_1': stale,
      });

      draft();
      fireEvent.click(save());

      expect(
        await screen.findByRole('heading', { level: 2, name: current.fullName }),
      ).toBeDefined();
      expect(screen.queryByRole('heading', { name: comparison })).toBeNull();
      expect(screen.queryByText('Saved')).toBeNull();
      expect(puts(sent)).toHaveLength(1);
    });
  });

  it('refuses a blank name before sending, as Add guest does', async () => {
    const sent = await editNgozi();

    type('Full name', '  ');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Enter their full name.')).toBeDefined();
    expect(document.activeElement).toBe(field('Full name'));
    expect(puts(sent)).toHaveLength(0);
  });

  it('asks before saving a name already on the list', async () => {
    const sent = await editNgozi();

    type('Full name', 'chief amaka obi');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('chief amaka obi is already on the list')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save anyway' })).toBeDefined();
    expect(puts(sent)).toHaveLength(0);
  });

  it('shows on a 412 only the fields this host changed, holds Save, and Keep mine keeps the colleague’s other change', async () => {
    let reads = 0;
    let saves = 0;
    const theirs = { ...DETAILS, mobile: '+2348035550199' };
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () => {
        reads += 1;
        return reads === 1 ? tagged(DETAILS, '"1"') : tagged(theirs, '"2"');
      },
      'PUT /api/events/ev_1/guests/g_1': () => {
        saves += 1;
        return saves === 1
          ? problem('precondition_failed', 412)
          : tagged({ ...theirs, email: 'ngozi.eze@example.com' }, '"3"');
      },
    });
    const ifMatches: (string | null)[] = [];
    const fetch = vi.mocked(globalThis.fetch);
    const answer = fetch.getMockImplementation()!;
    fetch.mockImplementation(async (input, init) => {
      if (init?.method === 'PUT') ifMatches.push(new Headers(init.headers).get('If-Match'));
      return answer(input, init);
    });

    type(EMAIL, 'ngozi.eze@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Someone else changed this guest. Here is their version.'),
    ).toBeDefined();
    const panel = screen.getByRole('alert');
    expect(
      within(panel)
        .getAllByRole('term')
        .map((one) => one.textContent),
    ).toEqual(['Email address']);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(puts(sent)).toHaveLength(1);

    fireEvent.click(within(panel).getByRole('button', { name: 'Keep mine' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect(puts(sent)).toHaveLength(2);
    expect(ifMatches).toEqual(['"1"', '"2"']);
    expect(puts(sent)[1]?.body).toMatchObject({
      email: 'ngozi.eze@example.com',
      mobile: { countryCode: 'NG', number: '0803 555 0199' },
    });
  });

  it('after Keep mine fails, Save sends the merged form against their version, not the colleague’s old field', async () => {
    let reads = 0;
    let saves = 0;
    const theirs = { ...DETAILS, mobile: '+2348035550199' };
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () => {
        reads += 1;
        return reads === 1 ? tagged(DETAILS, '"1"') : tagged(theirs, '"2"');
      },
      'PUT /api/events/ev_1/guests/g_1': () => {
        saves += 1;
        if (saves === 1) return problem('precondition_failed', 412);
        if (saves === 2) return problem('server_error', 500);
        return tagged({ ...theirs, email: 'ngozi.eze@example.com' }, '"3"');
      },
    });
    const ifMatches: (string | null)[] = [];
    const fetch = vi.mocked(globalThis.fetch);
    const answer = fetch.getMockImplementation()!;
    fetch.mockImplementation(async (input, init) => {
      if (init?.method === 'PUT') ifMatches.push(new Headers(init.headers).get('If-Match'));
      return answer(input, init);
    });

    type(EMAIL, 'ngozi.eze@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const panel = await screen.findByRole('alert');
    fireEvent.click(within(panel).getByRole('button', { name: 'Keep mine' }));

    expect(await screen.findByText('Not saved. Nothing was changed. Try again.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect(ifMatches).toEqual(['"1"', '"2"', '"2"']);
    expect(puts(sent)[2]?.body).toMatchObject({
      email: 'ngozi.eze@example.com',
      mobile: { countryCode: 'NG', number: '0803 555 0199' },
    });
  });

  it('on a second 412 from Keep mine, the panel lists what this host changed and Keep mine sends its Yours', async () => {
    let reads = 0;
    let saves = 0;
    const first = { ...DETAILS, email: 'ngozi.eze@example.com' };
    const second = { ...DETAILS, email: 'other@example.com' };
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () => {
        reads += 1;
        if (reads === 1) return tagged(DETAILS, '"1"');
        return reads === 2 ? tagged(first, '"2"') : tagged(second, '"3"');
      },
      'PUT /api/events/ev_1/guests/g_1': () => {
        saves += 1;
        return saves < 3
          ? problem('precondition_failed', 412)
          : tagged(
              { ...second, fullName: 'Ngozi Eze-Okafor', email: 'ngozi.eze@example.com' },
              '"4"',
            );
      },
    });

    type('Full name', 'Ngozi Eze-Okafor');
    type(EMAIL, 'ngozi.eze@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const terms = (panel: HTMLElement) =>
      within(panel)
        .getAllByRole('term')
        .map((one) => one.textContent);
    const panel = await screen.findByRole('alert');
    expect(terms(panel)).toEqual(['Full name']);

    fireEvent.click(within(panel).getByRole('button', { name: 'Keep mine' }));
    await waitFor(() => expect(puts(sent)).toHaveLength(2));
    const again = await screen.findByRole('alert');
    await waitFor(() => expect(terms(again)).toEqual(['Full name', 'Email address']));
    expect(within(again).getByText('ngozi.eze@example.com')).toBeDefined();

    fireEvent.click(within(again).getByRole('button', { name: 'Keep mine' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect(puts(sent)[2]?.body).toMatchObject({
      fullName: 'Ngozi Eze-Okafor',
      email: 'ngozi.eze@example.com',
    });
  });

  it('Keep mine brings back a companion their version removed, as a new one (Decided, 13 Nov)', async () => {
    let reads = 0;
    let saves = 0;
    const theirs = { ...DETAILS, companions: [] };
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () => {
        reads += 1;
        return reads === 1 ? tagged(DETAILS, '"1"') : tagged(theirs, '"2"');
      },
      'PUT /api/events/ev_1/guests/g_1': () => {
        saves += 1;
        return saves === 1
          ? problem('precondition_failed', 412)
          : tagged(
              {
                ...theirs,
                companions: [
                  {
                    id: 'c_2',
                    fullName: 'Obi Eze',
                    state: 'coming',
                    coming: true,
                    namedByGuest: false,
                  },
                  {
                    id: 'c_3',
                    fullName: 'Tolu Bankole',
                    state: 'coming',
                    coming: true,
                    namedByGuest: false,
                  },
                ],
              },
              '"3"',
            );
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'More places' }));
    type('Companion’s full name, 2 of 2', 'Tolu Bankole');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const panel = await screen.findByRole('alert');
    expect(
      within(panel)
        .getAllByRole('term')
        .map((one) => one.textContent),
    ).toEqual(['Companions']);
    expect(puts(sent)[0]?.body).toMatchObject({
      companions: [
        { id: 'c_1', fullName: 'Obi Eze' },
        { id: null, fullName: 'Tolu Bankole' },
      ],
    });

    fireEvent.click(within(panel).getByRole('button', { name: 'Keep mine' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect(puts(sent)[1]?.body).toMatchObject({
      companions: [
        { id: null, fullName: 'Obi Eze' },
        { id: null, fullName: 'Tolu Bankole' },
      ],
    });
  });

  it('sends nothing on a 412 when their version already holds every change, and shows it', async () => {
    let reads = 0;
    const theirs = { ...DETAILS, email: 'ngozi.eze@example.com' };
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () => {
        reads += 1;
        return reads === 1 ? tagged(DETAILS, '"1"') : tagged(theirs, '"2"');
      },
      'PUT /api/events/ev_1/guests/g_1': () => problem('precondition_failed', 412),
    });

    type(EMAIL, 'ngozi.eze@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('ngozi.eze@example.com')).toBeDefined();
    expect(
      screen.queryByText('Someone else changed this guest. Here is their version.'),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep mine' })).toBeNull();
    expect(puts(sent)).toHaveLength(1);
  });

  it('keeps everything typed when the save fails, and says so', async () => {
    await editNgozi({ 'PUT /api/events/ev_1/guests/g_1': () => problem('server_error', 500) });

    type('Full name', 'Ngozi Okafor');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Not saved. Nothing was changed. Try again.')).toBeDefined();
    expect(field('Full name').value).toBe('Ngozi Okafor');
  });

  it('says in the API’s words why an arrived companion cannot be taken off, and keeps the form', async () => {
    const line = 'A companion of Ngozi Eze has arrived, so they stay on the list.';
    await editNgozi({
      'PUT /api/events/ev_1/guests/g_1': () =>
        problem('guest_arrived', 409, { detail: line, why: 'companionArrived' }),
    });

    type('Full name', 'Ngozi Okafor');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(line)).toBeDefined();
    expect(screen.queryByText('Not saved. Nothing was changed. Try again.')).toBeNull();
    expect(field('Full name').value).toBe('Ngozi Okafor');
  });

  it('says the guest is not on this list when they were removed before the save', async () => {
    await editNgozi({ 'PUT /api/events/ev_1/guests/g_1': () => problem('not_found', 404) });

    type('Full name', 'Ngozi Okafor');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('This guest is not on this list')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Back to guests' })).toBeDefined();
  });

  it('asks before Cancel drops a change', async () => {
    await editNgozi();

    type('Full name', 'Ngozi Okafor');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(await screen.findByRole('alertdialog', { name: 'Discard your changes?' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(within(column()).getByRole('button', { name: 'Edit' })),
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Ngozi Eze' })).toBeDefined();
  });

  it('asks before Add guest drops a change, and keeps the edit on Keep editing', async () => {
    await editNgozi();

    type('Full name', 'Ngozi Okafor');
    fireEvent.click(screen.getByRole('button', { name: 'Add guest' }));

    expect(await screen.findByRole('alertdialog', { name: 'Discard your changes?' })).toBeDefined();
    expect(field('Full name').value).toBe('Ngozi Okafor');
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));

    await waitFor(() =>
      expect(screen.queryByRole('alertdialog', { name: 'Discard your changes?' })).toBeNull(),
    );
    expect(within(column()).getByRole('heading', { level: 2, name: 'Edit guest' })).toBeDefined();
    expect(field('Full name').value).toBe('Ngozi Okafor');

    fireEvent.click(screen.getByRole('button', { name: 'Add guest' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));

    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));
    expect(form()).toBeDefined();
    expect(field('Full name').value).toBe('');
    fireEvent.click(screen.getByRole('link', { name: /^Chief Amaka Obi/u }));
    expect(screen.queryByRole('alertdialog', { name: 'Discard your changes?' })).toBeNull();
  });

  it('asks before another row drops a change, and opens that guest on Discard', async () => {
    await editNgozi();

    type('Full name', 'Ngozi Okafor');
    fireEvent.click(screen.getByRole('link', { name: /^Chief Amaka Obi/u }));

    expect(await screen.findByRole('alertdialog', { name: 'Discard your changes?' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog', { name: 'Discard your changes?' })).toBeNull(),
    );
    expect(field('Full name').value).toBe('Ngozi Okafor');

    fireEvent.click(screen.getByRole('link', { name: /^Chief Amaka Obi/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));

    await waitFor(() =>
      expect(
        screen
          .getAllByRole('region', { name: 'Chief Amaka Obi' })
          .some((one) => one.classList.contains('gs-column')),
      ).toBe(true),
    );
  });

  it('goes back to the details on Escape from Edit, asking first when something changed', async () => {
    await editNgozi();

    fireEvent.keyDown(field('Full name'), { key: 'Escape' });
    await waitFor(() =>
      expect(document.activeElement).toBe(within(column()).getByRole('button', { name: 'Edit' })),
    );

    fireEvent.click(within(column()).getByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));
    type('Full name', 'Ngozi Okafor');
    fireEvent.keyDown(field('Full name'), { key: 'Escape' });

    expect(await screen.findByRole('alertdialog', { name: 'Discard your changes?' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(within(column()).getByRole('button', { name: 'Edit' })),
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Ngozi Eze' })).toBeDefined();
  });

  it('counts the form unchanged after Use theirs, so Cancel asks nothing', async () => {
    const theirs = { ...DETAILS, mobile: '+2348035550199' };
    let reads = 0;
    await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () => {
        reads += 1;
        return reads === 1 ? tagged(DETAILS, '"1"') : tagged(theirs, '"2"');
      },
      'PUT /api/events/ev_1/guests/g_1': () => problem('precondition_failed', 412),
    });

    type(EMAIL, 'ngozi.eze@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use theirs' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(within(column()).getByRole('button', { name: 'Edit' })),
    );
    expect(screen.queryByRole('alertdialog', { name: 'Discard your changes?' })).toBeNull();
  });

  it('removes a companion at once and says to save', async () => {
    await editNgozi();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Obi Eze' }));

    expect(await screen.findByText('Obi Eze removed. Save to keep the change.')).toBeDefined();
    expect(screen.getByText('0 of 0 named')).toBeDefined();
  });

  it('asks before removing a companion with a seat, and takes them out only on Remove (sc-4013)', async () => {
    const seated = (seat: unknown) => ({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          {
            ...DETAILS,
            companions: [
              {
                id: 'c_1',
                fullName: 'Obi Eze',
                state: 'coming',
                coming: true,
                namedByGuest: false,
                seat,
              },
            ],
          },
          '"1"',
        ),
    });
    await editNgozi(seated({ kind: 'table', name: 'Table 4' }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove Obi Eze' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Remove Obi Eze?' });

    expect(
      within(ask).getByText(
        'Obi Eze has a seat at Table 4. Removing this companion frees the seat.',
      ),
    ).toBeDefined();
    expect(
      within(ask)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Cancel', 'Remove']);
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('0 of 0 named')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Obi Eze' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog', { name: 'Remove Obi Eze?' })).getByRole(
        'button',
        { name: 'Remove' },
      ),
    );
    expect(await screen.findByText('Obi Eze removed. Save to keep the change.')).toBeDefined();
    expect(screen.getByText('0 of 0 named')).toBeDefined();
  });

  it.each([
    ['Ngozi Eze', 'Remove Ngozi Eze’s guest', 'Remove Guest of Ngozi Eze?'],
    ['', 'Remove Companion’s full name, 3 of 3', 'Remove Companion’s full name, 3 of 3?'],
  ])(
    'names a seated blank place in the removal confirmation with Full name set to %j',
    async (holder, action, question) => {
      await editNgozi({
        'GET /api/events/ev_1/guests/g_1': () =>
          tagged(
            {
              ...DETAILS,
              companions: NGOZI.companions.map((one) =>
                one.id === 'c_3' ? { ...one, seat: { kind: 'table', name: 'Table 4' } } : one,
              ),
            },
            '"1"',
          ),
      });
      type('Companion’s full name, 2 of 3', 'Ada Eze');
      type('Full name', holder);

      fireEvent.click(within(column()).getByRole('button', { name: action }));
      expect(await screen.findByRole('alertdialog', { name: question })).toBeDefined();
    },
  );

  it('asks before removing a companion with a meal chosen, and names a seat beside it (sc-3907)', async () => {
    const withMeal = (seat: unknown) => ({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          {
            ...DETAILS,
            companions: [
              {
                id: 'c_1',
                fullName: 'Obi Eze',
                state: 'coming',
                coming: true,
                namedByGuest: false,
                seat,
                meal: true,
              },
            ],
          },
          '"1"',
        ),
    });
    await editNgozi(withMeal(null));

    fireEvent.click(screen.getByRole('button', { name: 'Remove Obi Eze' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Remove Obi Eze?' });

    expect(
      within(ask).getByText('Obi Eze has a meal chosen. Removing this companion drops the meal.'),
    ).toBeDefined();
    expect(
      within(ask)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Cancel', 'Remove']);
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('0 of 0 named')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Obi Eze' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog', { name: 'Remove Obi Eze?' })).getByRole(
        'button',
        { name: 'Remove' },
      ),
    );
    expect(await screen.findByText('Obi Eze removed. Save to keep the change.')).toBeDefined();
  });

  it('words a seat and a meal together in the ask (sc-3907)', async () => {
    await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          {
            ...DETAILS,
            companions: [
              {
                id: 'c_1',
                fullName: 'Obi Eze',
                state: 'coming',
                coming: true,
                namedByGuest: false,
                seat: { kind: 'table', name: 'Table 4' },
                meal: true,
              },
            ],
          },
          '"1"',
        ),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove Obi Eze' }));
    expect(
      await screen.findByText(
        'Obi Eze has a seat at Table 4 and a meal chosen. Removing this companion frees the seat and drops the meal.',
      ),
    ).toBeDefined();
  });

  it('names a row by its label when a seated companion is in one (sc-4013)', async () => {
    await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          {
            ...DETAILS,
            companions: [
              {
                id: 'c_1',
                fullName: 'Obi Eze',
                state: 'coming',
                coming: true,
                namedByGuest: false,
                seat: { kind: 'row', name: 'B' },
              },
            ],
          },
          '"1"',
        ),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove Obi Eze' }));
    expect(
      await screen.findByText(
        'Obi Eze has a seat at Row B. Removing this companion frees the seat.',
      ),
    ).toBeDefined();
  });

  it('names an unnamed companion’s Remove as the guest’s guest, as the add form does (sc-43267)', async () => {
    await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          {
            ...DETAILS,
            companions: [
              { id: 'c_1', fullName: null, state: 'coming', coming: true, namedByGuest: false },
            ],
          },
          '"1"',
        ),
    });

    expect(screen.getByRole('button', { name: 'Remove Ngozi Eze’s guest' })).toBeDefined();
  });
});

describe('A guest’s reply receipts in the Reply block (sc-4328)', () => {
  const REPLIED = { ...DETAILS, repliedAt: '2026-11-03T08:20:00+00:00' };
  const RECEIPTS = [
    { id: 'r_2', state: 'bounced', reason: null, code: '5.1.1', at: '2026-11-03T09:36:00+00:00' },
    {
      id: 'r_1',
      state: 'not_sent',
      reason: 'unsubscribed',
      code: null,
      at: '2026-11-02T17:05:00+00:00',
    },
    { id: 'r_0', state: 'not_sent', reason: 'failed', code: null, at: '2026-11-01T08:00:00+00:00' },
  ];

  function receiptLines(): string[][] {
    return [...column().querySelectorAll('.desk-row')]
      .filter((row) => row.querySelector('.desk-row-name')?.textContent === 'Reply received')
      .map((row) =>
        [...row.querySelectorAll('.desk-row-line')].map((line) => line.textContent ?? ''),
      );
  }

  it('shows one row per receipt under the answer, newest first, each with its state and why', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...REPLIED, replyReceipts: RECEIPTS }, '"1"'),
    });

    expect(receiptLines()).toEqual([
      ['Bounced · Nov 3, 10:36', 'This address doesn’t exist (5.1.1)'],
      ['Not sent · Nov 2, 18:05', 'Unsubscribed'],
      ['Failed · Nov 1, 09:00'],
    ]);
    expect(column().querySelector('.gs-receipt-state .mg-mark.is-bounced')).not.toBeNull();
  });

  it('has no receipt row for a reader without guests.manage', async () => {
    await openNgozi(
      {
        'GET /api/events/ev_1/guests/g_1': () =>
          tagged({ ...REPLIED, replyReceipts: RECEIPTS }, '"1"'),
      },
      ['guests.read'],
    );

    expect(receiptLines()).toEqual([]);
  });
});

describe('A guest’s opt-outs in their details (sc-3969)', () => {
  const ON = '2026-11-01T10:00:00+00:00';

  function lines(): string[] {
    return [...column().querySelectorAll('.desk-row')].map((row) => row.textContent ?? '');
  }

  it('says email under Email address with its closing sentence, and nothing else', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...DETAILS, optOuts: { email: ON, texts: null, whatsApp: null } }, '"1"'),
    });

    const shown = lines();
    const email = shown.findIndex((one) => one.startsWith('ngozi@example.com'));
    expect(shown[email + 1]).toBe(
      'Unsubscribed from email on Nov 1Only the guest can change this.',
    );
    expect(shown.filter((one) => one.includes('Only the guest'))).toHaveLength(1);
    expect(within(column()).queryByText(/^Unsubscribed from WhatsApp on /)).toBeNull();
  });

  it('says texts under Mobile number, then the WhatsApp row closing the row once, when both are stopped', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...DETAILS, optOuts: { email: null, texts: ON, whatsApp: ON } }, '"1"'),
    });

    const shown = lines();
    const mobile = shown.findIndex((one) => one.endsWith('Mobile number'));
    expect(shown.slice(mobile + 1, mobile + 3)).toEqual([
      'Unsubscribed from texts on Nov 1',
      'Unsubscribed from WhatsApp on Nov 1Only the guest can change this.',
    ]);
    expect(shown.filter((one) => one.includes('Only the guest'))).toHaveLength(1);
  });

  it('closes the texts line itself while WhatsApp is not stopped, with no WhatsApp row', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...DETAILS, optOuts: { email: null, texts: ON, whatsApp: null } }, '"1"'),
    });

    expect(lines()).toContain('Unsubscribed from texts on Nov 1Only the guest can change this.');
    expect(within(column()).queryByText(/^Unsubscribed from WhatsApp on /)).toBeNull();
  });

  it('has no line under a row that reads None', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          { ...DETAILS, mobile: null, optOuts: { email: null, texts: ON, whatsApp: ON } },
          '"1"',
        ),
    });

    expect(lines().some((one) => one.startsWith('Unsubscribed'))).toBe(false);
  });

  it('offers no control to reverse an opt-out', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...DETAILS, optOuts: { email: ON, texts: ON, whatsApp: ON } }, '"1"'),
    });

    for (const row of column().querySelectorAll('.desk-row')) {
      if (!(row.textContent ?? '').startsWith('Unsubscribed')) continue;
      expect(row.querySelector('button, a')).toBeNull();
    }
  });
});

describe('A guest’s WhatsApp agreement in their details (sc-3950)', () => {
  const ON = '2026-11-01T10:00:00+00:00';
  const CONSENT = 'POST /api/events/ev_1/guests/g_1/whatsapp-consent';

  function whatsAppRow(): HTMLElement | null {
    return column().querySelector<HTMLElement>('.gs-whatsapp');
  }

  function withConsent(whatsAppConsent: unknown, more: Record<string, unknown> = {}) {
    return () => tagged({ ...DETAILS, whatsAppConsent, ...more }, '"1"');
  }

  async function agreeing(answers: Record<string, Answer> = {}) {
    const sent = await openNgozi({
      'GET /api/events/ev_1/guests/g_1': withConsent(null),
      ...answers,
    });
    fireEvent.click(within(column()).getByRole('button', { name: 'The guest agreed to WhatsApp' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'In person' })),
    );

    return sent;
  }

  it('under Mobile number, says they have not agreed and offers the action', async () => {
    await openNgozi({ 'GET /api/events/ev_1/guests/g_1': withConsent(null) });

    const rows = [...column().querySelectorAll('.desk-row')].map((row) => row.textContent ?? '');
    const mobile = rows.findIndex((one) => one.endsWith('Mobile number'));
    expect(rows[mobile + 1]).toBe('Has not agreed to WhatsAppWhatsAppThe guest agreed to WhatsApp');
  });

  it('opens the form in place: the line names the guest and the number, nothing picked', async () => {
    const sent = await agreeing();

    expect(within(column()).getByRole('heading', { name: 'Agreed to WhatsApp' })).toBeDefined();
    expect(
      within(column()).getByText(
        'For Ngozi Eze, on +234 803 555 0142. It will show as recorded by you.',
      ),
    ).toBeDefined();
    expect(within(column()).getByText('How?')).toBeDefined();
    for (const name of ['In person', 'By phone', 'In writing']) {
      expect((screen.getByRole('radio', { name }) as HTMLInputElement).checked).toBe(false);
    }
    expect(sent.some((one) => one.line === CONSENT)).toBe(false);
  });

  it('Save with nothing picked sends nothing, says why and goes to In person', async () => {
    const sent = await agreeing();
    act(() => (document.activeElement as HTMLElement).blur());

    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Choose how they agreed.')).toBeDefined();
    expect(within(column()).getByRole('radiogroup').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('radio', { name: 'In person' }).closest('label')?.className).toContain(
      'is-wrong',
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'In person' })),
    );
    expect(sent.some((one) => one.line === CONSENT)).toBe(false);
  });

  it('saves how they agreed and reads as recorded by the host', async () => {
    const sent = await agreeing({
      [CONSENT]: withConsent({ at: ON, by: 'host', how: 'inPerson', recordedBy: 'Kemi Bankole' }),
    });

    fireEvent.click(screen.getByRole('radio', { name: 'In person' }));
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    expect(
      await within(column()).findByText(
        'Agreed to WhatsApp in person, recorded by Kemi Bankole on Nov 1',
      ),
    ).toBeDefined();
    expect(sent.filter((one) => one.line === CONSENT).map((one) => one.body)).toEqual([
      { how: 'inPerson' },
    ]);
    expect(
      within(column()).queryByRole('button', { name: 'The guest agreed to WhatsApp' }),
    ).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(whatsAppRow()));
  });

  it('a failed save says nothing was changed and keeps the pick', async () => {
    await agreeing({ [CONSENT]: () => problem('internal_error', 500) });

    fireEvent.click(screen.getByRole('radio', { name: 'In writing' }));
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Not saved. Nothing was changed. Try again.')).toBeDefined();
    expect((screen.getByRole('radio', { name: 'In writing' }) as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it('when the guest opted out meanwhile, closes the form on the opted-out row, with no Try again', async () => {
    let reads = 0;
    await agreeing({
      'GET /api/events/ev_1/guests/g_1': () =>
        ++reads === 1
          ? withConsent(null)()
          : withConsent(null, { optOuts: { email: null, texts: null, whatsApp: ON } })(),
      [CONSENT]: () => problem('whatsapp_opted_out', 409),
    });

    fireEvent.click(screen.getByRole('radio', { name: 'By phone' }));
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    const optedOut = (
      await within(column()).findByText('Unsubscribed from WhatsApp on Nov 1')
    ).closest('li');
    expect(within(column()).queryByRole('heading', { name: 'Agreed to WhatsApp' })).toBeNull();
    expect(screen.queryByText('Not saved. Nothing was changed. Try again.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'The guest agreed to WhatsApp' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(optedOut));
  });

  it.each([
    ['inPerson', 'in person'],
    ['byPhone', 'by phone'],
    ['inWriting', 'in writing'],
  ])('reads a host’s record of %s with who recorded it, and no action', async (how, words) => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': withConsent({
        at: ON,
        by: 'host',
        how,
        recordedBy: 'Folake Adeyemi',
      }),
    });

    expect(whatsAppRow()?.textContent).toBe(
      `Agreed to WhatsApp ${words}, recorded by Folake Adeyemi on Nov 1WhatsApp`,
    );
    expect(whatsAppRow()?.querySelector('button')).toBeNull();
  });

  it('reads the guest’s own agreement with its date, with no action', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': withConsent({
        at: ON,
        by: 'guest',
        how: null,
        recordedBy: null,
      }),
    });

    expect(whatsAppRow()?.textContent).toBe('Agreed to WhatsApp on Nov 1WhatsApp');
    expect(whatsAppRow()?.querySelector('button')).toBeNull();
  });

  it('opted out, keeps sc-3969’s lines and offers nothing', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': withConsent(null, {
        optOuts: { email: null, texts: null, whatsApp: ON },
      }),
    });

    expect(
      within(column()).getByText('Unsubscribed from WhatsApp on Nov 1').closest('li')?.textContent,
    ).toBe('Unsubscribed from WhatsApp on Nov 1Only the guest can change this.');
    expect(whatsAppRow()).toBeNull();
    expect(screen.queryByRole('button', { name: 'The guest agreed to WhatsApp' })).toBeNull();
  });

  it('has no row without a mobile number', async () => {
    await openNgozi({ 'GET /api/events/ev_1/guests/g_1': withConsent(null, { mobile: null }) });

    expect(whatsAppRow()).toBeNull();
    expect(within(column()).queryByText('Has not agreed to WhatsApp')).toBeNull();
  });

  it('has no row for a reader who can only view guests', async () => {
    const { email: _email, mobile: _mobile, ...viewed } = DETAILS;
    await openNgozi({ 'GET /api/events/ev_1/guests/g_1': () => tagged(viewed, '"1"') }, [
      'guests.read',
    ]);

    expect(whatsAppRow()).toBeNull();
    expect(within(column()).queryByText('Has not agreed to WhatsApp')).toBeNull();
  });
});

describe('A guest’s invitation link (sc-1526)', () => {
  const LINK = 'https://app.soirely.test/i/goJP8j72G8dKsdGysCtB7qA4o2SdVzDrjFodz60tDDc';

  async function openNgozi(
    answers: Record<string, Answer> = {},
    event: Record<string, unknown> = {},
    permissions: string[] = OWNER_PERMISSIONS,
  ) {
    signedIn();
    const sent = await onGuests(
      {
        'GET /api/events/ev_1': () => json({ event: { ...EVENT, ...event, permissions } }),
        'GET /api/events/ev_1/guests': () => json(listOf([NGOZI])),
        'GET /api/events/ev_1/guests/g_1': () => tagged(DETAILS, '"1"'),
        ...answers,
      },
      permissions,
    );
    fireEvent.click(await screen.findByRole('link', { name: /^Ngozi Eze/u }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 2, name: 'Ngozi Eze' }),
      ),
    );

    return sent;
  }

  function writes(outcome: 'takes' | 'refuses'): { written: string[] } {
    const written: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          written.push(text);

          return outcome === 'takes' ? Promise.resolve() : Promise.reject(new Error('denied'));
        },
      },
    });

    return { written };
  }

  it('copies the whole link from the guest’s Invitation, and says so politely', async () => {
    const { written } = writes('takes');
    await openNgozi({ 'GET /api/events/ev_1/guests/g_1/link': () => json({ url: LINK }) });

    fireEvent.click(screen.getByRole('button', { name: /^Copy invitation link/u }));

    expect((await screen.findByText('Link copied')).closest('[role="status"]')).not.toBeNull();
    expect(written).toEqual([LINK]);
  });

  it('shows the link selected in a read-only field when the browser keeps the clipboard', async () => {
    writes('refuses');
    await openNgozi({ 'GET /api/events/ev_1/guests/g_1/link': () => json({ url: LINK }) });

    fireEvent.click(screen.getByRole('button', { name: /^Copy invitation link/u }));

    const box = (await screen.findByRole('textbox', {
      name: 'Invitation link',
    })) as HTMLTextAreaElement;
    await waitFor(() =>
      expect([box.value, box.readOnly, document.activeElement]).toEqual([LINK, true, box]),
    );
  });

  it('asks before replacing, Keep it changes nothing, and Replace link ends the old one', async () => {
    const sent = await openNgozi({
      'POST /api/events/ev_1/guests/g_1/link/replace': () => new Response(null, { status: 204 }),
    });

    fireEvent.click(screen.getByRole('button', { name: /^Replace link…/u }));
    const ask = screen.getByRole('alertdialog', { name: 'Replace Ngozi Eze’s link?' });
    expect(within(ask).getByText('The old link will stop working straight away.')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Replace link…/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace link' }));

    expect(
      await screen.findByText(
        'Link replaced. Ngozi Eze’s old link no longer works. Copy the new one and send it.',
      ),
    ).toBeDefined();
    expect(sent.filter(({ line }) => line.includes('/link'))).toEqual([
      { line: 'GET /api/events/ev_1/guests/g_1/link', body: null },
      { line: 'POST /api/events/ev_1/guests/g_1/link/replace', body: null },
      { line: 'GET /api/events/ev_1/guests/g_1/link', body: null },
    ]);
  });

  it('re-reads an event paused elsewhere when a copy is refused, and says why, not the connection', async () => {
    let reads = 0;
    await openNgozi({
      'GET /api/events/ev_1': () => {
        reads += 1;

        return json({
          event: {
            ...EVENT,
            ...(reads > 1
              ? { status: 'paused', phase: 'paused', pausedAt: '2026-11-01T10:00:00+00:00' }
              : {}),
            permissions: OWNER_PERMISSIONS,
          },
        });
      },
      'GET /api/events/ev_1/guests/g_1/link': () => problem('event_state_invalid', 409),
    });

    fireEvent.click(screen.getByRole('button', { name: /^Copy invitation link/u }));

    expect(
      await screen.findByText('Guests can’t be invited while this event is paused.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Copy invitation link/u })).toBeNull();
    expect(screen.queryByText('Check your connection and try again.')).toBeNull();
  });

  it('says the old link still works when a replace fails', async () => {
    await openNgozi({
      'POST /api/events/ev_1/guests/g_1/link/replace': () => problem('internal_error', 500),
    });

    fireEvent.click(screen.getByRole('button', { name: /^Replace link…/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace link' }));

    expect(
      await screen.findByText('Not replaced. The old link still works. Try again.'),
    ).toBeDefined();
  });

  it('offers no copy on a Draft, says why with Make live, and keeps Replace link…', async () => {
    await openNgozi({}, { status: 'draft', phase: 'draft', madeLiveAt: null });

    expect(screen.getByText('Guests can’t be invited until this event is live.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Make live' })).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Copy invitation link/u })).toBeNull();
    expect(screen.getByRole('button', { name: /^Replace link…/u })).toBeDefined();
  });

  it('offers no copy on a Paused event, and says why in one line', async () => {
    await openNgozi(
      {},
      { status: 'paused', phase: 'paused', pausedAt: '2026-11-01T10:00:00+00:00' },
    );

    expect(screen.getByText('Guests can’t be invited while this event is paused.')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Copy invitation link/u })).toBeNull();
  });

  it('shows neither control to someone who cannot add guests', async () => {
    await openNgozi(
      {},
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(screen.queryByRole('button', { name: /^Copy invitation link/u })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Replace link…/u })).toBeNull();
  });
});

describe('The wrong-person flag (sc-1526)', () => {
  const TITLE = 'Their link may have reached the wrong person';
  const FLAGGED = { 'GET /api/events/ev_1/guests/flagged': () => json({ guests: ['g_1'] }) };

  async function openFlagged(
    answers: Record<string, Answer> = {},
    permissions: string[] = OWNER_PERMISSIONS,
  ) {
    signedIn();
    const sent = await onGuests(
      {
        'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA])),
        'GET /api/events/ev_1/guests/g_1': () => tagged(DETAILS, '"1"'),
        ...FLAGGED,
        ...answers,
      },
      permissions,
    );
    fireEvent.click(await screen.findByRole('link', { name: /^Ngozi Eze/u }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 2, name: 'Ngozi Eze' }),
      ),
    );

    return sent;
  }

  function guestColumn(): HTMLElement {
    return screen.getAllByRole('region', { name: 'Ngozi Eze' })[0]!;
  }

  it('puts the notice under the card and before Invitation, with its triangle and words', async () => {
    await openFlagged();

    const notice = await within(guestColumn()).findByRole('region', { name: TITLE });
    const invitation = within(guestColumn()).getByRole('region', { name: 'Invitation' });

    expect(within(notice).getByRole('heading', { level: 3 }).querySelector('svg')).not.toBeNull();
    expect(notice.textContent).toContain(
      'Someone who opened Ngozi Eze’s link told us it was not meant for them. The reply is unchanged. Replace the link so the old one stops working, then send Ngozi Eze the new one.',
    );
    expect(
      notice.compareDocumentPosition(invitation) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryAllByText(TITLE)).toHaveLength(1);
  });

  it('marks nobody else, and no row', async () => {
    await openFlagged({
      'GET /api/events/ev_1/guests/g_2': () =>
        tagged({ ...AMAKA, added: { at: '2026-09-14T10:00:00+00:00', by: null } }, '"1"'),
    });
    await within(guestColumn()).findByRole('region', { name: TITLE });

    expect(within(screen.getByRole('region', { name: 'Guests' })).queryByText(TITLE)).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: /^Chief Amaka Obi/u }));
    await screen.findByRole('heading', { level: 2, name: 'Chief Amaka Obi' });
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('keeps the notice on Keep it, and a replace from it clears it, focus on Replace link…', async () => {
    await openFlagged({
      'POST /api/events/ev_1/guests/g_1/link/replace': () => new Response(null, { status: 204 }),
    });
    const notice = await within(guestColumn()).findByRole('region', { name: TITLE });

    fireEvent.click(within(notice).getByRole('button', { name: 'Replace link…' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: 'Replace Ngozi Eze’s link?' })).getByRole(
        'button',
        { name: 'Keep it' },
      ),
    );
    expect(within(guestColumn()).getByRole('region', { name: TITLE })).toBeDefined();

    fireEvent.click(within(notice).getByRole('button', { name: 'Replace link…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace link' }));

    const done = await within(guestColumn()).findByText(
      'Link replaced. Ngozi Eze’s old link no longer works. Copy the new one and send it.',
    );
    expect(done.closest('[role="status"]')).not.toBeNull();
    expect(within(guestColumn()).queryByRole('region', { name: TITLE })).toBeNull();
    const invitation = within(guestColumn()).getByRole('region', { name: 'Invitation' });
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(invitation).getByRole('button', { name: /^Replace link…/u }),
      ),
    );
  });

  it('keeps focus on Replace link… when the heading was asked for while the dialog was up', async () => {
    await openFlagged({
      'POST /api/events/ev_1/guests/g_1/link/replace': () => new Response(null, { status: 204 }),
    });
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((frame) => {
      frames.push(frame);
      return frames.length;
    });
    const notice = await within(guestColumn()).findByRole('region', { name: TITLE });

    fireEvent.click(within(notice).getByRole('button', { name: 'Replace link…' }));
    fireEvent.click(screen.getByRole('link', { name: /^Ngozi Eze/u }));
    await waitFor(() => expect(frames).not.toHaveLength(0));
    fireEvent.click(screen.getByRole('button', { name: 'Replace link' }));

    await within(guestColumn()).findByText(
      'Link replaced. Ngozi Eze’s old link no longer works. Copy the new one and send it.',
    );
    const invitation = within(guestColumn()).getByRole('region', { name: 'Invitation' });
    const replace = within(invitation).getByRole('button', { name: /^Replace link…/u });
    await waitFor(() => expect(document.activeElement).toBe(replace));
    for (let round = 0; round < 6; round++) {
      await act(async () => {
        frames.splice(0).forEach((frame) => frame(0));
        await new Promise((done) => setTimeout(done, 0));
      });
    }

    expect(document.activeElement).toBe(replace);
  });

  it('keeps the notice when the replace fails, and says the old link still works', async () => {
    await openFlagged({
      'POST /api/events/ev_1/guests/g_1/link/replace': () => problem('internal_error', 500),
    });
    const notice = await within(guestColumn()).findByRole('region', { name: TITLE });

    fireEvent.click(within(notice).getByRole('button', { name: 'Replace link…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace link' }));

    expect((await within(guestColumn()).findByRole('alert')).textContent).toBe(
      'Not replaced. The old link still works. Try again.',
    );
    expect(within(guestColumn()).getByRole('region', { name: TITLE })).toBeDefined();
  });

  it('neither asks for nor shows the flag to someone who cannot add guests', async () => {
    const sent = await openFlagged(
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(screen.queryByText(TITLE)).toBeNull();
    expect(sent.some(({ line }) => line.endsWith('/flagged'))).toBe(false);
  });
});

describe('a companion field (sc-43267)', () => {
  it('ends a placeholder too long for the field in an ellipsis, on one line', () => {
    const input = cssRule('.gs-companion .desk-box input', GUESTS_CSS);

    expect(input).toContain('overflow: hidden;');
    expect(input).toContain('text-overflow: ellipsis;');
    expect(input).toContain('white-space: nowrap;');
  });
});

describe('the reply marks Overview draws outside .gs (sc-3786, qa #49845)', () => {
  const TOKENS = stylesheet(import.meta.dirname, '../../../tokens.css');

  it('fills Not coming, Held and Not yet from a root token, not one scoped to .gs', () => {
    expect(cssRule(':root', TOKENS)).toContain('--replyNotComingDot:');
    expect(cssRule('.gs-mark.is-not-coming', GUESTS_CSS)).toContain('var(--replyNotComingDot)');
    expect(cssRule('.gs-mark.is-held', GUESTS_CSS)).toContain('var(--replyNotComingDot)');
    expect(cssRule('.gs-mark.is-not-yet', GUESTS_CSS)).toContain('var(--replyNotComingDot)');
    expect(GUESTS_CSS).not.toContain('var(--gsGrey)');
  });
});

describe('a guest’s column at 320 (sc-3773)', () => {
  it('shrinks below its widest field row, so the phone row never pushes the form past the screen', () => {
    expect(cssRule('.gs-column', GUESTS_CSS)).toContain('min-width: 0;');
  });
});
describe('Guests from 1241 px (sc-61150)', () => {
  it('sets the list and the guest beside each other at 520 and 380, the guest in view, from 1241 px', () => {
    const beside = GUESTS_CSS.slice(GUESTS_CSS.indexOf('(width > 77.5rem)'));

    expect(cssRule('.gs-column', beside)).toContain('position: sticky;');
    expect(cssRule('.gs-cols', beside)).toContain(
      'grid-template-columns: var(--gsList) var(--gsGuest);',
    );
  });
});

describe('the Guests top at 320 (sc-3773, ux #44604)', () => {
  it('wraps the title only at spaces, with Add guest dropping to its own row', () => {
    expect(cssRule('.gs-top', GUESTS_CSS)).toContain('flex-wrap: wrap;');
    expect(cssRule('.gs-title', GUESTS_CSS)).toContain('flex: 1 1 auto;');
    expect(cssRule('.gs-title', GUESTS_CSS)).toContain('overflow-wrap: break-word;');
    expect(cssRule('.gs-title', GUESTS_CSS)).not.toContain('min-width: 0;');
  });

  it('wraps the crumbs whole at word breaks rather than truncating them', () => {
    expect(cssRule('.gs .ev-crumb ol', GUESTS_CSS)).toContain('flex-wrap: wrap;');
    expect(cssRule('.gs .ev-crumb-part', GUESTS_CSS)).toContain('min-width: auto;');
    expect(cssRule('.gs .ev-crumb-part', GUESTS_CSS)).toContain('overflow-wrap: break-word;');
    expect(cssRule('.gs .ev-crumb-name', GUESTS_CSS)).toContain('white-space: normal;');
  });

  it('keeps the switcher’s name to one line in the phone’s bar, ellipsised', () => {
    const name = cssRule(
      '.shell-sidebar .sw-opener-name',
      stylesheet(import.meta.dirname, '../../../components/desk.css'),
    );

    expect(name).toContain('text-overflow: ellipsis;');
    expect(name).toContain('white-space: nowrap;');
  });
});

describe('Not yet invited, and Mark as invited (sc-3788)', () => {
  const BISI = guest('g_4', 'Bisi Adewale', {
    companions: [
      {
        id: 'c_4',
        fullName: 'Tunde Adewale',
        state: 'notYetInvited',
        coming: true,
        namedByGuest: false,
      },
    ],
  });
  const BISI_DETAILS = { ...BISI, added: { at: '2026-09-14T10:00:00+00:00', by: 'Kemi Bankole' } };
  const MARKED = {
    ...BISI_DETAILS,
    invitation: { at: '2026-11-13T10:00:00+01:00', how: 'whatsapp', by: 'Folake Adeyemi' },
    companions: [
      { id: 'c_4', fullName: 'Tunde Adewale', state: 'held', coming: true, namedByGuest: false },
    ],
  };

  async function openBisi(
    answers: Record<string, Answer> = {},
    event: Record<string, unknown> = {},
    permissions: string[] = OWNER_PERMISSIONS,
  ) {
    signedIn();
    const sent = await onGuests(
      {
        'GET /api/events/ev_1': () => json({ event: { ...EVENT, ...event, permissions } }),
        'GET /api/events/ev_1/guests': () => json(listOf([BISI])),
        'GET /api/events/ev_1/guests/g_4': () => tagged(BISI_DETAILS, '"1"'),
        ...answers,
      },
      permissions,
    );
    fireEvent.click(await screen.findByRole('link', { name: /^Bisi Adewale/u }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 2, name: 'Bisi Adewale' }),
      ),
    );

    return sent;
  }

  function invitation(): HTMLElement {
    return screen.getByRole('region', { name: 'Invitation' });
  }

  function bisi(): HTMLElement {
    return screen.getByRole('region', { name: 'Bisi Adewale' });
  }

  function listed(): (string | null)[] {
    return within(screen.getByRole('region', { name: 'Guests' }))
      .getAllByRole('listitem')
      .map((row) => row.textContent);
  }

  it('lists a guest nobody has invited, and their companion, as Not yet invited', async () => {
    await openBisi();

    expect(listed()).toContain('Bisi AdewaleNot yet invited · 1 companion · 1 of 1 named');
    expect(listed()).toContain('Tunde AdewaleNot yet invited');
    expect(
      screen.getByText('Copying their link does not mark them. Mark them once you have sent it.'),
    ).toBeDefined();
  });

  it('asks how, sends nothing with nothing chosen, then records the way chosen', async () => {
    const sent = await openBisi({
      'PUT /api/events/ev_1/guests/g_4/invitation': () => tagged(MARKED, '"1"'),
    });

    fireEvent.click(within(invitation()).getByRole('button', { name: /^Mark as invited/u }));
    const ways = within(invitation()).getByRole('group', { name: 'How did you invite them?' });
    expect(
      within(ways)
        .getAllByRole('radio')
        .map((one) => [one.closest('label')?.textContent, (one as HTMLInputElement).checked]),
    ).toEqual([
      ['WhatsApp', false],
      ['Text message', false],
      ['Email', false],
      ['In person', false],
      ['Other', false],
    ]);
    await waitFor(() => expect(document.activeElement).toBe(within(ways).getAllByRole('radio')[0]));

    fireEvent.click(within(invitation()).getByRole('button', { name: 'Mark as invited' }));
    expect(within(invitation()).getByText('Choose how you invited them.')).toBeDefined();
    expect(sent.filter(({ line }) => line.includes('/guests/g_4/invitation'))).toEqual([]);

    fireEvent.click(within(ways).getByRole('radio', { name: 'WhatsApp' }));
    fireEvent.click(within(invitation()).getByRole('button', { name: 'Mark as invited' }));

    expect(
      await within(invitation()).findByText(/^Invited by Folake Adeyemi, WhatsApp, Nov 13$/u),
    ).toBeDefined();
    expect(sent.filter(({ line }) => line.includes('/guests/g_4/invitation'))).toEqual([
      { line: 'PUT /api/events/ev_1/guests/g_4/invitation', body: { how: 'whatsapp' } },
    ]);
    expect(screen.queryByRole('group', { name: 'How did you invite them?' })).toBeNull();
    expect(listed()).toContain('Bisi AdewaleNo reply · 1 companion · 1 of 1 named');
    expect(listed()).toContain('Tunde AdewaleHeld · comes only if their host accepts');
  });

  it('says a failed mark was not saved and keeps the choices open', async () => {
    await openBisi({
      'PUT /api/events/ev_1/guests/g_4/invitation': () => problem('internal_error', 500),
    });

    fireEvent.click(within(invitation()).getByRole('button', { name: /^Mark as invited/u }));
    fireEvent.click(screen.getByRole('radio', { name: 'In person' }));
    fireEvent.click(within(invitation()).getByRole('button', { name: 'Mark as invited' }));

    expect(
      await screen.findByText('Not saved. They are still Not yet invited. Try again.'),
    ).toBeDefined();
    expect(screen.getByRole('group', { name: 'How did you invite them?' })).toBeDefined();
  });

  it('offers Mark as invited after copying the link of a guest nobody has invited', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    });
    await openBisi({
      'GET /api/events/ev_1/guests/g_4/link': () => json({ url: 'https://app.soirely.test/i/x' }),
    });

    fireEvent.click(screen.getByRole('button', { name: /^Copy invitation link/u }));
    await screen.findByText('Link copied');
    const offers = within(invitation()).getAllByRole('button', { name: /^Mark as invited/u });
    fireEvent.click(offers.find((one) => one.classList.contains('is-green'))!);

    expect(screen.getByRole('group', { name: 'How did you invite them?' })).toBeDefined();
  });

  it('undoes a mark made by hand, and says so', async () => {
    const sent = await openBisi({
      'GET /api/events/ev_1/guests/g_4': () => tagged(MARKED, '"1"'),
      'DELETE /api/events/ev_1/guests/g_4/invitation': () => tagged(BISI_DETAILS, '"1"'),
    });

    fireEvent.click(within(invitation()).getByRole('button', { name: 'Mark as not invited' }));

    expect(await screen.findByText('Marked as not invited.')).toBeDefined();
    expect(sent.filter(({ line }) => line.includes('/guests/g_4/invitation'))).toEqual([
      { line: 'DELETE /api/events/ev_1/guests/g_4/invitation', body: null },
    ]);
    expect(within(invitation()).queryByText(/^Invited by/u)).toBeNull();
  });

  it('says they stay invited when they replied before the undo landed', async () => {
    await openBisi({
      'GET /api/events/ev_1/guests/g_4': () => tagged(MARKED, '"1"'),
      'DELETE /api/events/ev_1/guests/g_4/invitation': () =>
        problem('guest_replied', 409, { reply: 'coming', repliedAt: '2026-11-13T11:00:00+01:00' }),
    });

    fireEvent.click(within(invitation()).getByRole('button', { name: 'Mark as not invited' }));

    expect(
      await screen.findByText(
        'Not changed. Bisi Adewale replied Coming on Nov 13, so they stay invited.',
      ),
    ).toBeDefined();
  });

  it('offers no undo for Soirely’s message', async () => {
    await openBisi({
      'GET /api/events/ev_1/guests/g_4': () =>
        tagged(
          {
            ...MARKED,
            invitation: { at: '2026-11-13T10:00:00+01:00', how: 'soirelyMessage', by: null },
          },
          '"1"',
        ),
    });

    expect(within(invitation()).getByText(/^Invited by Soirely’s message, Nov 13$/u)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Mark as not invited' })).toBeNull();
  });

  it('offers no Mark as invited on a Draft', async () => {
    await openBisi({}, { status: 'draft', phase: 'draft', madeLiveAt: null });

    expect(screen.getByText('Guests can’t be invited until this event is live.')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Mark as invited/u })).toBeNull();
  });

  it('names the email link a reply came from, after its date (sc-1291)', async () => {
    await openBisi({
      'GET /api/events/ev_1/guests/g_4': () =>
        tagged(
          {
            ...BISI_DETAILS,
            reply: 'notComing',
            repliedAt: '2026-11-13T10:00:00+01:00',
            replySource: 'emailLink',
            invitation: { at: '2026-11-12T10:00:00+01:00', how: 'email', by: null },
          },
          '"1"',
        ),
    });

    expect(
      await screen.findByText('Not coming · replied Nov 13 · from the email link'),
    ).toBeDefined();
    expect(screen.getByText('replied Nov 13 · from the email link')).toBeDefined();
  });

  it.each([
    ['notComing', 'whatsAppButton', 'Not coming', 'button'],
    ['coming', 'whatsAppLink', 'Coming', 'link'],
    ['notComing', 'whatsAppReminderButton', 'Not coming', 'reminder button'],
    ['coming', 'whatsAppReminderLink', 'Coming', 'reminder link'],
  ])(
    'shows a %s reply from WhatsApp in the guest details',
    async (reply, replySource, word, source) => {
      await openBisi({
        'GET /api/events/ev_1/guests/g_4': () =>
          tagged(
            {
              ...BISI_DETAILS,
              reply,
              repliedAt: '2026-11-13T10:00:00+01:00',
              replySource,
              invitation: { at: '2026-11-12T10:00:00+01:00', how: 'soirelyMessage', by: null },
            },
            '"1"',
          ),
      });

      expect(
        await screen.findByText(`${word} · replied Nov 13 · from the WhatsApp ${source}`),
      ).toBeDefined();
      expect(screen.getByText(`replied Nov 13 · from the WhatsApp ${source}`)).toBeDefined();
    },
  );

  it('records the reply of a guest nobody invited, which invites them (sc-52829)', async () => {
    const REPLIED = {
      ...BISI_DETAILS,
      reply: 'coming',
      repliedAt: '2026-11-13T10:00:00+01:00',
      replySource: 'host',
      replyRecorded: { by: 'Kemi Bankole', how: 'phone' },
      invitation: { at: '2026-11-13T10:00:00+01:00', how: 'reply', by: null },
      companions: [
        {
          id: 'c_4',
          fullName: 'Tunde Adewale',
          state: 'coming',
          coming: true,
          namedByGuest: false,
        },
      ],
    };
    let saved = false;
    const sent = await openBisi({
      'GET /api/events/ev_1/guests/g_4': () =>
        saved ? tagged(REPLIED, '"2"') : tagged(BISI_DETAILS, '"1"'),
      'POST /api/events/ev_1/guests/g_4/record-reply': () => {
        saved = true;
        return tagged(REPLIED, '"2"');
      },
    });

    const offers = within(invitation())
      .getAllByRole('button')
      .map((one) => one.textContent);
    expect(offers.slice(-2)).toEqual([
      'Mark as invitedHow you invited them, so they count as invited',
      'Record a replyWhat they told you, so they count as invited',
    ]);
    fireEvent.click(within(invitation()).getByRole('button', { name: /^Record a reply/u }));
    fireEvent.click(await within(bisi()).findByRole('radio', { name: 'Coming' }));
    fireEvent.click(within(bisi()).getByRole('radio', { name: 'By phone' }));
    fireEvent.click(within(bisi()).getByRole('button', { name: 'Save' }));

    expect(
      await within(bisi()).findByText('Reply recorded. It counts like any other reply.'),
    ).toBeDefined();
    expect(within(invitation()).getByText('Invited when they replied, Nov 13')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Mark as not invited' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Mark as invited/u })).toBeNull();
    expect(sent.filter((one) => one.line.endsWith('/record-reply')).map((one) => one.body)).toEqual(
      [
        {
          answer: 'coming',
          how: 'phone',
          companions: [{ id: 'c_4', coming: true }],
          replace: false,
        },
      ],
    );
  });

  it('returns Cancel to the Record a reply of a guest nobody invited (sc-52829)', async () => {
    await openBisi();

    fireEvent.click(within(invitation()).getByRole('button', { name: /^Record a reply/u }));
    fireEvent.click(await within(bisi()).findByRole('button', { name: 'Cancel' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(invitation()).getByRole('button', { name: /^Record a reply/u }),
      ),
    );
  });

  it('offers no Record a reply on a Draft (sc-52829)', async () => {
    await openBisi({}, { status: 'draft', phase: 'draft', madeLiveAt: null });

    expect(screen.queryByRole('button', { name: /Record a reply/u })).toBeNull();
  });

  it('offers no Mark as invited on a Paused event, and says why', async () => {
    await openBisi(
      {},
      { status: 'paused', phase: 'paused', pausedAt: '2026-11-01T10:00:00+00:00' },
    );

    expect(screen.getByText('Guests can’t be invited while this event is paused.')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Mark as invited/u })).toBeNull();
  });

  it('shows the marks, with no way to change them, to someone who cannot add guests', async () => {
    await openBisi(
      { 'GET /api/events/ev_1/guests/g_4': () => tagged(MARKED, '"1"') },
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(within(invitation()).getByText(/^Invited by Folake Adeyemi, WhatsApp/u)).toBeDefined();
    expect(
      within(invitation()).getByText(
        'You can see names, replies and who is invited. Marking guests as invited needs the Lead or Can edit role.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Mark as not invited' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Mark as invited/u })).toBeNull();
    expect(screen.queryByRole('button', { name: /Record a reply/u })).toBeNull();
  });
});

describe('Send on WhatsApp (sc-26025)', () => {
  const LINK = 'https://app.soirely.test/i/goJP8j72G8dKsdGysCtB7qA4o2SdVzDrjFodz60tDDc';
  const YUSUF = guest('g_4', 'Yusuf Ibrahim', {
    mobile: '+2348035550199',
    companions: [
      {
        id: 'c_4',
        fullName: 'Amina Ibrahim',
        state: 'notYetInvited',
        coming: true,
        namedByGuest: false,
      },
    ],
  });
  const CHUKA = guest('g_5', 'Chuka Nwankwo', { mobile: '+2348035550111' });
  const YUSUF_DETAILS = {
    ...YUSUF,
    messageLanguage: 'en',
    added: { at: '2026-09-14T10:00:00+00:00', by: 'Kemi Bankole' },
  };
  const MARKED = {
    ...YUSUF_DETAILS,
    invitation: { at: '2026-11-13T10:00:00+01:00', how: 'whatsapp', by: 'Folake Adeyemi' },
    companions: [
      { id: 'c_4', fullName: 'Amina Ibrahim', state: 'held', coming: true, namedByGuest: false },
    ],
  };
  const SEND = 'Send on WhatsApp to Yusuf Ibrahim';
  const QUESTION = 'Sent to Yusuf Ibrahim on WhatsApp?';
  const MARK = 'PUT /api/events/ev_1/guests/g_4/invitation';
  const KEPT = 'soirely:whatsapp-asked:ev_1';

  async function openYusuf(
    answers: Record<string, Answer> = {},
    event: Record<string, unknown> = {},
    { permissions = OWNER_PERMISSIONS, at = '' }: { permissions?: string[]; at?: string } = {},
  ) {
    signedIn();
    const sent = await onGuests(
      {
        'GET /api/events/ev_1': () =>
          json({ event: { ...EVENT, hosts: ['Amara Okafor'], ...event, permissions } }),
        'GET /api/events/ev_1/guests': () => json(listOf([YUSUF, CHUKA])),
        'GET /api/events/ev_1/guests/g_4': () => tagged(YUSUF_DETAILS, '"1"'),
        'GET /api/events/ev_1/guests/g_4/link': () => json({ url: LINK }),
        ...answers,
      },
      permissions,
      at,
    );
    fireEvent.click(await screen.findByRole('link', { name: /^Yusuf Ibrahim/u }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 2, name: 'Yusuf Ibrahim' }),
      ),
    );

    return sent;
  }

  function invitation(): HTMLElement {
    return screen.getByRole('region', { name: 'Invitation' });
  }

  function question(): HTMLElement | null {
    return screen.queryByRole('group', { name: QUESTION });
  }

  async function press(): Promise<void> {
    const send = await within(invitation()).findByRole('link', { name: SEND });

    send.addEventListener('click', (click) => click.preventDefault());
    fireEvent.click(send);
  }

  async function pressed(): Promise<HTMLElement> {
    await press();
    await waitFor(() => expect(document.activeElement).toBe(question()));

    return question()!;
  }

  function marks(sent: { line: string; body: unknown }[]) {
    return sent.filter(({ line }) => line === MARK);
  }

  afterEach(() => {
    sessionStorage.clear();
  });

  it('sits between Copy invitation link and Replace link…, a link to WhatsApp’s own address named for the guest', async () => {
    await openYusuf();

    const send = await within(invitation()).findByRole('link', { name: SEND });
    const href = send.getAttribute('href')!;
    expect(send.textContent).toMatch(/^Send on WhatsApp/u);
    expect(href.startsWith('whatsapp://send?phone=2348035550199&text=')).toBe(true);
    expect(new URL(href).searchParams.get('text')).toBe(
      `Hello Yusuf Ibrahim,\nAmara Okafor would love you to come to Adaeze and Tunde on 14 November 2030. Your own page, to reply and see the details: ${LINK}`,
    );
    expect(href).not.toMatch(/wa\.me|whatsapp\.com/u);
    expect(
      within(invitation())
        .getAllByRole('listitem')
        .map((row) => row.querySelector('.desk-row-name')?.textContent),
    ).toEqual([
      'Send invitation',
      'Copy invitation link',
      'Send on WhatsApp',
      'Replace link…',
      'Mark as invited',
      'Record a reply',
    ]);
  });

  it('is not offered to a guest with no mobile number', async () => {
    await openYusuf({
      'GET /api/events/ev_1/guests/g_4': () => tagged({ ...YUSUF_DETAILS, mobile: null }, '"1"'),
    });

    expect(
      within(invitation()).getByRole('button', { name: /^Copy invitation link/u }),
    ).toBeDefined();
    expect(screen.queryByRole('link', { name: SEND })).toBeNull();
  });

  it.each([
    ['a Draft', { status: 'draft', phase: 'draft', madeLiveAt: null }],
    [
      'a Paused event',
      { status: 'paused', phase: 'paused', pausedAt: '2026-11-01T10:00:00+00:00' },
    ],
    ['a Finished event', { status: 'live', phase: 'finished' }],
  ])('is not offered on %s', async (_, event) => {
    const sent = await openYusuf({}, event);

    expect(screen.queryByRole('link', { name: SEND })).toBeNull();
    expect(sent.filter(({ line }) => line.endsWith('/link'))).toEqual([]);
  });

  it('is not offered to someone who cannot add guests', async () => {
    await openYusuf(
      {},
      {},
      { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage') },
    );

    expect(screen.queryByRole('link', { name: SEND })).toBeNull();
  });

  it('asks on the press, with focus on the question, in place of the other Mark as invited', async () => {
    const sent = await openYusuf();

    const asked = await pressed();
    expect(
      within(asked).getByText('If WhatsApp didn’t open, use Copy invitation link instead.'),
    ).toBeDefined();
    expect(
      within(asked)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Not sent', 'Mark as invited']);
    expect(screen.getAllByRole('button', { name: /^Mark as invited/u })).toHaveLength(1);
    expect(marks(sent)).toEqual([]);
  });

  it('records nothing on Not sent, and gives focus back to Send on WhatsApp', async () => {
    const sent = await openYusuf();
    await pressed();

    fireEvent.click(screen.getByRole('button', { name: 'Not sent' }));

    expect(question()).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('link', { name: SEND })),
    );
    expect(marks(sent)).toEqual([]);
    await waitFor(() => expect(sessionStorage.getItem(KEPT)).toBeNull());
  });

  it('records the mark with WhatsApp on Mark as invited, and the question goes', async () => {
    const sent = await openYusuf({ [MARK]: () => tagged(MARKED, '"1"') });
    const asked = await pressed();

    fireEvent.click(within(asked).getByRole('button', { name: 'Mark as invited' }));

    expect(
      await within(invitation()).findByText(/^Invited by Folake Adeyemi, WhatsApp, Nov 13$/u),
    ).toBeDefined();
    expect(question()).toBeNull();
    expect(marks(sent)).toEqual([{ line: MARK, body: { how: 'whatsapp' } }]);
  });

  it('asks nothing of a guest already invited, whose record stays as it was', async () => {
    const sent = await openYusuf({
      'GET /api/events/ev_1/guests/g_4': () => tagged(MARKED, '"1"'),
    });

    await press();

    expect(question()).toBeNull();
    expect(marks(sent)).toEqual([]);
  });

  it('leaves a guest who became invited meanwhile as they were, and the question goes', async () => {
    const theirs = {
      ...MARKED,
      invitation: { at: '2026-11-13T09:00:00+01:00', how: 'inPerson', by: 'Tunde Bakare' },
    };
    await openYusuf({ [MARK]: () => tagged(theirs, '"1"') });
    const asked = await pressed();

    fireEvent.click(within(asked).getByRole('button', { name: 'Mark as invited' }));

    expect(
      await within(invitation()).findByText(/^Invited by Tunde Bakare, in person, Nov 13$/u),
    ).toBeDefined();
    expect(question()).toBeNull();
  });

  it('says a failed mark was not saved, and keeps the question', async () => {
    await openYusuf({ [MARK]: () => problem('internal_error', 500) });
    const asked = await pressed();

    fireEvent.click(within(asked).getByRole('button', { name: 'Mark as invited' }));

    expect(
      await within(asked).findByText('Not saved. They are still Not yet invited. Try again.'),
    ).toBeDefined();
    expect(question()).not.toBeNull();
  });

  it('drops the question, recording nothing, once a mark is refused because the event was paused', async () => {
    let reads = 0;
    await openYusuf({
      'GET /api/events/ev_1': () => {
        reads += 1;

        return json({
          event: {
            ...EVENT,
            ...(reads > 1
              ? { status: 'paused', phase: 'paused', pausedAt: '2026-11-13T10:00:00+00:00' }
              : {}),
            permissions: OWNER_PERMISSIONS,
          },
        });
      },
      [MARK]: () => problem('event_state_invalid', 409),
    });
    const asked = await pressed();

    fireEvent.click(within(asked).getByRole('button', { name: 'Mark as invited' }));

    expect(
      await screen.findByText('Guests can’t be invited while this event is paused.'),
    ).toBeDefined();
    expect(question()).toBeNull();
    expect(screen.queryByRole('link', { name: SEND })).toBeNull();
    expect(screen.queryByText('Not saved. They are still Not yet invited. Try again.')).toBeNull();
    await waitFor(() => expect(sessionStorage.getItem(KEPT)).toBeNull());
  });

  it('keeps an unanswered question through a reload in the same tab', async () => {
    sessionStorage.setItem(KEPT, JSON.stringify(['g_4']));

    await openYusuf();

    expect(question()).not.toBeNull();
  });

  it('brings no question back once the event has left Live', async () => {
    sessionStorage.setItem(KEPT, JSON.stringify(['g_4']));

    await openYusuf(
      {},
      { status: 'paused', phase: 'paused', pausedAt: '2026-11-13T10:00:00+00:00' },
    );

    expect(question()).toBeNull();
    await waitFor(() => expect(sessionStorage.getItem(KEPT)).toBeNull());
  });

  it('drops an open question when the event is paused elsewhere, so none comes back once it is Live again', async () => {
    const PAUSED = { status: 'paused', phase: 'paused', pausedAt: '2026-11-13T10:00:00+00:00' };
    let reads = 0;
    let links = 0;
    const sent = await openYusuf({
      'GET /api/events/ev_1': () => {
        reads += 1;

        return json({
          event: { ...EVENT, ...(reads > 1 ? PAUSED : {}), permissions: OWNER_PERMISSIONS },
        });
      },
      'GET /api/events/ev_1/guests/g_4/link': () => {
        links += 1;

        return links === 1 ? json({ url: LINK }) : problem('event_state_invalid', 409);
      },
    });
    await pressed();

    fireEvent.click(within(invitation()).getByRole('button', { name: /^Copy invitation link/u }));

    expect(
      await screen.findByText('Guests can’t be invited while this event is paused.'),
    ).toBeDefined();
    expect(question()).toBeNull();
    await waitFor(() => expect(sessionStorage.getItem(KEPT)).toBeNull());
    expect(marks(sent)).toEqual([]);

    cleanup();
    vi.restoreAllMocks();
    await openYusuf();

    expect(await within(invitation()).findByRole('link', { name: SEND })).toBeDefined();
    expect(question()).toBeNull();
    expect(sessionStorage.getItem(KEPT)).toBeNull();
  });

  it('with Not yet invited on, moves focus to the row that took the marked guest’s place', async () => {
    await openYusuf({ [MARK]: () => tagged(MARKED, '"1"') }, {}, { at: '?filter=notYetInvited' });
    const asked = await pressed();

    fireEvent.click(within(asked).getByRole('button', { name: 'Mark as invited' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('link', { name: /^Chuka Nwankwo/u })),
    );
    expect(screen.queryByRole('link', { name: /^Yusuf Ibrahim/u })).toBeNull();
  });
});

describe('The host’s Language for a guest (sc-3790)', () => {
  const HINT =
    'Their page opens in their browser’s language when Soirely offers it, otherwise in this language. Messages use this language. When this is Not set, both use your organisation’s language.';

  function language(): HTMLSelectElement {
    return within(document.querySelector<HTMLElement>('.gs-form, .gs-column')!).getByRole(
      'combobox',
      { name: /^Language/u },
    ) as HTMLSelectElement;
  }

  it('reads Not set with the organisation’s language in the details, and Edit opens on Not set with the hint', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...DETAILS, language: null, organisationLanguage: 'en' }, '"1"'),
    });

    expect(
      within(column()).getByText(
        'Not set · their browser’s language, or English when Soirely does not offer it',
      ),
    ).toBeDefined();

    fireEvent.click(within(column()).getByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));

    expect(language().value).toBe('');
    expect([...language().options].map((one) => [one.textContent, one.lang])).toEqual([
      ['Not set', ''],
      ['English', 'en'],
      ['Español', 'es'],
      ['Français', 'fr'],
      ['Português', 'pt'],
    ]);
    expect(screen.getByText(HINT)).toBeDefined();
  });

  it('names the organisation’s language mid-sentence, lower-cased, in Spanish', async () => {
    await i18next.changeLanguage('es');
    try {
      await openNgozi({
        'GET /api/events/ev_1/guests/g_1': () =>
          tagged({ ...DETAILS, language: null, organisationLanguage: 'en' }, '"1"'),
      });

      expect(
        within(column()).getByText(
          'Sin definir · el idioma del navegador o, si Soirely no lo ofrece, el de la organización: inglés',
        ),
      ).toBeDefined();
    } finally {
      await i18next.changeLanguage('en');
    }
  });

  it('saves the Language chosen, and only it when nothing else changed', async () => {
    const sent = await editNgozi({
      'PUT /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, language: 'pt' }, '"2"'),
    });

    fireEvent.change(language(), { target: { value: 'pt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect((puts(sent)[0]?.body as { language?: unknown }).language).toBe('pt');
    expect(within(column()).getByText('Português')).toBeDefined();
  });

  it('says the guest’s own choice wins, under the field and in the details, and keeps the host’s set', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...DETAILS, language: 'es', chosenLanguage: 'pt' }, '"1"'),
    });

    expect(
      within(column()).getByText('They chose Português on their page, and that wins.'),
    ).toBeDefined();

    fireEvent.click(within(column()).getByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));

    expect(language().value).toBe('es');
    expect(language().disabled).toBe(false);
    const note = screen.getByText('They chose Português on their page, and that wins.');
    expect(language().getAttribute('aria-describedby')).toContain(note.parentElement!.id);
  });

  it('is on Add guest after the mobile number, and sent with the guest', async () => {
    const sent = await opened({
      'POST /api/events/ev_1/guests': () =>
        json({ guest: guest('g_9', 'Lucas Martin', { language: 'fr' }) }, 201),
    });

    type('Full name', 'Lucas Martin');
    fireEvent.change(language(), { target: { value: 'fr' } });
    fireEvent.click(addButton());

    expect(await within(form()).findByText('Lucas Martin added.')).toBeDefined();
    expect(
      (
        sent.find((one) => one.line === 'POST /api/events/ev_1/guests')?.body as {
          language?: unknown;
        }
      ).language,
    ).toBe('fr');
  });

  it('shows neither the field’s row nor the guest’s choice to somebody who only views guests', async () => {
    await openNgozi(
      {
        'GET /api/events/ev_1/guests/g_1': () =>
          tagged({ ...DETAILS, email: null, mobile: null, companions: DETAILS.companions }, '"1"'),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(within(column()).queryByText(/^Not set ·/u)).toBeNull();
    expect(within(column()).queryByText(/They chose/u)).toBeNull();
  });
});

describe('A guest’s needs (sc-3777)', () => {
  const needs = (more: Record<string, unknown>) => ({ ...NONE, ...more });
  const BISI = guest('g_3', 'Bisi Adewale', {
    reply: 'coming',
    needs: needs({ allergies: ['peanuts', 'tree_nuts'], diet: ['halal'] }),
    companions: [
      {
        id: 'c_5',
        fullName: 'Tunde Adewale',
        state: 'coming',
        coming: true,
        needs: needs({ diet: ['vegan'] }),
      },
    ],
  });
  const FOLA = guest('g_4', 'Fola Bello', {
    reply: 'maybe',
    needs: needs({ access: ['step_free'], note: 'Arrives by taxi' }),
  });
  const KEMI = guest('g_5', 'Kemi Ola', { reply: 'notComing', needs: NONE });

  function openNeeds(scope: HTMLElement, title = 'Needs'): void {
    fireEvent.click(within(scope).getByRole('button', { name: new RegExp(`^${title}`, 'u') }));
  }

  it('records a guest’s and a companion’s needs as codes, collapsed until opened', async () => {
    const sent = await opened({
      'POST /api/events/ev_1/guests': () => json({ guest: guest('g_9', 'Bimpe') }, 201),
    });
    const needsButton = within(form()).getByRole('button', { name: /^Needs/u });

    expect(needsButton.getAttribute('aria-expanded')).toBe('false');
    expect(
      within(form()).getByText('None recorded. Open it to note allergies, diet or access needs.'),
    ).toBeDefined();
    type('Full name', 'Bimpe');
    openNeeds(form());
    const allergies = within(form()).getByRole('group', { name: /^Allergies/u });
    expect(within(allergies).getByText('Shown first, everywhere')).toBeDefined();
    fireEvent.click(within(allergies).getByRole('checkbox', { name: 'Peanuts' }));
    fireEvent.click(within(form()).getByRole('checkbox', { name: 'Halal' }));
    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    openNeeds(form(), 'Their needs');
    fireEvent.click(within(form()).getAllByRole('checkbox', { name: 'Step-free access' }).at(-1)!);
    fireEvent.click(addButton());

    await within(form()).findByText('Bimpe added.');
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests')?.body).toEqual({
      fullName: 'Bimpe',
      greetAs: null,
      email: null,
      mobile: null,
      language: null,
      needs: needs({ allergies: ['peanuts'], diet: ['halal'] }),
      companions: [{ fullName: null, needs: needs({ access: ['step_free'] }) }],
    });
  });

  it('draws each Private note in a box that grows round its text, and rings the box when refused (sc-48356)', async () => {
    await opened({});
    type('Full name', 'Bimpe');
    openNeeds(form());
    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    openNeeds(form(), 'Their needs');
    const notes = within(form()).getAllByRole('textbox', { name: /^Private note/u });

    expect(notes).toHaveLength(2);
    for (const note of notes) {
      expect(note.parentElement?.className).toBe('desk-box is-area');
    }
    expect(
      within(form()).getByRole('textbox', { name: 'Full name' }).parentElement?.className,
    ).toBe('desk-box');

    fireEvent.change(notes[0]!, { target: { value: 'n'.repeat(501) } });
    fireEvent.click(addButton());
    expect(
      await within(form()).findByText('Shorten the note to 500 characters or fewer.'),
    ).toBeDefined();
    expect(notes[0]!.parentElement?.className).toBe('desk-box is-area is-wrong');

    const area = cssRule('.desk-box.is-area', SETTINGS_CSS);
    expect(area).toContain('height: auto;');
    expect(area).toContain('padding-block: var(--spaceMd);');
    const text = cssRule('.desk .desk-box.is-area textarea', SETTINGS_CSS);
    expect(text).toContain('outline: none;');
    expect(text).toContain('padding: 0;');
    expect(text).toContain('border: 0;');
    expect(text).toContain('font: 500 16px/1.45 var(--fontFamily);');
    expect(text).toContain('resize: vertical;');
    expect(text).toContain('min-height: 72px;');
  });

  it('refuses an Other with no words, or more than 100, beside it, and sends nothing', async () => {
    const sent = await opened({});
    type('Full name', 'Bimpe');
    openNeeds(form());
    fireEvent.click(within(form()).getByRole('checkbox', { name: 'Other allergy' }));
    fireEvent.click(addButton());

    const other = field('Which allergy?');
    await waitFor(() => expect(document.activeElement).toBe(other));
    expect(other.getAttribute('aria-invalid')).toBe('true');
    expect(within(form()).getByText('Say which')).toBeDefined();
    expect(within(form()).getByText('One field needs fixing. Nothing was saved.')).toBeDefined();

    type('Which allergy?', 'k'.repeat(101));
    fireEvent.click(addButton());
    expect(within(form()).getByText('Shorten it to 100 characters or fewer.')).toBeDefined();

    fireEvent.click(within(form()).getAllByRole('checkbox', { name: 'Other' })[0]!);
    fireEvent.click(addButton());
    expect(within(form()).getByText('2 fields need fixing. Nothing was saved.')).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/guests')).toBe(false);
  });

  it('marks a row with Allergy and Dietary notes in words, never for access alone', async () => {
    signedIn();
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf([BISI, FOLA, KEMI])) });

    const bisi = await screen.findByRole('link', { name: /^Bisi Adewale/u });
    expect(bisi.textContent).toContain('Allergy');
    expect(bisi.textContent).toContain('Dietary notes');
    expect(bisi.textContent!.indexOf('Allergy')).toBeLessThan(
      bisi.textContent!.indexOf('Dietary notes'),
    );
    const tunde = screen.getByRole('link', { name: /^Tunde Adewale/u });
    expect(tunde.textContent).not.toContain('Allergy');
    expect(tunde.textContent).toContain('Dietary notes');
    for (const name of [/^Fola Bello/u, /^Kemi Ola/u]) {
      expect(screen.getByRole('link', { name }).textContent).not.toMatch(/Allergy|Dietary notes/u);
    }
  });

  it('keeps only those with an allergy or a diet on Dietary notes', async () => {
    signedIn();
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf([BISI, FOLA, KEMI])) });
    const chip = await screen.findByRole('button', { name: 'Dietary notes' });

    expect(chip.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(chip);

    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('link', { name: /^Bisi Adewale/u })).toBeDefined();
    expect(screen.getByRole('link', { name: /^Tunde Adewale/u })).toBeDefined();
    expect(screen.queryByRole('link', { name: /^Fola Bello/u })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Kemi Ola/u })).toBeNull();
  });

  it('offers no Dietary notes chip to someone who cannot manage guests', async () => {
    signedIn();
    await onGuests(
      { 'GET /api/events/ev_1/guests': () => json(listOf([KEMI])) },
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    await screen.findByRole('link', { name: /^Kemi Ola/u });
    expect(screen.queryByRole('button', { name: 'Dietary notes' })).toBeNull();
  });

  it('reads the needs in the guest’s column, allergies first, then each companion’s', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          {
            ...DETAILS,
            needs: needs({
              allergies: ['peanuts', 'other'],
              otherAllergy: 'Kiwi',
              diet: ['no_alcohol'],
              note: 'Carries a pen',
            }),
            companions: [{ ...DETAILS.companions[0], needs: needs({ diet: ['vegan'] }) }],
          },
          '"1"',
        ),
    });
    const block = within(column()).getByRole('region', { name: 'Needs' });

    expect(within(block).getByText('Peanuts, Kiwi')).toBeDefined();
    expect(within(block).getByText('Allergy')).toBeDefined();
    expect(within(block).getByText('No alcohol')).toBeDefined();
    expect(within(block).getByText('Carries a pen')).toBeDefined();
    expect(within(block).getByRole('heading', { level: 4, name: 'Obi Eze' })).toBeDefined();
    expect(within(block).getByText('Vegan')).toBeDefined();
  });

  it('says under each person’s needs when the guest last changed them, and nothing when the hosts did (sc-3778)', async () => {
    const byGuest = { by: 'guest', at: '2026-10-13T23:30:00+01:00' };
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          {
            ...DETAILS,
            needs: needs({ allergies: ['peanuts'], changed: byGuest }),
            companions: [
              { ...DETAILS.companions[0], needs: needs({ changed: byGuest }) },
              {
                id: 'c_2',
                fullName: 'Ada Eze',
                state: 'coming',
                coming: true,
                namedByGuest: false,
                needs: needs({
                  diet: ['vegan'],
                  changed: { by: 'hosts', at: '2026-10-14T09:00:00+01:00' },
                }),
              },
            ],
          },
          '"1"',
        ),
    });
    const block = within(column()).getByRole('region', { name: 'Needs' });
    const obi = within(block).getByRole('heading', { level: 4, name: 'Obi Eze' });
    const ada = within(block).getByRole('heading', { level: 4, name: 'Ada Eze' });

    expect(within(block).getAllByText('Last changed by the guest on Oct 13.')).toHaveLength(2);
    expect(obi.parentElement?.textContent).toContain('No dietary notes.');
    expect(obi.parentElement?.textContent).toContain('Last changed by the guest on Oct 13.');
    expect(ada.parentElement?.textContent).not.toContain('Last changed');
  });

  it('says No dietary notes when nobody has any', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, needs: NONE }, '"1"'),
    });

    expect(within(column()).getByText('No dietary notes.')).toBeDefined();
  });

  it('saves the needs changed on Edit, and words a refusal from the server beside its field', async () => {
    let refuse = true;
    const sent = await editNgozi({
      'PUT /api/events/ev_1/guests/g_1': () => {
        if (!refuse) return tagged({ ...DETAILS, needs: needs({ diet: ['other'] }) }, '"2"');
        refuse = false;

        return problem('validation_failed', 422, {
          violations: [
            { propertyPath: 'needs.otherDiet', message: 'x', code: 'validation_failed' },
          ],
        });
      },
    });
    const edit = column();
    openNeeds(edit);
    fireEvent.click(within(edit).getAllByRole('checkbox', { name: 'Other' })[0]!);
    type('Which diet?', 'Low salt');
    fireEvent.click(within(edit).getByRole('button', { name: 'Save' }));

    expect(await within(edit).findByText('Shorten it to 100 characters or fewer.')).toBeDefined();
    expect(puts(sent)[0]?.body).toMatchObject({
      needs: needs({ diet: ['other'], otherDiet: 'Low salt' }),
    });
  });

  async function conflictOn(theirs: Record<string, unknown>) {
    let reads = 0;
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () => {
        reads += 1;
        return reads === 1 ? tagged(DETAILS, '"1"') : tagged({ ...DETAILS, ...theirs }, '"2"');
      },
      'PUT /api/events/ev_1/guests/g_1': () => problem('precondition_failed', 412),
    });

    return sent;
  }

  async function conflictRows(): Promise<string[][]> {
    await screen.findByText('Someone else changed this guest. Here is their version.');

    return [...screen.getByRole('alert').querySelectorAll('.gs-differ-field')].map((row) =>
      [...row.querySelectorAll('dt, dd')].map((one) => one.textContent ?? ''),
    );
  }

  it('on a 412, shows a Private note row with each text when only the note differs', async () => {
    await conflictOn({ needs: needs({ note: 'Arrives by taxi' }) });
    const edit = column();
    openNeeds(edit);
    type(/^Private note/u, 'Needs a quiet seat');
    fireEvent.click(within(edit).getByRole('button', { name: 'Save' }));

    expect(await conflictRows()).toEqual([
      ['Private note', 'TheirsArrives by taxi', 'YoursNeeds a quiet seat'],
    ]);
  });

  it('on a 412, shows a row for a companion whose needs alone differ, in their name', async () => {
    await conflictOn({ needs: NONE });
    const edit = column();
    openNeeds(edit, 'Their needs');
    fireEvent.click(within(edit).getAllByRole('checkbox', { name: 'Peanuts' }).at(-1)!);
    fireEvent.click(within(edit).getByRole('button', { name: 'Save' }));

    expect(await conflictRows()).toEqual([
      ['Needs, Obi Eze', 'TheirsNone', 'YoursAllergy · Peanuts'],
    ]);
  });

  it('draws each checkbox 24 by 24', () => {
    expect(cssRule('.gs-box', GUESTS_CSS)).toContain('width: 24px;');
    expect(cssRule('.gs-box', GUESTS_CSS)).toContain('height: 24px;');
  });
});

describe('Groups (sc-3775)', () => {
  const WORK = { id: 'gr_work', name: 'Work' };
  const BRIDE = { id: 'gr_bride', name: 'Bride’s side' };
  const TOBI = guest('g_3', 'Tobi Bello', { reply: 'coming', group: WORK });
  const SADE = guest('g_4', 'Sade Ojo', {
    reply: 'coming',
    group: BRIDE,
    companions: [
      { id: 'c_4', fullName: 'Femi Ojo', state: 'coming', coming: true, namedByGuest: false },
    ],
  });

  function grouped(
    guests: (ReturnType<typeof guest> & { group?: { id: string } })[],
    groups = [WORK, BRIDE],
  ) {
    const list = listOf(guests);
    const countsIn = (id: string | null) => {
      const theirs = guests.filter((one) => (one.group?.id ?? null) === id);
      const companions = theirs.reduce((sum, one) => sum + one.companions.length, 0);

      return { people: theirs.length + companions, guests: theirs.length, companions };
    };

    return {
      ...list,
      groups: groups.map((one) => ({ ...one, counts: countsIn(one.id) })),
      ungrouped: countsIn(null),
    };
  }

  function rows(): string[] {
    return within(screen.getByRole('region', { name: 'Guests' }))
      .getAllByRole('listitem')
      .map((row) => row.textContent ?? '');
  }

  it('tags each guest’s row with their group, and a chip shows one group or No group', async () => {
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(grouped([TOBI, SADE, AMAKA])),
    });

    expect(await screen.findByText('Tobi Bello')).toBeDefined();
    const chips = screen.getByRole('group', { name: 'Groups' });
    expect(
      within(chips)
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Bride’s side', 'Work', 'No group']);
    expect(screen.getByRole('link', { name: /^Tobi Bello.*Group: Work$/u })).toBeDefined();

    fireEvent.click(within(chips).getByRole('button', { name: 'Bride’s side' }));

    expect(rows()).toEqual([
      'Sade OjoComing · 1 companion · 1 of 1 namedGroup: Bride’s side',
      'Femi OjoComing',
    ]);
    expect(
      within(chips)
        .getByRole('button', { name: /Bride’s side/u })
        .getAttribute('aria-pressed'),
    ).toBe('true');

    fireEvent.click(within(chips).getByRole('button', { name: 'No group' }));

    expect(rows()).toEqual([
      'Chief Amaka ObiNot sure yet',
      'Sade OjoComing · 1 companion · 1 of 1 namedGroup: Bride’s side',
      'Femi OjoComing',
    ]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[0]!);
    expect(rows()).toHaveLength(4);
    expect(shownRouter!.state.location.search).toBe('');
  });

  it('keeps several group chips on, each a step in the address Back undoes (sc-90684)', async () => {
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(grouped([TOBI, SADE, AMAKA])),
    });
    await screen.findByText('Tobi Bello');
    const chips = screen.getByRole('group', { name: 'Groups' });
    const pressed = () =>
      within(chips)
        .getAllByRole('button')
        .filter((one) => one.getAttribute('aria-pressed') === 'true')
        .map((one) => one.textContent);

    fireEvent.click(within(chips).getByRole('button', { name: 'Work' }));
    fireEvent.click(within(chips).getByRole('button', { name: 'Bride’s side' }));

    expect(pressed()).toEqual(['Bride’s side', 'Work']);
    expect(rows()).toHaveLength(3);
    expect(shownRouter!.state.location.search).toBe('?group=gr_work&group=gr_bride');

    await act(() => shownRouter!.navigate(-1));
    expect(pressed()).toEqual(['Work']);
    await act(() => shownRouter!.navigate(1));
    expect(pressed()).toEqual(['Bride’s side', 'Work']);

    fireEvent.click(within(chips).getByRole('button', { name: /Work/u }));
    expect(pressed()).toEqual(['Bride’s side']);
  });

  it('opens on the chips the address names, ignoring a group the event no longer has (sc-90684)', async () => {
    signedIn();
    await onGuests(
      { 'GET /api/events/ev_1/guests': () => json(grouped([TOBI, SADE, AMAKA])) },
      OWNER_PERMISSIONS,
      '?group=gr_gone&group=gr_work&group=none',
    );
    await screen.findByText('Tobi Bello');

    expect(rows()).toEqual(['Chief Amaka ObiNot sure yet', 'Tobi BelloComingGroup: Work']);
    expect(
      within(screen.getByRole('group', { name: 'Groups' }))
        .getAllByRole('button')
        .filter((one) => one.getAttribute('aria-pressed') === 'true')
        .map((one) => one.textContent),
    ).toEqual(['Work', 'No group']);
  });

  describe('with Dietary notes, Export, a deleted group and a selection (sc-90684)', () => {
    const DIET = { ...NONE, diet: ['halal'] };
    const TOBI_DIET = { ...TOBI, needs: DIET };
    const DAPO_SEEN = guest('g_5', 'Dapo Ade', { reply: 'coming', group: WORK });
    const BOLA_SEEN = guest('g_6', 'Bola Ade', { reply: 'coming', group: BRIDE });
    const DAPO = { ...DAPO_SEEN, needs: NONE };
    const BOLA = { ...BOLA_SEEN, needs: DIET };
    const LIST = [TOBI_DIET, DAPO, BOLA, AMAKA];

    function pressed(): string[] {
      return screen.getAllByRole('button', { pressed: true }).map((one) => one.textContent ?? '');
    }

    it('opens an owner on Dietary notes and Work from the address, both narrowing the list', async () => {
      signedIn();
      await onGuests(
        { 'GET /api/events/ev_1/guests': () => json(grouped(LIST)) },
        OWNER_PERMISSIONS,
        '?dietary=1&group=gr_work',
      );
      await screen.findByText('Tobi Bello');

      expect(pressed()).toEqual(['Dietary notes', 'Work']);
      expect(rows()).toEqual([expect.stringMatching(/^Tobi Bello/u)]);

      fireEvent.click(screen.getByRole('button', { name: 'Dietary notes' }));
      expect(shownRouter!.state.location.search).toBe('?group=gr_work');
      expect(rows()).toEqual([
        expect.stringMatching(/^Dapo Ade/u),
        expect.stringMatching(/^Tobi Bello/u),
      ]);
    });

    it('ignores Dietary notes in the address for somebody without guests.manage', async () => {
      signedIn();
      await onGuests(
        { 'GET /api/events/ev_1/guests': () => json(grouped([TOBI, DAPO_SEEN, BOLA_SEEN, AMAKA])) },
        OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
        '?dietary=1',
      );
      await screen.findByRole('link', { name: /^Dapo Ade/u });

      expect(screen.queryByRole('button', { name: 'Dietary notes' })).toBeNull();
      expect(screen.getByRole('link', { name: /^Chief Amaka Obi/u })).toBeDefined();
      expect(screen.getByRole('button', { name: 'Show all 3' })).toBeDefined();
    });

    it('exports only the guests two group chips and Dietary notes leave, naming every chip', async () => {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:export');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      signedIn();
      const sent = await onGuests(
        {
          'GET /api/events/ev_1/guests': () => json(grouped(LIST)),
          'POST /api/events/ev_1/guests/export': () =>
            new Response(new Uint8Array([80, 75]), {
              headers: { 'Content-Type': 'text/csv; charset=UTF-8' },
            }),
        },
        OWNER_PERMISSIONS,
        '?dietary=1&group=gr_work&group=gr_bride',
      );
      await screen.findByText('Tobi Bello');
      expect(rows()).toEqual([
        expect.stringMatching(/^Bola Ade/u),
        expect.stringMatching(/^Tobi Bello/u),
      ]);

      fireEvent.click(screen.getByRole('button', { name: 'Export' }));
      const dialog = await screen.findByRole('dialog', { name: 'Export guests' });
      expect(within(dialog).getByRole('radio', { name: /^This view \(2 people\)/u })).toBeDefined();
      expect(within(dialog).getByText(/^Filter: .+ · Dietary notes · .+$/u).textContent).toMatch(
        /· (Bride’s side · Work|Work · Bride’s side)$/u,
      );

      fireEvent.click(within(dialog).getByRole('button', { name: 'Download' }));
      await waitFor(() =>
        expect(
          sent.find((one) => one.line === 'POST /api/events/ev_1/guests/export')?.body,
        ).toMatchObject({ scope: 'view', people: ['g_6', 'g_3'] }),
      );
    });

    it('lets a deleted group’s chip go and keeps the others on', async () => {
      signedIn();
      await onGuests(
        {
          'GET /api/events/ev_1/guests': () => json(grouped(LIST)),
          'DELETE /api/events/ev_1/guest-groups/gr_work': () => new Response(null, { status: 204 }),
        },
        OWNER_PERMISSIONS,
        '?group=gr_work&group=gr_bride',
      );
      await screen.findByText('Tobi Bello');
      fireEvent.click(screen.getByRole('button', { name: 'Groups' }));
      const column = await screen.findByRole('region', { name: 'Groups' });
      fireEvent.click(within(column).getByRole('button', { name: 'Delete Work' }));
      const ask = await screen.findByRole('alertdialog', { name: 'Delete Work?' });
      fireEvent.click(within(ask).getByRole('button', { name: 'Delete group' }));
      expect(await within(column).findByText('Work deleted.')).toBeDefined();

      await waitFor(() => expect(shownRouter!.state.location.search).toBe('?group=gr_bride'));
      expect(pressed()).toContain('Bride’s side');
    });

    it('clears the selection when a second chip is pressed, as any filter change does', async () => {
      signedIn();
      await onGuests(
        { 'GET /api/events/ev_1/guests': () => json(grouped(LIST)) },
        OWNER_PERMISSIONS,
        '?group=gr_work',
      );
      await screen.findByText('Tobi Bello');
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select Tobi Bello' }));
      expect(screen.getByRole('region', { name: 'Selected guests' })).toBeDefined();

      fireEvent.click(
        within(screen.getByRole('group', { name: 'Groups' })).getByRole('button', {
          name: 'Bride’s side',
        }),
      );

      expect(await screen.findByText('Selection cleared.')).toBeDefined();
      expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
    });
  });

  it('names a 60-character group whole in its chip and its guest’s tag, wrapping, never cut short (sc-51198)', async () => {
    const LONG = {
      id: 'gr_long',
      name: 'Thecousinsfromthebridesmotherssidewhoalltravelledinfromlagos',
    };
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () =>
        json(grouped([{ ...TOBI, group: LONG }, SADE], [LONG, BRIDE])),
    });

    expect(await screen.findByText('Tobi Bello')).toBeDefined();
    const chip = within(screen.getByRole('group', { name: 'Groups' })).getByRole('button', {
      name: LONG.name,
    });
    fireEvent.click(chip);

    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(chip.querySelector('svg')).not.toBeNull();
    expect(chip.querySelector('.gs-chip-word')?.textContent).toBe(LONG.name);
    const row = screen.getByRole('link', {
      name: new RegExp(`^Tobi Bello.*Group: ${LONG.name}$`, 'u'),
    });
    expect(row.querySelector('.gs-row-mid .gs-row-tags .gg-tag')).not.toBeNull();

    const chipRule = cssRule('.gs-filters .gs-chip', GUESTS_CSS);
    expect(chipRule).toContain('min-height: var(--sizeHit);');
    expect(chipRule).toContain('height: auto;');
    expect(chipRule).toContain('white-space: normal;');
    expect(cssRule('.gs-row', GUESTS_CSS)).toContain('gap: var(--spaceLg);');
    expect(cssRule('.gs-row-mid', GUESTS_CSS)).toContain('gap: var(--spaceXs) var(--spaceLg);');
    expect(cssRule('.gs-chip-word', GUESTS_CSS)).toContain('overflow-wrap: anywhere;');
    expect(cssRule('.gs-row-mid > .desk-row-words', GUESTS_CSS)).toContain(
      'min-width: min(100%, 12rem);',
    );
    const tag = cssRule('.gs-row-mid .gg-tag', GROUPS_CSS);
    expect(tag).toContain('white-space: normal;');
    expect(GROUPS_CSS).not.toContain('text-overflow: ellipsis');
  });

  it('opens Groups beside the list: each group’s count, No group last, adding up, and Done goes back', async () => {
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(grouped([TOBI, SADE, AMAKA])),
    });
    const opener = await screen.findByRole('button', { name: 'Groups' });

    fireEvent.click(opener);

    const column = await screen.findByRole('region', { name: 'Groups' });
    expect(within(column).getByRole('heading', { level: 2, name: 'Groups · 2' })).toBeDefined();
    expect(opener.getAttribute('aria-pressed')).toBe('true');
    expect(
      within(within(column).getByRole('list', { name: 'Groups' }))
        .getAllByRole('listitem')
        .map((row) => row.querySelector('.desk-row-words')?.textContent),
    ).toEqual([
      'Bride’s side2 people · 1 guest and 1 companion',
      'Work1 person · 1 guest and no companions',
      'No group1 person · 1 guest and no companions',
    ]);
    expect(
      within(column).getByText('The groups and No group add up to 4 people, everyone on the list.'),
    ).toBeDefined();

    fireEvent.click(within(column).getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(screen.queryByRole('region', { name: 'Groups' })).toBeNull();
  });

  it('makes a group, refusing a name already used before sending', async () => {
    signedIn();
    let groups = [WORK, BRIDE];
    const sent = await onGuests({
      'GET /api/events/ev_1/guests': () => json(grouped([TOBI, SADE], groups)),
      'POST /api/events/ev_1/guest-groups': (body) => {
        const made = { id: 'gr_new', name: (body as { name: string }).name };
        groups = [...groups, made];

        return json({ group: made }, 201);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Groups' }));
    const column = await screen.findByRole('region', { name: 'Groups' });

    type('New group', ' work ');
    fireEvent.click(within(column).getByRole('button', { name: 'Create group' }));

    expect(within(column).getByText('There is already a group called Work.')).toBeDefined();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/guest-groups')).toBe(false);

    type('New group', 'Cousins');
    fireEvent.click(within(column).getByRole('button', { name: 'Create group' }));

    expect(await within(column).findByText('Cousins created.')).toBeDefined();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guest-groups')?.body).toEqual({
      name: 'Cousins',
    });
    expect(await within(column).findByRole('heading', { name: 'Groups · 3' })).toBeDefined();
  });

  it('deletes a group only once asked, its guests left on the list with none', async () => {
    signedIn();
    const sent = await onGuests({
      'GET /api/events/ev_1/guests': () => json(grouped([TOBI, SADE])),
      'DELETE /api/events/ev_1/guest-groups/gr_work': () => new Response(null, { status: 204 }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Groups' }));
    const column = await screen.findByRole('region', { name: 'Groups' });

    fireEvent.click(within(column).getByRole('button', { name: 'Delete Work' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Delete Work?' });

    expect(
      within(ask).getByText(
        '1 guest is in it, with their companions. They stay on the guest list, with no group. No guest is deleted.',
      ),
    ).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete group' }));

    expect(await within(column).findByText('Work deleted.')).toBeDefined();
    expect(sent.some((one) => one.line === 'DELETE /api/events/ev_1/guest-groups/gr_work')).toBe(
      true,
    );
  });

  it('shows the groups to someone who cannot manage guests, without the means to change them', async () => {
    signedIn();
    await onGuests(
      { 'GET /api/events/ev_1/guests': () => json(grouped([TOBI])) },
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Groups' }));
    const column = await screen.findByRole('region', { name: 'Groups' });

    expect(
      within(column).getByText(
        'You can see the groups. Making, renaming and deleting them is for people who manage guests.',
      ),
    ).toBeDefined();
    expect(within(column).queryByRole('textbox')).toBeNull();
    expect(within(column).queryByRole('button', { name: 'Rename Work' })).toBeNull();
  });

  it('adds a guest to a new group named on the form, made as they are saved', async () => {
    const sent = await opened({
      'GET /api/events/ev_1/guests': () => json(grouped([NGOZI])),
      'POST /api/events/ev_1/guests': () =>
        json(
          { guest: guest('g_9', 'Bimpe Adeyemi', { group: { id: 'gr_new', name: 'Cousins' } }) },
          201,
        ),
    });

    type('Full name', 'Bimpe Adeyemi');
    fireEvent.change(screen.getByRole('combobox', { name: /^Group/u }), {
      target: { value: 'Cousins' },
    });
    expect(screen.getByText('Cousins is a new group. It’s made when you save.')).toBeDefined();
    fireEvent.click(addButton());

    expect(await within(form()).findByText('Bimpe Adeyemi added.')).toBeDefined();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests')?.body).toMatchObject({
      fullName: 'Bimpe Adeyemi',
      group: { name: 'Cousins' },
    });
    expect((screen.getByRole('combobox', { name: /^Group/u }) as HTMLInputElement).value).toBe('');
  });

  it('shows the guest’s group beside their name, and Edit takes them out of it', async () => {
    const work = { ...DETAILS, group: WORK };
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests': () => json(grouped([{ ...NGOZI, group: WORK }, AMAKA])),
      'GET /api/events/ev_1/guests/g_1': () => tagged(work, '"1"'),
      'PUT /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, group: null }, '"2"'),
    });
    const combo = screen.getByRole('combobox', { name: /^Group/u }) as HTMLInputElement;

    expect(combo.value).toBe('Work');
    fireEvent.click(screen.getByRole('button', { name: 'Clear the group' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect((puts(sent)[0]?.body as { group?: unknown }).group).toBeNull();
    expect(within(column()).queryByText('Work')).toBeNull();
  });

  it('leaves the group out of an edit that does not change it', async () => {
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests': () => json(grouped([{ ...NGOZI, group: WORK }, AMAKA])),
      'GET /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, group: WORK }, '"1"'),
      'PUT /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, group: WORK }, '"2"'),
    });

    type('Full name', 'Ngozi Eze-Obi');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect(puts(sent)[0]?.body).not.toHaveProperty('group');
  });

  it('chooses a group from the list by keyboard, sent by its id', async () => {
    const sent = await opened({
      'GET /api/events/ev_1/guests': () => json(grouped([NGOZI])),
      'POST /api/events/ev_1/guests': () =>
        json({ guest: guest('g_9', 'Bimpe Adeyemi', { group: WORK }) }, 201),
    });
    const combo = screen.getByRole('combobox', { name: /^Group/u });

    type('Full name', 'Bimpe Adeyemi');
    fireEvent.change(combo, { target: { value: 'wo' } });
    expect(combo.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(combo, { key: 'Enter' });

    expect((combo as HTMLInputElement).value).toBe('Work');
    expect(combo.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(addButton());

    expect(await within(form()).findByText('Bimpe Adeyemi added.')).toBeDefined();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests')?.body).toMatchObject({
      group: { id: 'gr_work' },
    });
  });
});

describe('Remove from the list, with a short undo (sc-3774)', () => {
  const NGOZI_TWO = {
    ...DETAILS,
    companions: [
      { id: 'c_1', fullName: 'Obi Eze', state: 'coming', coming: true, namedByGuest: false },
      { id: 'c_2', fullName: null, state: 'held', coming: true, namedByGuest: false },
    ],
  };
  const NGOZI_ROW = { ...NGOZI, companions: NGOZI_TWO.companions };

  async function removing(answers: Record<string, Answer> = {}) {
    let listed = [NGOZI_ROW, AMAKA];
    const sent = await openNgozi({
      'GET /api/events/ev_1/guests': () => json(listOf(listed)),
      'GET /api/events/ev_1/guests/g_1': () => tagged(NGOZI_TWO, '"1"'),
      'DELETE /api/events/ev_1/guests/g_1': () => {
        listed = [AMAKA];

        return new Response(null, { status: 204 });
      },
      'DELETE /api/events/ev_1/guests/g_1/removal': () => {
        listed = [NGOZI_ROW, AMAKA];

        return tagged(NGOZI_TWO, '"1"');
      },
      'POST /api/events/ev_1/guests/g_1/erasure': () => new Response(null, { status: 204 }),
      ...answers,
    });
    fireEvent.click(within(column()).getByRole('button', { name: 'Remove from the list' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep on the list' })),
    );

    return sent;
  }

  function rows(): string[] {
    return within(screen.getByRole('region', { name: 'Guests' }))
      .getAllByRole('link')
      .map((row) => row.textContent ?? '');
  }

  it('asks first, naming their reply and each companion, Held as Held, with Keep on the list focused', async () => {
    await removing();

    const ask = screen.getByRole('alertdialog', { name: 'Remove Ngozi Eze?' });
    expect(
      within(ask)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([
      'ComingTheir reply',
      'Obi EzeCompanion · Coming',
      'Guest of Ngozi EzeCompanion · Held',
    ]);
    expect(within(ask).getByText('Nothing is sent to them.')).toBeDefined();
  });

  it('keeps them on the list with Keep on the list, sending nothing', async () => {
    const sent = await removing();

    fireEvent.click(screen.getByRole('button', { name: 'Keep on the list' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent.some((one) => one.line.startsWith('DELETE'))).toBe(false);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Remove from the list' }),
      ),
    );
  });

  it('takes them off at once with Remove, closes their details and moves focus to Undo', async () => {
    const sent = await removing();

    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );

    const undo = await screen.findByRole('button', { name: 'Undo' });
    await waitFor(() => expect(document.activeElement).toBe(undo));
    expect(sent.some((one) => one.line === 'DELETE /api/events/ev_1/guests/g_1')).toBe(true);
    expect(rows().some((row) => row.startsWith('Ngozi Eze'))).toBe(false);
    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 2, name: 'Ngozi Eze' })).toBeNull(),
    );
    const message = undo.closest('[role="status"]') as HTMLElement;
    expect(message.querySelector('.toast-words')?.textContent).toBe(
      'Ngozi Eze removed, with Obi Eze and Guest of Ngozi Eze. Undo is open for 10 seconds.',
    );
    expect(within(message).getByText('10 s').getAttribute('aria-hidden')).toBe('true');
    expect(within(message).queryByRole('button', { name: 'Close' })).toBeNull();
    await waitFor(() =>
      expect(sent.filter((one) => one.line === 'GET /api/events/ev_1/headcount').length).toBe(2),
    );
  });

  it('puts them back in their place with Undo and reopens their details on their name', async () => {
    const sent = await removing();
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));

    const name = await screen.findByRole('heading', { level: 2, name: 'Ngozi Eze' });
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(sent.some((one) => one.line === 'DELETE /api/events/ev_1/guests/g_1/removal')).toBe(
      true,
    );
    expect(rows()[0]?.startsWith('Ngozi Eze')).toBe(true);
    expect(
      screen.getByText('Back on the list. As they were, with their link, reply and companions.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(sent.some((one) => one.line.endsWith('/erasure'))).toBe(false);
  });

  it('erases them once the count runs out, and says nothing more', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const sent = await removing();
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
      );
      const undo = await screen.findByRole('button', { name: 'Undo' });
      await waitFor(() => expect(document.activeElement).toBe(undo));
      act(() => undo.blur());
      act(() => vi.advanceTimersByTime(9000));
      expect(sent.some((one) => one.line.endsWith('/erasure'))).toBe(false);
      act(() => vi.advanceTimersByTime(1000));

      await waitFor(() =>
        expect(sent.some((one) => one.line === 'POST /api/events/ev_1/guests/g_1/erasure')).toBe(
          true,
        ),
      );
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('erases them as the page goes, while Undo is still open', async () => {
    const sent = await removing();
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );
    await screen.findByRole('button', { name: 'Undo' });

    window.dispatchEvent(new Event('pagehide'));

    await waitFor(() =>
      expect(sent.some((one) => one.line === 'POST /api/events/ev_1/guests/g_1/erasure')).toBe(
        true,
      ),
    );
  });

  it('says somebody else removed them already, and Back to guests drops the row', async () => {
    await removing({
      'DELETE /api/events/ev_1/guests/g_1': () => problem('not_found', 404),
    });

    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );

    expect(await screen.findByText('Ngozi Eze was already removed by someone else.')).toBeDefined();
    const back = screen.getByRole('button', { name: 'Back to guests' });
    await waitFor(() => expect(document.activeElement).toBe(back));
    fireEvent.click(back);

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(rows().some((row) => row.startsWith('Ngozi Eze'))).toBe(false);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    const title = screen.getByRole('heading', { level: 1 });
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it('reads them again when a companion arrived first, and Back to their details lands on that companion (sc-1454)', async () => {
    let arrived = false;
    const ARRIVED = {
      ...NGOZI_TWO,
      companions: [
        { ...NGOZI_TWO.companions[0], arrival: { at: '2030-11-14T15:10:00Z', by: 'Door' } },
        NGOZI_TWO.companions[1],
      ],
    };
    await removing({
      'GET /api/events/ev_1/guests/g_1': () => tagged(arrived ? ARRIVED : NGOZI_TWO, '"1"'),
      'DELETE /api/events/ev_1/guests/g_1': () => {
        arrived = true;

        return problem('guest_arrived', 409, { why: 'companionArrived' });
      },
    });

    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Back to their details' }));

    const companion = await waitFor(() => {
      const row = column().querySelector('[data-focus="arrival-c_1"]');
      expect(row).not.toBeNull();

      return row;
    });
    await waitFor(() => expect(document.activeElement).toBe(companion));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('turns the open question into already removed when another host’s removal arrives live (#49283)', async () => {
    const before = config();
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    const hub = () =>
      json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    let there = true;

    try {
      const sent = await removing({
        'GET /api/events/ev_1/guests': () => json(listOf(there ? [NGOZI_ROW, AMAKA] : [AMAKA])),
        'GET /api/events/ev_1/guests/g_1': () =>
          there ? tagged(NGOZI_TWO, '"1"') : problem('not_found', 404),
        'POST /api/events/ev_1/guests/subscriptions': hub,
        'POST /api/realtime/subscriptions': hub,
      });
      const source = StubSource.made.find((one) => one.url.includes('guests'))!;
      there = false;
      source.publish(listOf([AMAKA]));

      expect(
        await screen.findByText('Ngozi Eze was already removed by someone else.'),
      ).toBeDefined();
      const back = screen.getByRole('button', { name: 'Back to guests' });
      await waitFor(() => expect(document.activeElement).toBe(back));
      expect(screen.queryByText('This guest is not on this list')).toBeNull();
      fireEvent.click(back);

      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(rows().some((row) => row.startsWith('Ngozi Eze'))).toBe(false);
      expect(sent.some((one) => one.line === 'DELETE /api/events/ev_1/guests/g_1')).toBe(false);
      const title = screen.getByRole('heading', { level: 1 });
      await waitFor(() => expect(document.activeElement).toBe(title));
    } finally {
      __setConfig(before);
      vi.unstubAllGlobals();
    }
  });

  it('moves focus to the heading when a live removal lands with no question open', async () => {
    const before = config();
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    const hub = () =>
      json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    let there = true;

    try {
      await openNgozi({
        'GET /api/events/ev_1/guests': () => json(listOf(there ? [NGOZI_ROW, AMAKA] : [AMAKA])),
        'GET /api/events/ev_1/guests/g_1': () =>
          there ? tagged(NGOZI_TWO, '"1"') : problem('not_found', 404),
        'POST /api/events/ev_1/guests/subscriptions': hub,
        'POST /api/realtime/subscriptions': hub,
      });
      const remove = within(column()).getByRole('button', { name: 'Remove from the list' });
      act(() => remove.focus());
      const source = StubSource.made.find((one) => one.url.includes('guests'))!;
      there = false;
      source.publish(listOf([AMAKA]));

      const heading = await screen.findByRole('heading', {
        name: 'This guest is not on this list',
      });
      await waitFor(() => expect(document.activeElement).toBe(heading));
    } finally {
      __setConfig(before);
      vi.unstubAllGlobals();
    }
  });

  it('offers no Remove without guests.manage', async () => {
    await openNgozi(
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(within(column()).queryByRole('button', { name: 'Remove from the list' })).toBeNull();
  });

  async function editArrived(arrivedAt: readonly number[]) {
    const companions = NGOZI_TWO.companions.map((one, at) =>
      arrivedAt.includes(at)
        ? { ...one, arrival: { at: '2030-11-14T15:10:00Z', by: 'Door' } }
        : one,
    );
    await openNgozi({
      'GET /api/events/ev_1/guests': () => json(listOf([{ ...NGOZI_ROW, companions }, AMAKA])),
      'GET /api/events/ev_1/guests/g_1': () => tagged({ ...NGOZI_TWO, companions }, '"1"'),
    });
    fireEvent.click(within(column()).getByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));
  }

  function describedBy(input: HTMLElement): string {
    return (input.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' | ');
  }

  it('offers no Remove on Edit guest for an arrived companion, and says why under their field (sc-1454)', async () => {
    await editArrived([0, 1]);

    expect(screen.queryByRole('button', { name: 'Remove Obi Eze' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove Ngozi Eze’s guest' })).toBeNull();
    expect(describedBy(field('Companion’s full name, 1 of 2'))).toBe(
      'Obi Eze has arrived, so they stay on the list.',
    );
    expect(describedBy(field('Companion’s full name, 2 of 2'))).toBe(
      'Guest of Ngozi Eze has arrived, so they stay on the list.',
    );
  });

  it('offers Remove on Edit guest for a companion who has not arrived', async () => {
    await editArrived([0]);

    expect(screen.queryByRole('button', { name: 'Remove Obi Eze' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Ngozi Eze’s guest' })).toBeDefined();
    expect(field('Companion’s full name, 2 of 2').getAttribute('aria-describedby')).toBeNull();
  });

  it('Fewer places never drops an arrived place, named or not, and refuses in its own words (sc-1454)', async () => {
    await editArrived([1]);
    const places = screen.getByRole('spinbutton', { name: 'Places for companions' });

    fireEvent.click(screen.getByRole('button', { name: 'Fewer places' }));

    expect(
      screen.getByText(
        'Ngozi Eze already has 2 named or arrived. Arrived companions stay on the list.',
      ),
    ).toBeDefined();
    expect(places.getAttribute('aria-invalid')).toBe('true');
    expect((places as HTMLInputElement).value).toBe('2');
  });
});

describe('An erased guest’s details (sc-30193)', () => {
  const ERASED_AT = '2026-11-05T14:20:07+00:00';
  const ERASED = { ...NGOZI, fullName: 'Erased guest', email: null, mobile: null };

  async function openErased(erasedAt = ERASED_AT, name = 'Erased guest') {
    signedIn();
    const holder = {
      ...ERASED,
      fullName: name,
      companions: NGOZI.companions.map((one) => ({ ...one, fullName: name, erased: true })),
    };
    const sent = await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([holder, AMAKA])),
      'GET /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, ...holder, erasedAt }, '"1"'),
      'GET /api/orgs/org_1/their-data': () =>
        json({ erased: true, erasing: false, erasedAt, records: [], events: 0 }),
    });
    const row = await screen.findByRole('link', {
      name: (_, link) => link.getAttribute('data-focus') === 'row:g_1',
    });
    fireEvent.click(row);
    const heading = await screen.findByRole('heading', { level: 2, name });

    return { sent, row, details: heading.closest('.gs-guest') as HTMLElement };
  }

  it('says when they were erased and what stays, under their name', async () => {
    const { details } = await openErased();

    expect(
      within(details).getByText(
        /^Erased on .+Nov 5 at 14:20 UTC\. Their reply, seat and place in the counts stay\.$/u,
      ),
    ).toBeDefined();
  });

  it('says a la for an erasure at one o’clock, in Spanish', async () => {
    await i18next.changeLanguage('es');
    try {
      const { details, row } = await openErased('2026-11-05T01:05:07+00:00', 'Invitado borrado');

      expect(within(details).getByText(/^Datos borrados el .+ a la 01:05 UTC\./u)).toBeDefined();
      const summary = '3 acompañantes · 0 de 3 con nombre';
      expect(row.textContent).toContain(summary);
      expect(within(details).getByText(summary)).toBeDefined();
    } finally {
      await i18next.changeLanguage('en');
    }
  });

  it('offers nothing to change and draws no contact rows, as the demo’s erased state has it', async () => {
    const { details, sent } = await openErased();

    expect([
      within(details).queryByRole('button', { name: 'Edit' }),
      within(details).queryByRole('button', { name: 'Remove from the list' }),
      within(details).queryByRole('button', { name: /^Replace link…/u }),
      within(details).queryByRole('button', { name: /^Copy invitation link/u }),
      within(details).queryByText('Email address'),
      within(details).queryByText('Mobile number'),
    ]).toEqual([null, null, null, null, null, null]);
    expect(within(details).getByText('Coming')).toBeDefined();
    expect(sent.some(({ line }) => line.endsWith('/link'))).toBe(false);
  });
});

describe('Select many guests, then Add to group or Remove from the list (sc-3776)', () => {
  const BRIDE = {
    id: 'gr_1',
    name: 'Bride’s side',
    counts: { people: 2, guests: 1, companions: 1 },
  };
  const KEMI = guest('g_3', 'Kemi Bello', { reply: 'notComing', invitation: INVITED });

  function grouped() {
    return { ...listOf([NGOZI, AMAKA, KEMI]), groups: [BRIDE] };
  }

  async function selecting(answers: Record<string, Answer> = {}, permissions?: string[]) {
    signedIn();
    const sent = await onGuests(
      { 'GET /api/events/ev_1/guests': () => json(grouped()), ...answers },
      permissions,
    );
    await screen.findByRole('heading', { level: 1, name: 'Guests' });
    await screen.findByText('Ngozi Eze');

    return sent;
  }

  function box(name: string): HTMLInputElement {
    return screen.getByRole('checkbox', { name }) as HTMLInputElement;
  }

  function bar(): HTMLElement {
    return screen.getByRole('region', { name: 'Selected guests' });
  }

  function said(): string[] {
    return [...document.querySelectorAll('.gm-said .gm-line p > span:not(.visually-hidden)')].map(
      (one) => one.textContent ?? '',
    );
  }

  async function confirmRemoval(selection: string, count: number): Promise<HTMLElement> {
    fireEvent.click(box(selection));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));

    return within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: `Remove ${count}`,
    });
  }

  function removalLayout(
    target: string,
    content: { top: number; height: number },
    docked = true,
    headingHeight = 55,
    guidanceHeight = 0,
  ) {
    const dockTop = 256 - 10 - 128;
    let scroll = 0;
    const computedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) =>
      element.matches('.gm-dock') && docked
        ? { ...computedStyle(element, pseudo), position: 'fixed' }
        : computedStyle(element, pseudo),
    );
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation((_x, y) => {
      scroll += y ?? 0;
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const top = content.top - scroll;
      if (this.matches('.gm-dock')) return new DOMRect(10, dockTop, 300, 128);
      if (this.matches('.gs-says')) return new DOMRect(10, top + 18, 200, headingHeight);
      if (this.matches('.gs-card-inner .desk-step')) {
        return new DOMRect(10, top + 18 + headingHeight + guidanceHeight + 13, 110, 44);
      }
      if (target === '.gs-none' && this.matches('.gs-none h2')) {
        return new DOMRect(10, top, 280, headingHeight);
      }
      if (this.matches(target)) return new DOMRect(10, top, 300, content.height);

      return new DOMRect();
    });

    return { dockTop, scrollBy };
  }

  it.each([
    { everyone: true, docked: true, contentTop: -196, pixelRatio: 1, moves: true },
    { everyone: true, docked: true, contentTop: -149.875, pixelRatio: 1, moves: true },
    { everyone: false, docked: true, contentTop: -120, pixelRatio: 1, moves: true },
    { everyone: false, docked: true, contentTop: -51.875, pixelRatio: 1, moves: true },
    { everyone: false, docked: true, contentTop: -51, pixelRatio: 1, moves: false },
    { everyone: false, docked: true, contentTop: -51.625, pixelRatio: 2, moves: true },
    { everyone: false, docked: true, contentTop: -51.5, pixelRatio: 2, moves: false },
    { everyone: false, docked: true, contentTop: -20, pixelRatio: 1, moves: false },
    { everyone: false, docked: false, contentTop: -120, pixelRatio: 1, moves: false },
  ])(
    'reveals removed list content only past its end (everyone: $everyone, docked: $docked, top: $contentTop, DPR: $pixelRatio)',
    async ({ everyone, docked, contentTop, pixelRatio, moves }) => {
      vi.stubGlobal('devicePixelRatio', pixelRatio);
      await selecting({
        'POST /api/events/ev_1/guests/removals': () =>
          json({
            removal: 'rm_1',
            guests: everyone ? 3 : 1,
            companions: everyone ? 3 : 0,
            gone: 0,
          }),
      });
      const confirm = await confirmRemoval(
        everyone ? 'Select all 3 shown' : 'Select Kemi Bello',
        everyone ? 3 : 1,
      );
      const { dockTop, scrollBy } = removalLayout(
        everyone ? '.gs-card.is-page' : '.gs-list .gs-row',
        { top: contentTop, height: everyone ? 150 : 52 },
        docked,
      );

      fireEvent.click(confirm);
      const undo = await screen.findByRole('button', { name: 'Undo' });
      await waitFor(() => expect(document.activeElement).toBe(undo.closest('.gm-said')));

      const target = everyone
        ? screen.getByText('No guests yet').closest<HTMLElement>('.gs-card')!
        : [...document.querySelectorAll<HTMLElement>('.gs-list .gs-row')].at(-1)!;
      if (everyone) {
        const heading = within(target).getByText('No guests yet');
        const add = within(target).getByRole('button', { name: 'Add guest' });
        expect(heading.getBoundingClientRect().top).toBe(0);
        expect(add.getBoundingClientRect().bottom).toBe(112);
      }
      if (moves) expect(scrollBy).toHaveBeenCalledTimes(1);
      else expect(scrollBy).not.toHaveBeenCalled();
      if (docked) {
        expect(target.getBoundingClientRect().bottom).toBeGreaterThan(0);
        expect(target.getBoundingClientRect().top).toBeLessThan(dockTop);
      }
    },
  );

  it('leaves eight pixels between Add guest and the dock when the empty heading fits on one line', async () => {
    await selecting({
      'POST /api/events/ev_1/guests/removals': () =>
        json({ removal: 'rm_1', guests: 3, companions: 3, gone: 0 }),
    });
    const confirm = await confirmRemoval('Select all 3 shown', 3);
    const { dockTop } = removalLayout('.gs-card.is-page', { top: -196, height: 150 }, true, 28);

    fireEvent.click(confirm);
    const heading = await screen.findByText('No guests yet');
    const card = heading.closest<HTMLElement>('.gs-card')!;
    const add = within(card).getByRole('button', { name: 'Add guest' });
    expect(heading.getBoundingClientRect().top).toBeGreaterThan(0);
    expect(add.getBoundingClientRect().bottom).toBe(dockTop - 8);
  });

  it.each([
    { locale: 'en', filtered: false, headingHeight: 28, guidanceHeight: 47 },
    { locale: 'fr', filtered: false, headingHeight: 55, guidanceHeight: 68 },
    { locale: 'pt', filtered: true, headingHeight: 55, guidanceHeight: 68 },
  ])(
    'reveals the full Add guest button when the $locale Draft card is too tall (filtered: $filtered)',
    async ({ locale, filtered, headingHeight, guidanceHeight }) => {
      const bride = { ...BRIDE, counts: { people: 6, guests: 3, companions: 3 } };
      const guests = [NGOZI, AMAKA, KEMI].map((guest) => ({ ...guest, group: bride }));
      await selecting({
        'GET /api/events/ev_1': () =>
          json({
            event: {
              ...EVENT,
              status: 'draft',
              phase: 'draft',
              madeLiveAt: null,
              permissions: OWNER_PERMISSIONS,
            },
          }),
        'GET /api/events/ev_1/guests': () => json({ ...listOf(guests), groups: [bride] }),
        'POST /api/events/ev_1/guests/removals': () =>
          json({ removal: 'rm_1', guests: 3, companions: 3, gone: 0 }),
      });
      if (filtered) {
        fireEvent.click(
          within(screen.getByRole('group', { name: 'Groups' })).getByRole('button', {
            name: bride.name,
          }),
        );
      }
      const confirm = await confirmRemoval('Select all 3 shown', 3);
      const { dockTop, scrollBy } = removalLayout(
        '.gs-card.is-page',
        { top: -300, height: 270 },
        true,
        headingHeight,
        guidanceHeight,
      );

      try {
        await act(() => i18next.changeLanguage(locale));
        fireEvent.click(confirm);
        const heading = await screen.findByText(i18next.t('guestList.noGuests'));
        const card = heading.closest<HTMLElement>('.gs-card')!;
        const add = within(card).getByRole('button', { name: i18next.t('guestList.addGuest') });
        expect(within(card).getByText(i18next.t('eventLive.guestsBlocked'))).toBeDefined();
        expect(heading.getBoundingClientRect().top).toBeLessThan(0);
        expect(add.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
        expect(add.getBoundingClientRect().bottom).toBe(dockTop - 8);
        expect(scrollBy).toHaveBeenCalledTimes(1);
        const undo = screen.getByRole('button', { name: i18next.t('toast.undo') });
        await waitFor(() => expect(document.activeElement).toBe(undo.closest('.gm-said')));
      } finally {
        await act(() => i18next.changeLanguage('en'));
      }
    },
  );

  it('brings back a guest with Undo without scrolling again after a docked removal', async () => {
    let listed = grouped();
    await selecting({
      'GET /api/events/ev_1/guests': () => json(listed),
      'POST /api/events/ev_1/guests/removals': () => {
        listed = { ...listOf([NGOZI, AMAKA]), groups: [BRIDE] };

        return json({ removal: 'rm_1', guests: 1, companions: 0, gone: 0 });
      },
      'DELETE /api/events/ev_1/guests/removals/rm_1': () => {
        listed = grouped();

        return json({ guests: 1 });
      },
    });
    const confirm = await confirmRemoval('Select Kemi Bello', 1);
    const content = { top: -120, height: 52 };
    const { scrollBy } = removalLayout('.gs-list .gs-row', content);

    fireEvent.click(confirm);
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(screen.queryByText('Kemi Bello')).toBeNull();
    expect(scrollBy).toHaveBeenCalledTimes(1);

    // Scroll past the remaining rows again while Undo is available.
    content.top -= 120;
    fireEvent.click(undo);
    expect(await screen.findByText('Kemi Bello')).toBeDefined();
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it.each([
    { locale: 'en', height: 101, headingHeight: 24, name: 'No guests match', clear: 'Clear' },
    {
      locale: 'fr',
      height: 123,
      headingHeight: 47,
      name: 'Aucun invité ne correspond',
      clear: 'Effacer',
    },
    {
      locale: 'pt',
      height: 123,
      headingHeight: 47,
      name: 'Nenhum convidado corresponde',
      clear: 'Limpar',
    },
  ])(
    'reveals the full $locale No guests match heading in a $height px panel above the dock',
    async ({ locale, height, headingHeight, name, clear }) => {
      const groupedKemi = { ...KEMI, group: { id: BRIDE.id, name: BRIDE.name } };
      let listed = { ...listOf([NGOZI, AMAKA, groupedKemi]), groups: [BRIDE] };
      await selecting({
        'GET /api/events/ev_1/guests': () => json(listed),
        'POST /api/events/ev_1/guests/removals': () => {
          listed = { ...listOf([NGOZI, AMAKA]), groups: [BRIDE] };

          return json({ removal: 'rm_1', guests: 1, companions: 0, gone: 0 });
        },
      });
      fireEvent.click(
        within(screen.getByRole('group', { name: 'Groups' })).getByRole('button', {
          name: BRIDE.name,
        }),
      );
      const confirm = await confirmRemoval('Select the 1 shown', 1);
      const { dockTop, scrollBy } = removalLayout(
        '.gs-none',
        { top: 0.125 - height, height },
        true,
        headingHeight,
      );

      try {
        await act(() => i18next.changeLanguage(locale));
        fireEvent.click(confirm);
        const heading = await screen.findByRole('heading', { name });
        const panel = heading.closest<HTMLElement>('.gs-none')!;
        expect(panel.getBoundingClientRect().top).toBe(0);
        expect(heading.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
        expect(heading.getBoundingClientRect().bottom).toBeLessThanOrEqual(dockTop);
        expect(within(panel).getByRole('button', { name: clear })).toBeDefined();
        expect(scrollBy).toHaveBeenCalledTimes(1);
      } finally {
        await act(() => i18next.changeLanguage('en'));
      }
    },
  );

  it('gives each guest’s row a box, none to a companion’s, and counts only those shown in Select all', async () => {
    await selecting();

    expect(
      screen
        .getAllByRole('checkbox')
        .map((one) => one.getAttribute('aria-label') ?? one.parentElement?.textContent),
    ).toEqual([
      'Select all 3 shown',
      'Select Ngozi Eze',
      'Select Chief Amaka Obi',
      'Select Kemi Bello',
    ]);
    expect(cssRule('.gs-box', GUESTS_CSS)).toContain('height: 24px;');
    expect(cssRule('.gm-box', SELECT_CSS)).toContain('width: 36px;');
    expect(box('Select Ngozi Eze').closest('a')).toBeNull();
  });

  it('selects a guest’s companions with them, and says the count', async () => {
    await selecting();

    fireEvent.click(box('Select Ngozi Eze'));

    expect(within(bar()).getByText('1 selected')).toBeDefined();
    expect(within(bar()).getByText('and 3 companions with them')).toBeDefined();
    expect(
      screen
        .getAllByRole('status')
        .some((one) => one.textContent === '1 selected, and 3 companions with them'),
    ).toBe(true);
  });

  it('clears the selection when the search changes, and says so until something is selected again', async () => {
    await selecting();
    fireEvent.click(box('Select all 3 shown'));

    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a guest' }), {
      target: { value: 'Amaka' },
    });

    expect(await screen.findByText('Selection cleared.')).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
    expect(box('Select the 1 shown').checked).toBe(false);
    fireEvent.click(box('Select Chief Amaka Obi'));
    expect(screen.queryByText('Selection cleared.')).toBeNull();
  });

  it('moves only the guests the search shows into the group, and says what happened to each', async () => {
    const sent = await selecting({
      'POST /api/events/ev_1/guests/group-moves': () =>
        json({ group: { id: 'gr_1', name: 'Bride’s side' }, moved: 1, already: 0, gone: 0 }),
    });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a guest' }), {
      target: { value: 'Amaka' },
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select the 1 shown' }));

    fireEvent.click(within(bar()).getByRole('button', { name: 'Add to group' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add 1 guest to a group' });
    fireEvent.click(within(sheet).getByRole('radio', { name: /Bride’s side/u }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add to group' }));

    await waitFor(() => expect(said()).toEqual(['1 moved to Bride’s side.']));
    expect(
      sent.find((one) => one.line === 'POST /api/events/ev_1/guests/group-moves')?.body,
    ).toEqual({
      guestIds: ['g_2'],
      group: { id: 'gr_1' },
    });
  });

  it('counts those already in the group and those someone else removed, skipping nobody silently', async () => {
    await selecting({
      'POST /api/events/ev_1/guests/group-moves': () =>
        json({ group: { id: 'gr_1', name: 'Bride’s side' }, moved: 1, already: 1, gone: 1 }),
    });
    fireEvent.click(box('Select all 3 shown'));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Add to group' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add 3 guests to a group' });
    fireEvent.click(within(sheet).getByRole('radio', { name: /Bride’s side/u }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add to group' }));

    await waitFor(() =>
      expect(said()).toEqual([
        '1 moved to Bride’s side.',
        '1 was already in Bride’s side.',
        '1 not changed: someone else removed them.',
      ]),
    );
  });

  it('sends nothing for a New group left blank, or for no group chosen', async () => {
    const sent = await selecting();
    fireEvent.click(box('Select Kemi Bello'));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Add to group' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add 1 guest to a group' });

    fireEvent.click(within(sheet).getByRole('button', { name: 'Add to group' }));
    expect(within(sheet).getByText('Choose a group, or make a new one.')).toBeDefined();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'New group' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add to group' }));

    expect(within(sheet).getByText('Enter a name for the group.')).toBeDefined();
    expect(sent.some((one) => one.line.endsWith('/group-moves'))).toBe(false);
  });

  it('asks before removing, takes them off as one action, and one Undo puts them all back', async () => {
    let listed = grouped();
    const sent = await selecting({
      'GET /api/events/ev_1/guests': () => json(listed),
      'POST /api/events/ev_1/guests/removals': () => {
        listed = { ...listOf([KEMI]), groups: [BRIDE] };

        return json({ removal: 'rm_1', guests: 2, companions: 3, gone: 0 });
      },
      'DELETE /api/events/ev_1/guests/removals/rm_1': () => {
        listed = grouped();

        return json({ guests: 2 });
      },
    });
    fireEvent.click(box('Select Ngozi Eze'));
    fireEvent.click(box('Select Chief Amaka Obi'));

    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
    const ask = await screen.findByRole('alertdialog', {
      name: 'Remove 2 guests and their 3 companions?',
    });
    expect(
      within(ask)
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual([
      '2 of them have replied. Their replies go too.',
      '3 companions go with them.',
      'Nothing is sent to them.',
    ]);
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove 2' }));

    await waitFor(() =>
      expect(said()).toEqual([
        '2 guests and 3 companions removed.',
        'Undo puts them all back as they were.',
      ]),
    );
    expect(screen.queryByText('Ngozi Eze')).toBeNull();
    expect(
      document.querySelector('.gm-said .gm-line.is-done svg > path[d="M20 6 9 17l-5-5"]'),
    ).not.toBeNull();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests/removals')?.body).toEqual({
      guestIds: ['g_1', 'g_2'],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    await waitFor(() => expect(said()).toEqual(['2 guests are back on the list, as they were.']));
    expect(await screen.findByText('Ngozi Eze')).toBeDefined();
    expect(sent.some((one) => one.line.endsWith('/erasure'))).toBe(false);
  });

  function searching(search: string): () => void {
    return () =>
      fireEvent.change(screen.getByRole('searchbox', { name: 'Find a guest' }), {
        target: { value: search },
      });
  }

  async function removingEveryone(narrow = () => {}, more: Record<string, Answer> = {}) {
    let listed = grouped();
    const sent = await selecting({
      'GET /api/events/ev_1/guests': () => json(listed),
      'POST /api/events/ev_1/guests/removals': () => {
        listed = { ...listOf([]), groups: [BRIDE] };

        return json({ removal: 'rm_1', guests: 3, companions: 3, gone: 0 });
      },
      'DELETE /api/events/ev_1/guests/removals/rm_1': () => {
        listed = { ...listOf([...listed.guests, NGOZI, AMAKA, KEMI]), groups: [BRIDE] };

        return json({ guests: 3 });
      },
      'POST /api/events/ev_1/guests': () => {
        listed = { ...listOf([guest('g_9', 'Bimpe Adeyemi')]), groups: [BRIDE] };

        return json({ guest: guest('g_9', 'Bimpe Adeyemi') }, 201);
      },
      ...more,
    });
    narrow();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select all 3 shown' }));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove 3' }),
    );
    await waitFor(() => expect(said()[0]).toBe('3 guests and 3 companions removed.'));

    return sent;
  }

  function readsEmpty(): void {
    const card = screen.getByText('No guests yet').closest('section') as HTMLElement;

    expect(within(card).getByRole('button', { name: 'Add guest' })).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Add guest' })).toHaveLength(1);
    expect(screen.queryByText('No guests match')).toBeNull();
    expect(screen.queryByText('Try a different name, or clear the filters.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Groups' })).toBeNull();
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
  }

  it('reads as the empty event under the line and its Undo when everyone is removed (sc-50772)', async () => {
    await removingEveryone();

    readsEmpty();
    expect(document.activeElement?.closest('.gm-said')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('Ngozi Eze')).toBeDefined();
    expect(box('Select all 3 shown')).toBeDefined();
  });

  it('reads as the empty event when a search showed everyone, and Undo turns the search back on (sc-50772)', async () => {
    await removingEveryone(searching('e'));

    readsEmpty();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('Ngozi Eze')).toBeDefined();
    expect(
      (screen.getByRole('searchbox', { name: 'Find a guest' }) as HTMLInputElement).value,
    ).toBe('e');
  });

  it('reads as the empty event when a group filter showed everyone, and Undo turns the filter back on (sc-50772)', async () => {
    const noGroup = () =>
      within(screen.getByRole('group', { name: 'Groups' })).getByRole('button', {
        name: 'No group',
      });
    await removingEveryone(() => fireEvent.click(noGroup()));

    readsEmpty();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('Ngozi Eze')).toBeDefined();
    expect(noGroup().getAttribute('aria-pressed')).toBe('true');
  });

  it('moves focus to the page title on Done once the line has gone after a save (sc-50772)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await removingEveryone(undefined, {
        'POST /api/events/ev_1/guests/removals/rm_1/erasure': () =>
          new Response(null, { status: 204 }),
      });
      fireEvent.click(screen.getByRole('button', { name: 'Add guest' }));
      await waitFor(() => expect(document.activeElement).toBe(field('Full name')));
      type('Full name', 'Bimpe Adeyemi');
      fireEvent.click(addButton());
      expect(await screen.findByText('Bimpe Adeyemi')).toBeDefined();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(11_000);
      });
      expect(said()).toEqual([]);
      fireEvent.click(within(form()).getByRole('button', { name: 'Done' }));

      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('still says No guests match with Clear when the search removed everyone it showed and others remain (sc-50772)', async () => {
    await selecting({
      'POST /api/events/ev_1/guests/removals': () =>
        json({ removal: 'rm_1', guests: 1, companions: 0, gone: 0 }),
    });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a guest' }), {
      target: { value: 'Kemi' },
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select the 1 shown' }));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove 1' }),
    );

    expect(await screen.findByText('No guests match')).toBeDefined();
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' }).at(-1)!);

    expect(await screen.findByText('Ngozi Eze')).toBeDefined();
    expect(screen.getByText('Chief Amaka Obi')).toBeDefined();
  });

  it('ends the empty page with a guest saved during the Undo, the search cleared, and Done focuses the line (sc-50772)', async () => {
    await removingEveryone(searching('e'));
    fireEvent.click(screen.getByRole('button', { name: 'Add guest' }));
    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));

    type('Full name', 'Bimpe Adeyemi');
    fireEvent.click(addButton());

    expect(await screen.findByText('Bimpe Adeyemi')).toBeDefined();
    expect(said()[0]).toBe('3 guests and 3 companions removed.');
    expect(
      (screen.getByRole('searchbox', { name: 'Find a guest' }) as HTMLInputElement).value,
    ).toBe('');
    expect(box('Select the 1 shown')).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
    fireEvent.click(within(form()).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(document.activeElement?.closest('.gm-said')).not.toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('Ngozi Eze')).toBeDefined();
    expect(screen.getByText('Bimpe Adeyemi')).toBeDefined();
    expect(
      (screen.getByRole('searchbox', { name: 'Find a guest' }) as HTMLInputElement).value,
    ).toBe('');
  });

  it('drops the companions clause from the question when there are none', async () => {
    await selecting();
    fireEvent.click(box('Select Kemi Bello'));

    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));

    expect(await screen.findByRole('alertdialog', { name: 'Remove 1 guest?' })).toBeDefined();
  });

  it('keeps guests ticked and sends nothing when they or their companions have arrived', async () => {
    const arrived = {
      ...KEMI,
      reply: 'coming' as const,
      arrival: { at: '2030-11-14T15:10:00Z', by: 'Door' },
    };
    const withArrival = {
      ...NGOZI,
      companions: NGOZI.companions.map((companion, index) =>
        index === 0 ? { ...companion, arrival: arrived.arrival } : companion,
      ),
    };
    const sent = await selecting({
      'GET /api/events/ev_1/guests': () =>
        json({ ...listOf([withArrival, AMAKA, arrived]), groups: [BRIDE] }),
    });
    fireEvent.click(box('Select Ngozi Eze'));
    fireEvent.click(box('Select Kemi Bello'));
    expect(within(bar()).getByText('2 selected')).toBeDefined();

    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));

    await waitFor(() =>
      expect(said()).toEqual([
        'Nothing removed.',
        'Kemi Bello has arrived, so they stay on the list.',
        'A companion of Ngozi Eze has arrived, so they stay on the list.',
      ]),
    );
    expect(box('Select Ngozi Eze').checked).toBe(true);
    expect(box('Select Kemi Bello').checked).toBe(true);
    expect(box('Select Chief Amaka Obi').checked).toBe(false);
    expect(box('Select all 3 shown').indeterminate).toBe(true);
    expect(
      document.querySelector('.gm-said .gm-line.is-quiet svg > circle[r="10"]'),
    ).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Back to the selection' }));
    await waitFor(() => expect(document.activeElement).toBe(box('Select all 3 shown')));
    expect(said()).toEqual([]);
    expect(within(bar()).getByText('2 selected')).toBeDefined();
    expect(box('Select all 3 shown').indeterminate).toBe(true);
    expect(box('Select Ngozi Eze').checked).toBe(true);
    expect(box('Select Kemi Bello').checked).toBe(true);

    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
    await waitFor(() => expect(said()[0]).toBe('Nothing removed.'));
    fireEvent.click(box('Select Ngozi Eze'));
    expect(said()).toEqual([]);
    expect(within(bar()).getByText('1 selected')).toBeDefined();
    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
    await waitFor(() => expect(said()[0]).toBe('Nothing removed.'));
    expect(box('Select Kemi Bello').checked).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Back to the selection' }));
    expect(within(bar()).getByText('1 selected')).toBeDefined();
    fireEvent.click(within(bar()).getByRole('button', { name: 'Clear' }));
    expect(box('Select all 3 shown').indeterminate).toBe(false);
    expect(box('Select Ngozi Eze').checked).toBe(false);
    expect(box('Select Kemi Bello').checked).toBe(false);
    expect(sent.some((one) => one.line.startsWith('POST /api/events/ev_1/guests/removals'))).toBe(
      false,
    );
  });

  it('shows quiet info when the removal request would leave every selected guest on the list', async () => {
    await selecting({
      'GET /api/events/ev_1/guests': () =>
        json({ ...listOf([NGOZI, AMAKA, { ...KEMI, reply: 'coming' }]), groups: [BRIDE] }),
      'POST /api/events/ev_1/guests/removals': () =>
        problem('guest_arrived', 409, {
          stayed: [
            { id: NGOZI.id, fullName: NGOZI.fullName, why: 'companionArrived' },
            { id: KEMI.id, fullName: KEMI.fullName, why: 'arrived' },
          ],
        }),
    });
    fireEvent.click(box('Select Ngozi Eze'));
    fireEvent.click(box('Select Kemi Bello'));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove 2' }),
    );

    await waitFor(() =>
      expect(said()).toEqual([
        'Nothing removed.',
        'Kemi Bello has arrived, so they stay on the list.',
        'A companion of Ngozi Eze has arrived, so they stay on the list.',
      ]),
    );
    expect(box('Select Kemi Bello').checked).toBe(true);
    expect(box('Select all 3 shown').indeterminate).toBe(true);
    expect(
      document.querySelector('.gm-said .gm-line.is-quiet svg > circle[r="10"]'),
    ).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();

    try {
      await act(() => i18next.changeLanguage('es'));
      expect(said()).toEqual([
        'No se ha quitado a nadie.',
        'Kemi Bello ya ha llegado, así que se queda en la lista.',
        i18next.t('guestSelect.staysCompanion', { name: NGOZI.fullName }),
      ]);
      expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(2);
      expect(
        document.querySelector('.gm-said .gm-line.is-quiet svg > circle[r="10"]'),
      ).not.toBeNull();
      fireEvent.click(
        screen.getByRole('button', { name: i18next.t('guestSelect.backToSelection') }),
      );
      expect(said()).toEqual([]);
      const restored = screen.getByRole('region', { name: 'Invitados seleccionados' });
      expect(within(restored).getByText('2 seleccionados')).toBeDefined();
      expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(2);
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });

  it('clears the selection and offers Undo when the removal takes one guest and leaves others', async () => {
    const arrived = {
      ...KEMI,
      reply: 'coming' as const,
      arrival: { at: '2030-11-14T15:10:00Z', by: 'Door' },
    };
    await selecting({
      'GET /api/events/ev_1/guests': () =>
        json({ ...listOf([NGOZI, AMAKA, arrived]), groups: [BRIDE] }),
      'POST /api/events/ev_1/guests/removals': () =>
        json({
          removal: 'rm_1',
          guests: 1,
          companions: 0,
          gone: 0,
          stayed: [
            { id: NGOZI.id, fullName: NGOZI.fullName, why: 'companionArrived' },
            { id: KEMI.id, fullName: KEMI.fullName, why: 'arrived' },
          ],
        }),
    });
    fireEvent.click(box('Select Chief Amaka Obi'));
    fireEvent.click(box('Select Ngozi Eze'));
    fireEvent.click(box('Select Kemi Bello'));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove 2' }),
    );

    await waitFor(() =>
      expect(said()).toEqual([
        '1 guest removed.',
        '2 not changed: Kemi Bello has arrived and a companion of Ngozi Eze has arrived.',
        'Undo puts them all back as they were.',
      ]),
    );
    expect(box('Select Kemi Bello').checked).toBe(false);
    expect(box('Select Ngozi Eze').checked).toBe(false);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDefined();
  });

  it('holds Undo while the result itself has focus and erases the removal after focus leaves', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const sent = await selecting({
        'POST /api/events/ev_1/guests/removals': () =>
          json({ removal: 'rm_1', guests: 1, companions: 0, gone: 0 }),
        'POST /api/events/ev_1/guests/removals/rm_1/erasure': () =>
          new Response(null, { status: 204 }),
      });
      fireEvent.click(box('Select Kemi Bello'));
      fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove 1' }),
      );
      await waitFor(() => expect(said()[0]).toBe('1 guest removed.'));
      const result = screen.getByRole('button', { name: 'Undo' }).closest<HTMLElement>('.gm-said')!;
      await waitFor(() => expect(document.activeElement).toBe(result));

      await act(async () => {
        await vi.advanceTimersByTimeAsync(11_000);
      });
      expect(screen.getByRole('button', { name: 'Undo' })).toBeDefined();
      result.blur();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(11_000);
      });

      expect(
        sent.some((one) => one.line === 'POST /api/events/ev_1/guests/removals/rm_1/erasure'),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds Undo while the pointer is over the result and erases the removal after it leaves', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const sent = await selecting({
        'POST /api/events/ev_1/guests/removals': () =>
          json({ removal: 'rm_1', guests: 1, companions: 0, gone: 0 }),
        'POST /api/events/ev_1/guests/removals/rm_1/erasure': () =>
          new Response(null, { status: 204 }),
      });
      fireEvent.click(box('Select Kemi Bello'));
      fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove 1' }),
      );
      const undo = await screen.findByRole('button', { name: 'Undo' });
      const result = undo.closest<HTMLElement>('.gm-said')!;
      await waitFor(() => expect(document.activeElement).toBe(result));
      result.blur();

      const matches = vi
        .spyOn(result, 'matches')
        .mockImplementation((selectors) =>
          selectors.split(',').some((one) => one.trim() === ':hover'),
        );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(11_000);
      });
      expect(screen.getByRole('button', { name: 'Undo' })).toBe(undo);

      matches.mockRestore();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(11_000);
      });
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
      expect(
        sent.some((one) => one.line === 'POST /api/events/ev_1/guests/removals/rm_1/erasure'),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the selection when nothing could be sent, and Try again sends it again', async () => {
    let tries = 0;
    await selecting({
      'POST /api/events/ev_1/guests/removals': () => {
        tries += 1;

        return tries === 1
          ? problem('internal_error', 500)
          : json({ removal: 'rm_1', guests: 1, companions: 0, gone: 0 });
      },
    });
    fireEvent.click(box('Select Kemi Bello'));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Remove from the list' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove 1' }),
    );

    await waitFor(() => expect(said()).toEqual(['Nothing changed. We could not reach Soirely.']));
    expect(box('Select Kemi Bello').checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(said()[0]).toBe('1 guest removed.'));
  });

  it('shows no boxes and no bar without guests.manage', async () => {
    await selecting(
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(
      screen.getByText('You can see the list. Selecting guests is for people who manage guests.'),
    ).toBeDefined();
  });

  it('still opens a guest from their row (sc-3773)', async () => {
    await selecting({
      'GET /api/events/ev_1/guests/g_2': () => tagged({ ...DETAILS, ...AMAKA }, '"1"'),
    });

    fireEvent.click(screen.getByRole('link', { name: /Chief Amaka Obi/u }));

    expect(await screen.findByRole('region', { name: 'Chief Amaka Obi' })).toBeDefined();
    expect(box('Select Chief Amaka Obi').checked).toBe(false);
  });
});

describe('Keyboard focus above the Guests dock (sc-173279, sc-173674)', () => {
  it('makes the focusable result region scroll at the same half-window cap as the selection bar', () => {
    const narrow = mediaBlock('(width <= 720px)', SELECT_CSS);
    const scroll = cssRule('.gm-bar,\n  .gm-dock > .gm-said', narrow);

    expect(scroll).toContain('max-height: 50dvh;');
    expect(scroll).toContain('overflow-y: auto;');
  });

  it('gives the message the full row beside the glyph in the narrow dock', () => {
    const narrow = mediaBlock('(width <= 720px)', SELECT_CSS);

    expect(cssRule('.gm-dock > .gm-said .gm-line p', narrow)).toContain(
      'flex-basis: calc(100% - 18px - var(--spaceMd));',
    );
  });

  async function guests() {
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA])),
    });

    const row = await screen.findByRole('link', { name: /Chief Amaka Obi/u });
    const top = screen.getByRole('button', { name: 'Groups' });
    const select = screen.getByRole('checkbox', { name: 'Select Chief Amaka Obi' });

    return { row, top, select };
  }

  async function tabTo(target: HTMLElement, shiftKey: boolean): Promise<void> {
    const from = document.activeElement ?? document.body;
    fireEvent.keyDown(from, { key: 'Tab', shiftKey });
    target.focus();
    fireEvent.keyUp(target, { key: 'Tab', shiftKey });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }

  async function expectRevealed(
    dock: HTMLElement,
    height: number,
    shiftKey: boolean,
    targets: readonly (readonly [HTMLElement, number])[],
  ): Promise<void> {
    const dockTop = 256 - 10 - height;
    dock.style.position = 'fixed';
    vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, dockTop, 300, height));

    let scroll = 0;
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation((_x, y) => {
      scroll += y ?? 0;
    });
    for (const [target, pageTop] of targets) {
      target.style.outlineWidth = '2px';
      target.style.outlineOffset = '2px';
      vi.spyOn(target, 'getBoundingClientRect').mockImplementation(
        () => new DOMRect(10, pageTop - scroll, 300, 44),
      );
      scroll = pageTop - dockTop - 8;

      await tabTo(target, shiftKey);

      expect(document.activeElement).toBe(target);
      expect(target.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
      expect(target.getBoundingClientRect().bottom + 4).toBeLessThanOrEqual(dockTop);
    }
    expect(scrollBy).toHaveBeenCalledTimes(targets.length);
  }

  it.each([
    { height: 128, shiftKey: false },
    { height: 128, shiftKey: true },
    { height: 64, shiftKey: false },
    { height: 64, shiftKey: true },
  ])(
    'reveals the top control and last row with a $height px dock (Shift+Tab: $shiftKey)',
    async ({ height, shiftKey }) => {
      const { row, top, select } = await guests();
      fireEvent.click(select);

      const dock = screen.getByRole('region', { name: 'Selected guests' }).parentElement!;
      await expectRevealed(dock, height, shiftKey, [
        [top, 380],
        [row, 940],
      ]);
    },
  );

  it.each([false, true])(
    'reveals the top control and last row above the removal result alone (Shift+Tab: %s)',
    async (shiftKey) => {
      let listed = listOf([NGOZI, AMAKA]);
      signedIn();
      await onGuests({
        'GET /api/events/ev_1/guests': () => json(listed),
        'POST /api/events/ev_1/guests/removals': () => {
          listed = listOf([AMAKA]);

          return json({ removal: 'rm_1', guests: 1, companions: 3, gone: 0 });
        },
      });
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Select Ngozi Eze' }));
      fireEvent.click(screen.getByRole('button', { name: 'Remove from the list' }));
      const prompt = await screen.findByRole('alertdialog');
      fireEvent.click(within(prompt).getByRole('button', { name: 'Remove 1' }));

      const undo = await screen.findByRole('button', { name: 'Undo' });
      expect(screen.queryByRole('region', { name: 'Selected guests' })).toBeNull();
      const dock = undo.closest<HTMLElement>('.gm-dock')!;
      const top = screen.getByRole('button', { name: 'Groups' });
      const row = screen.getByRole('link', { name: /Chief Amaka Obi/u });
      const topTarget = [top, 380] as const;
      const rowTarget = [row, 940] as const;
      undo.focus();
      await expectRevealed(
        dock,
        96,
        shiftKey,
        shiftKey ? [rowTarget, topTarget] : [topTarget, rowTarget],
      );
    },
  );

  it('reveals Add guest above the removal result on an empty event', async () => {
    let listed = listOf([AMAKA]);
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listed),
      'POST /api/events/ev_1/guests/removals': () => {
        listed = listOf([]);

        return json({ removal: 'rm_1', guests: 1, companions: 0, gone: 0 });
      },
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select Chief Amaka Obi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from the list' }));
    const prompt = await screen.findByRole('alertdialog');
    fireEvent.click(within(prompt).getByRole('button', { name: 'Remove 1' }));

    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(screen.getByText('No guests yet')).toBeDefined();
    const dock = undo.closest<HTMLElement>('.gm-dock')!;
    const add = screen.getByRole('button', { name: 'Add guest' });
    undo.focus();
    await expectRevealed(dock, 96, false, [[add, 520]]);
  });

  it('leaves pointer focus, focus inside the dock, and the undocked page to the browser', async () => {
    const { row, top, select } = await guests();
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    const belowDock = new DOMRect(10, 110, 300, 44);
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(belowDock);
    vi.spyOn(top, 'getBoundingClientRect').mockReturnValue(belowDock);

    await tabTo(top, false);
    fireEvent.click(select);
    const bar = screen.getByRole('region', { name: 'Selected guests' });
    const dock = bar.parentElement!;
    const clear = within(bar).getByRole('button', { name: 'Clear' });
    vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 118, 300, 128));
    vi.spyOn(clear, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 220, 100, 44));

    dock.style.position = 'sticky';
    await tabTo(row, false);
    dock.style.position = 'fixed';
    await tabTo(clear, false);
    fireEvent.pointerDown(top);
    top.focus();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(scrollBy).not.toHaveBeenCalled();
  });
});

describe('Mark many guests as invited from the selection bar (sc-46880)', () => {
  const KEMI = guest('g_3', 'Kemi Bello', { reply: 'noReply', invitation: INVITED });
  const BISI = guest('g_4', 'Bisi Adewale');
  const TOMI = guest('g_5', 'Tomi Ade', {
    companions: [
      { id: 'c_9', fullName: 'Ife Ade', state: 'notYetInvited', coming: true, namedByGuest: false },
    ],
  });
  const PAUSED = { status: 'paused', phase: 'paused', pausedAt: '2026-11-13T10:00:00+00:00' };

  async function selecting(
    answers: Record<string, Answer> = {},
    guests = [NGOZI, AMAKA, KEMI, BISI, TOMI],
    more: Record<string, unknown> = {},
  ) {
    signedIn();
    const sent = await onGuests({
      'GET /api/events/ev_1': () =>
        json({ event: { ...EVENT, ...more, permissions: OWNER_PERMISSIONS } }),
      'GET /api/events/ev_1/guests': () => json(listOf(guests)),
      ...answers,
    });
    await screen.findByRole('heading', { level: 1, name: 'Guests' });
    await screen.findByText(guests[0]!.fullName);

    return sent;
  }

  function box(name: RegExp | string): HTMLInputElement {
    return screen.getByRole('checkbox', { name }) as HTMLInputElement;
  }

  function bar(): HTMLElement {
    return screen.getByRole('region', { name: 'Selected guests' });
  }

  function said(): string[] {
    return [...document.querySelectorAll('.gm-said .gm-line p > span:not(.visually-hidden)')].map(
      (one) => one.textContent ?? '',
    );
  }

  function marks(sent: { line: string; body: unknown }[]) {
    return sent.filter((one) => one.line === 'POST /api/events/ev_1/guests/invitations');
  }

  async function asked(name: string): Promise<HTMLElement> {
    fireEvent.click(box(/^Select all/u));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Mark as invited' }));

    return screen.findByRole('dialog', { name });
  }

  it('puts Mark as invited first in the bar, then Send invitations and Send reminder, before Add to group', async () => {
    await selecting();
    fireEvent.click(box('Select Bisi Adewale'));

    expect(
      within(bar())
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual([
      'Mark as invited',
      'Send invitations',
      'Send reminder',
      'Add to group',
      'Remove from the list',
      'Clear',
    ]);
  });

  it('counts in its title only those Not yet invited, never a companion, and names who is already invited', async () => {
    await selecting();
    const dialog = await asked('Mark 2 guests as invited');

    expect(
      within(dialog).getByText(
        '3 already invited, who stay as recorded: Ngozi Eze, Chief Amaka Obi and Kemi Bello.',
      ),
    ).toBeDefined();
    expect(
      within(dialog)
        .getAllByRole('radio')
        .map((one) => one.parentElement?.textContent),
    ).toEqual(['WhatsApp', 'Text message', 'Email', 'In person', 'Other']);
    expect(
      within(dialog)
        .getAllByRole('radio')
        .some((one) => (one as HTMLInputElement).checked),
    ).toBe(false);
  });

  it('names five already invited, then how many more', async () => {
    const invited = Array.from({ length: 8 }, (_, at) =>
      guest(`g_${10 + at}`, `Guest ${at + 1}`, { invitation: INVITED }),
    );
    await selecting({}, [BISI, ...invited]);
    for (const all of screen.queryAllByRole('button', { name: /^Show all/u })) fireEvent.click(all);

    const dialog = await asked('Mark 1 guest as invited');

    expect(
      within(dialog).getByText(
        '8 already invited, who stay as recorded: Guest 1, Guest 2, Guest 3, Guest 4, Guest 5 and 3 more.',
      ),
    ).toBeDefined();
  });

  it('sends nothing with no how chosen, says so and puts focus on the first choice', async () => {
    const sent = await selecting();
    const dialog = await asked('Mark 2 guests as invited');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as invited' }));

    expect(within(dialog).getByText('Choose how you invited them.')).toBeDefined();
    expect(document.activeElement).toBe(within(dialog).getByRole('radio', { name: 'WhatsApp' }));
    expect(marks(sent)).toEqual([]);
  });

  it('closes on Cancel and on Escape, keeps the selection, and gives focus back to Mark as invited', async () => {
    const sent = await selecting();
    const dialog = await asked('Mark 2 guests as invited');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(bar()).getByRole('button', { name: 'Mark as invited' }),
      ),
    );
    fireEvent.click(within(bar()).getByRole('button', { name: 'Mark as invited' }));
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(box(/^Select all/u).checked).toBe(true);
    expect(marks(sent)).toEqual([]);
  });

  it('marks them with the how chosen, says what happened to each, clears the selection and reads the list again', async () => {
    const sent = await selecting({
      'POST /api/events/ev_1/guests/invitations': () => json({ marked: 1, already: 3, gone: 1 }),
    });
    const dialog = await asked('Mark 2 guests as invited');

    fireEvent.click(within(dialog).getByRole('radio', { name: 'In person' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as invited' }));

    await waitFor(() =>
      expect(said()).toEqual([
        '1 marked as invited, in person.',
        '3 already invited, kept as recorded.',
        '1 not changed: someone else removed them.',
      ]),
    );
    expect(marks(sent).map((one) => one.body)).toEqual([
      { guestIds: ['g_1', 'g_2', 'g_3', 'g_4', 'g_5'], how: 'inPerson' },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(box(/^Select all/u).checked).toBe(false);
    await waitFor(() =>
      expect(sent.filter((one) => one.line === 'GET /api/events/ev_1/guests').length).toBe(2),
    );
  });

  it('leaves out the already invited sentence when nobody was', async () => {
    await selecting(
      {
        'POST /api/events/ev_1/guests/invitations': () => json({ marked: 2, already: 0, gone: 0 }),
      },
      [BISI, TOMI],
    );
    const dialog = await asked('Mark 2 guests as invited');
    expect(within(dialog).queryByText(/already invited/u)).toBeNull();

    fireEvent.click(within(dialog).getByRole('radio', { name: 'WhatsApp' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as invited' }));

    await waitFor(() => expect(said()).toEqual(['2 marked as invited, WhatsApp.']));
  });

  it('opens no dialog and sends nothing when everyone selected is already invited', async () => {
    const sent = await selecting();
    fireEvent.click(box('Select Ngozi Eze'));
    fireEvent.click(box('Select Kemi Bello'));

    fireEvent.click(within(bar()).getByRole('button', { name: 'Mark as invited' }));

    await waitFor(() => expect(said()).toEqual(['2 already invited. Nothing to mark.']));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(marks(sent)).toEqual([]);
  });

  it('still sends a guest someone else removed while the dialog was open, and the line counts them (qa #50559)', async () => {
    const before = config();
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    const hub = () =>
      json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    let there = true;

    try {
      const sent = await selecting(
        {
          'GET /api/events/ev_1/guests': () => json(listOf(there ? [BISI, TOMI] : [TOMI])),
          'POST /api/events/ev_1/guests/subscriptions': hub,
          'POST /api/realtime/subscriptions': hub,
          'POST /api/events/ev_1/guests/invitations': () =>
            json({ marked: 1, already: 0, gone: 1 }),
        },
        [BISI, TOMI],
      );
      const dialog = await asked('Mark 2 guests as invited');
      const source = StubSource.made.find((one) => one.url.includes('guests'))!;
      there = false;
      source.publish(listOf([TOMI]));
      await waitFor(() => expect(screen.queryByText('Bisi Adewale')).toBeNull());

      expect(screen.getByRole('dialog', { name: 'Mark 2 guests as invited' })).toBe(dialog);
      fireEvent.click(within(dialog).getByRole('radio', { name: 'WhatsApp' }));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as invited' }));

      await waitFor(() =>
        expect(said()).toEqual([
          '1 marked as invited, WhatsApp.',
          '1 not changed: someone else removed them.',
        ]),
      );
      expect(marks(sent).map((one) => one.body)).toEqual([
        { guestIds: ['g_4', 'g_5'], how: 'whatsapp' },
      ]);
    } finally {
      __setConfig(before);
      vi.unstubAllGlobals();
    }
  });

  it('says Nothing to mark when everyone it was to mark became invited meanwhile', async () => {
    await selecting(
      {
        'POST /api/events/ev_1/guests/invitations': () => json({ marked: 0, already: 2, gone: 0 }),
      },
      [BISI, TOMI],
    );
    const dialog = await asked('Mark 2 guests as invited');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Email' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as invited' }));

    await waitFor(() => expect(said()).toEqual(['2 already invited. Nothing to mark.']));
  });

  it('says only who was removed when everyone it was to mark was removed meanwhile', async () => {
    await selecting(
      {
        'POST /api/events/ev_1/guests/invitations': () => json({ marked: 0, already: 0, gone: 2 }),
      },
      [BISI, TOMI],
    );
    const dialog = await asked('Mark 2 guests as invited');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Email' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as invited' }));

    await waitFor(() => expect(said()).toEqual(['2 not changed: someone else removed them.']));
  });

  it('keeps the selection when nothing could be sent, and Try again sends the same mark', async () => {
    let tries = 0;
    const sent = await selecting({
      'POST /api/events/ev_1/guests/invitations': () => {
        tries += 1;

        return tries === 1
          ? problem('internal_error', 500)
          : json({ marked: 2, already: 3, gone: 0 });
      },
    });
    const dialog = await asked('Mark 2 guests as invited');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Email' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as invited' }));

    await waitFor(() => expect(said()).toEqual(['Nothing changed. We could not reach Soirely.']));
    expect(box(/^Select all/u).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(said()[0]).toBe('2 marked as invited, email.'));
    expect(marks(sent).map((one) => (one.body as { how: string }).how)).toEqual(['email', 'email']);
  });

  it('says the event is no longer live on a 409, keeps the selection, and the bar comes back without Mark as invited', async () => {
    let reads = 0;
    await selecting({
      'GET /api/events/ev_1': () => {
        reads += 1;

        return json({
          event: { ...EVENT, ...(reads > 1 ? PAUSED : {}), permissions: OWNER_PERMISSIONS },
        });
      },
      'POST /api/events/ev_1/guests/invitations': () =>
        problem('event_state_invalid', 409, { phase: 'paused' }),
    });
    const dialog = await asked('Mark 2 guests as invited');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'WhatsApp' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as invited' }));

    await waitFor(() => expect(said()).toEqual([i18next.t('guestSelect.notLive')]));
    expect(box(/^Select all/u).checked).toBe(true);
    fireEvent.click(box('Select Bisi Adewale'));

    expect(within(bar()).queryByRole('button', { name: 'Mark as invited' })).toBeNull();
    expect(within(bar()).getByRole('button', { name: 'Add to group' })).toBeDefined();
  });

  it('has no Mark as invited in the bar on a Paused event', async () => {
    await selecting({}, undefined, PAUSED);
    fireEvent.click(box('Select Bisi Adewale'));

    expect(within(bar()).queryByRole('button', { name: 'Mark as invited' })).toBeNull();
  });
});

describe('Guests after Reply by (sc-3780)', () => {
  const SHUT = {
    'GET /api/events/ev_1': () =>
      json({
        event: {
          ...EVENT,
          replyBy: '2026-11-04',
          repliesCloseAt: '2026-11-04T23:59:59+01:00',
          repliesClosedOn: '2026-11-04',
        },
      }),
  };

  it('lets a host who manages guests let them change their reply', async () => {
    const sent = await openNgozi({
      ...SHUT,
      'POST /api/events/ev_1/guests/g_1/reopen-replies': () =>
        tagged(
          {
            ...DETAILS,
            repliesReopened: { by: 'Folake Adeyemi', at: '2026-11-05T10:00:00+01:00' },
          },
          '"2"',
        ),
    });

    expect(
      within(column()).getByText(
        'Replies closed on Wed, Nov 4. Record a reply opens again if you let them change their reply.',
      ),
    ).toBeDefined();
    fireEvent.click(within(column()).getByRole('button', { name: 'Let them change their reply' }));

    expect(
      await within(column()).findByText(
        'Reply reopened by Folake Adeyemi, Nov 5. They can answer until the event starts.',
      ),
    ).toBeDefined();
    expect(sent.map((one) => one.line)).toContain(
      'POST /api/events/ev_1/guests/g_1/reopen-replies',
    );
    expect(
      within(column()).queryByRole('button', { name: 'Let them change their reply' }),
    ).toBeNull();
  });

  it('shows a member who cannot manage guests only that replies closed', async () => {
    await openNgozi(
      {
        'GET /api/events/ev_1': () =>
          json({
            event: {
              ...EVENT,
              replyBy: '2026-11-04',
              repliesCloseAt: '2026-11-04T23:59:59+01:00',
              repliesClosedOn: '2026-11-04',
              permissions: OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
            },
          }),
      },
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(within(column()).getByText('Replies closed on Wed, Nov 4.')).toBeDefined();
    expect(
      within(column()).queryByRole('button', { name: 'Let them change their reply' }),
    ).toBeNull();
  });

  it('asks Not sure yet to decide by the day on the list', async () => {
    signedIn();
    await onGuests({
      ...SHUT,
      'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA])),
    });

    expect(await screen.findByText(/^Not sure yet · asked to decide by Nov 4/u)).toBeDefined();
  });
});

describe('Record a reply (sc-3787)', () => {
  const OWN = { ...DETAILS, repliedAt: '2026-10-02T10:00:00+01:00' };

  it('refuses Save with nothing chosen, asks before replacing their own reply, then says who recorded it', async () => {
    const RECORDED = {
      ...OWN,
      reply: 'notComing',
      repliedAt: '2026-11-05T10:00:00+01:00',
      replyRecorded: { by: 'Kemi Bankole', how: 'other' },
    };
    let saved = false;
    const sent = await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        saved ? tagged(RECORDED, '"2"') : tagged(OWN, '"1"'),
      'POST /api/events/ev_1/guests/g_1/record-reply': () => {
        saved = true;
        return tagged(RECORDED, '"2"');
      },
    });
    const recorded = () => sent.filter((one) => one.line.endsWith('/record-reply'));

    fireEvent.click(within(column()).getByRole('button', { name: 'Record a reply' }));
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    expect(within(column()).getByText('Choose their reply.')).toBeDefined();
    expect(within(column()).getByText('Choose how they told you.')).toBeDefined();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(column()).getByRole('radio', { name: 'Coming' })),
    );
    fireEvent.click(within(column()).getByRole('radio', { name: 'Not coming' }));
    fireEvent.click(within(column()).getByRole('radio', { name: 'Other' }));
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    expect(
      await within(column()).findByText(
        'Ngozi Eze replied Coming themselves on Oct 2. Replace it?',
      ),
    ).toBeDefined();
    expect(recorded()).toEqual([]);
    expect(
      within(column()).getByRole('button', { name: 'Replace their reply' }).classList,
    ).toContain('is-primary');
    fireEvent.click(within(column()).getByRole('button', { name: 'Replace their reply' }));

    expect(
      await within(column()).findByText('Reply recorded. It counts like any other reply.'),
    ).toBeDefined();
    expect(
      within(column()).getByText('recorded by Kemi Bankole, another way, Nov 5'),
    ).toBeDefined();
    expect(
      within(column()).getByText('Not coming · recorded by Kemi Bankole, another way, Nov 5'),
    ).toBeDefined();
    expect(recorded().map((one) => one.body)).toEqual([
      { answer: 'notComing', how: 'other', companions: [], replace: true },
    ]);
  });

  it('keeps Reply recorded above the card when the list arrives live after the save', async () => {
    const before = config();
    __setConfig({ ...before, mercureUrl: 'http://hub.test/.well-known/mercure' });
    StubSource.made = [];
    vi.stubGlobal('EventSource', StubSource);
    const hub = () =>
      json({ token: 'tok', expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    const RECORDED = {
      ...DETAILS,
      reply: 'coming',
      repliedAt: '2026-11-05T10:00:00+01:00',
      replyRecorded: { by: 'Kemi Bankole', how: 'phone' },
    };
    const EARLIER = { ...RECORDED, repliedAt: '2026-10-02T10:00:00+01:00' };
    let saved = false;

    try {
      const sent = await openNgozi({
        'GET /api/events/ev_1/guests/g_1': () =>
          saved ? tagged(RECORDED, '"2"') : tagged(EARLIER, '"1"'),
        'POST /api/events/ev_1/guests/g_1/record-reply': () => {
          saved = true;
          return tagged(RECORDED, '"2"');
        },
        'POST /api/events/ev_1/guests/subscriptions': hub,
        'POST /api/realtime/subscriptions': hub,
      });
      const reads = () => sent.filter((one) => one.line === 'GET /api/events/ev_1/guests/g_1');

      fireEvent.click(within(column()).getByRole('button', { name: 'Record a reply' }));
      fireEvent.click(within(column()).getByRole('radio', { name: 'Coming' }));
      fireEvent.click(within(column()).getByRole('radio', { name: 'By phone' }));
      fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));
      await within(column()).findByText('Reply recorded. It counts like any other reply.');
      const read = reads().length;
      StubSource.made.find((one) => one.url.includes('guests'))!.publish(listOf([NGOZI, AMAKA]));
      await waitFor(() => expect(reads().length).toBeGreaterThan(read));

      expect(
        await within(column()).findByText('Coming · recorded by Kemi Bankole, by phone, Nov 5'),
      ).toBeDefined();
      expect(
        within(column()).getByText('Reply recorded. It counts like any other reply.'),
      ).toBeDefined();
    } finally {
      __setConfig(before);
      vi.unstubAllGlobals();
    }
  });

  it('starts each companion as they are, so a quick save keeps one who is not coming', async () => {
    const AS_THEY_ARE = {
      ...OWN,
      replyRecorded: { by: 'Kemi Bankole', how: 'phone' },
      companions: [
        { id: 'c_1', fullName: 'Obi Eze', state: 'notComing', coming: false, namedByGuest: false },
        { id: 'c_2', fullName: 'Dele Lawal', state: 'coming', coming: true, namedByGuest: false },
      ],
    };
    const sent = await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () => tagged(AS_THEY_ARE, '"1"'),
      'POST /api/events/ev_1/guests/g_1/record-reply': () => tagged(AS_THEY_ARE, '"2"'),
    });

    fireEvent.click(within(column()).getByRole('button', { name: 'Record a reply' }));
    fireEvent.click(within(column()).getByRole('radio', { name: 'Coming' }));

    expect(
      (within(column()).getByRole('checkbox', { name: /Obi Eze/u }) as HTMLInputElement).checked,
    ).toBe(false);
    expect(
      (within(column()).getByRole('checkbox', { name: /Dele Lawal/u }) as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.click(within(column()).getByRole('radio', { name: 'By phone' }));
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    await within(column()).findByText('Reply recorded. It counts like any other reply.');
    expect(sent.filter((one) => one.line.endsWith('/record-reply')).map((one) => one.body)).toEqual(
      [
        {
          answer: 'coming',
          how: 'phone',
          companions: [
            { id: 'c_1', coming: false },
            { id: 'c_2', coming: true },
          ],
          replace: false,
        },
      ],
    );
  });

  it('keeps their reply, sending nothing', async () => {
    const sent = await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () => tagged(OWN, '"1"'),
    });

    fireEvent.click(within(column()).getByRole('button', { name: 'Record a reply' }));
    fireEvent.click(within(column()).getByRole('radio', { name: 'Coming' }));
    fireEvent.click(within(column()).getByRole('radio', { name: 'By phone' }));
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));
    fireEvent.click(await within(column()).findByRole('button', { name: 'Keep their reply' }));

    expect(await within(column()).findByText('replied Oct 2')).toBeDefined();
    expect(sent.filter((one) => one.line.endsWith('/record-reply'))).toEqual([]);
  });
});

describe('Nobody on the list yet, in each phase (sc-50409)', () => {
  const DRAFT = { status: 'draft', phase: 'draft', madeLiveAt: null };
  const PAST = {
    ...DRAFT,
    startsAt: '2026-10-24T12:00:00+01:00',
    endsAt: '2026-10-24T18:00:00+01:00',
  };

  async function emptyOn(
    event: Record<string, unknown>,
    permissions: string[] = OWNER_PERMISSIONS,
    answers: Record<string, Answer> = {},
  ) {
    signedIn();
    await onGuests(
      {
        'GET /api/events/ev_1/guests': () => json(listOf([])),
        'GET /api/events/ev_1': () => json({ event: { ...EVENT, ...event, permissions } }),
        ...answers,
      },
      permissions,
    );

    return (await screen.findByText('No guests yet')).closest('section') as HTMLElement;
  }

  function adds(): HTMLElement[] {
    return screen
      .queryAllByRole('button', { name: 'Add guest' })
      .filter((one) => one.closest('.gs-column') == null);
  }

  function header(): HTMLElement {
    return document.querySelector<HTMLElement>('.gs-top')!;
  }

  function steps(card: HTMLElement): (string | null)[] {
    return within(card.querySelector('.ev-card-foot') as HTMLElement)
      .getAllByRole('button')
      .map((one) => one.textContent);
  }

  it('offers Add guest and Make live on an empty Draft’s card, and none in the header', async () => {
    const card = await emptyOn(DRAFT);

    expect(within(card).getByText('Draft')).toBeDefined();
    expect(screen.queryByText(/on the list/u)).toBeNull();
    expect(
      within(card).getByText('Guests can’t be invited until this event is live.'),
    ).toBeDefined();
    expect(steps(card)).toEqual(['Add guest', 'Make live']);
    expect(card.querySelector('.ev-card-foot')?.className).toBe('ev-card-foot gs-card-steps');
    expect(adds()).toHaveLength(1);
    expect(within(header()).queryByRole('button', { name: 'Add guest' })).toBeNull();

    fireEvent.click(within(card).getByRole('button', { name: 'Make live' }));
    expect(await screen.findByRole('alertdialog')).toBeDefined();
  });

  it('returns focus to Make live, not Add guest, when its question is put off', async () => {
    const card = await emptyOn(DRAFT);
    const makeLive = within(card).getByRole('button', { name: 'Make live' });

    fireEvent.click(makeLive);
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Not yet' }),
    );

    await waitFor(() => expect(document.activeElement).toBe(makeLive));
  });

  it('draws Make live on glass beside Add guest, wrapping rather than truncating', () => {
    expect(cssRule('.ev-card-foot.gs-card-steps', GUESTS_CSS)).toContain('flex-flow: row wrap;');
    expect(cssRule('.gs-card-also', GUESTS_CSS)).toContain('background: var(--deskGlass);');
    expect(cssRule('.gs-card-also', GUESTS_CSS)).toContain('white-space: nowrap;');
  });

  it('adds the first guest: the list beside the form, the card reads 1 on the list with Make live', async () => {
    let listed: ReturnType<typeof guest>[] = [];
    const card = await emptyOn(DRAFT, OWNER_PERMISSIONS, {
      'GET /api/events/ev_1/guests': () => json(listOf(listed)),
      'POST /api/events/ev_1/guests': () => {
        listed = [guest('g_9', 'Bimpe Adeyemi')];

        return json({ guest: listed[0] }, 201);
      },
    });

    fireEvent.click(within(card).getByRole('button', { name: 'Add guest' }));
    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));
    type('Full name', 'Bimpe Adeyemi');
    fireEvent.click(addButton());

    expect(await within(form()).findByText('Bimpe Adeyemi added.')).toBeDefined();
    expect(field('Full name').value).toBe('');
    const after = (await screen.findByText('1 on the list')).closest('section') as HTMLElement;
    expect(within(after).getByText('Draft')).toBeDefined();
    expect(
      within(after).getByText('Guests can’t be invited until this event is live.'),
    ).toBeDefined();
    expect(steps(after)).toEqual(['Make live']);
    expect(
      within(screen.getByRole('region', { name: 'Guests' })).getByText('Bimpe Adeyemi'),
    ).toBeDefined();
    expect(within(header()).getByRole('button', { name: 'Add guest' })).toBeDefined();
    expect(adds()).toHaveLength(1);
  });

  it('puts Change dates beside Add guest on an empty Draft whose end has passed', async () => {
    const card = await emptyOn(PAST);

    expect(
      within(card).getByText(
        'This event’s end has passed, so it cannot be made live. Change its dates first.',
      ),
    ).toBeDefined();
    expect(steps(card)).toEqual(['Add guest', 'Change dates']);
    expect(adds()).toHaveLength(1);
    fireEvent.click(within(card).getByRole('button', { name: 'Change dates' }));

    await screen.findByRole('group', { name: 'Starts' });
    expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1');
  });

  it('gives Add guest alone without events.manage', async () => {
    const card = await emptyOn(
      DRAFT,
      OWNER_PERMISSIONS.filter((one) => one !== 'events.manage'),
    );

    expect(within(card).getByText('Draft')).toBeDefined();
    expect(steps(card)).toEqual(['Add guest']);
    expect(adds()).toHaveLength(1);
  });

  it('gives Make live alone without guests.manage, and no step with neither', async () => {
    const card = await emptyOn(
      DRAFT,
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(within(card).getByText('Draft')).toBeDefined();
    expect(
      within(card).getByText('Guests can’t be invited until this event is live.'),
    ).toBeDefined();
    expect(steps(card)).toEqual(['Make live']);
    expect(adds()).toHaveLength(0);

    cleanup();
    const neither = await emptyOn(
      DRAFT,
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage' && one !== 'events.manage'),
    );

    expect(within(neither).getByText('Draft')).toBeDefined();
    expect(neither.querySelector('.ev-card-foot')).toBeNull();
    expect(adds()).toHaveLength(0);
  });

  it.each([
    [
      'Paused',
      { status: 'paused', phase: 'paused', pausedAt: '2026-11-01T10:00:00+00:00' },
      'Guests can’t be invited while this event is paused.',
    ],
    [
      'Finished',
      { status: 'live', phase: 'finished' },
      'This event has finished, so guests can’t be invited.',
    ],
  ])(
    'keeps a %s event’s tag and line, says No guests yet, and offers Add guest in the header',
    async (tag, event, line) => {
      const card = await emptyOn(event);

      expect(within(card).getByText(tag)).toBeDefined();
      expect(within(card).getByText(line)).toBeDefined();
      expect(screen.queryByText(/coming of/u)).toBeNull();
      expect(card.querySelector('.ev-card-foot')).toBeNull();
      expect(adds()).toHaveLength(1);
      fireEvent.click(within(header()).getByRole('button', { name: 'Add guest' }));

      await waitFor(() => expect(document.activeElement).toBe(field('Full name')));
    },
  );

  it('keeps a Live event’s No guests yet with Add guest alone on its card', async () => {
    const card = await emptyOn({});

    expect(steps(card)).toEqual(['Add guest']);
    expect(adds()).toHaveLength(1);
  });

  it('reads as an empty Draft once the last guest is removed and Undo has gone', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let listed = [NGOZI];
      signedIn();
      await onGuests({
        'GET /api/events/ev_1': () =>
          json({ event: { ...EVENT, ...DRAFT, permissions: OWNER_PERMISSIONS } }),
        'GET /api/events/ev_1/guests': () => json(listOf(listed)),
        'GET /api/events/ev_1/guests/g_1': () => tagged(DETAILS, '"1"'),
        'DELETE /api/events/ev_1/guests/g_1': () => {
          listed = [];

          return new Response(null, { status: 204 });
        },
        'POST /api/events/ev_1/guests/g_1/erasure': () => new Response(null, { status: 204 }),
      });
      fireEvent.click(await screen.findByRole('link', { name: /^Ngozi Eze/u }));
      expect(adds()).toHaveLength(1);
      expect(within(header()).getByRole('button', { name: 'Add guest' })).toBeDefined();

      fireEvent.click(await screen.findByRole('button', { name: 'Remove from the list' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
      );
      const undo = await screen.findByRole('button', { name: 'Undo' });
      await waitFor(() => expect(document.activeElement).toBe(undo));
      act(() => undo.blur());
      act(() => vi.advanceTimersByTime(11000));
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());

      const card = (await screen.findByText('No guests yet')).closest('section') as HTMLElement;
      expect(within(card).getByText('Draft')).toBeDefined();
      expect(within(card).getByRole('button', { name: 'Add guest' })).toBeDefined();
      expect(within(header()).queryByRole('button', { name: 'Add guest' })).toBeNull();
      expect(adds()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Export (sc-3784)', () => {
  const ZOE = guest('g_3', 'Zoë Martin');
  const LISTED = { 'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA, ZOE])) };

  beforeEach(() => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  async function exportOpened(answers: Record<string, Answer>, at = '') {
    signedIn();
    const sent = await onGuests({ ...LISTED, ...answers }, OWNER_PERMISSIONS, at);
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    return { sent, dialog: await screen.findByRole('dialog', { name: 'Export guests' }) };
  }

  it('offers This view and All guests in people, companions included, then the format, the file and its columns', async () => {
    const { dialog } = await exportOpened({}, '?filter=coming');

    expect(within(dialog).getByRole('radio', { name: /^This view \(4 people\)/u })).toHaveProperty(
      'checked',
      true,
    );
    expect(within(dialog).getByText('Filter: Coming')).toBeDefined();
    expect(within(dialog).getByRole('radio', { name: /^All guests \(6 people\)/u })).toBeDefined();
    expect(within(dialog).getByRole('radio', { name: 'Excel (.xlsx)' })).toHaveProperty(
      'checked',
      true,
    );
    expect(
      within(dialog).getByText(/^Adaeze and Tunde – guests – \d{4}-\d{2}-\d{2}\.xlsx$/u),
    ).toBeDefined();
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .slice(-12)
        .map((one) => one.textContent),
    ).toEqual([
      'Full name',
      'Guest of',
      'Group',
      'Reply',
      'Replied on',
      'Email',
      'Mobile number',
      'Allergies',
      'Diet',
      'Access',
      'Places',
      'Added on',
    ]);
    expect(
      within(dialog).getByText(
        'This file has guests’ personal details. Keep it somewhere safe, and delete it when you’re done.',
      ),
    ).toBeDefined();
  });

  it('sends the people in view in the list’s order, each companion after their guest, and says where the file went', async () => {
    const { sent, dialog } = await exportOpened(
      {
        'POST /api/events/ev_1/guests/export': () =>
          new Response(new Uint8Array([80, 75]), {
            headers: { 'Content-Type': 'text/csv; charset=UTF-8' },
          }),
      },
      '?filter=coming',
    );

    fireEvent.click(within(dialog).getByRole('radio', { name: 'CSV' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Download' }));

    expect(
      await screen.findByText(
        /^Your file is ready\. Look in your downloads for Adaeze and Tunde – guests – .*\.csv\.$/u,
      ),
    ).toBeDefined();
    expect(screen.queryByRole('dialog', { name: 'Export guests' })).toBeNull();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests/export')?.body).toEqual({
      format: 'csv',
      scope: 'view',
      people: ['g_1', 'c_1', 'c_2', 'c_3'],
    });
  });

  it('keeps the dialog open with the failure line when the API fails, and Download tries again', async () => {
    const { sent, dialog } = await exportOpened({
      'POST /api/events/ev_1/guests/export': () => problem('internal', 500),
    });

    fireEvent.click(within(dialog).getByRole('radio', { name: /^All guests/u }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Download' }));

    expect(
      await within(dialog).findByText(
        'The file could not be made, so nothing was downloaded. Try again.',
      ),
    ).toBeDefined();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests/export')?.body).toEqual({
      format: 'xlsx',
      scope: 'all',
      people: ['g_2', 'g_1', 'c_1', 'c_2', 'c_3', 'g_3'],
    });
  });

  it('disables This view on an empty view and chooses All guests', async () => {
    const { dialog } = await exportOpened({}, '?filter=notComing');

    const view = within(dialog).getByRole('radio', { name: /^This view \(0 people\)/u });
    expect(view).toHaveProperty('disabled', true);
    expect(within(dialog).getByText('Nothing in this view to export.')).toBeDefined();
    expect(within(dialog).getByRole('radio', { name: /^All guests/u })).toHaveProperty(
      'checked',
      true,
    );
  });

  it('leaves the needs columns out and says why without guests.manage', async () => {
    signedIn();
    await onGuests(
      LISTED,
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export guests' });

    expect(within(dialog).queryByText('Allergies')).toBeNull();
    expect(
      within(dialog).getByText(
        'Allergies, diet and access aren’t in this file, because seeing them needs permission to manage guests.',
      ),
    ).toBeDefined();
  });

  it('shows no Export to Can view or Can check guests in', async () => {
    for (const role of ['can_view', 'can_check_in']) {
      signedIn();
      await onGuests({
        ...LISTED,
        'GET /api/events/ev_1': () =>
          json({ event: { ...EVENT, permissions: ['guests.read'], roleOnEvent: role } }),
      });

      expect(await screen.findByText('Zoë Martin')).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Export' })).toBeNull();
      cleanup();
      vi.mocked(globalThis.fetch).mockRestore();
    }
  });
});

describe('What adding them would cost (sc-86)', () => {
  const ASK = 'POST /api/events/ev_1/budget/what-if';

  function whatIf(heads: number, more: Record<string, unknown> = {}) {
    const delta = 5000 * heads;

    return {
      currency: 'NGN',
      confirmed: { from: '500000.00', to: '500000.00', delta: '0.00' },
      potential: {
        from: '700000.00',
        to: `${700000 + delta}.00`,
        delta: `${delta}.00`,
      },
      fullCostKnown: true,
      lines: [
        {
          id: 'line_1',
          label: 'Catering',
          category: 'catering',
          basis: 'per_head',
          quantity: {
            confirmed: { from: 100, to: 100 },
            potential: { from: 140, to: 140 + heads },
            reason: null,
          },
          known: true,
          cost: {
            confirmed: { from: '500000.00', to: '500000.00', delta: '0.00' },
            potential: {
              from: '700000.00',
              to: `${700000 + delta}.00`,
              delta: `${delta}.00`,
            },
          },
        },
      ],
      ...more,
    };
  }

  const naira = (amount: number) =>
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency: 'NGN',
      maximumFractionDigits: 0,
      minimumFractionDigits: 0,
    })
      .format(amount)
      .replace(/\s/gu, ' ');

  function answer(): HTMLElement {
    return within(form()).getByRole('status', { name: 'What adding them would cost' });
  }

  /** The innermost element reading the text whole, though its figures are split into digit groups (sc-72618). */
  function reading(text: string | RegExp) {
    const reads = (element: Element) => {
      const shown = (element.textContent ?? '').replace(/\s+/gu, ' ');

      return typeof text === 'string' ? shown === text : text.test(shown);
    };

    return (_: string, element: Element | null) =>
      element != null && reads(element) && ![...element.children].some(reads);
  }

  it('shows the rise on the upper figure for the guest before Add guest is pressed', async () => {
    const sent = await opened({
      [ASK]: (body) => json(whatIf((body as { changes: { by: number }[] }).changes[0]?.by ?? 0)),
    });

    expect(sent.filter((one) => one.line === ASK).at(-1)?.body).toEqual({
      changes: [{ change: 'guests', by: 1 }],
    });
    await waitFor(() =>
      expect(within(answer()).getByText(reading(`+${naira(5000)} if all come`))).toBeDefined(),
    );
    expect(
      within(answer()).getByText(
        reading(
          `Once they are invited, that would make ${naira(705000)} in total. Settled, it stays ${naira(500000)} until they reply.`,
        ),
      ),
    ).toBeDefined();
    expect(
      within(answer()).getByText(
        reading(`${naira(700000)} → ${naira(705000)} · 140 → 141 if all come`),
      ),
    ).toBeDefined();
    expect(answer().getAttribute('aria-busy')).toBe('false');
  });

  it('keeps up with the companions, and never shows an answer for an earlier count', async () => {
    const waiting: ((response: Response) => void)[] = [];
    await opened({
      [ASK]: (body) => {
        const heads = (body as { changes: { by: number }[] }).changes[0]?.by ?? 0;

        return heads === 1
          ? new Promise<Response>((resolve) => waiting.push(resolve))
          : json(whatIf(heads));
      },
    });

    expect(answer().getAttribute('aria-busy')).toBe('true');
    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));

    await waitFor(() =>
      expect(within(answer()).getByText(reading(`+${naira(10000)} if all come`))).toBeDefined(),
    );
    await act(async () => waiting.forEach((resolve) => resolve(json(whatIf(1)))));

    expect(within(answer()).getByText(reading(`+${naira(10000)} if all come`))).toBeDefined();
    expect(within(answer()).queryByText(reading(`+${naira(5000)} if all come`))).toBeNull();
  });

  it('says the full cost is not known when a cost it moves has no price', async () => {
    await opened({
      [ASK]: () =>
        json(
          whatIf(1, {
            fullCostKnown: false,
            lines: [
              {
                id: 'line_2',
                label: 'Drinks package',
                category: 'catering',
                basis: 'per_head',
                quantity: {
                  confirmed: { from: 100, to: 100 },
                  potential: { from: 140, to: 141 },
                  reason: null,
                },
                known: false,
                cost: null,
              },
            ],
          }),
        ),
    });

    await waitFor(() =>
      expect(
        within(answer()).getByText('Full cost not known: 1 cost it moves has no price yet.'),
      ).toBeDefined(),
    );
    expect(within(answer()).getByText('Not known')).toBeDefined();
  });

  it('lists the priced costs it moves before the ones with no price, whatever their order', async () => {
    const priced = whatIf(1).lines[0];
    await opened({
      [ASK]: () =>
        json(
          whatIf(1, {
            fullCostKnown: false,
            lines: [
              {
                id: 'line_2',
                label: 'Drinks package',
                category: 'catering',
                basis: 'per_head',
                quantity: {
                  confirmed: { from: 100, to: 100 },
                  potential: { from: 140, to: 141 },
                  reason: null,
                },
                known: false,
                cost: null,
              },
              priced,
            ],
          }),
        ),
    });

    await waitFor(() => expect(within(answer()).getByText('Not known')).toBeDefined());
    const rows = within(answer())
      .getAllByRole('listitem')
      .map((row) => row.textContent ?? '');
    expect(rows[0]).toContain('Catering');
    expect(rows[1]).toContain('Drinks package');
  });

  it('reads Not known if all come when every cost it moves has no price, never +0', async () => {
    await opened({
      [ASK]: () =>
        json(
          whatIf(1, {
            fullCostKnown: false,
            confirmed: { from: '0.00', to: '0.00', delta: '0.00' },
            potential: { from: '0.00', to: '0.00', delta: '0.00' },
            lines: [
              {
                id: 'line_2',
                label: 'Catering',
                category: 'catering',
                basis: 'per_head',
                quantity: {
                  confirmed: { from: 0, to: 0 },
                  potential: { from: 0, to: 1 },
                  reason: null,
                },
                known: false,
                cost: null,
              },
            ],
          }),
        ),
    });

    await waitFor(() =>
      expect(
        within(answer()).getByText('Full cost not known: 1 cost it moves has no price yet.'),
      ).toBeDefined(),
    );
    expect(within(answer()).getByText('Not known if all come')).toBeDefined();
    expect(answer().textContent).not.toMatch(/0 if all come/u);
    expect(answer().querySelector('.da-up')).toBeNull();
  });

  it('asks again after a guest is added, and shows the figure it now lands on', async () => {
    let added = false;
    const sent = await opened({
      [ASK]: () =>
        json(
          added
            ? whatIf(1, { potential: { from: '705000.00', to: '710000.00', delta: '5000.00' } })
            : whatIf(1),
        ),
      'POST /api/events/ev_1/guests': () => {
        added = true;

        return json({ guest: guest('g_ana', 'Ana Silva') }, 201);
      },
    });

    await waitFor(() =>
      expect(
        within(answer()).getByText(
          reading(new RegExp(`Once they are invited, that would make ${naira(705000)}`, 'u')),
        ),
      ).toBeDefined(),
    );
    const asked = sent.filter((one) => one.line === ASK).length;
    type('Full name', 'Ana Silva');
    fireEvent.click(addButton());

    await waitFor(() =>
      expect(
        within(answer()).getByText(
          reading(new RegExp(`Once they are invited, that would make ${naira(710000)}`, 'u')),
        ),
      ).toBeDefined(),
    );
    expect(sent.filter((one) => one.line === ASK).length).toBeGreaterThan(asked);
  });

  it('says No change when nothing is counted per guest', async () => {
    await opened({
      [ASK]: () =>
        json(
          whatIf(1, {
            potential: { from: '0.00', to: '0.00', delta: '0.00' },
            lines: [],
          }),
        ),
    });

    await waitFor(() => expect(within(answer()).getByText('No change')).toBeDefined());
    expect(
      within(answer()).getByText('Nothing in this budget is counted per guest.'),
    ).toBeDefined();
  });

  it('shows a change under one unit in the minor unit, never +0', async () => {
    await opened({
      [ASK]: () =>
        json(
          whatIf(1, {
            currency: 'GBP',
            potential: { from: '10.00', to: '10.40', delta: '0.40' },
          }),
        ),
    });

    await waitFor(() =>
      expect(within(answer()).getByText(reading('+£0.40 if all come'))).toBeDefined(),
    );
  });

  /** sc-71226 bullet 5: 100 Coming, one per_head line at 999999999999999.99, one guest added. */
  function huge() {
    const rise = {
      from: '99999999999999999.00',
      to: '100999999999999998.99',
      delta: '999999999999999.99',
    };

    return whatIf(1, {
      currency: 'GBP',
      confirmed: { from: '99999999999999999.00', to: '99999999999999999.00', delta: '0.00' },
      potential: rise,
      lines: [
        {
          ...whatIf(1).lines[0],
          label: 'Dinner',
          quantity: {
            confirmed: { from: 100, to: 100 },
            potential: { from: 100, to: 101 },
            reason: null,
          },
          cost: { confirmed: { ...rise, to: rise.from, delta: '0.00' }, potential: rise },
        },
      ],
    });
  }

  it('reads a huge figure exactly, in whole units, and breaks it only between digit groups (sc-72618)', async () => {
    await opened({ [ASK]: () => json(huge()) });

    await waitFor(() =>
      expect(
        within(answer()).getByText(reading('+£1,000,000,000,000,000 if all come')),
      ).toBeDefined(),
    );
    expect(
      within(answer()).getByText(
        reading(
          'Once they are invited, that would make £100,999,999,999,999,999 in total. Settled, it stays £99,999,999,999,999,999 until they reply.',
        ),
      ),
    ).toBeDefined();
    expect(
      within(answer()).getByText(
        reading('£99,999,999,999,999,999 → £100,999,999,999,999,999 · 100 → 101 if all come'),
      ),
    ).toBeDefined();
    const plus = answer().querySelector('.da-amount');
    expect(plus?.textContent).toBe('+£1,000,000,000,000,000');
    expect([...(plus?.querySelectorAll('.da-group') ?? [])].map((one) => one.textContent)).toEqual([
      '+£1,',
      '000,',
      '000,',
      '000,',
      '000,',
      '000',
    ]);
    expect(plus?.querySelectorAll('wbr')).toHaveLength(5);
  });

  it('reads the huge figures exactly in Spanish, the code kept with its last group (sc-72618)', async () => {
    await opened({ [ASK]: () => json(huge()) });
    await waitFor(() => expect(answer().querySelector('.da-amount')).not.toBeNull());
    const shown = answer();
    await act(() => i18next.changeLanguage('es'));
    try {
      await waitFor(() =>
        expect(shown.querySelector('.da-amount')?.textContent).toBe(
          '+1.000.000.000.000.000\u00a0GBP',
        ),
      );
      const groups = [...shown.querySelectorAll('.da-group')].map((one) => one.textContent);
      expect(groups).toContain('999\u00a0GBP');
      expect(shown.textContent).toContain('100.999.999.999.999.999\u00a0GBP');
      expect(shown.textContent).toContain('99.999.999.999.999.999\u00a0GBP');
      expect(shown.textContent).not.toContain('101.000.000.000.000.000');
    } finally {
      await i18next.changeLanguage('en');
    }
  });

  it('shows no answer when it cannot be fetched, and the form still adds', async () => {
    await opened({ [ASK]: () => problem('internal_error', 500) });

    await waitFor(() =>
      expect(
        within(form()).queryByRole('status', { name: 'What adding them would cost' }),
      ).toBeNull(),
    );
    expect(addButton()).toBeDefined();
  });

  it('asks nothing and shows no answer to someone who cannot read the budget', async () => {
    signedIn();
    const sent = await onGuests(
      { 'GET /api/events/ev_1/guests': () => json(listOf([NGOZI])) },
      OWNER_PERMISSIONS.filter((one) => !one.startsWith('budget.')),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Add guest' }));
    await waitFor(() => expect(document.activeElement).toBe(field('Full name')));

    expect(screen.queryByText('What adding them would cost')).toBeNull();
    expect(sent.some((one) => one.line === ASK)).toBe(false);
  });
});

describe('Changed since you looked (sc-4331)', () => {
  const CHANGES = {
    since: '2026-11-02T09:00:00+00:00',
    rows: [
      { guestId: 'g_2', kind: 'needs', at: '2026-11-01T10:00:00Z' },
      { guestId: 'g_1', kind: 'replied', at: '2026-10-30T10:00:00Z' },
    ],
  };

  async function onChanged(
    changes: unknown,
    at = '',
    look: () => Response | Promise<Response> = () => json(CHANGES),
    timezone: string | null = null,
  ) {
    signedIn(timezone);
    const sent = await onGuests(
      {
        'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA])),
        'GET /api/events/ev_1/guests/changes': () => json(changes),
        'POST /api/events/ev_1/guests/changes/look': look,
      },
      undefined,
      at,
    );
    await screen.findByRole('searchbox', { name: 'Find a guest' });

    return sent;
  }

  function changesAsked(): string[] {
    return vi
      .mocked(fetch)
      .mock.calls.map(([input]) => new URL(String(input)))
      .filter((url) => url.pathname.endsWith('/guests/changes'))
      .map((url) => url.search);
  }

  function rows(): string[] {
    return within(screen.getByRole('region', { name: 'Guests' }))
      .getAllByRole('listitem')
      .map((row) => row.textContent ?? '');
  }

  it('leads the menu with its row while something changed, and choosing it is a look kept in the address', async () => {
    const sent = await onChanged(CHANGES);

    fireEvent.click(await screen.findByRole('button', { name: /^All · /u }));
    const menu = screen.getByRole('menu');
    await waitFor(() =>
      expect(within(menu).getAllByRole('menuitemradio')[0]?.textContent).toBe(
        'Changed since you looked2',
      ),
    );
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: /^Changed since/u }));

    await waitFor(() =>
      expect(shownRouter?.state.location.search).toBe(
        `?filter=changed&since=${encodeURIComponent(CHANGES.since)}`,
      ),
    );
    expect(sent.map((one) => one.line)).toContain('POST /api/events/ev_1/guests/changes/look');
    expect(
      await screen.findByRole('button', { name: 'Changed since you looked · 2' }),
    ).toBeDefined();
  });

  it('says so when choosing it fails, keeps the list on All, and Try again chooses it', async () => {
    let fails = true;
    await onChanged(CHANGES, '', () => (fails ? problem('internal_error', 500) : json(CHANGES)));

    fireEvent.click(await screen.findByRole('button', { name: /^All · /u }));
    const menu = screen.getByRole('menu');
    fireEvent.click(await within(menu).findByRole('menuitemradio', { name: /^Changed since/u }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'We could not load what changed.',
    );
    expect(screen.getByRole('button', { name: /^All · /u })).toBeDefined();
    expect(shownRouter?.state.location.search).toBe('');

    fails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('button', { name: 'Changed since you looked · 2' }),
    ).toBeDefined();
    expect(screen.queryByText('We could not load what changed.')).toBeNull();
  });

  it('leaves the row out while nothing has changed', async () => {
    await onChanged({ since: 'all', rows: [] });

    fireEvent.click(await screen.findByRole('button', { name: /^All · /u }));

    expect(
      within(screen.getByRole('menu'))
        .getAllByRole('menuitemradio')
        .map((item) => item.textContent),
    ).not.toContain('Changed since you looked0');
  });

  it('opened from the address counts from its time, marks nothing read, and shows a needs-only guest by its label', async () => {
    const sent = await onChanged(CHANGES, '?filter=changed&since=2026-10-29T00%3A00%3A00Z');

    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows()[0]).toContain('Updated dietary needs · Changed');
    expect(rows()[1]).toContain('Replied');
    expect(changesAsked()).toContain('?since=2026-10-29T00%3A00%3A00Z');
    expect(sent.map((one) => one.line)).not.toContain('POST /api/events/ev_1/guests/changes/look');
  });

  it('writes when they changed in the member’s zone, not the event’s', async () => {
    const late = {
      since: 'all',
      rows: [{ guestId: 'g_1', kind: 'replied', at: '2026-10-30T20:00:00Z' }],
    };
    await onChanged(late, '?filter=changed&since=all', undefined, 'Asia/Tokyo');

    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]).toContain('Coming · Replied Oct 31');
  });

  it('says nothing has changed with Show all guests, which goes back to All', async () => {
    await onChanged({ since: 'all', rows: [] }, '?filter=changed&since=all');

    expect(
      await screen.findByRole('heading', { name: 'Nothing has changed since you last looked.' }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Show all guests' }));

    await waitFor(() => expect(shownRouter?.state.location.search).toBe(''));
  });
});

describe('The guest list reads the seating plan (sc-4025)', () => {
  const chair = (id: string, seat: number) => ({ kind: 'table' as const, id, seat });
  const table = (id: string, name: string, seats: number) => ({
    id,
    name,
    sectionId: null,
    shape: 'round',
    seats,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: 500,
    yCm: 500,
    unusableSeats: [],
    version: 1,
    changedBy: null,
    seated: [] as { seat: number; guestId: string }[],
  });
  const sitter = (
    id: string,
    fullName: string | null,
    seat: ReturnType<typeof chair> | null,
    leadId: string | null = null,
  ) => ({
    id,
    fullName,
    leadId,
    position: 0,
    reply: 'coming',
    groupId: null,
    groupName: null,
    seat,
  });
  const TOLU = guest('g_4', 'Tolu Ade', { reply: 'coming' });
  const ZARA = guest('g_5', 'Zara Bello', { reply: 'coming' });

  function seating(
    tables = [table('t_10', 'Table 10', 8), table('t_2', 'Table 2', 2)],
    guests = [
      sitter('g_4', 'Tolu Ade', chair('t_10', 1)),
      sitter('g_5', 'Zara Bello', chair('t_2', 1)),
      sitter('g_1', 'Ngozi Eze', null),
      sitter('c_1', 'Obi Eze', null, 'g_1'),
    ],
  ) {
    const none = { tables: 0, rows: 0, singleSeats: 0, seats: 0 };

    return {
      measurementSystem: 'metric',
      plan: {
        id: 'plan_1',
        roomName: null,
        widthCm: 2400,
        lengthCm: 1800,
        version: 1,
        changedBy: null,
        sharing: { sharedAt: null, shareBy: null },
        sections: [],
        tables,
        rows: [],
        singleSeats: [],
        withoutSection: none,
        guests,
        proposal: null,
        counts: { sections: 0, tables: tables.length, rows: 0, singleSeats: 0, seatedGuests: 2 },
      },
    };
  }

  async function seated(
    answers: Record<string, Answer> = {},
    permissions: string[] = OWNER_PERMISSIONS,
    plan = seating(),
  ) {
    signedIn();
    const sent = await onGuests(
      {
        'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, TOLU, ZARA])),
        'GET /api/events/ev_1/seating-plan': () => json({ seating: plan }),
        ...answers,
      },
      permissions,
    );
    await screen.findByText('Ngozi Eze');

    return sent;
  }

  const cells = () =>
    [...document.querySelectorAll('.gst-cell')].map((one) => one.textContent ?? '');
  const said = () =>
    [...document.querySelectorAll('.gm-said .gm-line p > span')].map((one) => one.textContent);

  it('shows each person’s table, and Unseated counting what the tray counts', async () => {
    await seated();

    expect(await screen.findByRole('button', { name: 'Unseated, 2 people' })).toBeDefined();
    expect(cells()).toContain('Table 10');
    expect(cells()).toContain('No seat');
    expect(
      [...document.querySelectorAll('.gst-cell')].every((one) => one.closest('a.gst-row') != null),
    ).toBe(true);
  });

  it('sorts by table in natural order, no seat last, and narrows to the Unseated', async () => {
    await seated();
    fireEvent.change(await screen.findByRole('combobox', { name: 'Sort by' }), {
      target: { value: 'table' },
    });

    expect(cells()).toEqual(['Table 2', 'Table 10', 'No seat', 'No seat', 'No seat', 'No seat']);

    fireEvent.click(screen.getByRole('button', { name: 'Unseated, 2 people' }));

    expect(screen.queryByText('Zara Bello')).toBeNull();
    expect(screen.getByText('Ngozi Eze')).toBeDefined();
  });

  it.each([false, true])('orders the removal result by table (mixed: %s)', async (mixed) => {
    const arrival = { at: '2030-11-14T15:10:00Z', by: 'Door' };
    const arrived = [NGOZI, TOLU].map((one) => ({ ...one, arrival }));
    await seated({
      'GET /api/events/ev_1/guests': () => json(listOf([...arrived, ZARA])),
      'POST /api/events/ev_1/guests/removals': () =>
        json({
          removal: 'rm_1',
          guests: 1,
          companions: 0,
          gone: 0,
          stayed: arrived.map(({ id, fullName }) => ({ id, fullName, why: 'arrived' })),
        }),
    });
    fireEvent.change(await screen.findByRole('combobox', { name: 'Sort by' }), {
      target: { value: 'table' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Ngozi Eze' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Tolu Ade' }));
    if (mixed) fireEvent.click(screen.getByRole('checkbox', { name: 'Select Zara Bello' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from the list' }));

    const stays = [
      'Tolu Ade has arrived, so they stay on the list.',
      'Ngozi Eze has arrived, so they stay on the list.',
    ];
    if (mixed) {
      const dialog = await screen.findByRole('alertdialog');
      expect(
        within(dialog)
          .getAllByRole('listitem')
          .map((one) => one.textContent)
          .filter((one) => one?.includes('has arrived')),
      ).toEqual(stays);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Remove 1' }));
      await waitFor(() =>
        expect(said()).toContain('2 not changed: Tolu Ade has arrived and Ngozi Eze has arrived.'),
      );
    } else {
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(said()).toEqual(['Nothing removed.', ...stays]);
    }
  });

  it('shows nothing about seating while the plan has nowhere to sit', async () => {
    const sent = await seated({}, OWNER_PERMISSIONS, seating([], []));
    await waitFor(() =>
      expect(sent.some((one) => one.line === 'GET /api/events/ev_1/seating-plan')).toBe(true),
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Ngozi Eze' }));

    expect(cells()).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Unseated/u })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Assign table' })).toBeNull();
  });

  it('asks for no plan without seating.read', async () => {
    const sent = await seated(
      {},
      OWNER_PERMISSIONS.filter((one) => !one.startsWith('seating.')),
    );

    expect(sent.some((one) => one.line.endsWith('/seating-plan'))).toBe(false);
    expect(cells()).toEqual([]);
  });

  it('shows the column but no Assign table without seating.manage', async () => {
    await seated(
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'seating.manage'),
    );
    await screen.findByRole('button', { name: /^Unseated/u });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Ngozi Eze' }));

    expect(screen.queryByRole('button', { name: 'Assign table' })).toBeNull();
  });

  async function choosing(answers: Record<string, Answer>) {
    const sent = await seated(answers);
    await screen.findByRole('button', { name: /^Unseated/u });
    fireEvent.click(screen.getByRole('button', { name: /^Show all/u }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Zara Bello' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Ngozi Eze' }));
    fireEvent.click(screen.getByRole('button', { name: 'Assign table' }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign a table' });

    return { sent, dialog };
  }

  function pick(dialog: HTMLElement): void {
    const box = within(dialog).getByRole('combobox', { name: 'Table' });

    fireEvent.change(box, { target: { value: 'table 10' } });
    fireEvent.keyDown(box, { key: 'Enter' });
  }

  const confirm = (dialog: HTMLElement) =>
    fireEvent.click(within(dialog).getByRole('button', { name: 'Assign table' }));

  it('sends nothing with no table chosen, then the selection in order, says what happened and undoes it', async () => {
    const moves = [{ guestId: 'g_5', from: chair('t_2', 1), to: chair('t_10', 2) }];
    const { sent, dialog } = await choosing({
      'POST /api/events/ev_1/seating-plan/guests/assign-table': () =>
        json({
          seating: seating(),
          moves,
          apart: false,
          noRoom: [{ guestId: 'g_1', size: 4 }],
          notComing: [],
          filledUp: true,
        }),
      'POST /api/events/ev_1/seating-plan/guests/undo': () =>
        json({ seating: seating(), moves: [], apart: false, stayed: ['g_5'] }),
    });

    confirm(dialog);
    expect(within(dialog).getByText('Choose a table.')).toBeDefined();
    expect(sent.some((one) => one.line.endsWith('/assign-table'))).toBe(false);

    pick(dialog);
    confirm(dialog);

    await waitFor(() =>
      expect(said()).toEqual([
        'Seated 1 at Table 10.',
        'Moved 1 from Table 2: Zara Bello.',
        'Not seated: Ngozi Eze (party of 4), not enough room.',
        'Table 10 filled up while you were choosing.',
      ]),
    );
    expect(sent.find((one) => one.line.endsWith('/assign-table'))?.body).toEqual({
      guestIds: ['g_5', 'g_1'],
      tableId: 't_10',
      freeWhenChosen: 7,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    await waitFor(() =>
      expect(said()).toEqual([
        'Undone. 0 people are back where they were.',
        'Zara Bello stays at Table 10. Someone has taken the chair at Table 2 since.',
      ]),
    );
    expect(sent.find((one) => one.line.endsWith('/guests/undo'))?.body).toEqual({
      moves,
      keepTaken: true,
    });
  });

  it('counts a Not coming guest among the chooser’s people', async () => {
    await seated({
      'GET /api/events/ev_1/guests': () => json(listOf([{ ...NGOZI, reply: 'notComing' }, ZARA])),
    });
    await screen.findByRole('button', { name: /^Unseated/u });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Zara Bello' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Ngozi Eze' }));
    fireEvent.click(screen.getByRole('button', { name: 'Assign table' }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign a table' });

    expect(
      within(dialog).getByText('2 guests and 3 companions with them: 5 people.'),
    ).toBeDefined();
  });

  it('stays open and says so when the table has left the plan', async () => {
    const { dialog } = await choosing({
      'POST /api/events/ev_1/seating-plan/guests/assign-table': () =>
        problem('seating_table_gone', 409),
    });
    pick(dialog);
    confirm(dialog);

    expect(
      await within(dialog).findByText('Table 10 is no longer on the plan. Choose another table.'),
    ).toBeDefined();
  });

  it('lists no table and sends nothing when every table is full', async () => {
    const full = seating(
      [table('t_2', 'Table 2', 1)],
      [sitter('g_5', 'Zara Bello', chair('t_2', 1)), sitter('g_1', 'Ngozi Eze', null)],
    );
    const sent = await seated({}, OWNER_PERMISSIONS, full);
    await screen.findByRole('button', { name: /^Unseated/u });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Ngozi Eze' }));
    fireEvent.click(screen.getByRole('button', { name: 'Assign table' }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign a table' });
    confirm(dialog);

    expect(within(dialog).getByText('1 guest and 3 companions with them: 4 people.')).toBeDefined();
    expect(within(dialog).getByText('Every table is full.')).toBeDefined();
    expect(within(dialog).queryAllByRole('option')).toEqual([]);
    expect(sent.some((one) => one.line.endsWith('/assign-table'))).toBe(false);
  });

  it('shows a guest’s seat in their details, and unseats them with Undo', async () => {
    const at = (chosen: ReturnType<typeof chair> | null) =>
      seating(undefined, [sitter('g_1', 'Ngozi Eze', chosen)]);
    const moves = [{ guestId: 'g_1', from: chair('t_10', 1), to: null }];
    signedIn();
    const sent = await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([NGOZI])),
      'GET /api/events/ev_1/guests/g_1': () => tagged(DETAILS, '"1"'),
      'GET /api/events/ev_1/seating-plan': () => json({ seating: at(chair('t_10', 1)) }),
      'POST /api/events/ev_1/seating-plan/guests/unseat': () =>
        json({ seating: at(null), moves, apart: false }),
      'POST /api/events/ev_1/seating-plan/guests/undo': () =>
        json({ seating: at(chair('t_10', 1)), moves: [], apart: false }),
    });
    fireEvent.click(await screen.findByRole('link', { name: /^Ngozi Eze/u }));

    expect((await screen.findByRole('link', { name: 'Change' })).getAttribute('href')).toBe(
      '/app/events/ev_1/seating?guest=g_1',
    );
    expect(screen.getByText(/Seat: No seat/u)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Unseat' }));

    expect(await screen.findByText('Unseated from Table 10.')).toBeDefined();
    expect(screen.getByText('No seat yet')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Choose a seat' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Unseat' })).toBeDefined());
    expect(sent.find((one) => one.line.endsWith('/guests/undo'))?.body).toEqual({ moves });
  });

  it('shows a Not coming guest No seat yet with no Choose a seat', async () => {
    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([{ ...NGOZI, reply: 'notComing' }])),
      'GET /api/events/ev_1/guests/g_1': () => tagged({ ...DETAILS, reply: 'notComing' }, '"1"'),
      'GET /api/events/ev_1/seating-plan': () =>
        json({ seating: seating(undefined, [sitter('g_4', 'Tolu Ade', null)]) }),
    });
    fireEvent.click(await screen.findByRole('link', { name: /^Ngozi Eze/u }));

    expect(await screen.findByText('No seat yet')).toBeDefined();
    expect(screen.getByText(/Seat: No seat/u)).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Choose a seat' })).toBeNull();
  });
});

describe('Send invitations and Send invitation (sc-3971)', () => {
  const TOBI = guest('g_3', 'Tobi Ade', { email: 'tobi@example.com' });

  it('has no Send invitations while nobody is Not yet invited, a companion not counting', async () => {
    signedIn();
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, AMAKA])) });

    expect(await screen.findByRole('button', { name: 'Add guest' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send invitations' })).toBeNull();
  });

  it('offers Send invitations with one guest Not yet invited, opening New message on the invitation to them', async () => {
    signedIn();
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, TOBI])) });

    fireEvent.click(await screen.findByRole('button', { name: 'Send invitations' }));

    await waitFor(() =>
      expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1/messages'),
    );
    expect(shownRouter?.state.location.state).toEqual({ invite: 'notInvited' });
  });

  it('offers no Send invitations without messages.manage, or on a Draft', async () => {
    signedIn();
    await onGuests(
      { 'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, TOBI])) },
      OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage'),
    );
    expect(await screen.findByRole('button', { name: 'Add guest' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send invitations' })).toBeNull();
    cleanup();

    signedIn();
    await onGuests({
      'GET /api/events/ev_1/guests': () => json(listOf([NGOZI, TOBI])),
      'GET /api/events/ev_1': () =>
        json({ event: { ...EVENT, status: 'draft', phase: 'draft', madeLiveAt: null } }),
    });
    expect(await screen.findByText('Tobi Ade')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send invitations' })).toBeNull();
  });

  it('puts Send invitation first in a guest’s Invitation, whatever their state, opening the invitation to them', async () => {
    await openNgozi();

    const row = within(column()).getByRole('button', { name: /^Send invitation/u });
    expect(within(row).getByText(i18next.t('guestList.sendInvitationLine'))).toBeTruthy();
    const rows = within(column()).getAllByRole('button', {
      name: /^(Send invitation|Copy invitation link)/u,
    });
    expect(rows[0]).toBe(row);

    fireEvent.click(row);
    await waitFor(() => expect(shownRouter?.state.location.state).toEqual({ invite: 'g_1' }));
  });

  it('gives a guest’s details no Send invitation without messages.manage', async () => {
    await openNgozi(
      {},
      OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage'),
    );

    expect(within(column()).queryByRole('button', { name: /^Send invitation/u })).toBeNull();
  });
});

describe('Send invitations from the bar (sc-166734)', () => {
  const TOBI = guest('g_3', 'Tobi Ade', { email: 'tobi@example.com' });
  const BISI = guest('g_4', 'Bisi Adewale');
  const TOMI = guest('g_6', 'Tomi Ade', { invitation: INVITED });
  const WALK_IN = guest('g_7', 'Dayo Walker', { reply: 'coming', walkIn: true });
  const EVERYONE = [NGOZI, TOBI, BISI, TOMI, WALK_IN];
  const NO_MESSAGES = OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage');

  async function selecting(
    permissions: string[] = OWNER_PERMISSIONS,
    event: Record<string, unknown> = {},
  ) {
    signedIn();
    await onGuests(
      {
        'GET /api/events/ev_1': () => json({ event: { ...EVENT, ...event, permissions } }),
        'GET /api/events/ev_1/guests': () => json(listOf(EVERYONE)),
      },
      permissions,
    );
    await screen.findByText('Tobi Ade');
  }

  function pick(...names: string[]): void {
    for (const name of names)
      fireEvent.click(screen.getByRole('checkbox', { name: `Select ${name}` }));
  }

  function bar(): HTMLElement {
    return screen.getByRole('region', { name: 'Selected guests' });
  }

  function invite(): HTMLElement | null {
    return within(bar()).queryByRole('button', { name: 'Send invitations' });
  }

  it('sits after Mark as invited on a Live event, and opens the invitation to exactly the selected guests but the walk-in', async () => {
    await selecting();
    pick('Ngozi Eze', 'Tobi Ade', 'Tomi Ade', 'Dayo Walker');

    expect(
      within(bar())
        .getAllByRole('button')
        .map((one) => one.textContent)
        .slice(0, 3),
    ).toEqual(['Mark as invited', 'Send invitations', 'Send reminder']);
    fireEvent.click(invite() as HTMLElement);

    await waitFor(() =>
      expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1/messages'),
    );
    expect(shownRouter?.state.location.state).toEqual({
      invite: 'chosen',
      ids: ['g_1', 'g_3', 'g_6'],
    });
  });

  it('does nothing over 2,000 selected but show the narrowing line', async () => {
    const many = Array.from({ length: 2001 }, (_, i) =>
      guest(`g_m${i}`, `Guest ${i}`, { email: `g${i}@example.com` }),
    );
    signedIn();
    await onGuests({ 'GET /api/events/ev_1/guests': () => json(listOf(many)) });
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Find a guest' }), {
      target: { value: 'Guest' },
    });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select all 2,001 shown' }));

    expect(
      within(bar()).getByText(
        'You can act on up to 2,000 guests at once. Narrow the list with a tab, a search or a filter, then select again.',
      ),
    ).toBeTruthy();
    fireEvent.click(invite() as HTMLElement);

    expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1/guests');
  });

  it('is not in the bar with only walk-ins selected, and comes back once another guest is ticked', async () => {
    await selecting();
    pick('Dayo Walker');
    expect(invite()).toBeNull();

    pick('Bisi Adewale');
    expect(invite()).not.toBeNull();
  });

  it('is not in the bar with guests.manage alone', async () => {
    await selecting(NO_MESSAGES);
    pick('Tobi Ade');

    expect(invite()).toBeNull();
    expect(within(bar()).getByRole('button', { name: 'Add to group' })).toBeTruthy();
  });

  it.each([
    ['a Draft', { status: 'draft', phase: 'draft', madeLiveAt: null }],
    [
      'a Paused event',
      { status: 'paused', phase: 'paused', pausedAt: '2026-11-01T10:00:00+00:00' },
    ],
    [
      'a Finished event',
      {
        status: 'ended',
        phase: 'finished',
        startsAt: '2026-01-10T16:00:00+01:00',
        endsAt: '2026-01-11T02:00:00+01:00',
        concludedAt: '2026-01-11T02:00:00+01:00',
      },
    ],
  ])('is not in the bar on %s', async (_, event) => {
    await selecting(OWNER_PERMISSIONS, event);
    pick('Tobi Ade');

    expect(invite()).toBeNull();
  });

  it('leaves the list’s own Send invitations on Not yet invited with a selection showing', async () => {
    await selecting();
    pick('Tobi Ade');
    const own = screen
      .getAllByRole('button', { name: 'Send invitations' })
      .find((one) => !bar().contains(one));
    fireEvent.click(own as HTMLElement);

    await waitFor(() =>
      expect(shownRouter?.state.location.state).toEqual({ invite: 'notInvited' }),
    );
  });
});

describe('Send reminder from the bar and from a guest’s details (sc-3981)', () => {
  const EMEKA = guest('g_5', 'Emeka Nwosu', {
    invitation: INVITED,
    companions: [
      { id: 'c_5', fullName: 'Ada Nwosu', state: 'held', coming: true, namedByGuest: false },
    ],
  });
  const TOMI = guest('g_6', 'Tomi Ade', { invitation: INVITED });
  const KEMI = guest('g_3', 'Kemi Bello', { reply: 'notComing', invitation: INVITED });
  const BISI = guest('g_4', 'Bisi Adewale');
  const WALK_IN = guest('g_7', 'Dayo Walker', { reply: 'coming', walkIn: true });
  const EVERYONE = [NGOZI, AMAKA, KEMI, EMEKA, TOMI, BISI, WALK_IN];
  const DRAFT = { status: 'draft', phase: 'draft', madeLiveAt: null };
  const NO_MESSAGES = OWNER_PERMISSIONS.filter((one) => one !== 'messages.manage');

  async function selecting(
    permissions: string[] = OWNER_PERMISSIONS,
    event: Record<string, unknown> = {},
  ) {
    signedIn();
    await onGuests(
      {
        'GET /api/events/ev_1': () => json({ event: { ...EVENT, ...event, permissions } }),
        'GET /api/events/ev_1/guests': () => json(listOf(EVERYONE)),
      },
      permissions,
    );
    await screen.findByText('Emeka Nwosu');
  }

  function box(name: string): HTMLInputElement {
    return screen.getByRole('checkbox', { name }) as HTMLInputElement;
  }

  function bar(): HTMLElement {
    return screen.getByRole('region', { name: 'Selected guests' });
  }

  function said(): string[] {
    return [...document.querySelectorAll('.gm-said .gm-line p > span:not(.visually-hidden)')].map(
      (one) => one.textContent ?? '',
    );
  }

  function pick(...names: string[]): void {
    for (const name of names) fireEvent.click(box(`Select ${name}`));
  }

  it('opens New message on exactly the selected guests with no reply, counting who it left out and why', async () => {
    await selecting();
    fireEvent.click(box(`Select all ${EVERYONE.length} shown`));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Send reminder' }));

    await waitFor(() =>
      expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1/messages'),
    );
    expect(shownRouter?.state.location.state).toEqual({
      write: 'chosen',
      ids: ['g_5', 'g_6'],
      leftOut: { replied: 3, notInvited: 2 },
    });
  });

  it('leaves nobody out when every selected guest has no reply', async () => {
    await selecting();
    pick('Emeka Nwosu', 'Tomi Ade');
    fireEvent.click(within(bar()).getByRole('button', { name: 'Send reminder' }));

    await waitFor(() =>
      expect(shownRouter?.state.location.state).toEqual({
        write: 'chosen',
        ids: ['g_5', 'g_6'],
        leftOut: { replied: 0, notInvited: 0 },
      }),
    );
  });

  it.each([
    [['Kemi Bello'], ['Nobody to remind.', '1 selected guest has replied.']],
    [
      ['Ngozi Eze', 'Kemi Bello'],
      ['Nobody to remind.', '2 selected guests have replied.'],
    ],
    [['Bisi Adewale'], ['Nobody to remind.', '1 selected guest was never sent an invitation.']],
    [
      ['Bisi Adewale', 'Dayo Walker'],
      ['Nobody to remind.', '2 selected guests were never sent an invitation.'],
    ],
    [
      ['Ngozi Eze', 'Chief Amaka Obi', 'Kemi Bello', 'Bisi Adewale'],
      [
        'Nobody to remind.',
        '3 selected guests have replied.',
        '1 selected guest was never sent an invitation.',
      ],
    ],
  ])(
    'opens nothing when %o leaves nobody to remind, and keeps the selection',
    async (names, words) => {
      await selecting();
      pick(...names);
      fireEvent.click(within(bar()).getByRole('button', { name: 'Send reminder' }));

      await waitFor(() => expect(said()).toEqual(words));
      expect(shownRouter?.state.location.pathname).toBe('/app/events/ev_1/guests');
      for (const name of names) expect(box(`Select ${name}`).checked).toBe(true);
    },
  );

  it('shows the bar without Send reminder to a member without messages.manage', async () => {
    await selecting(NO_MESSAGES);
    pick('Emeka Nwosu');

    expect(within(bar()).queryByRole('button', { name: 'Send reminder' })).toBeNull();
    expect(within(bar()).getByRole('button', { name: 'Add to group' })).toBeTruthy();
  });

  it('shows no Send reminder on a Draft, nor Mark as invited', async () => {
    await selecting(OWNER_PERMISSIONS, DRAFT);
    pick('Emeka Nwosu');

    expect(
      within(bar())
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Add to group', 'Remove from the list', 'Clear']);
  });

  it('shows no Send reminder on an event finished more than 30 days ago', async () => {
    await selecting(OWNER_PERMISSIONS, {
      status: 'ended',
      phase: 'finished',
      startsAt: '2026-01-10T16:00:00+01:00',
      endsAt: '2026-01-11T02:00:00+01:00',
      concludedAt: '2026-01-11T02:00:00+01:00',
    });
    pick('Emeka Nwosu');

    expect(within(bar()).queryByRole('button', { name: 'Send reminder' })).toBeNull();
  });

  async function details(
    one: ReturnType<typeof guest>,
    permissions: string[] = OWNER_PERMISSIONS,
    event: Record<string, unknown> = {},
  ) {
    signedIn();
    await onGuests(
      {
        'GET /api/events/ev_1': () => json({ event: { ...EVENT, ...event, permissions } }),
        'GET /api/events/ev_1/guests': () => json(listOf(EVERYONE)),
        [`GET /api/events/ev_1/guests/${one.id}`]: () =>
          tagged({ ...one, added: { at: '2026-09-14T10:00:00+00:00', by: 'Kemi Bankole' } }, '"1"'),
      },
      permissions,
    );
    fireEvent.click(await screen.findByRole('link', { name: new RegExp(`^${one.fullName}`, 'u') }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 2, name: one.fullName }),
      ),
    );
  }

  function invitation(): HTMLElement {
    return screen.getByRole('region', { name: 'Invitation' });
  }

  it('offers Send reminder on the details of a guest invited with no reply, after Send invitation, opening New message on them alone', async () => {
    await details(EMEKA);

    const rows = within(invitation())
      .getAllByRole('button')
      .map((one) => one.textContent);
    const reminder = rows.findIndex((one) => one?.startsWith('Send reminder') === true);
    expect(rows[reminder]).toBe('Send reminderOpens New message with them chosen.');
    expect(reminder).toBe(rows.findIndex((one) => one?.startsWith('Send invitation') === true) + 1);

    fireEvent.click(within(invitation()).getByRole('button', { name: /^Send reminder/u }));
    await waitFor(() =>
      expect(shownRouter?.state.location.state).toEqual({
        write: 'chosen',
        ids: ['g_5'],
        leftOut: { replied: 0, notInvited: 0 },
      }),
    );
  });

  it.each([
    ['Coming', NGOZI],
    ['Not sure yet', AMAKA],
    ['Not coming', KEMI],
    ['not yet invited', BISI],
    ['a walk-in', WALK_IN],
  ])('offers no Send reminder on the details of a guest %s', async (_state, one) => {
    await details(one);

    expect(within(invitation()).queryByRole('button', { name: /^Send reminder/u })).toBeNull();
  });

  it('offers Send reminder on a guest’s details to a member with messages.manage but not guests.manage', async () => {
    await details(
      EMEKA,
      OWNER_PERMISSIONS.filter((one) => one !== 'guests.manage'),
    );

    expect(within(invitation()).getByRole('button', { name: /^Send reminder/u })).toBeTruthy();
  });

  it('offers no Send reminder on a guest’s details without messages.manage, or on a Draft', async () => {
    await details(EMEKA, NO_MESSAGES);
    expect(screen.queryByRole('button', { name: /^Send reminder/u })).toBeNull();
    cleanup();

    await details(EMEKA, OWNER_PERMISSIONS, DRAFT);
    expect(screen.queryByRole('button', { name: /^Send reminder/u })).toBeNull();
  });
});

describe('Invited as a household on the guest form (sc-5223)', () => {
  const WITHOUT = 'Ngozi Eze’s household is coming without them. Change the reply first.';
  const CHIEF = {
    ...DETAILS,
    invitedAsHousehold: true,
    coming: false,
    companions: [
      { id: 'c_1', fullName: 'Obi Eze', state: 'coming', coming: true, namedByGuest: false },
      { id: 'c_2', fullName: 'Ada Eze', state: 'notComing', coming: false, namedByGuest: false },
    ],
  };

  function householdSwitch(within_: HTMLElement): HTMLElement {
    return within(within_).getByRole('switch', { name: 'Invited as a household' });
  }

  it('shows the switch on Add guest only once there are places, off, and sends it when on', async () => {
    const sent = await opened({
      'POST /api/events/ev_1/guests': () =>
        json({ guest: guest('g_9', 'Bimpe Adeyemi', { invitedAsHousehold: true }) }, 201),
    });

    expect(within(form()).queryByRole('switch', { name: 'Invited as a household' })).toBeNull();

    type('Full name', 'Bimpe Adeyemi');
    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));

    const toggle = householdSwitch(form());
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(
      within(form()).getByText(
        'They answer together, and the household can come even if the guest can’t.',
      ),
    ).toBeDefined();

    fireEvent.click(toggle);
    expect(householdSwitch(form()).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(addButton());

    expect(await within(form()).findByText('Bimpe Adeyemi added.')).toBeDefined();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/guests')?.body).toMatchObject({
      invitedAsHousehold: true,
    });
  });

  it('hides the switch and turns it off when places go back to 0', async () => {
    const sent = await opened({
      'POST /api/events/ev_1/guests': () => json({ guest: guest('g_9', 'Bimpe Adeyemi') }, 201),
    });

    type('Full name', 'Bimpe Adeyemi');
    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    fireEvent.click(householdSwitch(form()));
    fireEvent.click(within(form()).getByRole('button', { name: 'Fewer places' }));

    expect(within(form()).queryByRole('switch', { name: 'Invited as a household' })).toBeNull();
    fireEvent.click(within(form()).getByRole('button', { name: 'More places' }));
    expect(householdSwitch(form()).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(within(form()).getByRole('button', { name: 'Fewer places' }));
    fireEvent.click(addButton());

    expect(await within(form()).findByText('Bimpe Adeyemi added.')).toBeDefined();
    const body = sent.find((one) => one.line === 'POST /api/events/ev_1/guests')?.body;
    expect(body).not.toHaveProperty('invitedAsHousehold');
  });

  it('refuses turning the switch off in the Chief case, under it, and saves nothing', async () => {
    const sent = await editNgozi({ 'GET /api/events/ev_1/guests/g_1': () => tagged(CHIEF, '"1"') });

    const toggle = householdSwitch(column());
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);

    expect(within(column()).getByText(WITHOUT)).toBeDefined();
    expect(householdSwitch(column()).getAttribute('aria-checked')).toBe('true');
    expect(householdSwitch(column()).getAttribute('aria-invalid')).toBe('true');
    expect(householdSwitch(column()).className).toContain('is-wrong');
    await waitFor(() => expect(document.activeElement).toBe(householdSwitch(column())));

    fireEvent.click(within(column()).getByRole('button', { name: 'More places' }));
    expect(within(column()).queryByText(WITHOUT)).toBeNull();
    expect(puts(sent)).toHaveLength(0);
  });

  it('refuses Remove on the last companion on Coming, under that Remove, and allows the others', async () => {
    await editNgozi({ 'GET /api/events/ev_1/guests/g_1': () => tagged(CHIEF, '"1"') });

    fireEvent.click(within(column()).getByRole('button', { name: 'Remove Obi Eze' }));

    const remove = within(column()).getByRole('button', { name: 'Remove Obi Eze' });
    expect(within(column()).getByText(WITHOUT)).toBeDefined();
    expect(remove.getAttribute('aria-describedby')).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(remove));

    fireEvent.click(within(column()).getByRole('button', { name: 'Remove Ada Eze' }));
    expect(within(column()).queryByText(WITHOUT)).toBeNull();
    expect(within(column()).queryByRole('button', { name: 'Remove Ada Eze' })).toBeNull();
  });

  it('refuses lowering places to 0 in the Chief case, under the stepper', async () => {
    await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...CHIEF, companions: [{ ...CHIEF.companions[0]!, fullName: null }] }, '"1"'),
    });

    fireEvent.click(within(column()).getByRole('button', { name: 'Fewer places' }));

    const places = within(column()).getByRole('spinbutton', { name: 'Places for companions' });
    expect(within(column()).getByText(WITHOUT)).toBeDefined();
    expect(places.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(places);
    expect(householdSwitch(column())).toBeDefined();
  });

  it('refuses places typed down to 0 in the Chief case with the household’s words, though companions are named', async () => {
    await editNgozi({ 'GET /api/events/ev_1/guests/g_1': () => tagged(CHIEF, '"1"') });

    const places = within(column()).getByRole('spinbutton', { name: 'Places for companions' });
    fireEvent.change(places, { target: { value: '0' } });

    expect(within(column()).getByText(WITHOUT)).toBeDefined();
    expect(within(column()).queryByText(/Remove some first/u)).toBeNull();
    expect(places.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(places);
  });

  it('shows only sc-3779’s refusal when Fewer places follows a refused 0 with companions named', async () => {
    await editNgozi({ 'GET /api/events/ev_1/guests/g_1': () => tagged(CHIEF, '"1"') });

    const places = within(column()).getByRole('spinbutton', { name: 'Places for companions' });
    fireEvent.change(places, { target: { value: '0' } });
    fireEvent.click(within(column()).getByRole('button', { name: 'Fewer places' }));

    expect(within(column()).getByText(/Remove some first/u)).toBeDefined();
    expect(within(column()).queryByText(WITHOUT)).toBeNull();
  });

  it('takes sc-3779’s refusal away when the switch is refused after it in the Chief case', async () => {
    await editNgozi({ 'GET /api/events/ev_1/guests/g_1': () => tagged(CHIEF, '"1"') });

    fireEvent.click(within(column()).getByRole('button', { name: 'Fewer places' }));
    expect(within(column()).getByText(/Remove some first/u)).toBeDefined();
    fireEvent.click(householdSwitch(column()));

    expect(within(column()).getByText(WITHOUT)).toBeDefined();
    expect(within(column()).queryByText(/Remove some first/u)).toBeNull();
  });

  it('sends the switch on Edit only when it changed, and shows the API’s refusal under it', async () => {
    const household = { ...DETAILS, invitedAsHousehold: true, coming: true };
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () => tagged(household, '"1"'),
      'PUT /api/events/ev_1/guests/g_1': () =>
        problem('validation_failed', 422, {
          violations: [
            { propertyPath: 'invitedAsHousehold', message: WITHOUT, code: 'validation_failed' },
          ],
        }),
    });

    fireEvent.click(householdSwitch(column()));
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    expect(await within(column()).findByText(WITHOUT)).toBeDefined();
    expect(puts(sent)[0]?.body).toMatchObject({ invitedAsHousehold: false });
    await waitFor(() => expect(document.activeElement).toBe(householdSwitch(column())));
  });

  it('leaves the switch out of an Edit that does not change it', async () => {
    const sent = await editNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...DETAILS, invitedAsHousehold: true, coming: true }, '"1"'),
      'PUT /api/events/ev_1/guests/g_1': () => tagged(DETAILS, '"2"'),
    });

    type('Full name', 'Ngozi Eze-Okafor');
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved')).toBeDefined();
    expect(puts(sent)[0]?.body).not.toHaveProperty('invitedAsHousehold');
  });

  it('marks a refused switch with a red edge', () => {
    expect(cssRule('.gs-household-switch.is-wrong .general-track', GUESTS_CSS)).toContain(
      'var(--colorBroken)',
    );
  });
});

describe('A household in the guest’s details, and Record a reply on it (sc-164526)', () => {
  const REFUSED = 'Tick who is coming, or choose Not coming.';
  const people = (state: string, coming: boolean) => [
    { id: 'c_1', fullName: 'Obi Eze', state, coming, namedByGuest: false },
    { id: 'c_2', fullName: 'Ada Eze', state, coming, namedByGuest: false },
    { id: 'c_3', fullName: null, state, coming, namedByGuest: false },
  ];
  const HOUSEHOLD = {
    ...DETAILS,
    repliedAt: '2026-10-02T10:00:00+01:00',
    invitedAsHousehold: true,
    coming: true,
    companions: people('coming', true),
  };
  const CHIEF = { ...HOUSEHOLD, coming: false };

  function householdBlock(): HTMLElement {
    return within(column()).getByRole('region', { name: /^Household/u });
  }

  function rowsOf(block: HTMLElement): string[] {
    return within(block)
      .getAllByRole('listitem')
      .map((one) => one.textContent ?? '');
  }

  it.each([
    [
      'Coming',
      HOUSEHOLD,
      '4 of 4 coming',
      ['Ngozi EzeInvitation holder · Coming', 'Obi EzeCompanion · Coming'],
    ],
    [
      'the Chief case',
      CHIEF,
      '3 of 4 coming',
      ['Ngozi EzeInvitation holder · Not coming', 'Obi EzeCompanion · Coming'],
    ],
    [
      'Not coming',
      { ...HOUSEHOLD, reply: 'notComing', companions: people('notComing', false) },
      '0 of 4 coming',
      ['Ngozi EzeInvitation holder · Not coming', 'Obi EzeCompanion · Not coming'],
    ],
    [
      'Not sure yet',
      { ...HOUSEHOLD, reply: 'maybe', companions: people('held', false) },
      '0 of 4 coming',
      [
        'Ngozi EzeInvitation holder · Not sure yet',
        'Obi EzeCompanion · Held · comes only if their host accepts',
      ],
    ],
  ])(
    'shows a household on %s as the household, the named guest first',
    async (_, shown, count, first) => {
      await openNgozi({ 'GET /api/events/ev_1/guests/g_1': () => tagged(shown, '"1"') });

      expect(within(column()).getByText('Answered as a household')).toBeDefined();
      expect(householdBlock().textContent).toContain(`Household · ${count}`);
      expect(rowsOf(householdBlock()).slice(0, 2)).toEqual(first);
      expect(rowsOf(householdBlock())).toHaveLength(4);
      const details = within(column()).getByRole('region', { name: /^Details/u });
      expect(within(details).queryByText('Obi Eze')).toBeNull();
      expect(within(details).queryByText(/companions ·/u)).toBeNull();
    },
  );

  it('shows a household with no reply yet as any guest, with no Answered as a household', async () => {
    await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged(
          { ...HOUSEHOLD, reply: 'noReply', repliedAt: null, companions: people('held', true) },
          '"1"',
        ),
    });

    expect(within(column()).queryByText('Answered as a household')).toBeNull();
    expect(within(column()).queryByRole('region', { name: /^Household/u })).toBeNull();
    expect(within(column()).getByText('3 companions · 2 of 3 named')).toBeDefined();
  });

  it('shows a guest who is not a household as before, with Companions and no Household', async () => {
    await openNgozi();

    expect(within(column()).queryByText('Answered as a household')).toBeNull();
    expect(within(column()).queryByRole('region', { name: /^Household/u })).toBeNull();
    expect(within(column()).getByText('1 companion · 1 of 1 named')).toBeDefined();
  });

  async function recordOn(shown: object, answers: Record<string, Answer> = {}) {
    const sent = await openNgozi({
      'GET /api/events/ev_1/guests/g_1': () =>
        tagged({ ...shown, replyRecorded: { by: 'Kemi Bankole', how: 'phone' } }, '"1"'),
      'POST /api/events/ev_1/guests/g_1/record-reply': () => tagged(shown, '"2"'),
      ...answers,
    });
    fireEvent.click(within(column()).getByRole('button', { name: 'Record a reply' }));
    fireEvent.click(within(column()).getByRole('radio', { name: 'Coming' }));
    fireEvent.click(within(column()).getByRole('radio', { name: 'By phone' }));

    return () => sent.filter((one) => one.line.endsWith('/record-reply')).map((one) => one.body);
  }

  function ticks(): [string, boolean][] {
    return within(column())
      .getAllByRole('checkbox')
      .map((one) => [one.closest('label')?.textContent ?? '', (one as HTMLInputElement).checked]);
  }

  it('lists the named guest first under Coming, starting from each person as they are', async () => {
    await recordOn({ ...CHIEF, reply: 'coming' });

    expect(within(column()).getByText('Who’s coming')).toBeDefined();
    expect(ticks()).toEqual([
      ['Ngozi Eze Invitation holder', false],
      ['Obi Eze', true],
      ['Ada Eze', true],
      ['Guest of Ngozi Eze', true],
    ]);
    expect(
      within(column()).getByText(
        '4 people · 3 coming. Untick anyone who isn’t coming. Places change with Edit.',
      ),
    ).toBeDefined();
  });

  it.each([
    ['everybody', [true, true, true, true]],
    ['the Chief case', [false, true, true, true]],
    ['only the named guest', [true, false, false, false]],
  ])('records Coming with %s ticked, each person by their toggle', async (_, wanted) => {
    const recorded = await recordOn(HOUSEHOLD);

    within(column())
      .getAllByRole('checkbox')
      .forEach((box, at) => {
        if ((box as HTMLInputElement).checked !== wanted[at]) fireEvent.click(box);
      });
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(recorded()).toHaveLength(1));
    expect(recorded()[0]).toEqual({
      answer: 'coming',
      how: 'phone',
      companions: [
        { id: 'c_1', coming: wanted[1] },
        { id: 'c_2', coming: wanted[2] },
        { id: 'c_3', coming: wanted[3] },
      ],
      coming: wanted[0],
      replace: false,
    });
  });

  it('refuses Coming with every row unticked beside the toggles, sends nothing, and clears on the next press', async () => {
    const recorded = await recordOn(HOUSEHOLD);

    within(column())
      .getAllByRole('checkbox')
      .forEach((box) => fireEvent.click(box));
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    expect(within(column()).getByText(REFUSED)).toBeDefined();
    expect(recorded()).toEqual([]);
    await waitFor(() =>
      expect(document.activeElement).toBe(within(column()).getAllByRole('checkbox')[0]),
    );

    fireEvent.click(within(column()).getAllByRole('checkbox')[1]!);
    expect(within(column()).queryByText(REFUSED)).toBeNull();
  });

  it('shows the API’s refusal of a Coming with nobody ticked beside the toggles', async () => {
    const recorded = await recordOn(HOUSEHOLD, {
      'POST /api/events/ev_1/guests/g_1/record-reply': () =>
        problem('validation_failed', 422, {
          violations: [{ propertyPath: 'companions', message: REFUSED, code: 'validation_failed' }],
        }),
    });

    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    expect(await within(column()).findByText(REFUSED)).toBeDefined();
    expect(recorded()).toHaveLength(1);
  });

  it.each(['Not coming', 'Not sure yet'])(
    'records %s on a household as the household’s reply',
    async (word) => {
      const recorded = await recordOn(HOUSEHOLD);

      fireEvent.click(within(column()).getByRole('radio', { name: word }));
      expect(within(column()).queryAllByRole('checkbox')).toEqual([]);
      fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(recorded()).toHaveLength(1));
      expect(recorded()[0]).not.toHaveProperty('coming');
      expect(recorded()[0]).toMatchObject({ companions: [] });
    },
  );

  it('sends no named guest’s toggle for a guest who is not a household', async () => {
    const recorded = await recordOn({ ...DETAILS, repliedAt: '2026-10-02T10:00:00+01:00' });

    expect(ticks()).toEqual([['Obi Eze', true]]);
    fireEvent.click(within(column()).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(recorded()).toHaveLength(1));
    expect(recorded()[0]).not.toHaveProperty('coming');
  });
});
